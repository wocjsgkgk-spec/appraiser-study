/**
 * 배치 80: CSP Report-Only 위반 보고 집계(자체 구현, 무과금).
 *
 * 개인정보·본문 저장 금지 원칙:
 * - 보고 본문에서 지시어 이름(effective/violated directive)만 읽는다.
 * - 문서 주소·차단 주소·원본 정책·사용자 에이전트·IP는 읽지도,
 *   저장하지도, 로그에 남기지도 않는다.
 * - 남는 것은 지시어별 누적 건수뿐이며, 인스턴스 메모리에만 둔다.
 *   서버리스 인스턴스가 바뀌면 초기화되는 최선 노력형 관찰용이다.
 */

/** 집계 대상 지시어 허용 목록. 목록 밖 값은 버려 로그 오염을 막는다. */
export const CSP_DIRECTIVES = [
  "default-src",
  "script-src",
  "script-src-elem",
  "script-src-attr",
  "style-src",
  "style-src-elem",
  "style-src-attr",
  "img-src",
  "font-src",
  "connect-src",
  "media-src",
  "object-src",
  "frame-src",
  "child-src",
  "worker-src",
  "manifest-src",
  "base-uri",
  "form-action",
  "frame-ancestors",
  "navigate-to",
  "report-uri",
  "report-to",
  "sandbox",
  "upgrade-insecure-requests",
  "block-all-mixed-content",
  "require-trusted-types-for",
  "trusted-types",
] as const;

const DIRECTIVE_SET = new Set<string>(CSP_DIRECTIVES);

/** 한 요청에서 셀 보고 상한(보고 폭주 시 작업량 제한). */
export const MAX_CSP_REPORTS_PER_REQUEST = 20;
/** 본문 크기 상한(바이트). 지시어만 필요하므로 크게 받을 이유가 없다. */
export const MAX_CSP_REPORT_BYTES = 16_384;

function directiveOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const rec = body as Record<string, unknown>;
  // Reporting API는 camelCase, 구 report-uri 형식은 kebab-case를 쓴다.
  const raw =
    rec.effectiveDirective ?? rec["effective-directive"] ??
    rec.violatedDirective ?? rec["violated-directive"];
  if (typeof raw !== "string") return null;
  // violated-directive는 "'self'" 같은 값까지 붙어 오므로 첫 토큰만 본다.
  const name = raw.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return DIRECTIVE_SET.has(name) ? name : null;
}

/**
 * 보고 페이로드에서 지시어 이름만 뽑는다.
 * - 구 형식: { "csp-report": { ... } }
 * - Reporting API: [ { type: "csp-violation", body: { ... } }, ... ]
 * 그 외 모양·허용 목록 밖 지시어는 조용히 버린다.
 */
export function parseCspReportDirectives(payload: unknown): string[] {
  const bodies: unknown[] = [];
  if (Array.isArray(payload)) {
    for (const item of payload.slice(0, MAX_CSP_REPORTS_PER_REQUEST)) {
      if (typeof item === "object" && item !== null) {
        const rec = item as Record<string, unknown>;
        if (rec.type === undefined || rec.type === "csp-violation") {
          bodies.push(rec.body ?? rec);
        }
      }
    }
  } else if (typeof payload === "object" && payload !== null) {
    const rec = payload as Record<string, unknown>;
    bodies.push(rec["csp-report"] ?? rec.body ?? rec);
  }
  const out: string[] = [];
  for (const body of bodies) {
    const directive = directiveOf(body);
    if (directive) out.push(directive);
  }
  return out;
}

export interface CspReportAggregate {
  total: number;
  counts: Record<string, number>;
}

/**
 * 지시어별 누적 집계. 로그는 분당 1회로 제한해 보고 폭주가
 * 로그 비용으로 이어지지 않게 하고, 그 사이 건수는 누적에 남는다.
 */
export function createCspReportAggregator(logIntervalMs = 60_000) {
  const counts = new Map<string, number>();
  let total = 0;
  let lastLoggedAt = Number.NEGATIVE_INFINITY;
  return {
    add(directives: string[], nowMs: number): { aggregate: CspReportAggregate; shouldLog: boolean } {
      for (const directive of directives) {
        if (!DIRECTIVE_SET.has(directive)) continue;
        counts.set(directive, (counts.get(directive) ?? 0) + 1);
        total += 1;
      }
      const shouldLog = directives.length > 0 && nowMs - lastLoggedAt >= logIntervalMs;
      if (shouldLog) lastLoggedAt = nowMs;
      return {
        aggregate: { total, counts: Object.fromEntries(counts) },
        shouldLog,
      };
    },
  };
}
