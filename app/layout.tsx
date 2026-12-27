import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { assetPath } from "@/lib/paths";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";
import "./globals.css";

export const metadata: Metadata = {
  title: "MedTok · 把医学学习刷成条件反射",
  description:
    "一屏一个单元：图片遮挡、ABG 判读、临床病例，用 FSRS 安排复习。纯静态、本地优先、无后端、无登录、无遥测。仅供医学教育。",
  applicationName: "MedTok",
  manifest: assetPath("/manifest.webmanifest"),
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "MedTok",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: assetPath("/icons/icon.svg"), type: "image/svg+xml", sizes: "any" },
      { url: assetPath("/icons/icon-192.png"), sizes: "192x192", type: "image/png" },
      { url: assetPath("/icons/icon-512.png"), sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: assetPath("/icons/apple-icon.png"), sizes: "180x180", type: "image/png" },
    ],
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  themeColor: "#05060a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
