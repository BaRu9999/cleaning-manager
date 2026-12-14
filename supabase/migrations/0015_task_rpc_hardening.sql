-- =========================================================================
-- 清掃タスク操作の RPC 化によるセキュリティ強化（Phase 5 §8/§9/§10）
--
-- 背景: cleaning_tasks_update が `is_active_member()` のみで許可されていたため、
--       在籍メンバーであれば Server Action を経由せず Supabase クライアントから
--       直接 `update cleaning_tasks set ...` を叩くことで、以下が可能だった
--       （Server Action 側のチェックは一切素通りする）。
--         - 管理者専用の再開（done/skipped → pending）を一般スタッフが実行
--         - completed_by / started_by に任意のユーザーIDを指定（実行者の偽装）
--         - completed_at 等のタイムスタンプを任意の値に書き換え
--         - 楽観的ロック（status IN (...) の条件）を無視した上書き
--       cleaning_photos についても、insert は正当なタスク・実ファイルの検証なしに
--       任意の task_id / storage_path を登録でき、delete は「写真必須で完了済み」の
--       タスクから最後の1枚を取り除けてしまう（完了条件の事後破壊）。
--
-- 方針: 開始・完了・スキップ・再開・写真登録・写真削除を SECURITY DEFINER の
--       RPC に集約し、各操作に必要な認可・状態検証・実行者/時刻の確定を
--       DB 側で行う（クライアントからの actor_id・timestamp 指定は一切受け取らない。
--       auth.uid() / now() のみを信頼する）。
--       「担当者以外のスタッフが代行で清掃する」運用を妨げないよう、
--       完了・開始には担当者限定の制約を入れない（既存どおり在籍メンバーなら誰でも可）。
--       スキップのみ既存どおり「管理者 or 担当者本人」の制約を維持する
--       （Phase 5 で新規に追加するものではなく、既存の skipTaskAction の挙動を
--       RPC に移すだけ）。
--
--       同じタスク行に対する start/complete/skip/reopen の競合、および
--       「写真必須タスクの完了」と「その写真の削除」の競合は、
--       `select ... for update` によるタスク行ロックで直列化する
--       （片方のトランザクションが commit するまで、もう片方はブロックされ、
--       ブロック解除後は commit 後の最新状態を見て判定するため、どちらの順序でも
--       整合性が壊れない）。
--
--       写真の添付は、クライアントが Storage へ直接アップロードした後に
--       このRPCで「実在するファイルか・本人のアップロードか・想定パスの配下か・
--       サイズ/形式が規定内か」を storage.objects を直接参照して検証する
--       （postgres ロールは rolbypassrls のため、SECURITY DEFINER 関数内から
--       storage.objects の RLS に関わらず参照できる。ローカルDBで確認済み）。
--
-- 適用: Supabase SQL Editor または `supabase db push`（0001〜0014 の後）。
-- 既存 migration・既存データは変更しない。既存の清掃集計ルール
-- （cleaning_tasks の列をそのまま読む stats.ts 等）には影響しない
-- （このRPC群は最終的に同じ列を同じ値で更新するだけで、集計ロジック自体は未変更）。
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1) 清掃開始
-- -------------------------------------------------------------------------
create or replace function public.start_cleaning_task(p_task_id uuid)
returns public.cleaning_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_task public.cleaning_tasks;
begin
  if v_actor is null or not public.is_active_member() then
    raise exception '利用が承認されていません';
  end if;

  select * into v_task from public.cleaning_tasks where id = p_task_id for update;
  if not found then
    raise exception 'タスクが見つかりません';
  end if;

  if v_task.status = 'done' then
    raise exception 'すでに完了しています';
  end if;
  if v_task.status = 'skipped' then
    raise exception 'スキップ済みです';
  end if;
  if v_task.status = 'in_progress' then
    return v_task; -- 冪等（二重クリック等）
  end if;

  update public.cleaning_tasks set
    status = 'in_progress',
    started_at = now(),
    started_by = v_actor
  where id = p_task_id
  returning * into v_task;

  insert into public.cleaning_logs
    (task_id, master_id, master_name, task_date, action, status_after, actor_id)
  values
    (v_task.id, v_task.master_id, v_task.master_name, v_task.task_date, 'start', 'in_progress', v_actor);

  return v_task;
end;
$$;

revoke all on function public.start_cleaning_task(uuid) from public;
grant execute on function public.start_cleaning_task(uuid) to authenticated;

-- -------------------------------------------------------------------------
-- 2) 完了（写真必須チェック・繰越チェーンの遡及完了は呼び出し側 TS で実施）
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
begin
  if v_actor is null or not public.is_active_member() then
    raise exception '利用が承認されていません';
  end if;
  if p_actual_minutes is not null and (p_actual_minutes < 0 or p_actual_minutes > 600) then
    raise exception '実際にかかった時間が不正です';
  end if;
  v_comment := nullif(trim(coalesce(p_comment, '')), '');

  -- タスク行をロックし、以後このトランザクションが commit するまで
  -- delete_cleaning_photo 側の「同じタスク行の for update」をブロックする
  -- （写真必須タスクの完了と、その唯一の写真の削除が競合しても結果が壊れない）。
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

  return v_task;
end;
$$;

revoke all on function public.complete_cleaning_task(uuid, text, integer) from public;
grant execute on function public.complete_cleaning_task(uuid, text, integer) to authenticated;

-- -------------------------------------------------------------------------
-- 3) スキップ（実施不可）: 既存どおり「管理者 or 担当者本人」のみ
-- -------------------------------------------------------------------------
create or replace function public.skip_cleaning_task(
  p_task_id uuid,
  p_reason_code text,
  p_note text default null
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
    skip_reason_code = p_reason_code
  where id = p_task_id
  returning * into v_task;

  insert into public.cleaning_logs
    (task_id, master_id, master_name, task_date, action, status_after, actor_id, comment)
  values
    (v_task.id, v_task.master_id, v_task.master_name, v_task.task_date, 'skip', 'skipped', v_actor, v_full_reason);

  return v_task;
end;
$$;

revoke all on function public.skip_cleaning_task(uuid, text, text) from public;
grant execute on function public.skip_cleaning_task(uuid, text, text) to authenticated;

-- -------------------------------------------------------------------------
-- 4) 差戻し / 再開（管理者専用）: done/skipped → pending
-- -------------------------------------------------------------------------
create or replace function public.reopen_cleaning_task(p_task_id uuid)
returns public.cleaning_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_task public.cleaning_tasks;
  v_was_done boolean;
begin
  if v_actor is null or not public.is_admin() then
    raise exception '管理者権限が必要です';
  end if;

  select * into v_task from public.cleaning_tasks where id = p_task_id for update;
  if not found then
    raise exception 'タスクが見つかりません';
  end if;

  if v_task.status = 'pending' then
    return v_task; -- 冪等
  end if;
  if v_task.status not in ('done', 'skipped') then
    raise exception '他のスタッフによってすでに処理されています。最新の状態を確認してください。';
  end if;

  v_was_done := v_task.status = 'done';

  update public.cleaning_tasks set
    status = 'pending',
    completed_at = null,
    completed_by = null,
    skip_reason = null
  where id = p_task_id
  returning * into v_task;

  insert into public.cleaning_logs
    (task_id, master_id, master_name, task_date, action, status_after, actor_id)
  values
    (v_task.id, v_task.master_id, v_task.master_name, v_task.task_date,
     case when v_was_done then 'uncomplete' else 'reopen' end, 'pending', v_actor);

  return v_task;
end;
$$;

revoke all on function public.reopen_cleaning_task(uuid) from public;
grant execute on function public.reopen_cleaning_task(uuid) to authenticated;

-- -------------------------------------------------------------------------
-- 5) 写真登録: 実在ファイル・本人アップロード・パス整合性・サイズ/形式を検証
--    （Storage バケット自体の file_size_limit/allowed_mime_types でも一次検証済みだが、
--    attach 時にも再検証する多層防御。クライアント指定の bytes は信用せず
--    storage.objects.metadata から取得した実サイズを使う）。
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

  select * into v_task from public.cleaning_tasks where id = p_task_id;
  if not found then
    raise exception 'タスクが見つかりません';
  end if;

  -- CompleteForm.tsx のアップロード経路と同じパス形式（<task_date>/<task_id>/<uuid>.<ext>）
  -- であることを、クライアント入力ではなくタスクの実データから検証する。
  v_expected_prefix := v_task.task_date::text || '/' || v_task.id::text || '/';
  if left(p_storage_path, length(v_expected_prefix)) is distinct from v_expected_prefix then
    raise exception '不正な保存先です';
  end if;

  select count(*) into v_existing_count from public.cleaning_photos where task_id = p_task_id;
  if v_existing_count >= 4 then -- MAX_PHOTOS_PER_TASK（src/config/constants.ts）と同値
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
     or coalesce((v_object.metadata->>'size')::bigint, 0) > 10485760 then -- MAX_PHOTO_BYTES と同値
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
end;
$$;

revoke all on function public.attach_cleaning_photo(uuid, text) from public;
grant execute on function public.attach_cleaning_photo(uuid, text) to authenticated;

-- -------------------------------------------------------------------------
-- 6) 写真削除: 本人 or 管理者のみ。「写真必須 & 完了済み」タスクの最後の1枚は
--    保護する（削除したい場合は管理者が先にタスクを再開してから行う）。
--    DB 行の削除のみ行い、Storage 本体の削除は呼び出し側 TS が本人の
--    クライアントで行う（storage.objects の既存 RLS: 本人 or 管理者のみ削除可、
--    migration 0002 と同じ条件なので一致している）。
-- -------------------------------------------------------------------------
create or replace function public.delete_cleaning_photo(p_photo_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_photo public.cleaning_photos;
  v_task public.cleaning_tasks;
  v_remaining integer;
begin
  if v_actor is null or not public.is_active_member() then
    raise exception '利用が承認されていません';
  end if;

  select * into v_photo from public.cleaning_photos where id = p_photo_id;
  if not found then
    raise exception '写真が見つかりません';
  end if;

  if not public.is_admin() and v_photo.uploaded_by is distinct from v_actor then
    raise exception '自分が登録した写真のみ削除できます';
  end if;

  -- complete_cleaning_task と同じタスク行ロックで直列化する
  select * into v_task from public.cleaning_tasks where id = v_photo.task_id for update;

  if found and v_task.status = 'done' and v_task.photo_requirement = 'required' then
    select count(*) into v_remaining from public.cleaning_photos where task_id = v_task.id;
    if v_remaining <= 1 then
      raise exception '完了済み・写真必須のタスクから最後の写真は削除できません。先にタスクを再開してください。';
    end if;
  end if;

  delete from public.cleaning_photos where id = p_photo_id;
  return v_photo.storage_path;
end;
$$;

revoke all on function public.delete_cleaning_photo(uuid) from public;
grant execute on function public.delete_cleaning_photo(uuid) to authenticated;

-- -------------------------------------------------------------------------
-- RLS: 一般メンバーの直接書き込みを塞ぎ、上記 RPC（SECURITY DEFINER）経由を強制する。
--   cleaning_tasks_insert（管理者 or 清掃リーダー）・cleaning_logs_insert（本人のみ）は
--   create_manual_cleaning_task 相当の直接書き込みが既存のまま必要なため変更しない
--   （どちらも元から actor_id=auth.uid() 等で偽装不可。一般スタッフはそもそも
--   insert 権限を持たないため、Phase 5 §8 が懸念する「一般スタッフによる Direct API
--   バイパス」の対象外）。
-- -------------------------------------------------------------------------
drop policy if exists cleaning_tasks_update on public.cleaning_tasks;
create policy cleaning_tasks_update on public.cleaning_tasks
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists cleaning_photos_insert on public.cleaning_photos;
create policy cleaning_photos_insert on public.cleaning_photos
  for insert with check (public.is_admin());

drop policy if exists cleaning_photos_delete on public.cleaning_photos;
create policy cleaning_photos_delete on public.cleaning_photos
  for delete using (public.is_admin());
