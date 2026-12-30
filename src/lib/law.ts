import { fetchWithTimeout, FETCH_TIMEOUTS } from "./batch77.ts";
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
      sourceUrl: lawSourceUrl(r["법령상세링크"]),
    }))
    .filter((h) => h.lawName.length > 0);
}

export async function searchLaws(oc: string, query: string): Promise<LawSearchHit[]> {
  const res = await fetchWithTimeout(buildLawSearchUrl(oc, query), {
    headers: { Accept: "application/json" },
    cache: "no-store",
  }, FETCH_TIMEOUTS.serverExternal);
  if (!res.ok) throw new Error(`법령 API 오류 (HTTP ${res.status})`);
  const data: unknown = await res.json();
  return parseLawSearch(data);
}

/** 상세링크가 상대경로면 도메인을 붙이고, 이미 절대 URL이면 그대로 쓴다. */
function lawSourceUrl(link: unknown): string {
  const value = typeof link === "string" ? link.trim() : "";
  if (!value) return "https://www.law.go.kr";
  if (/^https?:\/\//.test(value)) return value;
  return `https://www.law.go.kr${value.startsWith("/") ? "" : "/"}${value}`;
}

export interface LawArticle {
  lawName: string;
  /** 예: 제2조(정의), 제2조의2(…) */
  article: string;
  title: string;
  body: string;
  /** yyyy-mm-dd (모르면 빈 문자열) */
  promulgatedAt: string;
  effectiveAt: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function text(v: unknown): string {
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
}

/** 20240101 -> 2024-01-01. 이미 하이픈 형태면 그대로, 그 외는 빈 문자열. */
export function formatLawDate(v: unknown): string {
  const raw = text(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

/** 항/호/목 중첩에서 본문 줄을 순서대로 모은다. */
function collectLines(node: unknown, depth: number, out: string[]): void {
  if (depth > 4) return;
  const rows = Array.isArray(node) ? node : node ? [node] : [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    for (const key of ["항내용", "호내용", "목내용"]) {
      const line = text(row[key]);
      if (line) out.push(line);
    }
    collectLines(row["호"], depth + 1, out);
    collectLines(row["목"], depth + 1, out);
  }
}

/**
 * lawService.do JSON 응답에서 조문 목록을 방어적으로 파싱한다.
 * 기대 형태: { 법령: { 기본정보: {...}, 조문: { 조문단위: [...] } } }
 * 장·절 제목(조문여부=전문)은 제외하고, 형태가 다르면 빈 배열을 돌려준다.
 */
export function parseLawArticles(data: unknown): LawArticle[] {
  if (!isRecord(data)) return [];
  const root = isRecord(data["법령"]) ? data["법령"] : data;
  const basic = isRecord(root["기본정보"]) ? root["기본정보"] : {};
  const lawName = text(basic["법령명_한글"]) || text(basic["법령명한글"]) || text(basic["법령명"]);
  const promulgatedAt = formatLawDate(basic["공포일자"]);
  const effectiveAt = formatLawDate(basic["시행일자"]);
  const articleRoot = isRecord(root["조문"]) ? root["조문"] : {};
  const units = articleRoot["조문단위"];
  const rows = Array.isArray(units) ? units : units ? [units] : [];

  const articles: LawArticle[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const kind = text(row["조문여부"]);
    if (kind && kind !== "조문") continue; // 장·절 등 제목 행 제외
    const head = text(row["조문내용"]);
    const number = text(row["조문번호"]);
    const branch = text(row["조문가지번호"]);
    const title = text(row["조문제목"]);
    let article = "";
    if (number && number !== "0") {
      article = `제${number}조${branch && branch !== "0" ? `의${branch}` : ""}${title ? `(${title})` : ""}`;
    } else {
      const m = head.match(/^제\d+조(?:의\d+)?(?:\([^)]*\))?/);
      if (!m) continue;
      article = m[0];
    }
    const lines: string[] = [];
    if (head) lines.push(head);
    const sub: string[] = [];
    collectLines(row["항"], 0, sub);
    for (const line of sub) {
      // 조문내용에 이미 포함된 줄은 중복으로 넣지 않는다.
      if (!lines.some((existing) => existing.includes(line))) lines.push(line);
    }
    const body = lines.join("\n").trim();
    if (!body) continue;
    articles.push({ lawName, article, title, body, promulgatedAt, effectiveAt });
  }
  return articles;
}

/** 법령 ID 형식 검증. 경로·쿼리 주입을 막기 위해 영숫자와 -_ 만 허용한다. */
export function isValidLawId(lawId: string): boolean {
  return /^[0-9A-Za-z_-]{1,30}$/.test(lawId);
}

export async function fetchLawArticles(oc: string, lawId: string): Promise<LawArticle[]> {
  const res = await fetchWithTimeout(buildLawDetailUrl(oc, lawId), {
    headers: { Accept: "application/json" },
    cache: "no-store",
  }, FETCH_TIMEOUTS.serverExternal);
  if (!res.ok) throw new Error(`법령 API 오류 (HTTP ${res.status})`);
  const data: unknown = await res.json();
  return parseLawArticles(data);
}
