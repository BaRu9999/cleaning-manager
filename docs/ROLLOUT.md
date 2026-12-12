# 本番切り替え手順（Phase 6: 既存本番環境への安全な移行）

このドキュメントは「README.md §9 本番デプロイ方法」とは別物。README §9 は
**新規にSupabaseプロジェクトを作って最初からセットアップする**手順であり、
今回のシナリオ（**既にLINE連携・旧RLSで稼働中の本番環境**を、LINE廃止・RPC化後の
新バージョンへ切り替える）には使えない。旧アプリ・旧DBがそのまま本番で動いている前提で、
段階的に安全へ倒すための手順をまとめる。

適用対象マイグレーション: `0014_line_feature_lockdown.sql` / `0015_task_rpc_hardening.sql`
（Phase 5）/ `0016_phase6_hardening_additive.sql` / `0017_direct_write_lockdown.sql`（Phase 6）。
ロールバックSQLは `supabase/rollback/`、セキュリティ上の変更内容は `docs/SECURITY.md`
「Phase 6」節を参照。

## 1. 現状（2026-12-10 時点でこのブランチを調査して確認した事実）

- 本番 `main` ブランチの `supabase/migrations/` は **`0013` まで**（LINE連携あり・清掃操作は
  一般メンバーによる直接テーブル書き込み）。`0014`〜`0017` はこのブランチ（PR #3）にのみ存在し、
  **本番にはまだ一切適用されていない**。
- Vercelの本番デプロイも同様に、LINE連携・直接書き込み版のコードがそのまま稼働中。
- つまり今回の切り替えは「旧アプリ＋旧DB」→「新アプリ＋新DB」への移行であり、途中の
  どの組み合わせが一瞬でも生じるかが安全性を左右する。

## 2. 互換性マトリクス（アプリ版 × DB版）

| | **旧DB**（0013まで） | **新DB**（0017まで適用済み） |
|---|---|---|
| **旧アプリ**（現行コード） | ○ 現状そのもの。全機能利用可。 | △ 一般メンバーの清掃操作（開始・完了・スキップ・写真登録/削除）が**失敗する**。旧アプリは`cleaning_tasks`/`cleaning_photos`/`cleaning_logs`へ直接書き込むが、`0015`/`0017`のRLSが管理者以外の直接書き込みを拒否するため。管理者操作・参照系・Slack通知・シフト連携は影響なし。LINE機能（`0014`適用済みなら）は使えなくなる（想定通り）。 |
| **新アプリ**（本PRのコード） | ✕ 起動・ログインはできるが、清掃操作が**RPC呼び出し**（`start_cleaning_task`等）に依存しており、旧DBにはこれらの関数が存在しないため全清掃操作が失敗する（`function ... does not exist`）。LINE関連画面・APIも旧DBの`staff_line_accounts`等を期待する形と噛み合わない可能性がある。 | ○ 想定どおりの最終状態。全機能利用可。 |

**結論**: 「旧アプリ＋新DB」の組み合わせが一般スタッフの業務を止める。「新アプリ＋旧DB」はほぼ
確実に全面的に壊れる。

**【2026-12-11 訂正】** 当初この互換性マトリクスから「`0016`（加算のみ）を先に適用し、新アプリの
デプロイを確認してから`0015`/`0017`（RLS締め直し）を適用する」という分割ロールアウト手順を
提案したが、これは**マイグレーション間の依存関係を見落としており、採用しない**。

- `0016_phase6_hardening_additive.sql` 自身が `0015_task_rpc_hardening.sql` で作成される
  RPC関数（`start_cleaning_task` / `reopen_cleaning_task` / `delete_cleaning_photo`）に対して
  `revoke execute ... from anon` を実行する（§8）。これらの関数は`0016`自身では作成し直して
  おらず、`0015`が未適用の状態で`0016`を適用すると**該当のREVOKE文がその時点でエラーになる**
  （`function ... does not exist`）。
- 仮にエラーを個別に無視して`0016`の一部だけ適用できたとしても、その後`0015`を適用すると、
  `0015`が持つ`complete_cleaning_task`/`skip_cleaning_task`の**古い実装で`create or replace`
  されてしまい**、`0016`で強化した繰越チェーンの同一トランザクション化・写真枚数チェックの
  行ロック等が失われる。
- `skip_cleaning_task`は`0015`が3引数版を作成し、`0016`がそれを`drop`した上で4引数版を
  作成する。`0016`より後に`0015`を適用すると3引数版が**再作成**され、4引数版と合わせて
  PostgREST経由の呼び出しが「function は一意ではありません」エラーになる既知の不具合
  （3引数呼び出しが3引数版・4引数版（デフォルト値で4引数目省略）の両方に一致するため）が
  再発する。
- マイグレーションをCLIの管理対象外（SQL Editorへの手動貼り付け等）で順序を入れ替えて実行すると、
  `supabase_migrations.schema_migrations`の適用履歴と実際のDB状態が食い違う可能性がある。

**本番では無停止デプロイよりも安全性を優先し、営業終了後の計画メンテナンス方式に変更する。**
マイグレーションは必ず**`0014`→`0015`→`0016`→`0017`の番号順**に適用する（分割しない）。

## 3. 推奨ロールアウト手順（営業終了後の計画メンテナンス方式）

1. **本番環境の接続先と自動マイグレーション設定を確認する**（§4）。SupabaseのGitHub連携が
   `main`マージ時に自動適用する設定になっていないかを含む。
2. **本番DBのバックアップを取得し、復旧可能性を確認する**（§6）。
3. **店舗スタッフへメンテナンスを周知する**（開始・終了予定時刻、清掃操作が一時的に
   できなくなる旨）。
4. **清掃操作・関連する自動処理を一時停止する**: Vercel Cron
   （`generate-tasks`/`check-overdue`/`slack-daily-plan`/`slack-closing-summary`）が
   メンテナンス中に走らないよう、作業時間帯を把握しておく（Vercel Cronの個別一時停止は
   プロジェクト設定変更が必要なため、短時間の作業であれば「次回実行時刻を避けて作業する」
   運用で十分。長時間作業する場合はVercelダッシュボードでCronを一時的に無効化する）。
5. **マイグレーションを番号順に適用する**: `0014` → `0015` → `0016` → `0017`
   （1つずつ適用し、各適用後にエラーが出ていないことを確認してから次へ進む。
   途中でエラーが出た場合は、そこで止めて原因を確認する。後続のマイグレーションは
   前段が正しく終わっていることを前提にしているため、エラーを無視して先に進めない）。
6. **マイグレーション履歴・RPC・RLS・Storageの最終状態を確認する**（§3-A の確認クエリ）。
7. **新アプリをProductionへデプロイする**（Vercel Promote）。
8. **管理者・一般スタッフの動作確認**（§7のチェックリスト）。
9. **Slack連携・Cronの確認**（次回実行時にエラーが出ていないか、Vercelログで確認）。
10. 問題がなければ運用再開（スタッフへ再開を周知）。問題があれば §5 の緊急ロールバック手順へ。

この順序なら、DBは常に「4つとも未適用」→「4つとも適用済み」の2状態しか取らず、
アプリは旧DBに対して旧アプリが動く時間と、新DBに対して新アプリが動く時間の2状態のみになる
（Vercelのデプロイ切り替えはサーバーレス関数単位で原則アトミックなため、
旧アプリ・新アプリが混在するローリング期間も実質無い）。マイグレーション間の依存関係に
起因する不整合（上記の`0016`/`0015`の順序問題）も、番号順適用であれば発生しない。

### 3-A. マイグレーション適用後の確認クエリ（Supabase SQL Editor等で実行）

SQL Editorで手動適用する場合、CLIの履行履歴（`supabase_migrations.schema_migrations`）には
自動で記録されないため、適用後に以下を確認し、必要なら履歴テーブルへ明示的に記録する。

```sql
-- 1. 適用済みマイグレーションの履行履歴（CLI経由で適用した場合のみ自動更新される）
select version, name from supabase_migrations.schema_migrations order by version;

-- 2. SQL Editorで直接適用した場合、履行履歴を実際の適用内容と一致させるため、
--    0014〜0017それぞれの適用直後に以下を実行する（versionは各ファイル名の先頭の番号、
--    nameはファイル名そのもの。例: 0014なら '0014_line_feature_lockdown'）。
--    ※ CLI（supabase db push / migration up）で適用した場合はCLIが自動で記録するため不要。
insert into supabase_migrations.schema_migrations (version, name)
values ('0014', '0014_line_feature_lockdown')
on conflict (version) do nothing;

-- 3. RPC関数が想定どおり存在し、想定どおりの引数シグネチャになっているか
select proname, pg_get_function_identity_arguments(oid) as args
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('start_cleaning_task','complete_cleaning_task','skip_cleaning_task',
                   'reopen_cleaning_task','attach_cleaning_photo','delete_cleaning_photo',
                   'list_orphan_cleaning_photos')
order by proname;
-- skip_cleaning_task が4引数（uuid, text, text, boolean）の1件のみであること
-- （3引数版が残っていたら0015が0016より後に適用された可能性がある）

-- 4. anonロールがRPCを実行できないこと（空であることを確認）
select p.proname
from pg_proc p, aclexplode(p.proacl) a
join pg_roles r on r.oid = a.grantee
where p.pronamespace = 'public'::regnamespace
  and r.rolname = 'anon'
  and a.privilege_type = 'EXECUTE'
  and p.proname in ('start_cleaning_task','complete_cleaning_task','skip_cleaning_task',
                     'reopen_cleaning_task','attach_cleaning_photo','delete_cleaning_photo');

-- 5. RLSポリシーが想定どおり（cleaning_tasks_updateが管理者限定等）
select tablename, policyname, cmd, qual
from pg_policies
where schemaname = 'public'
  and tablename in ('cleaning_tasks','cleaning_photos','cleaning_logs','users');

-- 6. Storageポリシー（cleaning_photos_modifyが存在しないこと、removeの条件）
select policyname, cmd, qual
from pg_policies
where schemaname = 'storage' and tablename = 'objects';
```

**2026-12-11 に実際に検証済み**（ローカル Supabase、Docker Postgres コンテナへ直接
`psql`で適用。`supabase db reset` はDockerイメージの取得に失敗したため使用せず、
同一コンテナへ直接マイグレーションSQLを適用する方法で検証した）。

1. `0001`〜`0013` を番号順に適用 → `\dt public.*` で17テーブルが存在し、
   `0014`以降のRPC・制約が一切存在しないことを確認（正しい0013基準状態）。
2. **誤った順序の再現**: この0013基準状態に対して `0016_phase6_hardening_additive.sql`
   を単独適用 → `ERROR: function public.start_cleaning_task(uuid) does not exist`
   で失敗することを確認（0015が無いと0016が適用できないという本書§2の指摘どおりの
   エラー。0016は一部DDLが実行された状態で止まるため、検証後はスキーマを
   `drop schema public cascade` で破棄し、`0001`〜`0013`を再適用して基準状態に戻した）。
3. **正しい順序**: 同じ0013基準状態から `0014`→`0015`→`0016`→`0017` を番号順に適用 →
   すべて成功。
4. 上記確認クエリで最終状態を検証: `skip_cleaning_task`は4引数シグネチャが1件のみ
   （3引数版は残っていない）、`anon`は`start_cleaning_task`/`reopen_cleaning_task`/
   `delete_cleaning_photo`いずれにもEXECUTE権限なし、`cleaning_tasks`/`cleaning_photos`/
   `cleaning_logs`/`users`のRLSポリシーが想定どおり存在、Storageポリシーは
   `cleaning_photos_read`/`upload`/`remove`の3件のみ（`modify`は存在しない）、
   `guard_users_write`関数が存在。
5. **実際の権限拒否テスト**（ACL確認だけでなく実際にロールを切り替えて実行。JWTクレーム
   （`request.jwt.claims`）を`set_config`で明示的に設定し、`auth.uid()`が実際のスタッフID
   を返す状態で検証——クレーム未設定のままでは`auth.uid()`が常にNULLになり、どのユーザーを
   演じているかに関わらず同じ結果になってしまうため、これでは意味のある検証にならない）:
   - `anon`による`start_cleaning_task`の直接呼び出し → `ERROR: permission denied for
     function start_cleaning_task`（0016のEXECUTE剥奪どおり）。
   - 一般スタッフ（`is_admin()=false`な実在ユーザーIDをJWTクレームに設定）による
     `cleaning_tasks`への直接UPDATE → **0行更新**（RLSの`cleaning_tasks_update`ポリシーが
     `is_admin()`のみを許可するため、エラーにはならずRLSが静かに対象行を除外する。
     `permission denied for table` のようなテーブル権限エラーにはならない点に注意
     ——テーブルレベルのGRANTは`anon`/`authenticated`とも既定で存在し、実際の制御は
     RLSのUSING句側で行われる）。
   - 管理者（`is_admin()=true`な実在ユーザーIDをJWTクレームに設定）による同じ直接UPDATE
     → **1行更新で成功**（管理者は直接UPDATEも許可されたまま。意図した挙動）。
6. **作業メモ（本検証中に発見した運用上の注意点）**: 検証2のあと基準状態に戻す際、
   一度`drop schema public cascade; create schema public;`でpublicスキーマを再作成した
   ところ、Supabaseプラットフォームが`public`スキーマの実体（OID）に紐づけて設定している
   `anon`/`authenticated`/`service_role`向けのデフォルト権限（新規テーブル・関数への
   自動GRANT）が失われ、`service_role`で実行した`npm run seed`まで
   `permission denied for table users`で失敗する事態になった。schemaを再作成すると
   OIDが変わるため、既存の`alter default privileges`設定は新しいschemaに適用されない
   （Supabase側の初期セットアップに依存する挙動で、ユーザー側のmigrationでは制御
   できない）。`grant all on all tables/functions/sequences in schema public to anon,
   authenticated, service_role` 等で手動復旧したが、その直後に`anon`が
   `start_cleaning_task`等へのEXECUTE権限を再び持ってしまう（0016の剥奪が巻き戻る）
   副作用が起きたため、0016の`revoke execute ... from anon`を個別に再実行して修正した。
   **本番復旧の実務上の教訓**: 障害対応で`drop schema ... cascade`のような広範なDDLを
   安易に使わない（本番ではそもそも不要な操作）。新規プロジェクトへの復元は本書§6-Dの
   とおり`supabase/migrations/`を番号順に適用する方法を使えば、この問題自体が発生しない
   （Supabase側が最初から正しいデフォルト権限を設定済みの状態でmigrationが走るため）。

（結果は Phase 6 最終補正報告を参照）。

## 4. Supabase の GitHub 連携による自動マイグレーション適用について（要確認・未検証）

GitHub PR #3 には `Supabase Preview` という GitHub Check が付いている
（`https://supabase.com/dashboard/project/eibbxzdlawbzpnfhqvhg` — 本番とは別のプロジェクトID。
Phase 5で確認済み）。これは Supabase の **Branching 機能**（PRごとに一時的なプレビューDBを
作り、そのPRのmigrationsを自動適用して試す機能）が有効であることを示す。

**この調査では確認できなかった、ユーザー側で必ず確認してほしい点**:
Supabase の Branching 機能には、**`main` へのマージ時に、プレビューブランチで検証済みの
migrationsを自動的に本番DBへ適用する設定**（Supabaseダッシュボードの
Project Settings → Integrations → GitHub、または Database → Branching の設定）が存在する。
これが有効になっている場合、**PR #3 を `main` にマージした瞬間に `0014`〜`0017` が
Vercelのデプロイ・バックアップ・スタッフ周知を待たずに即時適用されてしまい**、
§3の計画メンテナンス手順（事前バックアップ→周知→停止→適用→確認→デプロイ→再開）の
順序を無視した「マージした瞬間に本番DBだけ先に変わる」事故につながる。

**確認手順（ダッシュボードでの操作が必要。本セッションからは確認不可）**:
1. Supabase ダッシュボード → 対象プロジェクト → Project Settings → Integrations → GitHub
   を開き、"Automatically apply migrations" 的なオプションが有効になっていないか確認する。
2. 有効になっている場合は、**PR #3 をマージする前に一旦無効化**し、§3の計画メンテナンス手順の
   中で手動（`supabase db push` をリンク済みの本番プロジェクトに対して実行、またはSQL Editor。
   SQL Editorを使う場合は §3-A の履行履歴の記録も忘れないこと）で適用することを推奨する。
3. 無効（手動適用のみ）であれば §3 の手順をそのまま実行してよい。
4. いずれの場合も、**`main` へのマージは §3 の手順1〜6（バックアップ・周知・停止・DB適用・
   確認）が完了してから行う**（マージ＝Vercel本番デプロイの契機でもあるため、マージの
   タイミング自体が手順7「新アプリをProductionへデプロイする」と一致するように調整する）。

秘密情報（APIキー・接続文字列等）は本ドキュメントに記載していない。上記確認の際も、
取得した値をコミットやチャットに貼らないこと。

## 5. ロールバック

### 5-A. 緊急ロールバックは最終手段 — まず前進修正を検討する

**緊急ロールバック（`emergency_app_rollback.sql`）はセキュリティを一時的に緩和する非常手段であり、
最初の選択肢ではない。** 本番切り替え後に問題が見つかった場合、まず以下の順で検討する。

1. **前進修正（最優先）**: 問題が新アプリ・新RPCの特定の不具合に起因するなら、RLSを緩める
   のではなく、問題を修正する小さな追加migration（`0018_...`等）を作って適用する方が、
   LINE自己登録・`job_title`自己昇格等の脆弱性を再開させずに済む。例: 特定のRPCの
   バリデーションが厳しすぎて正当な操作が通らない→該当チェックだけを修正するmigrationを
   新規作成して適用する。
2. **アプリだけのロールバック**: DBは新しいまま（`0017`まで適用済み）で、Vercelだけ
   直前の新アプリのデプロイへInstant Rollbackできる場合はそれで十分（新アプリはどのバージョンも
   RPC経由のため、新DBに対して追加のRLS緩和は不要）。
3. **緊急ロールバック（最終手段）**: 新アプリ自体に深刻な問題があり旧アプリへ戻す必要がある場合
   のみ、本節の手順を実施する。

### 5-B. 緊急ロールバックで一時的に緩和される権限（重要・必ず周知する）

`emergency_app_rollback.sql` を適用すると、ロールバック期間中は以下が**一時的に再び可能になる**
（旧アプリの直接書き込みフローを復旧させるために必要な最小限の変更だが、Phase 6で塞いだ
保護が一部外れることに変わりはない）。

| 緩和される権限 | 内容 |
|---|---|
| `cleaning_tasks` の直接UPDATE | 在籍メンバーなら誰でも直接更新可能（RPCを経由しない操作・実行者/時刻の偽装が再び可能） |
| `cleaning_photos` の直接INSERT/DELETE | アップロード者本人が`attach_cleaning_photo`/`delete_cleaning_photo`の業務ルールを経由せず直接操作可能 |
| `cleaning_logs` の直接INSERT | 在籍メンバーが任意の`action`のログを自作可能（虚偽の実施記録） |
| Storage `cleaning-photos` の直接UPDATE/DELETE | アップロード者本人が直接ファイルを差し替え・削除可能 |

**緩和されないもの**（維持される保護）: LINE自己登録（`0014`は戻さない）、`job_title`自己昇格防止
（`0016`§1の`guard_users_write()`拡張は戻さない）、`anon`のRPC実行権限剥奪。

**切り戻し時の運用上の注意**:
- ロールバック適用前に、**店舗スタッフへ清掃操作の一時停止を周知する**（適用中にRLSが
  過渡的な状態になるため、タイミングによっては操作が失敗する可能性がある）。
- ロールバック中〜復旧までの期間は、上記の緩和によって偽造されたログ・不自然な直接書き込みが
  無いか、`cleaning_logs`・`cleaning_tasks`の更新履歴（`updated_at`等）を事後に監査する
  （緊急対応中は通常より広い権限が開いているため、対応完了後の事後レビューを必須とする）。

### 5-C. 緊急ロールバックの適用順序・復旧方法

1. 店舗スタッフへ清掃操作の一時停止を周知する。
2. `supabase/rollback/emergency_app_rollback.sql` を適用する。
3. Vercelで直前の本番デプロイ（旧アプリ）へ Instant Rollback する。
4. §7のチェックリストで旧アプリの清掃操作が復旧したことを確認し、運用再開を周知する。
5. **新しい清掃実績を失わない**: 本スクリプトは`cleaning_tasks`/`cleaning_logs`/
   `cleaning_photos`の行を一切UPDATE/DELETEしない。ロールバック後も新アプリ運用中に記録された
   清掃実績（完了・写真・ログ）はそのまま参照できる。
6. **復旧後、強化済みポリシーへ戻す**: 原因を修正した新アプリを再デプロイする準備ができたら、
   `0017_direct_write_lockdown.sql` と `0016_phase6_hardening_additive.sql` §6
   （`attach_cleaning_photo`の行ロック等、ロールバックでは変更されない）の内容を**再適用**する。
   具体的には、緊急ロールバックが書き換えたのは4つのRLS/Storageポリシー（`cleaning_tasks_update`/
   `cleaning_photos_insert`/`cleaning_photos_delete`/`cleaning_logs_insert`/
   Storageの`cleaning_photos_modify`・`cleaning_photos_remove`）のみなので、`0015`と`0017`の
   該当ポリシー定義（`create policy ...`文）だけを**再実行**すればよい（マイグレーション履行履行
   履歴上は`0015`/`0017`は「適用済み」のままで構わない。ロールバック・再強化はいずれも
   マイグレーション管理外の運用操作として、適用日時をデプロイ記録に残しておくことを推奨する。
   新規マイグレーション番号を割り振って「再適用」専用ファイルを作る方法でも良い）。
7. 新アプリを再デプロイし、§7のチェックリストを再度実施する。

### 5-D. ロールバックSQLの構成

- **実際の障害対応で使うべきもの**: `supabase/rollback/emergency_app_rollback.sql`
  （上記5-A〜5-Cの最終手段として使う。LINE自己登録の脆弱性・`job_title`自己昇格の脆弱性は
  復活させない設計。ローカルで実際に適用・動作確認済み）。
- **機械的な完全ロールバック**（`0014_rollback.sql`/`0015_rollback.sql`/`0016_rollback.sql`/
  `0017_rollback.sql`）は参考用。通常の障害対応では使わない（ファイル先頭のコメントに
  非推奨の理由を記載。特に`0014`のロールバックはLINE自己登録の脆弱性を復活させるため
  強く非推奨）。
- すべて**ローカルSupabase（Docker）で実際に適用して動作確認済み**（ポリシーの戻り値・
  旧アプリ互換の直接書き込みが再び成功すること・脆弱性が再発しないことを個別にテスト）。

## 6. バックアップ手順

**重要**: `supabase db dump` 単体では必要なものを全てカバーできない。以下は
CLI 3.6.0 で実際に `--dry-run`（実行される`pg_dump`コマンドをそのまま出力するオプション）
を使い、どのスキーマ・データが対象になるかを実際に確認した結果（公式ドキュメント
<https://supabase.com/docs/guides/platform/backups> の記載とも一致）。**本番のバックアップ
取得はまだ実行していない**（ローカルでのコマンド検証のみ）。

### 6-A. 必要なもの → 取得方法の対応

| 必要なもの | 取得できるか | 方法 |
|---|---|---|
| 清掃タスク・清掃履歴（`cleaning_tasks`/`cleaning_logs`） | ○ | 6-Bの②（データダンプ、`public`スキーマに含まれる） |
| スタッフ情報（`public.users`） | ○ | 6-Bの②（`public`スキーマ） |
| 清掃写真のDB情報（`cleaning_photos`・`storage.objects`のメタデータ） | ○ | 6-Bの②（`public`+`storage`スキーマのデータ） |
| **清掃写真の実ファイル本体**（Storageバケットの実バイナリ） | **× どの`db dump`にも含まれない** | 6-Cで別途取得が必須 |
| 認証関連情報（`auth.users`：メール・ハッシュ化済みパスワード等） | ○ | 6-Bの②（`auth`スキーマのデータ。ただし`auth`スキーマの**テーブル定義・構造**自体は対象外＝新規プロジェクトでは最初から用意されているため不要） |
| RLSポリシー・RPC・テーブル定義（スキーマそのもの） | ○（`public`のみ） | 6-Bの①、および**`supabase/migrations/*.sql`自体がGit管理された正本**（6-Dで補足） |
| Slack通知設定（`notification_settings`等） | ○ | 6-Bの②（`public`スキーマのデータ、他のテーブルと同様） |

### 6-B. データベースのバックアップ（2種類が必要・片方だけでは不十分）

```bash
# ① スキーマ（テーブル/RLS/RPC定義）。public スキーマのみが対象（--exclude-schema で
#    auth/storage/cron等の内部スキーマは自動的に除外される。これは pg_dump --dry-run で
#    確認済みの既定動作で、変更できるオプションではない）
supabase db dump --remote -f schema_backup_$(date +%Y%m%d_%H%M).sql

# ② データ本体。public に加えて auth（users等）・storage（objects等のメタデータ）
#    スキーマのデータも対象に含まれる（--data-only 時の --exclude-schema には
#    auth/storageが含まれないことを --dry-run で確認済み）
supabase db dump --remote --data-only -f data_backup_$(date +%Y%m%d_%H%M).sql
```

- `--remote`は本番プロジェクトにlink済みの場合に本番DBを対象にする（旧オプション名
  `--linked`はCLI 3.6.0では存在しない。本書の旧記載は誤りだったため訂正）。
- どちらも秘密情報を含む（スタッフの個人情報・メールアドレス・Webhook URL等）ため、
  保存先・共有範囲に注意する。

### 6-C. Storageの実ファイル本体（データベースのバックアップでは一切カバーされない）

公式ドキュメント（<https://supabase.com/docs/guides/platform/backups>）に明記されている
とおり、**Supabaseダッシュボードの日次バックアップ／PITRも、`db dump`のいずれの
オプションも、Storageバケットに保存した実ファイル本体は対象外**（"Database backups do
not include objects you store via the Storage API"）。DBには`storage.objects`の
メタデータ（ファイル名・パス・所有者等）しか無く、実バイナリは別管理のため、
バックアップ漏れが起きやすい最大の注意点。

```bash
# cleaning-photos バケットの実ファイルを再帰的にローカルへダウンロード
supabase storage cp -r --remote "ss:///cleaning-photos" ./storage_backup_$(date +%Y%m%d_%H%M)
```

- 本番の`cleaning-photos`バケットは非公開（`public=false`、ローカルDBで確認済み）。
  ダウンロードしたファイルにもスタッフ・清掃現場の写真が含まれるため保存先に注意する。
- 容量次第で時間がかかる可能性がある。切替作業当日は事前（§3の①の前）に一度取得し、
  メンテナンス開始直前に増分のみ再取得する運用を推奨する。

### 6-D. スキーマの正本は Git（`supabase/migrations/`）であることの確認

6-Bの①（スキーマダンプ）はあくまで「ある時点のスナップショット」の確認・保険であり、
本プロジェクトの**スキーマの正本は`supabase/migrations/*.sql`（Git管理済み）**。
障害復旧で新規Supabaseプロジェクトにスキーマを再構築する場合も、スキーマダンプを
リストアするのではなく`supabase db push`（または`migration up`）で`supabase/migrations/`
を番号順に適用するのが正しい手順（§3の推奨ロールアウト手順と同じ考え方）。

### 6-E. ダッシュボードの日次バックアップ／PITR（補助的な手段）

- Supabaseダッシュボードの Database → Backups からも日次バックアップのスナップショットを
  確認できる（Pro以上のプランではPITR = Point-in-Time Recoveryが使える場合がある。
  プラン・設定はダッシュボードで要確認）。**上記6-CのとおりStorageファイルは対象外**な
  ので、この機能だけでは不十分（6-Bの手動ダンプ＋6-Cのバケット取得を併用する）。

## 7. 切替後の動作確認チェックリスト

- [ ] 一般スタッフ役で「今日の清掃」から開始→完了（写真不要の項目）ができる
- [ ] 写真必須の項目で、写真なしでは完了できないこと
- [ ] 「実施不可」登録ができ、「翌日に繰り越す」チェックが機能する
- [ ] 管理者で清掃項目マスタ・スタッフ承認・各設定画面が操作できる
- [ ] 旧 `/liff/*` `/api/liff/*` `/api/line/*` `/api/cron/line-morning` が404になる
     （本調査でローカル本番ビルドに対し実施済み。本番URLでも同様に確認する）
- [ ] Slack通知（本日予定・未実施・閉店後レポート）が届く
- [ ] Vercel Cron（`generate-tasks`/`check-overdue`/`slack-daily-plan`/
     `slack-closing-summary`）が次回実行時にエラーを出していない（Vercelのログで確認）
- [ ] 翌日、自動繰越・自動割当が正常に動く（`generate-tasks`のログを確認）

## 8. Preview環境の安全性

- GitHub PR #3 の `Supabase Preview` Check は本番(`awprxckkhodatlelqglj`と推定。`.env.local`の
  値、ただしこのファイルはgitignore対象のローカルコピーであり、Vercel本番の環境変数設定と
  一致するかは別途ダッシュボードで確認が必要)とは異なるプロジェクトID
  （`eibbxzdlawbzpnfhqvhg`）に接続している。これはSupabaseのGitHub連携（Branching機能）が
  PRごとに分離されたプレビュー用DBを自動作成していることを示す。
- **本セッションからはVercel/Supabaseの管理コンソールに入れないため、以下は確認できていない。
  ユーザー自身の確認を推奨する**:
  1. Vercelダッシュボード → Project → Settings → Environment Variables で、
     `NEXT_PUBLIC_SUPABASE_URL` 等が **Production** と **Preview** で異なる値に
     スコープ分けされているか（Preview用の値が `eibbxzdlawbzpnfhqvhg` 側を指しているか）。
  2. `SLACK_WEBHOOK_URL` / `CRON_SECRET` もProduction/Previewで別の値になっているか
     （同じ値だと、Previewデプロイのビルドプレビューを誤って操作した際に本番Slackへ
     通知が飛んだり、本番向けCronシークレットがPreview URLからも使える状態になる）。
  3. Vercelの `vercel.json` の `crons` はPreviewデプロイでは実行されない
     （Vercel Cronは本番環境のみの機能のため、Preview環境での誤実行は構造的に発生しない。
     ただし万一Previewを本番ドメインにカスタムドメインで割り当てている等の特殊設定が
     無いことは確認しておくとよい）。
  4. Preview環境のURLに誰がアクセスできるか（Vercelの Deployment Protection 設定。
     パスワード保護やVercel認証必須になっているか）。
- 秘密情報の実際の値は、このドキュメント・チャット・コミットメッセージのいずれにも
  記載していない。上記の確認作業自体も、値をコピーして共有する形では行わないこと。
