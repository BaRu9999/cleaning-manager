-- =========================================================================
-- 0017_direct_write_lockdown.sql のロールバック（機械的な逆操作）
-- 旧アプリへ切り戻す場合に実際に必要な変更（emergency_app_rollback.sql に抜粋済み）。
-- =========================================================================

drop policy if exists cleaning_logs_insert on public.cleaning_logs;
create policy cleaning_logs_insert on public.cleaning_logs
  for insert with check (public.is_active_member() and actor_id = auth.uid());

drop policy if exists cleaning_photos_modify on storage.objects;
create policy cleaning_photos_modify on storage.objects
  for update to authenticated
  using (bucket_id = 'cleaning-photos' and owner = auth.uid())
  with check (bucket_id = 'cleaning-photos' and owner = auth.uid());

drop policy if exists cleaning_photos_remove on storage.objects;
create policy cleaning_photos_remove on storage.objects
  for delete to authenticated
  using (bucket_id = 'cleaning-photos' and (public.is_admin() or owner = auth.uid()));
