import type { Metadata, Viewport } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "감정평가사 학습 프로그램",
  description: "1차 객관식 오답 반복과 2차 논술 첨삭 채점을 병행하는 개인 전용 학습 도구",
  // PWA: 홈 화면 추가용 매니페스트·아이콘. 서비스워커는 오래된 화면이
  // 남는 위험 때문에 넣지 않는다(항상 네트워크에서 최신 화면을 받는다).
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: { capable: true, title: "감평 학습", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#10151d" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
