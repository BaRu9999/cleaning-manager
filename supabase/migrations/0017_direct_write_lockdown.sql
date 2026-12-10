-- =========================================================================
-- Phase 6 最終セキュリティレビュー: 直接書き込みの制限（新アプリの稼働確認後に適用）
--
-- この migration に含む変更は、いずれも「旧アプリ（本番の現行コード、直接テーブル
-- 書き込みで清掃操作を行う）が一般スタッフの権限で直接行っている書き込み」を
-- 制限するものであり、旧アプリがまだ本番で稼働中に適用すると一般スタッフの
-- 清掃操作が失敗する可能性がある。
--
-- 適用順序（Phase 6 最終報告 §1 を参照）:
--   1. 0014 + 0016（本ファイルより前の Phase 5/6 migration）を先に適用
--      （追加のみで旧アプリを壊さない）
--   2. 新アプリを本番にデプロイし、正常稼働を確認する
--   3. 確認後、本 migration（0017）を適用する
-- 新アプリは本 migration の適用有無に関わらず正しく動作する
--   （新アプリは SECURITY DEFINER の RPC 経由でのみ清掃操作を行うため、
--   ここでの制限は RPC を経由しない直接書き込みにしか影響しない）。
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1) cleaning_logs: 一般メンバーによる直接 INSERT を塞ぐ
--
-- 背景: 既存の cleaning_logs_insert は「in_active_member() かつ actor_id=auth.uid()」
--   のみを条件にしており、action・status_after・task_id の組み合わせを一切検証しない。
--   そのため一般スタッフが Direct API から、実際には行っていない操作
--   （例: 自分が担当していない/実際には完了していないタスクに action='complete'・
--   status_after='done' のログを直接 INSERT する）という「虚偽の実施記録」を
--   作成できてしまう。cleaning_tasks 自体の状態は変わらないため実害は限定的だが、
--   /history・LogTimeline の記録の正しさを損なう。
--
--   直接 INSERT が必要な唯一の正当な経路は createManualTaskAction
--   （admin または清掃リーダーによる「臨時の清掃を追加」、action='generate' のみ）。
--   それ以外の正当な清掃ログはすべて SECURITY DEFINER の RPC
--   （start/complete/skip/reopen_cleaning_task）が内部で INSERT するため、
--   RLS はそもそも関係しない（postgres ロールは rolbypassrls）。
-- -------------------------------------------------------------------------
drop policy if exists cleaning_logs_insert on public.cleaning_logs;
create policy cleaning_logs_insert on public.cleaning_logs
  for insert with check (
    (public.is_admin() or public.is_cleaning_leader())
    and actor_id = auth.uid()
    and action = 'generate'
  );

-- -------------------------------------------------------------------------
-- 2) Storage 'cleaning-photos': 直接削除・直接更新による RPC 迂回を防ぐ
--
-- 背景: 0002 の cleaning_photos_remove は「管理者 or アップロード者本人」であれば
--   storage.objects を無条件に直接削除できる。delete_cleaning_photo RPC が
--   「写真必須・完了済みタスクの最後の1枚は削除できない」という業務ルールを
--   DB行（cleaning_photos）に対して守っていても、アップロード者本人が
--   Direct Storage API（RPCを一切経由しない）でファイル本体だけを消してしまえば、
--   cleaning_photos の行は残るのに実ファイルが存在しない状態になり、
--   「写真必須タスクの完了条件」を事後に無効化できてしまう。
--   cleaning_photos_modify（更新）も同様に、本人が任意の内容でファイルを
--   直接上書きできてしまい、attach_cleaning_photo の検証（サイズ・形式）を
--   一切経由しない写真の差し替えが可能だった。
--
-- 対策:
--   - 更新ポリシーは廃止する（アプリは upsert:false でアップロードしており、
--     同一パスへの直接更新を必要とする正当な経路が存在しない）。
--   - 削除ポリシーは「cleaning_photos に対応する行が存在しないファイル」
--     （= 未登録のまま残った孤立ファイル、または delete_cleaning_photo RPC が
--     既にDB行を削除した後の実ファイル片付け）のみ許可する。
--     正規の削除フローは「delete_cleaning_photo RPC が業務ルールを検証した上で
--     DB行を削除 → その後に呼び出し側がStorageの実ファイルを削除」の順であり、
--     RPCが先にDB行を消しているため、この時点では対象ファイルに対応する行は
--     既に存在せず、新しい delete ポリシーでも問題なく削除できる。
--     一方、DB行がまだ存在する（＝未削除・現役の）写真を直接 Storage から
--     削除することはできなくなる。
-- -------------------------------------------------------------------------
drop policy if exists cleaning_photos_modify on storage.objects;

drop policy if exists cleaning_photos_remove on storage.objects;
create policy cleaning_photos_remove on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'cleaning-photos'
    and (owner = auth.uid() or public.is_admin())
    and not exists (
      select 1 from public.cleaning_photos p where p.storage_path = storage.objects.name
    )
  );
