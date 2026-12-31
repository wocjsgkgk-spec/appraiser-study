import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, authBlock, usageLimits } from "@/lib/auth";
import { serverAiGuard, serverAiRecordTokens, serverAiRefundCall } from "@/lib/aiGuard";
import { normalizeAiGrade, ruleBasedGrade } from "@/lib/grading";
import { buildGradePrompt, normalizePromptVariant } from "@/lib/promptLab";
import type { EssayQuestion } from "@/lib/types";
import { AiCallError, callAi, hasAiProvider, hasPaidAiProvider } from "@/lib/aiCall";

/**
 * AI 채점 라우트.
 * 제공자 순서(무료 우선): 로컬 AI(Magnitude 등) -> Gemini -> Anthropic -> OpenAI
 * 키가 없거나 호출이 실패하면 규칙 기반 자가 채점으로 대체하고 참고용으로 표시한다.
 * 과금은 자동 활성화되지 않는다. 키를 넣는 것은 사용자의 선택이다.
 */

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const store = await cookies();
  const block = authBlock(store.get(AUTH_COOKIE)?.value);
  if (block) {
    return NextResponse.json({ error: block.error }, { status: block.status });
  }
  const body = (await req.json().catch(() => null)) as {
    essay?: EssayQuestion;
    answerText?: string;
    variant?: string;
  } | null;
  if (!body?.essay || typeof body.answerText !== "string" || !body.answerText.trim()) {
    return NextResponse.json(
      { error: "essay와 answerText가 필요합니다." },
      { status: 400 },
    );
  }
  // 깨진 기준표·과대 입력이 채점 로직을 무너뜨리거나 비용을 키우지 않게 막는다.
  if (
    !Array.isArray(body.essay.rubric) || body.essay.rubric.length === 0 || body.essay.rubric.length > 30 ||
    body.essay.rubric.some((r) => !r || typeof r.name !== "string" || typeof r.maxScore !== "number" || !Number.isFinite(r.maxScore) || r.maxScore <= 0 || r.maxScore > 1000 || !Array.isArray(r.keywords) || r.keywords.length > 50 || r.keywords.some((k) => typeof k !== "string" || k.length > 100)) ||
    body.answerText.length > 60000 || String(body.essay.prompt ?? "").length > 20000
  ) {
    return NextResponse.json(
      { error: "채점기준표 형식이 올바르지 않거나 답안이 너무 깁니다(최대 6만 자)." },
      { status: 400 },
    );
  }
  const { essay, answerText } = body;
  const prompt = buildGradePrompt(essay, answerText, normalizePromptVariant(body.variant));

  // 배치 75: 서버 가드(인스턴스 메모리, 최선 노력형). 한도 초과 시
  // 과금 호출 없이 규칙 기반 채점으로 폴백한다.
  const guard = hasPaidAiProvider() ? serverAiGuard(usageLimits()) : { ok: true, reason: undefined };
  if (!hasAiProvider() || !guard.ok) {
    return NextResponse.json({
      grade: ruleBasedGrade(essay, answerText),
      usage: { provider: "rule-based", tokensIn: 0, tokensOut: 0 },
      note: guard.reason ?? "AI 키가 없어 규칙 기반 자가 채점(참고용)으로 채점했습니다.",
    });
  }

  try {
    const outcome = await callAi(prompt, true);
    if (!outcome.paidAttempted) serverAiRefundCall();
    serverAiRecordTokens((outcome.attemptedTokensIn ?? outcome.tokensIn) + (outcome.attemptedTokensOut ?? outcome.tokensOut));
    const grade = normalizeAiGrade(extractJson(outcome.text), essay, outcome.provider);
    if (!grade) {
      // 배치 75: 해석 실패해도 성공한 호출의 토큰은 기록에 남긴다.
      return NextResponse.json({
        grade: ruleBasedGrade(essay, answerText),
        usage: { provider: outcome.provider, tokensIn: outcome.tokensIn, tokensOut: outcome.tokensOut },
        note: "AI 응답을 해석하지 못해 규칙 기반 자가 채점(참고용)으로 대체했습니다.",
      });
    }
    return NextResponse.json({
      grade,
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
      grade: ruleBasedGrade(essay, answerText),
      usage: { provider: "rule-based", tokensIn: 0, tokensOut: 0 },
      note: `AI 채점 실패(${e instanceof Error ? e.message : "오류"})로 규칙 기반 자가 채점(참고용)으로 대체했습니다.`,
    });
  }
}
