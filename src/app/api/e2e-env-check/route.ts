import { NextResponse } from "next/server";
import { validateE2eEnv } from "@/lib/e2e/env-guard";

/**
 * E2E専用の接続先診断エンドポイント。
 *
 * `process.env.E2E_DIAGNOSTICS !== "1"` の場合は常に404を返す（本番Vercelでは
 * この環境変数を設定しないため、通常運用では本エンドポイントは存在しないのと同義）。
 * 秘密情報（キー等）は返さない。Supabase接続先のホスト名（NEXT_PUBLIC_のため
 * 元から非秘密）のみを返し、`e2e/global-setup.ts`がテスト実行前にこれを検証する
 * （既存の開発サーバーを再利用する場合でも、実際に稼働中のプロセスの接続先を
 * 確認できる。テストランナー自身の環境変数だけでは、別途起動済みのサーバーが
 * 誤った接続先を持っていないかは分からないため）。
 */
export const dynamic = "force-dynamic";

export async function GET() {
  if (process.env.E2E_DIAGNOSTICS !== "1") {
    return new NextResponse(null, { status: 404 });
  }

  const check = validateE2eEnv(process.env);
  let host = "";
  try {
    host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host;
  } catch {
    host = "";
  }

  return NextResponse.json({ ok: check.ok, reason: check.ok ? null : check.reason, host });
}
