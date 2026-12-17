/**
 * 국가법령정보 Open API 연동 (서버에서만 호출).
 * 인증값 OC는 환경변수 LAW_API_OC로 주입한다. 발급: https://open.law.go.kr
 * 갱신 절차는 README의 "법령 조문 갱신 절차" 참조.
 */

export interface LawSearchHit {
  lawName: string;
  lawId: string;
  promulgatedAt: string;
  effectiveAt: string;
  sourceUrl: string;
}

export function buildLawSearchUrl(oc: string, query: string): string {
  const params = new URLSearchParams({
    OC: oc,
    target: "law",
    type: "JSON",
    query,
  });
  return `https://www.law.go.kr/DRF/lawSearch.do?${params.toString()}`;
}

export function buildLawDetailUrl(oc: string, lawId: string): string {
  const params = new URLSearchParams({
    OC: oc,
    target: "law",
    type: "JSON",
    ID: lawId,
  });
  return `https://www.law.go.kr/DRF/lawService.do?${params.toString()}`;
}

/** lawSearch.do JSON 응답을 방어적으로 파싱한다. 형태가 다르면 빈 배열. */
export function parseLawSearch(data: unknown): LawSearchHit[] {
  if (typeof data !== "object" || data === null) return [];
  const root = (data as Record<string, unknown>).LawSearch as
    | Record<string, unknown>
    | undefined;
  const list = root?.law;
  const rows = Array.isArray(list) ? list : list ? [list] : [];
  return rows
    .filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null)
    .map((r) => ({
      lawName: String(r["법령명한글"] ?? r["법령명"] ?? ""),
      lawId: String(r["법령ID"] ?? ""),
      promulgatedAt: String(r["공포일자"] ?? ""),
      effectiveAt: String(r["시행일자"] ?? ""),
      sourceUrl: r["법령상세링크"]
        ? `https://www.law.go.kr${String(r["법령상세링크"])}`
        : "https://www.law.go.kr",
    }))
    .filter((h) => h.lawName.length > 0);
}

export async function searchLaws(oc: string, query: string): Promise<LawSearchHit[]> {
  const res = await fetch(buildLawSearchUrl(oc, query), {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`법령 API 오류 (HTTP ${res.status})`);
  const data: unknown = await res.json();
  return parseLawSearch(data);
}
