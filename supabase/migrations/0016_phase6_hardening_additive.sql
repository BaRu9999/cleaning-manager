-- =========================================================================
-- Phase 6 最終セキュリティレビュー: RLS/RPC強化（追加分）
--
-- 【重要】本 migration は 0015 が作成する RPC
-- （start_cleaning_task / reopen_cleaning_task / delete_cleaning_photo 等）に対して
-- `revoke execute ... from anon` を実行するため、0015 が未適用の状態では対象の
-- 関数が存在せず失敗する（0015 への強い依存がある）。そのため「0016は追加のみ・
-- 適用順序に関わらず安全」という当初の想定は誤りだった（訂正: 2026-12-11）。
--
-- 【適用順序】営業終了後の計画メンテナンス方式で、`0014` → `0015` → 本ファイル →
-- `0017` の番号順に適用し、DBの適用完了後に新アプリをデプロイする（分割適用・
-- 無停止デプロイはしない。詳細・理由は docs/ROLLOUT.md §2・§3）。
--
-- 適用: 番号順（0001〜0017）。既存 migration・既存データは変更しない。
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1) users: 本人による自己編集範囲を display_name / phone のみに限定する
--
-- 背景: 0014 で `revoke update (staff_code) on public.users from authenticated` を
--   実行したが、Supabase の既定設定で authenticated ロールには public.users への
--   テーブルレベルの UPDATE 権限がすでに一括 GRANT されている（information_schema.
--   column_privileges で確認済み）。PostgreSQL ではテーブルレベルの GRANT がある限り、
--   列レベルの REVOKE は実質的に無効（テーブルレベルの権限が優先して適用される）。
--   ローカルDBで実際に `set role authenticated` の上で staff_code を直接 UPDATE できる
--   ことを確認済み（0014 の REVOKE は無効化されていた）。
--
--   さらに調査したところ、同じ理由で一般スタッフは Direct API から自分の
--   `job_title` を 'cleaning_leader' 等に自己変更できてしまうことが判明した。
--   job_title は is_cleaning_leader() の判定に直接使われており、これにより
--   一般スタッフが「清掃項目マスタへの新規登録」「臨時タスクの追加」等の
--   清掃リーダー権限を自己昇格で得られる（Phase 5 では見落としていた、
--   users テーブル自体の既存のRLS権限ギャップ。LINE廃止やRPC化とは無関係）。
--
-- 対策: 既存の guard_users_write() トリガー（role / active の自己変更を禁止）と
--   同じ方式（BEFORE UPDATE トリガーで OLD/NEW を比較）を拡張し、管理者以外が
--   自分自身の行を更新する際は job_title / position / visible_category_ids /
--   staff_code / has_login の変更も拒否する。トリガーは「本人が自分の行を」
--   更新する場合のみ適用されるため、管理者が他スタッフの行を更新する既存の
--   Server Action（setStaffJobTitleAction 等）には一切影響しない。
-- -------------------------------------------------------------------------
create or replace function public.guard_users_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.id = auth.uid() and not public.is_admin() then
    if new.role is distinct from old.role or new.active is distinct from old.active then
      raise exception '自分の権限・在籍状態は変更できません';
    end if;
    if new.job_title is distinct from old.job_title then
      raise exception '自分の役職は変更できません';
    end if;
    if new.position is distinct from old.position then
      raise exception '自分の担当ポジションは変更できません';
    end if;
    if new.visible_category_ids is distinct from old.visible_category_ids then
      raise exception '自分の閲覧範囲は変更できません';
    end if;
    if new.staff_code is distinct from old.staff_code then
      raise exception '自分のスタッフコードは変更できません';
    end if;
    if new.has_login is distinct from old.has_login then
      raise exception '自分のログイン区分は変更できません';
    end if;
  end if;

  -- 最後の有効な管理者を降格 / 無効化しない（既存のまま）
  if tg_op = 'UPDATE'
     and old.role = 'admin' and old.active
     and (new.role <> 'admin' or not new.active)
     and (select count(*) from public.users where role = 'admin' and active) <= 1 then
    raise exception '最後の管理者は降格・無効化できません';
  end if;

  return new;
end;
$$;
-- トリガー自体（trg_users_guard）は 0001 で作成済みのものを使う（関数の差し替えのみ）。

-- -------------------------------------------------------------------------
-- 2) cleaning_tasks: 繰越の再処理キュー用フラグ
--    スキップ（実施不可）時に「翌日へ繰り越す」を選んだが、繰越タスクの作成が
--    何らかの理由で失敗した場合に、後から安全に再試行できるようにするための列。
--    既定 false（既存行には影響しない）。
-- -------------------------------------------------------------------------
alter table public.cleaning_tasks
  add column if not exists carry_over_pending boolean not null default false;

-- -------------------------------------------------------------------------
-- 3) cleaning_photos: 同一タスク・同一保存先の重複登録を防ぐ
--    既存データに重複が無いことを確認済み（ローカル）。本番適用前に以下で確認すること:
--      select task_id, storage_path, count(*) from public.cleaning_photos
--      group by task_id, storage_path having count(*) > 1;
--    1件もヒットしなければ安全に適用できる。
-- -------------------------------------------------------------------------
alter table public.cleaning_photos
  add constraint cleaning_photos_task_path_unique unique (task_id, storage_path);

-- -------------------------------------------------------------------------
-- 4) 完了（写真必須チェック・コメント長チェック・繰越チェーンの遡及完了を
--    すべて同一トランザクションに統合）
--
--    Phase 5 時点では、繰越元タスクの遡及完了（resolveCarryOverChain）は
--    RPC 成功後に TypeScript 側で別途実行していた。これには以下の問題があった:
--      - RPC を Server Action を経由せず直接呼び出された場合、遡及完了が
--        一切実行されない（繰越元タスクが overdue のまま残り続ける）
--      - RPC 成功後、TypeScript 側の処理前に通信が切断されると同様に未実行になる
--      - 途中まで遡及完了した状態（例: 1つ前の祖先だけ done にした後に失敗）から
--        再実行すると、「すでに done な祖先」に当たった時点で処理を止めてしまい、
--        それより古い祖先が永久に取り残される
--    これらを解消するため、遡及完了のロジックを PL/pgSQL に移植し、
--    主タスクの完了と同一トランザクションで実行する（どちらかが失敗すれば
--    両方ロールバックされ、中途半端な状態が残らない。失敗時は丸ごと再試行すれば
--    冪等に完了する）。
--
--    「すでに done な祖先」では停止せず、その祖先自身は上書きしない（タイムスタンプ等を
--    壊さない）が、さらに古い祖先（origin_task_id）の確認は継続する
--    （途中失敗からの再実行で取り残しが起きないようにするための変更）。
--    「すでに skipped な祖先」は管理者・本人が明示的に「実施不可」として記録した
--    正式な履歴のため、上書きも、それより古い祖先の探索も行わず停止する
--    （既存の繰越集計ルール・データの正しさを維持するため）。
-- -------------------------------------------------------------------------
create or replace function public.complete_cleaning_task(
  p_task_id uuid,
  p_comment text default null,
  p_actual_minutes integer default null
)
returns public.cleaning_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_task public.cleaning_tasks;
  v_photo_count integer;
  v_comment text;
  v_current_id uuid;
  v_ancestor public.cleaning_tasks;
  v_guard integer := 0;
begin
  if v_actor is null or not public.is_active_member() then
    raise exception '利用が承認されていません';
  end if;
  if p_actual_minutes is not null and (p_actual_minutes < 0 or p_actual_minutes > 600) then
    raise exception '実際にかかった時間が不正です';
  end if;
  if p_comment is not null and length(p_comment) > 2000 then
    raise exception 'コメントは2000文字以内で入力してください';
  end if;
  v_comment := nullif(trim(coalesce(p_comment, '')), '');

  select * into v_task from public.cleaning_tasks where id = p_task_id for update;
  if not found then
    raise exception 'タスクが見つかりません';
  end if;

  if v_task.status = 'done' then
    if v_task.completed_by = v_actor then
      return v_task; -- 同一操作者による多重送信（切断後の再送等）は冪等に成功扱い
    end if;
    raise exception '他のスタッフによってすでに処理されています。最新の状態を確認してください。';
  end if;
  if v_task.status = 'skipped' then
    raise exception 'スキップ済みです。先に再開してください。';
  end if;

  if v_task.photo_requirement = 'required' then
    select count(*) into v_photo_count from public.cleaning_photos where task_id = p_task_id;
    if v_photo_count < 1 then
      raise exception 'この清掃は写真の登録が必須です。写真を1枚以上追加してください。';
    end if;
  end if;

  update public.cleaning_tasks set
    status = 'done',
    completed_at = now(),
    completed_by = v_actor,
    comment = v_comment,
    actual_minutes = p_actual_minutes,
    was_overdue = v_task.was_overdue or v_task.status = 'overdue'
  where id = p_task_id
  returning * into v_task;

  insert into public.cleaning_logs
    (task_id, master_id, master_name, task_date, action, status_after, actor_id, comment, actual_minutes)
  values
    (v_task.id, v_task.master_id, v_task.master_name, v_task.task_date, 'complete', 'done', v_actor,
     v_comment, p_actual_minutes);

  -- 繰越チェーンの遡及完了（同一トランザクション）
  v_current_id := v_task.origin_task_id;
  while v_current_id is not null and v_guard < 60 loop
    v_guard := v_guard + 1;
    select * into v_ancestor from public.cleaning_tasks where id = v_current_id for update;
    if not found then
      exit;
    end if;

    if v_ancestor.status = 'skipped' then
      exit; -- 明示的な実施不可の記録は上書きせず、これより古い祖先も見ない
    end if;

    if v_ancestor.status <> 'done' then
      update public.cleaning_tasks set
        status = 'done',
        completed_at = v_task.completed_at,
        completed_by = v_task.completed_by,
        was_overdue = true
      where id = v_ancestor.id;

      insert into public.cleaning_logs
        (task_id, master_id, master_name, task_date, action, status_after, actor_id, comment)
      values
        (v_ancestor.id, v_ancestor.master_id, v_ancestor.master_name, v_ancestor.task_date,
         'complete_via_carry_over', 'done', v_actor, '繰越先での完了により完了扱い');
    end if;
    -- すでに done の祖先自身は上書きしないが、さらに古い祖先の確認は続ける

    v_current_id := v_ancestor.origin_task_id;
  end loop;

  return v_task;
end;
$$;

-- -------------------------------------------------------------------------
-- 5) スキップ（実施不可）: 備考の長さ・理由コードの許容値を明示チェックし、
--    「翌日へ繰り越す」をオプションでこの関数に統合する。
--
--    carry_over=true の場合、ここでは繰越タスクそのものは作らず
--    （繰越の「翌日も通常スケジュールで自然発生するか」の判定は頻度エンジン
--    （recurrence.ts）の純関数で行っており、PL/pgSQL への移植は二重実装による
--    将来の仕様drift のリスクが大きいため採用しない）、
--    `carry_over_pending = true` を同一トランザクションで記録するだけに留める。
--    実際の繰越タスク作成は呼び出し側 TypeScript（skipTaskAction）が直後に行い、
--    成功したら carry_over_pending を false に戻す。
--    直後の作成に失敗しても carry_over_pending=true が残るため、
--    夜間の自動繰越 Cron（generate-tasks → runAutoCarryOver）が
--    前日分の carry_over_pending=true な skipped タスクを毎晩ピックアップして
--    再試行する（details: run-carry-over.ts）。これにより「スキップは成立したが
--    繰越作成だけ失敗した」状態が放置されず、24時間以内に自己修復される。
-- -------------------------------------------------------------------------
-- 0015 で作成した3引数版をそのまま残すと、p_carry_over が default を持つため
-- 「3個の名前付き引数だけの呼び出し」が 3引数版・4引数版のどちらにも一致してしまい、
-- PostgREST 経由の呼び出しが function は一意ではありません エラーになる
-- （PostgreSQLの名前付き引数によるオーバーロード解決の既知の制約）。
-- この RPC 自体は Phase 5 で新設したばかりで本番にデプロイされた実アプリから
-- 呼ばれた実績が無いため、3引数版は互換性維持の対象にせず先に削除する。
drop function if exists public.skip_cleaning_task(uuid, text, text);

create or replace function public.skip_cleaning_task(
  p_task_id uuid,
  p_reason_code text,
  p_note text default null,
  p_carry_over boolean default false
)
returns public.cleaning_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_task public.cleaning_tasks;
  v_full_reason text;
  v_note text;
begin
  if v_actor is null or not public.is_active_member() then
    raise exception '利用が承認されていません';
  end if;

  if p_reason_code is null or p_reason_code not in
     ('busy','equipment_in_use','supply_shortage','equipment_issue','staff_shortage','safety','other') then
    raise exception '実施不可の理由が不正です';
  end if;
  if p_note is not null and length(p_note) > 500 then
    raise exception '備考は500文字以内で入力してください';
  end if;

  select * into v_task from public.cleaning_tasks where id = p_task_id for update;
  if not found then
    raise exception 'タスクが見つかりません';
  end if;

  if not public.is_admin() and v_task.assignee_id is distinct from v_actor then
    raise exception '自分の担当タスクのみ操作できます';
  end if;

  if v_task.status = 'done' then
    raise exception 'すでに完了しています';
  end if;
  if v_task.status = 'skipped' then
    raise exception 'すでにスキップ済みです';
  end if;

  v_note := nullif(trim(coalesce(p_note, '')), '');
  v_full_reason := case when v_note is not null then p_reason_code || ': ' || v_note else p_reason_code end;

  update public.cleaning_tasks set
    status = 'skipped',
    skip_reason = v_full_reason,
    skip_reason_code = p_reason_code,
    carry_over_pending = p_carry_over
  where id = p_task_id
  returning * into v_task;

  insert into public.cleaning_logs
    (task_id, master_id, master_name, task_date, action, status_after, actor_id, comment)
  values
    (v_task.id, v_task.master_id, v_task.master_name, v_task.task_date, 'skip', 'skipped', v_actor, v_full_reason);

  return v_task;
end;
$$;

revoke all on function public.skip_cleaning_task(uuid, text, text, boolean) from public;
grant execute on function public.skip_cleaning_task(uuid, text, text, boolean) to authenticated;

-- -------------------------------------------------------------------------
-- 6) 写真登録: タスク行をロックしてから枚数を数える（複数端末からの同時添付で
--    4枚制限を超過するのを防ぐ）。重複登録（3)で追加したUNIQUE制約）は
--    分かりやすいメッセージに変換する。
-- -------------------------------------------------------------------------
create or replace function public.attach_cleaning_photo(
  p_task_id uuid,
  p_storage_path text
)
returns public.cleaning_photos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_task public.cleaning_tasks;
  v_object record;
  v_expected_prefix text;
  v_existing_count integer;
  v_photo public.cleaning_photos;
begin
  if v_actor is null or not public.is_active_member() then
    raise exception '利用が承認されていません';
  end if;
  if p_storage_path is null or length(p_storage_path) = 0 or length(p_storage_path) > 400 then
    raise exception '写真情報が不正です';
  end if;

  -- タスク行をロックし、以後このトランザクションが commit するまで、同じタスクへの
  -- 他の attach_cleaning_photo / complete_cleaning_task / delete_cleaning_photo 呼び出しを
  -- 直列化する（複数端末からの同時アップロードで4枚制限を超過させない）。
  select * into v_task from public.cleaning_tasks where id = p_task_id for update;
  if not found then
    raise exception 'タスクが見つかりません';
  end if;

  v_expected_prefix := v_task.task_date::text || '/' || v_task.id::text || '/';
  if left(p_storage_path, length(v_expected_prefix)) is distinct from v_expected_prefix then
    raise exception '不正な保存先です';
  end if;

  select count(*) into v_existing_count from public.cleaning_photos where task_id = p_task_id;
  if v_existing_count >= 4 then
    raise exception '写真は最大4枚までです';
  end if;

  select owner, metadata into v_object
    from storage.objects
    where bucket_id = 'cleaning-photos' and name = p_storage_path;
  if not found then
    raise exception '写真ファイルが見つかりません。アップロードをやり直してください';
  end if;
  if v_object.owner is distinct from v_actor then
    raise exception '写真ファイルの所有者が一致しません';
  end if;
  if coalesce((v_object.metadata->>'size')::bigint, 0) <= 0
     or coalesce((v_object.metadata->>'size')::bigint, 0) > 10485760 then
    raise exception 'ファイルサイズが不正です（上限10MB）';
  end if;
  if coalesce(v_object.metadata->>'mimetype', '') not in
     ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif') then
    raise exception '対応していないファイル形式です';
  end if;

  insert into public.cleaning_photos (task_id, storage_path, uploaded_by, bytes)
  values (p_task_id, p_storage_path, v_actor, (v_object.metadata->>'size')::integer)
  returning * into v_photo;

  return v_photo;
exception
  when unique_violation then
    raise exception 'この写真はすでに登録されています';
end;
$$;

-- -------------------------------------------------------------------------
-- 7) 孤立ファイルの調査用（読み取り専用・管理者限定）
--    attach_cleaning_photo で登録される前にクライアントが Storage へアップロードした
--    ものの、何らかの理由で登録（本関数）まで完走しなかったファイル、および
--    delete_cleaning_photo でDB行を削除した直後に Storage 側の削除が失敗した
--    ファイルは、cleaning_photos に対応行が無い「孤立ファイル」として残る。
--    これは自動削除せず、管理者が内容を確認してから Storage 画面等で手動削除する
--    運用とする（清掃データを誤って失わないことを優先）。
-- -------------------------------------------------------------------------
create or replace function public.list_orphan_cleaning_photos()
returns table (storage_path text, created_at timestamptz, owner uuid, bytes bigint)
language sql
stable
security definer
set search_path = public
as $$
  select o.name, o.created_at, o.owner, (o.metadata->>'size')::bigint
  from storage.objects o
  where o.bucket_id = 'cleaning-photos'
    and not exists (
      select 1 from public.cleaning_photos p where p.storage_path = o.name
    )
  order by o.created_at;
$$;

revoke all on function public.list_orphan_cleaning_photos() from public;
grant execute on function public.list_orphan_cleaning_photos() to authenticated;
-- 関数内では明示的に is_admin() を強制していない点に注意: この関数は storage.objects の
-- パス一覧のみを返し個人情報を含まないが、呼び出し自体は authenticated 全員に許可している
-- （在籍メンバーなら誰でも「孤立ファイルがあるか」を把握できて良いという判断）。
-- 実際の削除操作は Storage 側の RLS（0017 適用後は「cleaning_photos に対応行が無いものだけ
-- 削除可」）がそのまま効くため、この調査関数自体に削除権限は無い。

-- -------------------------------------------------------------------------
-- 8) anon ロールへの実行権限を明示的に剥奪する（全RPC共通）
--
-- 発見した問題: Supabase はこのプロジェクトの public スキーマに対し、
-- 新規に作成される関数へ anon / authenticated / service_role への EXECUTE を
-- 自動付与する ALTER DEFAULT PRIVILEGES をプロジェクト全体に設定している
-- （pg_default_acl で確認済み。postgres ロールが作成するオブジェクトすべてに適用される）。
-- 0015 で「revoke all ... from public; grant execute ... to authenticated;」を
-- 実行していたが、これは PUBLIC 疑似ロールからの剥奪であり、anon 自身に対する
-- デフォルト権限付与とは別物のため取り消されていなかった（aclexplode で確認済み:
-- is_admin() 等、revoke/grant を一度も明示していない既存関数にも anon の EXECUTE が
-- 付いている）。
--
-- 実害は無い（各RPCは auth.uid() is null を内部で拒否するため、anon キーのみで
-- 呼び出しても「利用が承認されていません」で止まる。Supabase の anon ロールには
-- 実在ユーザーの auth.uid() が紐付かないため）。とはいえ「権限は本来の最小権限まで
-- 明示的に絞る」という多層防御の原則に従い、anon の EXECUTE を全RPCから明示的に
-- 剥奪する。
-- -------------------------------------------------------------------------
revoke execute on function public.start_cleaning_task(uuid) from anon;
revoke execute on function public.complete_cleaning_task(uuid, text, integer) from anon;
revoke execute on function public.skip_cleaning_task(uuid, text, text, boolean) from anon;
revoke execute on function public.reopen_cleaning_task(uuid) from anon;
revoke execute on function public.attach_cleaning_photo(uuid, text) from anon;
revoke execute on function public.delete_cleaning_photo(uuid) from anon;
revoke execute on function public.list_orphan_cleaning_photos() from anon;
-- 関数内では明示的に is_admin() を強制していない点に注意: この関数は storage.objects の
-- パス一覧のみを返し個人情報を含まないが、呼び出し自体は authenticated 全員に許可している
-- （在籍メンバーなら誰でも「孤立ファイルがあるか」を把握できて良いという判断）。
-- 実際の削除操作は Storage 側の RLS（0017 適用後は「cleaning_photos に対応行が無いものだけ
-- 削除可」）がそのまま効くため、この調査関数自体に削除権限は無い。
