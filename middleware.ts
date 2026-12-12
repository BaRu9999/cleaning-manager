import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * 次を除く全パスにマッチ:
     * - _next/static, _next/image
     * - favicon.ico, 画像ファイル
     * - api/cron/*（CRON_SECRET で保護。Cookie セッション不要）
     * - api/line/*・api/liff/*（LINE/LIFF機能は廃止済み。ミドルウェアを通さず
     *   Next.js の素の404を返すため、意図的に除外のまま残す）
     * - api/e2e-env-check（E2E診断用。未ログインから呼ぶ必要があり、Cookieセッション
     *   不要。ルート側で E2E_DIAGNOSTICS フラグが無い限り常に404を返すため、
     *   ミドルウェアを素通りさせても情報漏洩しない）
     */
    "/((?!_next/static|_next/image|favicon.ico|api/cron|api/line|api/liff|api/e2e-env-check|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
