-- =========================================================================
-- 0014_line_feature_lockdown.sql のロールバック（機械的な逆操作）
--
-- 【重要・強く非推奨】このファイルは「0014で行った変更を文字どおり元に戻す」
-- 機械的なロールバックとして用意しているが、実際には適用しないことを強く推奨する。
--
-- 理由: 0014 は「LINE公式アカウント連携・LIFF機能の完全廃止」に伴うアクセス制限であり、
-- どの版のアプリ（旧アプリ・新アプリのどちらでも）を動かすかに関係なく、LINE機能自体が
-- 本番から撤去される計画である以上、staff_line_accounts への書き込みを再度開けておく
-- 理由が無い。アプリのロールバック（新アプリに問題があり旧アプリへ戻す）と、
-- 廃止済みの脆弱な機能を復活させることは別の話であり、混同しないこと。
--
-- 本番で実際に障害対応が必要なのは 0015/0017（RLSの締め直し）であり、0014のロールバックは
-- 通常の障害対応シナリオには含めるべきではない（emergency_app_rollback.sql を参照）。
-- =========================================================================

-- staff_line_accounts の参照範囲を 0014 以前（is_active_member）に戻す
drop policy if exists staff_line_accounts_select on public.staff_line_accounts;
create policy staff_line_accounts_select on public.staff_line_accounts
  for select using (public.is_active_member());

-- 【非推奨・原則実行しない】書き込みポリシーの復元。
-- 0004 時点の staff_line_accounts_write（本人のみ書込・line_user_id重複不可は別途UNIQUE制約で保証）
-- を文字どおり復元する場合は以下。LIFF自己登録機能自体が既に削除されているため、
-- このポリシーを戻しても実際に書き込めるのは Direct API を直接叩く経路のみであり、
-- 廃止した「なりすまし対策込みの登録フロー」なしに書き込み口だけが復活する点に注意。
-- create policy staff_line_accounts_write on public.staff_line_accounts
--   for all using (staff_id = auth.uid()) with check (staff_id = auth.uid());

-- users.staff_code の UPDATE 権限を復元（列レベル GRANT。実際にはテーブルレベルの
-- 既定権限により従来から実質無効だったため、復元してもしなくても挙動は変わらない。
-- Phase 6 で追加した guard_users_write() の自己編集ガード（0016）が本当の防御線であり、
-- そちらは emergency_app_rollback でも維持することを推奨）。
grant update (staff_code) on public.users to authenticated, anon;
