import type { Metadata, Viewport } from "next";
import { APP_DESCRIPTION, APP_NAME } from "@/config/constants";
import { ChunkErrorRecovery } from "@/components/layout/ChunkErrorRecovery";
import { getDeploymentId } from "@/lib/ui/deployment-id";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // env(safe-area-inset-*) を有効にし、下部メニュー等でホームインジケーター分を避ける
  viewportFit: "cover",
  // maximumScale は指定しない: ピンチズーム禁止は WCAG 1.4.4 に反するため（Phase 4）
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body>
        {/* 読み込んだビルドIDを埋め込み、デプロイ切り替え検知の基準にする */}
        <ChunkErrorRecovery initialBuildId={getDeploymentId()} />
        {children}
      </body>
    </html>
  );
}
