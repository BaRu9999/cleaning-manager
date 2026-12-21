import { NextResponse } from "next/server";

/**
 * 現在配信中のデプロイ識別子を返す（表示・復旧専用）。
 *
 * デプロイ前に開いていたタブが、操作前にビルド切り替えを検知するために使う
 * （src/lib/ui/build-version.ts 参照）。デプロイIDはチャンクURLの `?dpl=`
 * でも公開されている値で、秘密情報は含まない。ローカル開発では固定値。
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const deploymentId =
    process.env.VERCEL_DEPLOYMENT_ID ??
    process.env.VERCEL_GIT_COMMIT_SHA ??
    "local";
  return NextResponse.json(
    { deploymentId },
    { headers: { "Cache-Control": "no-store" } },
  );
}
