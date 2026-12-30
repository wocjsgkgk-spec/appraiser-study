/** @type {import('next').NextConfig} */
const nextConfig = {
  // 배치 75: 보안 헤더. 배치 78: CSP는 pdf.js worker·KaTeX 폰트·
  // 자필 blob 이미지·Supabase/AI 연결 영향 관찰을 위해 Report-Only로 시작한다.
  // 위반 보고 수집 엔드포인트는 두지 않으며, 강제 전환은 실사용 확인 뒤 결정한다.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Content-Security-Policy-Report-Only",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "font-src 'self' data:",
              "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
              "worker-src 'self' blob:",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};
export default nextConfig;
