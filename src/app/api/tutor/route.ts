import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, authBlock, usageLimits } from "@/lib/auth";
import { serverAiGuard, serverAiRecordTokens, serverAiRefundCall } from "@/lib/aiGuard";
import { AiCallError, callAi, hasAiProvider, hasPaidAiProvider } from "@/lib/aiCall";
import {
  buildTutorPrompt,
  citationWarning,
  extractiveAnswer,
  rankSnippets,
  TUTOR_SNIPPET_LIMIT,
  verifyCitations,
  type KnowledgeSnippet,
  type RankedSnippet,
} from "@/lib/tutor";

/**
 * AI 튜터 라우트. 브라우저에 등록된 조문·카드·문제를 근거 자료로 받아
 * 관련 조각만 골라 답한다. AI가 없거나 실패하면 추출형 답변으로 대체한다.
 */

const KINDS = new Set(["조문", "암기 카드", "1차 문제", "2차 문제"]);
const TABS = new Set(["law", "cards", "quiz", "essay"]);

function sanitizeSnippets(raw: unknown): KnowledgeSnippet[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 300)
    .filter(
      (s): s is KnowledgeSnippet =>
        !!s &&
        typeof s === "object" &&
        typeof (s as KnowledgeSnippet).title === "string" &&
        typeof (s as KnowledgeSnippet).body === "string" &&
        KINDS.has((s as KnowledgeSnippet).kind),
    )
    .map((s, i) => ({
      id: typeof s.id === "string" ? s.id.slice(0, 80) : `snippet-${i}`,
      kind: s.kind,
      title: s.title.slice(0, 200),
      body: s.body.slice(0, 4000),
      meta: typeof s.meta === "string" ? s.meta.slice(0, 200) : undefined,
      tab: TABS.has(s.tab as string) ? s.tab : undefined,
      sourceUrl:
        typeof s.sourceUrl === "string" && /^https?:\/\//.test(s.sourceUrl)
          ? s.sourceUrl.slice(0, 500)
          : undefined,
    }));
}

export async function POST(req: Request) {
  const store = await cookies();
  const block = authBlock(store.get(AUTH_COOKIE)?.value);
  if (block) {
    return NextResponse.json({ error: block.error }, { status: block.status });
  }
  const body = (await req.json().catch(() => null)) as {
    question?: string;
    snippets?: unknown;
  } | null;
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 1000) {
    return NextResponse.json(
      { error: "질문을 1,000자 이내로 입력하세요." },
      { status: 400 },
    );
  }
  // 배치 66: 클라이언트 8건/서버 5건 재순위화 불일치를 8건으로 통일.
  const ranked = rankSnippets(
    question,
    sanitizeSnippets(body?.snippets),
    TUTOR_SNIPPET_LIMIT,
  );
  const citations = ranked.map((s: RankedSnippet) => ({
    citation: s.citation,
    kind: s.kind,
    title: s.title,
    meta: s.meta ?? "",
    excerpt: s.excerpt,
    tab: s.tab ?? "",
    sourceUrl: s.sourceUrl ?? "",
  }));

  const guard = hasPaidAiProvider() ? serverAiGuard(usageLimits()) : { ok: true, reason: undefined };
  if (!hasAiProvider() || !guard.ok) {
    return NextResponse.json({
      answer: extractiveAnswer(question, ranked),
      citations,
      usage: { provider: "extractive", tokensIn: 0, tokensOut: 0 },
      note: guard.reason ?? "AI가 연결되지 않아 등록 자료에서 찾은 원문을 보여줍니다.",
    });
  }

  try {
    const outcome = await callAi(buildTutorPrompt(question, ranked), false);
    if (!outcome.paidAttempted) serverAiRefundCall();
    serverAiRecordTokens((outcome.attemptedTokensIn ?? outcome.tokensIn) + (outcome.attemptedTokensOut ?? outcome.tokensOut));
    // 배치 66: 답변 인용 사후 검증. 없는 번호·인용 누락을 표시한다.
    const warning = citationWarning(verifyCitations(outcome.text, ranked));
    return NextResponse.json({
      answer: outcome.text,
      ...(warning ? { note: warning } : {}),
      citations,
      usage: {
        provider: outcome.provider,
        tokensIn: outcome.tokensIn,
        tokensOut: outcome.tokensOut,
      },
    });
  } catch (e) {
    // 배치 80(P2): 실패해도 시도한 유료 토큰은 가드에 기록하고,
    // 로컬만 시도했으면 예약한 호출 수를 돌려준다(성공 경로와 동일).
    if (e instanceof AiCallError) {
      if (!e.paidAttempted) serverAiRefundCall();
      serverAiRecordTokens(e.attemptedTokensIn + e.attemptedTokensOut);
    }
    return NextResponse.json({
      answer: extractiveAnswer(question, ranked),
      citations,
      usage: { provider: "extractive", tokensIn: 0, tokensOut: 0 },
      note: `AI 호출 실패(${e instanceof Error ? e.message : "오류"})로 등록 자료 원문을 보여줍니다.`,
    });
  }
}
