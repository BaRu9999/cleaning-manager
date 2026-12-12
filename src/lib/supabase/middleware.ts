import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnv, hasSupabaseEnv } from "@/lib/env";
import { AUTH_USER_EMAIL_HEADER, AUTH_USER_ID_HEADER } from "./auth-headers";

const PUBLIC_PREFIXES = ["/login", "/auth", "/api/auth"];

/**
 * すべてのリクエストで Supabase セッションを更新し、未ログインで保護ページに
 * アクセスした場合は /login へリダイレクトする。
 * `/api/cron/*` はセッション不要（CRON_SECRET で保護）なので matcher で除外している。
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  // 環境変数が未設定でもビルド/プレビューを止めない（保護はページ側でも実施）
  if (!hasSupabaseEnv()) {
    return response;
  }

  const { url, anonKey } = getSupabasePublicEnv();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // getUser() はGoTrueサーバーへの実際のHTTP呼び出しを伴うため、一時的な通信不調・
  // 空レスポンス（本番ではまれだがローカル検証環境で負荷が高いときに観測済み。
  // 下流のSDKが応答をJSON.parseする際に未捕捉の例外になり、全リクエストが
  // 500エラーで落ちていた）でも、未ログインと同じ扱いにして通常のリダイレクト判定へ
  // フォールバックする（認証判定自体は変更しない。失敗時は「ログイン状態不明」ではなく
  // 「未ログイン」として扱うため、保護ページは従来どおりログインへ弾かれる＝安全側）。
  const user = await supabase.auth.getUser().then(
    ({ data }) => data.user,
    () => null,
  );

  // 検証済みユーザーを後続の Server Component / Server Action へヘッダーで引き継ぐ。
  // 無ければ確実に削除する（クライアントが同名ヘッダーを送っても常にここで上書き/削除されるため、
  // なりすましは成立しない）。
  if (user) {
    request.headers.set(AUTH_USER_ID_HEADER, user.id);
    request.headers.set(AUTH_USER_EMAIL_HEADER, user.email ?? "");
  } else {
    request.headers.delete(AUTH_USER_ID_HEADER);
    request.headers.delete(AUTH_USER_EMAIL_HEADER);
  }
  response = NextResponse.next({ request });

  const path = request.nextUrl.pathname;
  const isPublic =
    path === "/" || PUBLIC_PREFIXES.some((p) => path.startsWith(p));

  if (!user && !isPublic) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("redirect", path);
    return NextResponse.redirect(redirectUrl);
  }

  if (user && path === "/login") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/today";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}
