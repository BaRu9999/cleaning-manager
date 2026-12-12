-- =========================================================================
-- 0015_task_rpc_hardening.sql のロールバック（機械的な逆操作）
--
-- 実際に「旧アプリへ切り戻す」場合に本当に必要なのは下記 1) のみ
-- （emergency_app_rollback.sql に抜粋済み）。2) のRPC関数自体の削除は
-- 旧アプリの動作に一切影響しない（旧アプリはこれらのRPCを呼ばない）ため、
-- 通常の障害対応では実行不要（残しておいても無害）。将来 新アプリへ
-- 再度切り替える際に再作成の手間を省くため、消さずに残すことを推奨する。
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1) RLS を 0001 時点の定義に戻す（旧アプリの直接テーブル書き込みを再度許可する）
-- -------------------------------------------------------------------------
drop policy if exists cleaning_tasks_update on public.cleaning_tasks;
create policy cleaning_tasks_update on public.cleaning_tasks
  for update using (public.is_active_member()) with check (public.is_active_member());

drop policy if exists cleaning_photos_insert on public.cleaning_photos;
create policy cleaning_photos_insert on public.cleaning_photos
  for insert with check (public.is_active_member() and uploaded_by = auth.uid());

drop policy if exists cleaning_photos_delete on public.cleaning_photos;
create policy cleaning_photos_delete on public.cleaning_photos
  for delete using (public.is_admin() or uploaded_by = auth.uid());

-- -------------------------------------------------------------------------
-- 2)【通常は不要・任意】RPC関数自体を削除する場合のみ以下を実行する。
--   0016 で本体を上書きしている関数（complete/skip/attach）を含むため、
--   0016 を適用済みなら先に 0016_rollback.sql を実行してから本セクションを実行すること。
-- -------------------------------------------------------------------------
-- drop function if exists public.start_cleaning_task(uuid);
-- drop function if exists public.complete_cleaning_task(uuid, text, integer);
-- drop function if exists public.skip_cleaning_task(uuid, text, text);
-- drop function if exists public.reopen_cleaning_task(uuid);
-- drop function if exists public.attach_cleaning_photo(uuid, text);
-- drop function if exists public.delete_cleaning_photo(uuid);
