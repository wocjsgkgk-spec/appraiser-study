import {
  createCspReportAggregator,
  MAX_CSP_REPORT_BYTES,
  parseCspReportDirectives,
} from "@/lib/cspReport";

/**
 * 배치 80: CSP Report-Only 위반 보고 수집 엔드포인트(자체 구현).
 *
 * - 지시어별 건수만 집계해 분당 1회 로그로 남긴다. 보고 본문,
 *   문서·차단 주소, 사용자 에이전트, IP는 저장·기록하지 않는다.
 * - 강제(Content-Security-Policy) 전환은 하지 않는다. 헤더 연결은
 *   next.config.mjs의 Report-Only 정책에 report-uri/report-to와
 *   Reporting-Endpoints를 추가하는 것으로 통합 단계에서 한다.
 * - 브라우저 보고는 인증 쿠키 없이도 올 수 있어 로그인 검사를
 *   두지 않는 대신, 본문 상한·지시어 허용 목록·로그 간격 제한으로
 *   남용 표면을 줄인다. 응답은 항상 본문 없는 204다(형식 오류 포함,
 *   보고 재시도를 부르지 않기 위해서다). 크기 초과만 413이다.
 */

const aggregator = createCspReportAggregator();

const ACCEPTED_TYPES = [
  "application/csp-report",
  "application/reports+json",
  "application/json",
];

export async function POST(req: Request) {
  const contentType = (req.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType && !ACCEPTED_TYPES.includes(contentType)) {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_CSP_REPORT_BYTES) {
    return new Response(null, { status: 413, headers: { "Cache-Control": "no-store" } });
  }
  const text = await req.text().catch(() => "");
  if (new TextEncoder().encode(text).length > MAX_CSP_REPORT_BYTES) {
    return new Response(null, { status: 413, headers: { "Cache-Control": "no-store" } });
  }
  let payload: unknown = null;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    payload = null;
  }
  const directives = parseCspReportDirectives(payload);
  if (directives.length > 0) {
    const { aggregate, shouldLog } = aggregator.add(directives, Date.now());
    if (shouldLog) {
      // 집계만 남긴다: 지시어별 건수와 총건수. 본문·주소는 없다.
      console.info(JSON.stringify({ event: "csp-report-aggregate", ...aggregate }));
    }
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
