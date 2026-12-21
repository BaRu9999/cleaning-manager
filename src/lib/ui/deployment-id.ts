/**
 * 現在のデプロイ識別子（サーバー側でのみ評価する）。
 *
 * HTMLに埋め込む値と /api/build-version が返す値を同じ関数から取ることで、
 * 「タブが読み込んだビルド」と「現在配信中のビルド」を正しく比べられる。
 * デプロイIDはチャンクURLの `?dpl=` でも公開されている値で秘密情報ではない。
 * ローカル開発では固定値。
 */
export function getDeploymentId(): string {
  return (
    process.env.VERCEL_DEPLOYMENT_ID ??
    process.env.VERCEL_GIT_COMMIT_SHA ??
    "local"
  );
}
