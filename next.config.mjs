/** @type {import('next').NextConfig} */
const nextConfig = {
  // 배치 75: 보안 헤더. CSP는 인라인 스타일·수식 렌더 영향 확인이
  // 필요해 분리하고, 클릭재킹·MIME 스니핑·리퍼러부터 막는다.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};
export default nextConfig;
