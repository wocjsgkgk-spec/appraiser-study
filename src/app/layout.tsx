import type { Metadata, Viewport } from "next";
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
    { media: "(prefers-color-scheme: light)", color: "#f6f1e7" },
    { media: "(prefers-color-scheme: dark)", color: "#111713" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body>
        {/* 첫 페인트 전에 저장된 테마·밀도를 적용해 깜빡임을 없앤다(배치 27). */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('appraiser-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;var d=localStorage.getItem('appraiser-density');if(d==='compact'||d==='comfortable')document.documentElement.dataset.density=d;}catch(e){}",
          }}
        />
        {children}
      </body>
    </html>
  );
}
