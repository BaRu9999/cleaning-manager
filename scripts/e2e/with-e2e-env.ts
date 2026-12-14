/**
 * E2E専用の接続先ガード。`.env.e2e.local`（ローカルSupabase専用、.gitignore対象）
 * のみを読み込み、本番・Preview等への誤接続を検出した場合は子プロセスを
 * 一切起動せずに終了する（起動前に拒否）。
 *
 * 使い方: npx tsx scripts/e2e/with-e2e-env.ts -- <コマンド...>
 *
 * `next build`/`next dev`/`next start` はいずれもこのスクリプト経由でのみ
 * 起動し、`.env.local`（本番相当の値が入っている可能性がある）の
 * dev/production別の読み込み分岐に依存しない単一の経路へ統一する
 * （本番ビルドE2E実行時に`.env.local`の本番Supabase URLが読み込まれ、実際に
 * 本番Authへログイン試行が送信された事故の再発防止）。
 *
 * 子プロセスには E2E_DIAGNOSTICS=1 を渡す。これにより
 * `src/app/api/_e2e/env-check/route.ts` が有効化され、
 * `e2e/global-setup.ts` が実際に稼働中のサーバーの接続先を起動後に再検証できる
 * （既存の開発サーバーを再利用するケースでも同じ保証を与えるための二重防御）。
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { validateE2eEnv } from "../../src/lib/e2e/env-guard";

const ENV_FILE = path.resolve(process.cwd(), ".env.e2e.local");

function parseEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function fail(message: string): never {
  console.error(`✖ ${message}`);
  console.error("本番・Preview等への誤接続を防ぐため、処理を中断しました。");
  process.exit(1);
}

if (!existsSync(ENV_FILE)) {
  fail(
    `${ENV_FILE} が見つかりません。.env.e2e.local.example を参考に、` +
      "ローカルSupabase専用の設定を作成してください。",
  );
}

const parsed = parseEnvFile(readFileSync(ENV_FILE, "utf-8"));
// .env.e2e.local を最優先（process.env 側の値で上書きされないようにする）。
const mergedEnv: NodeJS.ProcessEnv = { ...process.env, ...parsed };

const check = validateE2eEnv(mergedEnv);
if (!check.ok) {
  fail(`E2E環境の検証に失敗しました: ${check.reason}`);
}

const args = process.argv.slice(2);
const sepIndex = args.indexOf("--");
const command = sepIndex === -1 ? args : args.slice(sepIndex + 1);
if (command.length === 0) {
  fail("使い方: npx tsx scripts/e2e/with-e2e-env.ts -- <コマンド...>");
}

console.log(`✓ E2E環境を検証しました（接続先: ローカルSupabase）。${command.join(" ")} を起動します。`);

const child = spawn(command[0], command.slice(1), {
  stdio: "inherit",
  env: { ...mergedEnv, E2E_DIAGNOSTICS: "1" },
  shell: process.platform === "win32",
});
child.on("exit", (code: number | null) => process.exit(code ?? 1));
child.on("error", (err: Error) => {
  console.error(err);
  process.exit(1);
});
