-- =========================================================================
-- 0016_phase6_hardening_additive.sql のロールバック（機械的な逆操作）
--
-- 【重要】0016 の大半は「どちらの版のアプリが動いていても安全・有益」な追加的修正であり、
-- 通常の障害対応（新アプリに問題があり旧アプリへ戻す）で元に戻す必要は無い。
-- 特に 1) の guard_users_write() 拡張は、本番で現在進行形で存在する実在の脆弱性
-- （一般スタッフが自分の job_title を自己変更し清掃リーダー権限を得られる等）を
-- 塞ぐものであり、アプリのロールバックとは無関係に常に有効にしておくべきである。
-- このファイルは「0016のRPC本体の変更（繰越チェーンのRPC内統合など）自体に
-- 問題が見つかり、Phase 5 時点の実装に戻したい」という狭いシナリオ専用に用意する。
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1)【原則実行しない】users の自己編集ガードを 0001 時点に戻す。
--   実行すると job_title / position / visible_category_ids / staff_code / has_login の
--   自己変更が再び可能になり、一般スタッフが job_title='cleaning_leader' 等へ
--   自己昇格できる脆弱性が復活する。emergency_app_rollback.sql では絶対に含めない。
-- -------------------------------------------------------------------------
-- create or replace function public.guard_users_write()
-- returns trigger
-- language plpgsql
-- security definer
-- set search_path = public
-- as $$
-- begin
--   if tg_op = 'UPDATE' and old.id = auth.uid() and not public.is_admin() then
--     if new.role is distinct from old.role or new.active is distinct from old.active then
--       raise exception '自分の権限・在籍状態は変更できません';
--     end if;
--   end if;
--   if tg_op = 'UPDATE'
--      and old.role = 'admin' and old.active
--      and (new.role <> 'admin' or not new.active)
--      and (select count(*) from public.users where role = 'admin' and active) <= 1 then
--     raise exception '最後の管理者は降格・無効化できません';
--   end if;
--   return new;
-- end;
-- $$;

-- -------------------------------------------------------------------------
-- 2) RPC本体を 0015 時点に戻す（繰越チェーンのRPC内統合・コメント長チェック・
--    for update ロック・理由コード検証等を取り消す）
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

  select * into v_task from public.cleaning_tasks where id = p_task_id for update;
  if not found then
    raise exception 'タスクが見つかりません';
  end if;

  if v_task.status = 'done' then
    if v_task.completed_by = v_actor then
      return v_task;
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

drop function if exists public.skip_cleaning_task(uuid, text, text, boolean);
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
end;
$$;

-- -------------------------------------------------------------------------
-- 3)【任意・通常は維持を推奨】新設した列・制約・関数を削除する場合のみ
-- -------------------------------------------------------------------------
-- drop function if exists public.list_orphan_cleaning_photos();
-- alter table public.cleaning_photos drop constraint if exists cleaning_photos_task_path_unique;
-- alter table public.cleaning_tasks drop column if exists carry_over_pending;

-- -------------------------------------------------------------------------
-- 4) anon への EXECUTE 権限は復元しない（0016 §8 は純粋な多層防御のハードニングであり、
--    どのシナリオでも復元する理由が無い）。
-- -------------------------------------------------------------------------
