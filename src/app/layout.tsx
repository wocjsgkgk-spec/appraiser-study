import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "감정평가사 학습 프로그램",
  description: "1차 객관식 오답 반복과 2차 논술 첨삭 채점을 병행하는 개인 전용 학습 도구",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
