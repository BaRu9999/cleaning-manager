# セキュリティ確認チェックリスト

## 認証・認可

- [x] 未ログインは `middleware.ts` で `/login` へリダイレクト（`api/cron/*` は matcher で除外し `CRON_SECRET` で保護）
- [x] 承認前（`active=false`）ユーザーは `(app)/layout.tsx` で `/pending` へ
- [x] 全 `admin/*` ページ Server Component が `requireAdmin()`
- [x] スタッフ向けページは `requireMember()`
- [x] 全 Server Action が先頭で `assertAdmin()` / `assertMember()`（`src/lib/data/*-actions.ts`）
- [x] RLS はデータ保護の最終防衛線。UI・サーバーガードは早期拒否と体験のため（多層防御）

## RLS（`supabase/migrations/0001_init.sql`）

- [x] 全テーブルで `enable row level security`
- [x] 判定は SECURITY DEFINER 関数 `is_admin()` / `is_active_member()`（再帰ポリシー回避）
- [x] マスタ系の書き込みは管理者のみ、参照は在籍メンバー
- [x] `notification_settings` / `cleaning_notification_settings` は参照も管理者のみ
  （Webhook URL を含むため）。清掃のSlack設定は `cleaning_notification_settings`（清掃専用、
  他システムと非共有）、LINE設定（`line_*`）のみ引き続き `notification_settings`
- [x] `cleaning_logs` は追記のみ（`actor_id = auth.uid()` を強制、UPDATE ポリシーなし）
- [x] 権限昇格防止トリガー `guard_users_write`（自分のロール/在籍の変更禁止、最後の管理者の降格禁止）
- [x] `users.has_login=false`（シフトCSV連携のみで自動登録されたスタッフ）は `auth.users` に
  対応行が無く、`auth.uid()` が一致することは原理上あり得ない＝ログイン・なりすまし不可。
  `is_admin()` / `is_active_member()` は変更不要（`auth.uid()` 一致判定のまま）
- [x] Storage バケット `cleaning-photos` は非公開。閲覧はサーバー発行の署名付きURL（1時間）
- [x] `daily_staffing`（参照=在籍メンバー/書込=管理者）、`shift_name_aliases` /
  `shift_import_logs`（いずれも管理者のみ全操作）も同じ `is_admin()` / `is_active_member()` パターン

## 秘密情報

- [x] 秘密情報はソース非埋め込み。すべて環境変数（`src/lib/env.ts`、使用時検証）
- [x] `SUPABASE_SERVICE_ROLE_KEY` は `NEXT_PUBLIC_` を付けず、`src/lib/supabase/admin.ts` 経由のみ
- [x] service_role を使うのは Cron 4経路 + `scripts/*` のみ。クライアントに渡さない
- [x] `.env*.local` は `.gitignore` 済み
- [x] Cron API は `Authorization: Bearer ${CRON_SECRET}`。未設定・不一致は 401（認証なしで実行不可）

## 入力検証

- [x] Server Action の入力は Zod で検証（`src/lib/validation/`、各 action 内）
- [x] 写真必須の清掃はサーバー側で写真枚数を確認し、0枚なら完了を拒否
- [x] 状態遷移は `canTransition()` と各 action のガードで二重チェック
- [x] Slack Webhook URL は `https://hooks.slack.com/` 前方一致を検証

## LINE 連携機能の廃止（Phase 5）／清掃タスク操作のRPC化

- [x] **LINE公式アカウント連携・LIFF機能は完全廃止済み**（API・画面・lib・Cronを削除）。
  旧 `/liff/*` `/api/liff/*` `/api/line/*` は `middleware` matcher の既存除外設定により
  Next.js の素の404を返す（認証・スタッフ情報は一切漏れない）
- [x] `staff_line_accounts` は管理者のみ参照可・書き込みは完全拒否（`0014_line_feature_lockdown.sql`）。
  過去の連携履歴は保持（物理削除はしていない）
- [x] `users.staff_code` は UPDATE 権限を剥奪（新規発行・再発行を不可に。SELECT は維持）
- [x] `cleaning_tasks` の直接 UPDATE・`cleaning_photos` の直接 INSERT/DELETE は管理者のみに制限
  （`0015_task_rpc_hardening.sql`）。一般メンバーの開始・完了・スキップ・再開・写真登録・削除は
  すべて SECURITY DEFINER RPC（`start_cleaning_task` 等）経由のみ。実行者・時刻は
  `auth.uid()` / `now()` から決定し、クライアント指定を受け付けない（実行者偽装・任意更新を防止）
- [x] 対象行を `select ... for update` でロックしてから判定するため、同一タスクへの複数操作
  （完了と写真削除の競合等）はDB側で直列化される
- [x] `attach_cleaning_photo` RPC が `storage.objects` を直接参照し、実ファイルの存在・
  アップロード者本人・パスの整合性・サイズ/形式を再検証（クライアント指定の bytes は信用しない）

## Phase 6: 最終セキュリティレビュー・安全な本番切り替え準備

本番公開直前の最終レビュー。新機能・UI変更は行わず、RPC/RLS/Storageの権限設計の穴を塞いだ。
詳細は `supabase/migrations/0016_phase6_hardening_additive.sql` /
`0017_direct_write_lockdown.sql`、ロールバック手順は `docs/ROLLOUT.md`。

- [x] **`users` テーブルのデフォルト権限による列REVOKEの無効化を修正**: Supabaseプロジェクト全体の
  `ALTER DEFAULT PRIVILEGES` により `authenticated`/`anon` は新規オブジェクトへテーブル単位の
  全権限を既定で持つため、`0014` の `revoke update (staff_code) ... from authenticated, anon`
  は実際には何も防いでいなかった（列単位REVOKEとテーブル単位GRANTは独立に判定され、どちらか
  一方が許可すれば通る）。本物の防御は `guard_users_write()` トリガー（OLD/NEW列比較）のみ。
  これを拡張し、本人が自分の行を更新する際は `job_title` / `position` /
  `visible_category_ids` / `staff_code` / `has_login` の変更も拒否する（管理者が他スタッフの
  行を更新する既存Server Actionには影響しない：トリガーは `old.id = auth.uid()` の場合のみ適用）。
- [x] **一般スタッフによる `job_title` 自己昇格（権限昇格）を修正**: `cleaning_tasks_insert` RLS
  ポリシーは `is_admin() or is_cleaning_leader()` で許可し、`is_cleaning_leader()` は
  `users.job_title = 'cleaning_leader'` を見るだけで管理者権限を要求しない。従来はこの列に
  実効的な保護が無かったため、一般スタッフが自分の `job_title` を直接 `UPDATE` で
  `'cleaning_leader'` に書き換えることで「清掃リーダー専用の手動タスク作成」権限を自己付与
  できた。上記の `guard_users_write()` 拡張で解消。
- [x] **RPCの直接呼び出し（Server Action迂回）への防御を強化**: `start_cleaning_task` /
  `complete_cleaning_task` / `skip_cleaning_task` / `reopen_cleaning_task` /
  `attach_cleaning_photo` / `delete_cleaning_photo` は全てSECURITY DEFINERで内部に
  認可・入力検証を持つため直接呼び出しも安全という前提だったが、`anon` ロールへの
  EXECUTE権限がデフォルト権限付与により残っていた（`revoke all on function ... from public`
  では `anon` 個別のACLエントリは消えない。PUBLICとanonは別の被付与者）。6関数すべてに
  `revoke execute ... from anon` を追加し、権限チェック層そのもので拒否されるようにした
  （従来も内部の `auth.uid() is null` チェックで実害は無かったが、より正しい多層防御に修正）。
  `skip_cleaning_task` にはコメント文字数・スキップ理由コードのホワイトリスト・メモ文字数の
  サーバー側検証を追加（DBのCHECK制約による保護は既存だが、エラーメッセージの質を改善）。
- [x] **`cleaning_logs` への直接INSERTによるログ偽造を修正**: 旧ポリシーは
  `actor_id = auth.uid()` であれば誰でも任意の `action` のログ行を挿入できた（本人になりすまし
  ではないが、「やっていない清掃を完了したように見せる」偽のログを本人が自作できた）。
  `cleaning_logs_insert` を `(is_admin() or is_cleaning_leader()) and actor_id = auth.uid()
  and action = 'generate'` に制限（唯一残る正当な直接INSERTは手動タスク作成時の `generate`
  ログのみ）。開始・完了・スキップ・再開・繰越等のログはRPC内部（SECURITY DEFINER、RLSを
  バイパス）でのみ作成される。共同清掃・代行清掃（他人のタスクを完了させる操作）はRPCの
  権限チェックで維持。
- [x] **Storageの直接操作によるRPC迂回を修正**: 旧 `cleaning_photos_modify`（UPDATE）ポリシーは
  アップロード者本人による直接の差し替えを許可し、`cleaning_photos_remove`（DELETE）ポリシーは
  本人なら無条件で直接削除を許可していた。どちらも `delete_cleaning_photo` RPCの
  「枚数確認・完了条件との整合性チェック」を迂回できた。UPDATEポリシーは完全に廃止（正規の
  アップロード経路は新規ファイルの直接 `upload()` のみで、既存ファイルの直接更新を必要とする
  正当なフローが存在しないため）。DELETEポリシーは「`cleaning_photos` に現在登録されている
  ファイルではない（＝孤立ファイル、またはRPCが既にDB側を削除済みのファイル）」場合のみ直接
  削除を許可する条件へ変更。これにより「RPC経由の正規クリーンアップ・孤立ファイル掃除」と
  「現役写真のRPC迂回削除」を正しく区別する。
- [x] **`attach_cleaning_photo` の競合状態（最大4枚制限）を修正**: 枚数確認の前に対象タスク行を
  `select ... for update` でロックし、複数端末からの同時アップロードでも最終枚数が4枚を
  超えないことを確認済み（実際の2セッション同時実行テストで検証）。
- [x] **繰越チェーンの完全なトランザクション整合性**（詳細 `docs/DESIGN.md` §9-E）。
- [x] **孤立Storageファイルの検出用関数** `list_orphan_cleaning_photos()`（読み取り専用、管理者可視化用）を追加。

## 既知の割り切り（単一店舗・信頼済みスタッフ 10〜30名 前提）

- `users.id → auth.users.id` の外部キーは `0007_shift_only_staff.sql` で削除済み
  （シフト連携のみのスタッフを `auth.users` 無しで登録するため）。実アカウント側の
  「認証ユーザー削除で連動削除」という挙動は `trg_auth_user_deleted` トリガーで代替している。
- **このSupabaseプロジェクトは棚卸し管理システム等、他アプリと共有される場合がある**。
  `notification_settings` は旧来そのまま共有されており、新しい共有列を追加する際は
  「他システムが同じ行・同じ列を読み書きしていないか」を必ず確認すること
  （過去に `slack_webhook_url` の競合で `0008_cleaning_notification_settings.sql` の分離が
  必要になった。詳細は docs/DESIGN.md §9-D）。

- `cleaning_tasks` の直接UPDATE・`cleaning_photos` の直接INSERT/DELETEは管理者のみ
  （`0015`/Phase 6 `0017`）。在籍メンバーの開始・完了・スキップ・再開・写真登録・削除は
  すべてSECURITY DEFINER RPC経由（共同清掃・代行清掃＝他人のタスクの操作は、RPC内部の
  権限チェックで引き続き可能）。実際に書き込まれる値はRPC内部のロジックが決定し、
  クライアント指定を信用しない。
- `auth.users` トリガーが使えない環境では最初の管理者を `npm run set-admin` で作成する。
