/**
 * AI 튜터 지식 검색 (LangBot 지식베이스 대화 개념을 앱 구조에 맞게 재구현).
 * 코드를 복사하지 않았다. 등록된 조문·카드·문제·논술 자료에서 질문과
 * 관련 있는 조각만 골라 근거로 제시하고, 근거가 없으면 없다고 말한다.
 */

export interface KnowledgeSnippet {
  id: string;
  kind: "조문" | "암기 카드" | "1차 문제" | "2차 문제";
  title: string;
  body: string;
  /** 조문 개정일 등 최신성 표시 */
  meta?: string;
}

export interface RankedSnippet extends KnowledgeSnippet {
  score: number;
  citation: string;
}

const STOP = new Set(["은", "는", "이", "가", "을", "를", "의", "에", "에서", "으로", "와", "과", "도", "뭐", "무엇", "어떻게", "왜", "설명", "알려줘", "해줘"]);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[가-힣a-z0-9]{2,}/g) ?? []).filter(
    (t) => !STOP.has(t),
  );
}

export function rankSnippets(
  question: string,
  snippets: KnowledgeSnippet[],
  limit = 5,
): RankedSnippet[] {
  const tokens = [...new Set(tokenize(question))];
  if (tokens.length === 0) return [];
  return snippets
    .map((s) => {
      const title = s.title.toLowerCase();
      const body = s.body.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (title.includes(t)) score += 3;
        let idx = body.indexOf(t);
        let hits = 0;
        while (idx >= 0 && hits < 3) {
          hits += 1;
          idx = body.indexOf(t, idx + t.length);
        }
        score += hits;
      }
      // 조문은 법령 근거라 같은 점수면 앞에 둔다.
      if (s.kind === "조문" && score > 0) score += 0.5;
      return { ...s, score, citation: "" };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(limit, 8)))
    .map((s, i) => ({ ...s, citation: `S${i + 1}` }));
}

export function buildTutorPrompt(question: string, ranked: RankedSnippet[]): string {
  const sources = ranked
    .map(
      (s) =>
        `[${s.citation}] (${s.kind}) ${s.title}${s.meta ? ` · ${s.meta}` : ""}\n${s.body.slice(0, 1500)}`,
    )
    .join("\n\n");
  return [
    "당신은 감정평가사 수험생의 학습 튜터입니다. 아래 등록 자료를 근거로만 답하세요.",
    "규칙: 주장마다 [S1]처럼 출처 번호를 붙이세요. 자료에 없는 내용은 추측하지 말고 '등록 자료에서 확인되지 않습니다'라고 말하세요. 조문 개정일이 오래됐으면 최신 원문 확인이 필요하다고 덧붙이세요.",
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
      "법령 탭에 조문을 등록하거나 암기 카드를 만들면, 그 자료를 근거로 답할 수 있습니다. AI 키나 로컬 AI를 연결하면 자료를 바탕으로 설명도 생성합니다.",
    ].join("\n");
  }
  const lines = [
    "AI가 연결되지 않아 등록 자료에서 관련 부분을 그대로 찾았습니다.",
    "",
  ];
  for (const s of ranked) {
    lines.push(`**[${s.citation}] ${s.title}** (${s.kind}${s.meta ? ` · ${s.meta}` : ""})`);
    lines.push(s.body.slice(0, 600));
    lines.push("");
  }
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
