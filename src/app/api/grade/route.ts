import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, isAuthed } from "@/lib/auth";
import { normalizeAiGrade, ruleBasedGrade, splitParagraphs } from "@/lib/grading";
import type { EssayQuestion } from "@/lib/types";

/**
 * AI 채점 라우트.
 * 키 확인 순서(무료 우선): GEMINI_API_KEY -> ANTHROPIC_API_KEY -> OPENAI_API_KEY
 * 키가 없거나 호출이 실패하면 규칙 기반 자가 채점으로 대체하고 참고용으로 표시한다.
 * 과금은 자동 활성화되지 않는다. 키를 넣는 것은 사용자의 선택이다.
 */

interface AiOutcome {
  provider: string;
  text: string;
  tokensIn: number;
  tokensOut: number;
}

function buildPrompt(essay: EssayQuestion, answerText: string): string {
  const paragraphs = splitParagraphs(answerText)
    .map((p, i) => `[문단 ${i}] ${p}`)
    .join("\n\n");
  const rubric = essay.rubric
    .map(
      (r) =>
        `- rubricId=${r.id}, 항목=${r.name}, 배점=${r.maxScore}, 축=${r.axis === "law" ? "법령 근거" : "AI 판단"}, 키워드=${r.keywords.join("/")}${r.legalBasis ? `, 근거=${r.legalBasis}` : ""}`,
    )
    .join("\n");
  return [
    "당신은 감정평가사 2차 논술 답안 채점자입니다. 아래 채점기준표로 항목별 채점하세요.",
    "규칙: 법령 근거 항목은 근거 조문을 제시할 수 있을 때만 감점하고, 제시할 수 없으면 needsCheck=true로 표시하세요. 근거 없는 감점은 금지합니다.",
    "반드시 아래 JSON만 출력하세요(설명 문장 금지).",
    '{"items":[{"rubricId":"r1","score":0,"reason":"근거","legalBasis":"조문","missingKeywords":[]}],"annotations":[{"paragraphIndex":0,"kind":"good|missing|law-error|structure|suggestion","axis":"law|ai","text":"첨삭","suggestion":"개선 문장","scoreImpact":0,"needsCheck":false}],"summary":"총평"}',
    "",
    `문제: ${essay.title}\n${essay.prompt}`,
    "",
    `채점기준표:\n${rubric}`,
    "",
    `답안(문단 번호 포함):\n${paragraphs}`,
  ].join("\n");
}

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

async function callGemini(prompt: string): Promise<AiOutcome> {
  const key = (process.env.GEMINI_API_KEY ?? "").trim();
  const model = (process.env.GEMINI_MODEL ?? "").trim() || "gemini-2.0-flash";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  return {
    provider: "gemini",
    text: data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "",
    tokensIn: data.usageMetadata?.promptTokenCount ?? 0,
    tokensOut: data.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

async function callAnthropic(prompt: string): Promise<AiOutcome> {
  const key = (process.env.ANTHROPIC_API_KEY ?? "").trim();
  const model = (process.env.ANTHROPIC_MODEL ?? "").trim() || "claude-sonnet-4-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
  const data = (await res.json()) as {
    content?: { type: string; text?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  return {
    provider: "anthropic",
    text: (data.content ?? []).map((c) => c.text ?? "").join(""),
    tokensIn: data.usage?.input_tokens ?? 0,
    tokensOut: data.usage?.output_tokens ?? 0,
  };
}

async function callOpenAi(prompt: string): Promise<AiOutcome> {
  const key = (process.env.OPENAI_API_KEY ?? "").trim();
  const model = (process.env.OPENAI_MODEL ?? "").trim() || "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  return {
    provider: "openai",
    text: data.choices?.[0]?.message?.content ?? "",
    tokensIn: data.usage?.prompt_tokens ?? 0,
    tokensOut: data.usage?.completion_tokens ?? 0,
  };
}

export async function POST(req: Request) {
  const store = await cookies();
  if (!isAuthed(store.get(AUTH_COOKIE)?.value)) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as {
    essay?: EssayQuestion;
    answerText?: string;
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
    body.essay.rubric.some((r) => !r || typeof r.name !== "string" || typeof r.maxScore !== "number" || !Number.isFinite(r.maxScore) || r.maxScore <= 0 || r.maxScore > 1000 || !Array.isArray(r.keywords)) ||
    body.answerText.length > 60000 || String(body.essay.prompt ?? "").length > 20000
  ) {
    return NextResponse.json(
      { error: "채점기준표 형식이 올바르지 않거나 답안이 너무 깁니다(최대 6만 자)." },
      { status: 400 },
    );
  }
  const { essay, answerText } = body;
  const prompt = buildPrompt(essay, answerText);

  const providers: { name: string; key: string; call: () => Promise<AiOutcome> }[] = [
    { name: "gemini", key: (process.env.GEMINI_API_KEY ?? "").trim(), call: () => callGemini(prompt) },
    { name: "anthropic", key: (process.env.ANTHROPIC_API_KEY ?? "").trim(), call: () => callAnthropic(prompt) },
    { name: "openai", key: (process.env.OPENAI_API_KEY ?? "").trim(), call: () => callOpenAi(prompt) },
  ];
  const chosen = providers.find((p) => p.key.length > 0);

  if (!chosen) {
    return NextResponse.json({
      grade: ruleBasedGrade(essay, answerText),
      usage: { provider: "rule-based", tokensIn: 0, tokensOut: 0 },
      note: "AI 키가 없어 규칙 기반 자가 채점(참고용)으로 채점했습니다.",
    });
  }

  try {
    const outcome = await chosen.call();
    const grade = normalizeAiGrade(extractJson(outcome.text), essay, outcome.provider);
    if (!grade) throw new Error("AI 응답을 해석하지 못했습니다.");
    return NextResponse.json({
      grade,
      usage: {
        provider: outcome.provider,
        tokensIn: outcome.tokensIn,
        tokensOut: outcome.tokensOut,
      },
    });
  } catch (e) {
    return NextResponse.json({
      grade: ruleBasedGrade(essay, answerText),
      usage: { provider: "rule-based", tokensIn: 0, tokensOut: 0 },
      note: `AI 채점 실패(${e instanceof Error ? e.message : "오류"})로 규칙 기반 자가 채점(참고용)으로 대체했습니다.`,
    });
  }
}
