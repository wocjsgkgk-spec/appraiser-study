/**
 * AI 제공자 호출 (서버 전용).
 * 순서: 로컬 AI(Magnitude 등 OpenAI 호환, 무료·기기 내) -> Gemini -> Anthropic -> OpenAI.
 * 로컬 AI는 LOCAL_AI_BASE_URL과 LOCAL_AI_MODEL이 모두 있을 때만 시도한다.
 * 배포 서버(Vercel)는 사용자 PC의 localhost에 닿지 못하므로, 로컬 AI는
 * 자체 호스팅이나 터널 주소일 때 동작한다. 실패하면 다음 제공자로 넘어간다.
 */
import { localAiChatUrl, normalizeLocalAiBaseUrl } from "./tutor.ts";

export interface AiOutcome {
  provider: string;
  text: string;
  tokensIn: number;
  tokensOut: number;
  /** 배치 78: 폴백으로 시도한 유료 제공자까지 합친 토큰(가드 기록용) */
  attemptedTokensIn?: number;
  attemptedTokensOut?: number;
  /** 유료 제공자를 실제로 시도했는지(로컬만 성공하면 false) */
  paidAttempted?: boolean;
}

/**
 * 배치 80(P2): 전부 실패해도 시도한 유료 토큰을 잃지 않는다.
 * 빈 응답으로 넘어간 제공자는 토큰이 과금됐는데, 예전에는 마지막
 * 오류만 던져 라우트 가드 기록에서 그 토큰이 빠졌다.
 */
export class AiCallError extends Error {
  readonly attemptedTokensIn: number;
  readonly attemptedTokensOut: number;
  readonly paidAttempted: boolean;

  constructor(
    message: string,
    attempted: { tokensIn: number; tokensOut: number; paidAttempted: boolean },
  ) {
    super(message);
    this.name = "AiCallError";
    this.attemptedTokensIn = attempted.tokensIn;
    this.attemptedTokensOut = attempted.tokensOut;
    this.paidAttempted = attempted.paidAttempted;
  }
}

const TIMEOUT_MS = 60_000;
/** 배치 78: 전체 마감. 클라이언트 채점 타임아웃(150초)보다 짧게 둔다. */
export const AI_TOTAL_DEADLINE_MS = 120_000;
/** 배치 75: 전 제공자 출력 상한 통일(호출당 비용 상한). */
export const AI_MAX_OUTPUT_TOKENS = 4096;

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

async function callLocal(prompt: string, jsonMode: boolean, timeoutMs: number = TIMEOUT_MS): Promise<AiOutcome> {
  const base = normalizeLocalAiBaseUrl(env("LOCAL_AI_BASE_URL"));
  const model = env("LOCAL_AI_MODEL");
  if (!base || !model) throw new Error("로컬 AI 주소·모델 미설정");
  const key = env("LOCAL_AI_API_KEY");
  const res = await fetch(localAiChatUrl(base), {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({
      model,
      max_tokens: AI_MAX_OUTPUT_TOKENS,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`로컬 AI HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  return {
    provider: "local",
    text: data.choices?.[0]?.message?.content ?? "",
    tokensIn: data.usage?.prompt_tokens ?? 0,
    tokensOut: data.usage?.completion_tokens ?? 0,
  };
}

async function callGemini(prompt: string, jsonMode: boolean, timeoutMs: number = TIMEOUT_MS): Promise<AiOutcome> {
  const model = env("GEMINI_MODEL") || "gemini-2.0-flash";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "Content-Type": "application/json", "x-goog-api-key": env("GEMINI_API_KEY") },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: AI_MAX_OUTPUT_TOKENS, ...(jsonMode ? { responseMimeType: "application/json" } : {}) },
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

async function callAnthropic(prompt: string, timeoutMs: number = TIMEOUT_MS): Promise<AiOutcome> {
  const model = env("ANTHROPIC_MODEL") || "claude-sonnet-4-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env("ANTHROPIC_API_KEY"),
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: AI_MAX_OUTPUT_TOKENS,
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

async function callOpenAi(prompt: string, jsonMode: boolean, timeoutMs: number = TIMEOUT_MS): Promise<AiOutcome> {
  const model = env("OPENAI_MODEL") || "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env("OPENAI_API_KEY")}`,
    },
    body: JSON.stringify({
      model,
      max_tokens: AI_MAX_OUTPUT_TOKENS,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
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

export interface ProviderAttempt {
  name: string;
  configured: boolean;
  call: (prompt: string, jsonMode: boolean, timeoutMs?: number) => Promise<AiOutcome>;
}

export function aiProviders(): ProviderAttempt[] {
  return [
    {
      name: "local",
      configured:
        normalizeLocalAiBaseUrl(env("LOCAL_AI_BASE_URL")) !== null &&
        env("LOCAL_AI_MODEL").length > 0,
      call: callLocal,
    },
    { name: "gemini", configured: env("GEMINI_API_KEY").length > 0, call: callGemini },
    { name: "anthropic", configured: env("ANTHROPIC_API_KEY").length > 0, call: (p, _json, timeoutMs) => callAnthropic(p, timeoutMs) },
    { name: "openai", configured: env("OPENAI_API_KEY").length > 0, call: callOpenAi },
  ];
}

/**
 * 설정된 제공자를 순서대로 시도한다. 전부 실패하면 마지막 오류를 던진다.
 * 배치 78: 전체 마감 안에서만 다음 제공자를 시도하고, 빈 응답으로
 * 넘어간 유료 제공자의 토큰도 합쳐 돌려준다(가드 누락 방지).
 */
export async function callAi(prompt: string, jsonMode: boolean): Promise<AiOutcome> {
  const configured = aiProviders().filter((p) => p.configured);
  if (configured.length === 0) throw new Error("AI 제공자 미설정");
  const deadline = Date.now() + AI_TOTAL_DEADLINE_MS;
  let lastError: unknown = null;
  let attemptedIn = 0;
  let attemptedOut = 0;
  let paidAttempted = false;
  for (const provider of configured) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      lastError = new Error("AI 전체 마감 시간을 넘겨 중단했습니다.");
      break;
    }
    if (provider.name !== "local") paidAttempted = true;
    try {
      const outcome = await provider.call(prompt, jsonMode, Math.min(TIMEOUT_MS, remaining));
      if (provider.name !== "local") {
        attemptedIn += outcome.tokensIn;
        attemptedOut += outcome.tokensOut;
      }
      if (outcome.text.trim()) {
        return { ...outcome, attemptedTokensIn: attemptedIn, attemptedTokensOut: attemptedOut, paidAttempted };
      }
      lastError = new Error(`${provider.name} 빈 응답`);
    } catch (e) {
      lastError = e;
    }
  }
  // 배치 80: 실패 경로에서도 시도 토큰·유료 시도 여부를 실어 던진다.
  // HTTP 오류 응답에는 사용량이 없어 그 제공자 토큰은 셀 수 없지만,
  // 빈 응답으로 넘어간 제공자의 토큰은 여기서 보존된다.
  throw new AiCallError(
    lastError instanceof Error ? lastError.message : "AI 호출 실패",
    { tokensIn: attemptedIn, tokensOut: attemptedOut, paidAttempted },
  );
}

export function hasAiProvider(): boolean {
  return aiProviders().some((p) => p.configured);
}

/** 배치 78: 과금 가드는 유료 제공자가 설정됐을 때만 적용한다(로컬 제외). */
export function hasPaidAiProvider(): boolean {
  return aiProviders().some((p) => p.configured && p.name !== "local");
}
