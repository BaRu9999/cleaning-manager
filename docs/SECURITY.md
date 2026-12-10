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

## 既知の割り切り（単一店舗・信頼済みスタッフ 10〜30名 前提）

- `users.id → auth.users.id` の外部キーは `0007_shift_only_staff.sql` で削除済み
  （シフト連携のみのスタッフを `auth.users` 無しで登録するため）。実アカウント側の
  「認証ユーザー削除で連動削除」という挙動は `trg_auth_user_deleted` トリガーで代替している。
- **このSupabaseプロジェクトは棚卸し管理システム等、他アプリと共有される場合がある**。
  `notification_settings` は旧来そのまま共有されており、新しい共有列を追加する際は
  「他システムが同じ行・同じ列を読み書きしていないか」を必ず確認すること
  （過去に `slack_webhook_url` の競合で `0008_cleaning_notification_settings.sql` の分離が
  必要になった。詳細は docs/DESIGN.md §9-D）。

- `cleaning_tasks` の UPDATE は在籍メンバーなら誰でも可（他人のタスクも完了登録できる）。
  実際に書き込まれる値は Server Action が制御。列単位の制限が必要になれば
  SECURITY DEFINER RPC に寄せる。
- `auth.users` トリガーが使えない環境では最初の管理者を `npm run set-admin` で作成する。
