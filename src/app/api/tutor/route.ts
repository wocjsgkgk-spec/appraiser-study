import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, isAuthed } from "@/lib/auth";
import { callAi, hasAiProvider } from "@/lib/aiCall";
import {
  buildTutorPrompt,
  extractiveAnswer,
  rankSnippets,
  type KnowledgeSnippet,
} from "@/lib/tutor";

/**
 * AI 튜터 라우트. 브라우저에 등록된 조문·카드·문제를 근거 자료로 받아
 * 관련 조각만 골라 답한다. AI가 없거나 실패하면 추출형 답변으로 대체한다.
 */

const KINDS = new Set(["조문", "암기 카드", "1차 문제", "2차 문제"]);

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
      meta: typeof s.meta === "string" ? s.meta.slice(0, 120) : undefined,
    }));
}

export async function POST(req: Request) {
  const store = await cookies();
  if (!isAuthed(store.get(AUTH_COOKIE)?.value)) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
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
  const ranked = rankSnippets(question, sanitizeSnippets(body?.snippets));
  const citations = ranked.map((s) => ({
    citation: s.citation,
    kind: s.kind,
    title: s.title,
    meta: s.meta ?? "",
  }));

  if (!hasAiProvider()) {
    return NextResponse.json({
      answer: extractiveAnswer(question, ranked),
      citations,
      usage: { provider: "extractive", tokensIn: 0, tokensOut: 0 },
      note: "AI가 연결되지 않아 등록 자료에서 찾은 원문을 보여줍니다.",
    });
  }

  try {
    const outcome = await callAi(buildTutorPrompt(question, ranked), false);
    return NextResponse.json({
      answer: outcome.text,
      citations,
      usage: {
        provider: outcome.provider,
        tokensIn: outcome.tokensIn,
        tokensOut: outcome.tokensOut,
      },
    });
  } catch (e) {
    return NextResponse.json({
      answer: extractiveAnswer(question, ranked),
      citations,
      usage: { provider: "extractive", tokensIn: 0, tokensOut: 0 },
      note: `AI 호출 실패(${e instanceof Error ? e.message : "오류"})로 등록 자료 원문을 보여줍니다.`,
    });
  }
}
