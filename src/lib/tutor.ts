/**
 * AI 튜터 지식 검색. 등록된 조문·카드·문제·논술 자료에서 질문과
 * 관련 있는 조각만 골라 근거로 제시하고, 근거가 없으면 없다고 말한다.
 *
 * 배치 66: infiniflow/ragflow(Apache-2.0)는 Docker Compose 별도 서버
 * 플랫폼(Go 백엔드·Elasticsearch/Infinity·MySQL·MinIO, 권장 4코어/
 * 16GB/50GB, LLM·임베딩 API 키 필요)이라 Vercel 앱에 넣을 작은 TS
 * 모듈이 없다. 코드는 복사하지 않고 원칙만 경량 자체 구현했다:
 * 구조 단위 청킹(조문 항 단위), 추적 가능한 인용(발췌·출처·탭 이동),
 * multiple recall(종류별 예약 슬롯) + fused re-ranking(IDF·길이 정규화·
 * 정확 일치 부스트·MMR 근접 중복 제거). 임베딩·유료 AI는 켜지 않는다.
 *
 * 감사 실측(질문 8개 인용 40건): 카드 21·조문 14·2차 4·1차 1.
 * 1차는 근거의 78%인데 인용 2.5%였고 중복 카드가 상위를 독점했다.
 */

export type SnippetKind = "조문" | "암기 카드" | "1차 문제" | "2차 문제";
export type SnippetTab = "law" | "cards" | "quiz" | "essay";

export interface KnowledgeSnippet {
  id: string;
  kind: SnippetKind;
  title: string;
  body: string;
  /** 조문 개정일·확인일, 기출 연도·출처 등 최신성·출처 표시 */
  meta?: string;
  /** 인용에서 해당 탭으로 이동하기 위한 목적지 (배치 66) */
  tab?: SnippetTab;
  /** 조문 원문 출처 주소 (배치 66) */
  sourceUrl?: string;
}

export interface RankedSnippet extends KnowledgeSnippet {
  score: number;
  citation: string;
  /** 일치 구간 중심 발췌 한 줄~몇 줄 (배치 66, 청크 가시화) */
  excerpt: string;
}

/** 클라이언트·서버 공통 인용 상한. 배치 66에서 8건으로 통일했다. */
export const TUTOR_SNIPPET_LIMIT = 8;

const STOP = new Set(["은", "는", "이", "가", "을", "를", "의", "에", "에서", "으로", "와", "과", "도", "뭐", "무엇", "어떻게", "왜", "설명", "알려줘", "해줘"]);

/** 어느 문서에나 나오는 일반 토큰은 IDF와 별개로 감점한다(배치 66). */
const GENERIC = new Set([
  "차이", "기준", "경우", "대한", "관한", "관련", "설명", "내용", "규정",
  "문제", "다음", "옳은", "옳지", "않은", "것은", "경우에", "따라", "의하여",
  "있는", "없는", "한다", "된다", "하여야", "할수", "수있는", "정하는",
]);

const PARTICLES = [
  "에서는", "에서", "으로", "에게", "까지", "부터", "이라", "라는", "이며",
  "이고", "이나", "거나", "은", "는", "이", "가", "을", "를", "의", "에",
  "와", "과", "도", "만", "로", "랑",
];
const QUESTION_SUFFIX = /(뭔가요|무엇인가요|인가요|하나요|되나요|인가|뭐예요|뭡니까|입니까|합니까|됩니까|주세요|알려주세요)$/;

/** 조사·질문 어미를 떼어 자연어 질문 토큰을 본문과 맞춘다(배치 76). */
export function stripParticle(word: string): string {
  let w = word.replace(QUESTION_SUFFIX, "");
  for (const p of PARTICLES) {
    if (w.length > p.length + 1 && w.endsWith(p)) { w = w.slice(0, -p.length); break; }
  }
  return w;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[가-힣a-z0-9]{2,}/g) ?? [])
    .map(stripParticle)
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

/** 조문 본문을 항(①②… 또는 줄) 단위 청크로 나눈다(배치 66). */
export function chunkStatuteBody(body: string): string[] {
  const text = body.trim();
  if (!text) return [];
  const byParagraph = text
    .split(/(?=[①②③④⑤⑥⑦⑧⑨⑩])|\n+/)
    .map((c) => c.trim())
    .filter(Boolean);
  return byParagraph.length > 0 ? byParagraph : [text];
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * 일치 구간 중심 발췌. 조문은 가장 많이 맞은 항 청크를, 그 외는
 * 첫 일치 위치 전후 문맥을 보여줘 뒤쪽 항에서 맞은 내용도 전달한다.
 */
export function excerptFor(
  snippet: Pick<KnowledgeSnippet, "kind" | "body">,
  tokens: string[],
  maxLength = 320,
): string {
  const body = snippet.body ?? "";
  if (!body) return "";
  if (snippet.kind === "조문") {
    const chunks = chunkStatuteBody(body);
    let best = chunks[0] ?? body;
    let bestHits = -1;
    for (const chunk of chunks) {
      const lower = chunk.toLowerCase();
      const hits = tokens.reduce((n, t) => n + (lower.includes(t) ? 1 : 0), 0);
      if (hits > bestHits) { bestHits = hits; best = chunk; }
    }
    const text = collapse(best);
    return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
  }
  const lower = body.toLowerCase();
  let at = -1;
  for (const t of tokens) {
    const i = lower.indexOf(t);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  if (at < 0) {
    const text = collapse(body);
    return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
  }
  const start = Math.max(0, at - 70);
  const text = collapse(body.slice(start, start + maxLength));
  return `${start > 0 ? "…" : ""}${text}${start + maxLength < body.length ? "…" : ""}`;
}

function tokenSet(s: KnowledgeSnippet): Set<string> {
  return new Set(tokenize(`${s.title} ${s.body.slice(0, 400)}`));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

/** 종류별 최소 보장 슬롯(multiple recall). 나머지는 점수 경쟁. */
const RESERVED: Record<SnippetKind, number> = {
  "조문": 2, "암기 카드": 2, "1차 문제": 2, "2차 문제": 1,
};

export function rankSnippets(
  question: string,
  snippets: KnowledgeSnippet[],
  limit = TUTOR_SNIPPET_LIMIT,
): RankedSnippet[] {
  const tokens = [...new Set(tokenize(question))];
  if (tokens.length === 0 || snippets.length === 0) return [];
  const cap = Math.max(1, Math.min(limit, TUTOR_SNIPPET_LIMIT));

  // IDF: 전체 근거에서 흔한 토큰일수록 가중치를 낮춘다.
  const df = new Map<string, number>();
  const lowered = snippets.map((s) => ({
    s,
    title: s.title.toLowerCase(),
    body: s.body.toLowerCase(),
  }));
  for (const t of tokens) {
    let n = 0;
    for (const row of lowered) {
      if (row.title.includes(t) || row.body.includes(t)) n += 1;
    }
    df.set(t, n);
  }
  const idf = (t: string) =>
    Math.log(1 + snippets.length / (1 + (df.get(t) ?? 0)));
  // 질문 속 조문번호(제126조 등)는 정확 일치 부스트 대상이다.
  const articleRefs = question.match(/제\s*\d+\s*조(?:의\s*\d+)?/g)?.map((r) =>
    r.replace(/\s+/g, ""),
  ) ?? [];

  const scored = lowered
    .map(({ s, title, body }) => {
      let score = 0;
      for (const t of tokens) {
        const w = idf(t) * (GENERIC.has(t) ? 0.25 : 1);
        if (title.includes(t)) score += 3 * w;
        let idx = body.indexOf(t);
        let hits = 0;
        while (idx >= 0 && hits < 3) {
          hits += 1;
          idx = body.indexOf(t, idx + t.length);
        }
        score += hits * w;
      }
      // 길이 정규화: 긴 본문이 토큰을 많이 품는 것만으로 이기지 않게.
      if (score > 0) score /= Math.sqrt(Math.max(1, body.length / 500));
      for (const ref of articleRefs) {
        if (title.replace(/\s+/g, "").includes(ref)) score += 12;
        else if (body.replace(/\s+/g, "").includes(ref)) score += 4;
      }
      if (s.kind === "조문" && score > 0) score += 0.5;
      return { ...s, score, citation: "", excerpt: "" };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return [];

  // 종류별 예약 슬롯 먼저 채우고, 나머지는 MMR로 근접 중복을 피하며 경쟁.
  const selected: typeof scored = [];
  const selectedIds = new Set<string>();
  const sets = new Map(scored.map((s) => [s.id, tokenSet(s)]));
  const isNearDuplicate = (cand: (typeof scored)[number], threshold: number) =>
    selected.some(
      (sel) => jaccard(sets.get(cand.id)!, sets.get(sel.id)!) >= threshold,
    );
  const take = (cand: (typeof scored)[number]) => {
    selected.push(cand);
    selectedIds.add(cand.id);
  };
  for (const kind of Object.keys(RESERVED) as SnippetKind[]) {
    let taken = 0;
    for (const cand of scored) {
      if (taken >= RESERVED[kind] || selected.length >= cap) break;
      if (cand.kind !== kind || selectedIds.has(cand.id)) continue;
      if (taken > 0 && isNearDuplicate(cand, 0.75)) continue;
      take(cand);
      taken += 1;
    }
  }
  for (const cand of scored) {
    if (selected.length >= cap) break;
    if (selectedIds.has(cand.id)) continue;
    // MMR: 이미 뽑힌 것과 너무 비슷하면 건너뛴다(중복 카드 독점 방지).
    if (isNearDuplicate(cand, 0.7)) continue;
    take(cand);
  }
  // 중복 제거로 자리가 남아도 중복 인용으로 채우지 않는다.
  // 근거가 너무 적을 때만(3건 미만) 남은 후보로 최소치를 채운다.
  for (const cand of scored) {
    if (selected.length >= Math.min(cap, 3)) break;
    if (!selectedIds.has(cand.id)) take(cand);
  }

  return selected
    .sort((a, b) => b.score - a.score)
    .map((s, i) => ({
      ...s,
      citation: `S${i + 1}`,
      excerpt: excerptFor(s, tokens),
    }));
}

/** 답변 인용 사후 검증: 없는 번호와 인용 누락을 표시한다(배치 66). */
export interface CitationCheck {
  cited: string[];
  unknown: string[];
  missing: string[];
  ok: boolean;
}

export function verifyCitations(
  answer: string,
  ranked: Pick<RankedSnippet, "citation">[],
): CitationCheck {
  const cited = [...new Set([...answer.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]))];
  const valid = new Set(ranked.map((r) => r.citation));
  const unknown = cited.filter((c) => !valid.has(c));
  const missing = ranked.map((r) => r.citation).filter((c) => !cited.includes(c));
  return { cited, unknown, missing, ok: unknown.length === 0 && (ranked.length === 0 || cited.length > 0) };
}

/** 검증 결과를 사용자에게 보여줄 한 줄. 문제 없으면 빈 문자열. */
export function citationWarning(check: CitationCheck): string {
  const parts: string[] = [];
  if (check.unknown.length > 0) {
    parts.push(`근거 목록에 없는 인용 번호(${check.unknown.join(", ")})가 답변에 있어 해당 주장은 확인이 필요합니다.`);
  }
  if (check.cited.length === 0 && check.missing.length > 0) {
    parts.push("답변에 출처 번호 인용이 없어 근거 대조가 어렵습니다. 아래 근거 자료를 직접 확인하세요.");
  }
  return parts.join(" ");
}

export function buildTutorPrompt(question: string, ranked: RankedSnippet[]): string {
  const sources = ranked
    .map(
      (s) =>
        `[${s.citation}] (${s.kind}) ${s.title}${s.meta ? ` · ${s.meta}` : ""}${s.sourceUrl ? ` · 출처 ${s.sourceUrl}` : ""}\n${(s.excerpt || s.body).slice(0, 1200)}`,
    )
    .join("\n\n");
  return [
    "당신은 감정평가사 수험생의 학습 튜터입니다. 아래 등록 자료를 근거로만 답하세요.",
    "규칙: 주장마다 [S1]처럼 출처 번호를 붙이세요. 자료에 없는 내용은 추측하지 말고 '등록 자료에서 확인되지 않습니다'라고 말하세요. 조문 개정일이 오래됐으면 최신 원문 확인이 필요하다고 덧붙이세요.",
    "답변은 '법령 근거'와 'AI 판단' 두 축으로 나누세요. 법령 근거에는 조문·기출 등 등록 자료에서 직접 확인되는 내용만 출처 번호와 함께 쓰고, AI 판단에는 암기법·헷갈리는 지점 같은 해석을 쓰되 근거 자료에 없는 법령 내용을 새로 만들지 마세요.",
    "관련 자격 기출이나 예시 목차·해설(공식 아님)이 근거에 섞여 있으면 그 출처를 밝혀 감정평가사 공식 자료와 구분하세요.",
    "답은 핵심 개념, 시험에서 헷갈리는 지점, 한 줄 암기법 순서로 간결하게 쓰세요.",
    "",
    `등록 자료:\n${sources || "(관련 자료 없음)"}`,
    "",
    `질문: ${question}`,
  ].join("\n");
}

/** AI 키가 없을 때의 추출형 답변. 자료 원문을 그대로 보여줘 근거를 속이지 않는다. */
export function extractiveAnswer(question: string, ranked: RankedSnippet[]): string {
  if (ranked.length === 0) {
    return [
      `질문 "${question}"와(과) 관련 있는 등록 자료를 찾지 못했습니다.`,
      "",
      "법령 근거: 등록 자료에서 확인되지 않습니다.",
      "AI 판단: 법령 탭에 조문을 등록하거나 암기 카드를 만들면, 그 자료를 근거로 답할 수 있습니다. AI 키나 로컬 AI를 연결하면 자료를 바탕으로 설명도 생성합니다.",
    ].join("\n");
  }
  const lines = [
    "AI가 연결되지 않아 등록 자료에서 관련 부분을 그대로 찾았습니다.",
    "",
    "법령 근거:",
  ];
  for (const s of ranked) {
    lines.push(`**[${s.citation}] ${s.title}** (${s.kind}${s.meta ? ` · ${s.meta}` : ""})`);
    lines.push(s.excerpt || s.body.slice(0, 600));
    lines.push("");
  }
  lines.push("AI 판단: 위 발췌는 등록 자료 원문입니다. 조문은 출처 주소에서 최신 원문을 확인하세요.");
  return lines.join("\n").trim();
}

/**
 * 로컬 AI(Magnitude 등 OpenAI 호환 엔드포인트) 주소 검증.
 * 소유자가 환경변수로 지정하지만, 클라우드 메타데이터 주소와 자격증명 포함
 * URL은 막아 서버가 내부 자원을 긁는 통로가 되지 않게 한다.
 */
export function normalizeLocalAiBaseUrl(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (
    host === "metadata.google.internal" ||
    host.startsWith("169.254.") ||
    host === "fd00:ec2::254"
  ) {
    return null;
  }
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path === "/" ? "" : path}`;
}

export function localAiChatUrl(baseUrl: string): string {
  return baseUrl.endsWith("/v1")
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`;
}
