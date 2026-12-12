-- =========================================================================
-- 【本番障害対応用・最終手段】新アプリ → 旧アプリへ切り戻す際に実際に必要な変更だけを
-- 抜粋した最小ロールバック。
--
-- 【重要】これはセキュリティを一時的に緩和する非常手段であり、最初に検討すべき対応
-- ではない（前進修正・アプリだけのロールバックを優先する。詳細・適用順序・適用後に
-- 強化済みポリシーへ戻す手順は docs/ROLLOUT.md §5 を参照）。本スクリプトを適用すると
-- 一般スタッフが cleaning_tasks の直接UPDATE・cleaning_photos の直接INSERT/DELETE・
-- cleaning_logs の直接INSERTを再び行えるようになる。適用前に店舗スタッフへ清掃操作の
-- 一時停止を周知し、適用中〜復旧までの操作ログを事後に監査すること。
--
-- 対象シナリオ: 新アプリ（RPC経由で清掃操作）をデプロイしたが重大な問題が見つかり、
-- 旧アプリ（直接テーブル書き込みで清掃操作）へ Vercel 側のデプロイを戻す必要がある場合。
-- 旧アプリの一般スタッフによる清掃操作（開始・完了・スキップ・写真の添付/削除・
-- 実施不可ログの記録）は、0015/0017 で締め直した4つのRLSポリシーに依存しているため、
-- アプリだけ戻しても DB 側がそのままだと一般スタッフの操作が失敗する。
--
-- 【含めない変更】
--   - 0014（LINE機能ロックダウン）は戻さない。LINE自己登録の脆弱性を復活させない
--     ため（LINE機能はアプリのロールバックと無関係に廃止済み）。
--   - 0016 §1（users の自己編集ガード拡張）は戻さない。一般スタッフが自分の
--     job_title を書き換えて清掃リーダー権限を自己昇格できる脆弱性を復活させない
--     ため（これはどちらのアプリが動いていても存在する既存の脆弱性で、アプリの
--     版とは無関係に塞いでおくべきもの）。
--   - 0016 §8（anon の EXECUTE 剥奪）は戻さない。
--   - RPC関数自体・carry_over_pending列・cleaning_photos のUNIQUE制約は削除しない
--     （旧アプリはこれらを一切参照しないため残しても無害。再度新アプリへ切り替える
--     際にそのまま使える）。
--
-- 適用手順:
--   1. 本スクリプトを適用する
--   2. Vercel で旧アプリのデプロイ（直前の Production デプロイ）へ Instant Rollback する
--   3. 「切り戻し後の動作確認項目」（docs の Phase 6 報告を参照）を実施する
-- =========================================================================

begin;

-- 1) cleaning_tasks: 一般メンバーによる直接更新（開始・完了）を再度許可する
drop policy if exists cleaning_tasks_update on public.cleaning_tasks;
create policy cleaning_tasks_update on public.cleaning_tasks
  for update using (public.is_active_member()) with check (public.is_active_member());

-- 2) cleaning_photos: 一般メンバーによる直接の写真登録・削除を再度許可する
drop policy if exists cleaning_photos_insert on public.cleaning_photos;
create policy cleaning_photos_insert on public.cleaning_photos
  for insert with check (public.is_active_member() and uploaded_by = auth.uid());

drop policy if exists cleaning_photos_delete on public.cleaning_photos;
create policy cleaning_photos_delete on public.cleaning_photos
  for delete using (public.is_admin() or uploaded_by = auth.uid());

-- 3) cleaning_logs: 一般メンバーによる直接ログ記録を再度許可する
--    （旧アプリの completeTaskAction/skipTaskAction 等は RPC を使わず直接 INSERT するため）
drop policy if exists cleaning_logs_insert on public.cleaning_logs;
create policy cleaning_logs_insert on public.cleaning_logs
  for insert with check (public.is_active_member() and actor_id = auth.uid());

-- 4) Storage 'cleaning-photos': 一般メンバーによる直接の更新・削除を再度許可する
drop policy if exists cleaning_photos_modify on storage.objects;
create policy cleaning_photos_modify on storage.objects
  for update to authenticated
  using (bucket_id = 'cleaning-photos' and owner = auth.uid())
  with check (bucket_id = 'cleaning-photos' and owner = auth.uid());

drop policy if exists cleaning_photos_remove on storage.objects;
create policy cleaning_photos_remove on storage.objects
  for delete to authenticated
  using (bucket_id = 'cleaning-photos' and (public.is_admin() or owner = auth.uid()));

commit;

-- 清掃データ（cleaning_tasks / cleaning_logs / cleaning_photos の行）は本スクリプトで
-- 一切 UPDATE/DELETE しない。既存データの状態はそのまま保持される。
