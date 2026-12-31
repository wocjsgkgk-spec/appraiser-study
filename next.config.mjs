/** @type {import('next').NextConfig} */
const nextConfig = {
  // 배치 75: 보안 헤더. 배치 78: CSP는 pdf.js worker·KaTeX 폰트·
  // 자필 blob 이미지·Supabase/AI 연결 영향 관찰을 위해 Report-Only로 시작한다.
  // 배치 80: 위반 보고는 /api/csp-report가 지시어별 건수만 집계한다
  // (주소·본문 미저장). 강제 전환은 관찰 뒤 결정한다.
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
              "report-uri /api/csp-report",
              "report-to csp-endpoint",
            ].join("; "),
          },
          {
            key: "Reporting-Endpoints",
            value: 'csp-endpoint="/api/csp-report"',
          },
        ],
      },
    ];
  },
};
export default nextConfig;
