/**
 * 무료 로컬 LLM 브라우저 직접 연동.
 *
 * 배포 서버(Vercel)는 사용자 PC의 localhost에 닿지 못하므로, 로컬 LLM은
 * 이 앱을 연 브라우저가 직접 호출하는 방식이 기본이다. 앱을 연 기기와
 * 같은 PC에서 Ollama·LM Studio·llama.cpp가 돌고 있으면 과금 없이 작은
 * 작업을 맡길 수 있다. 서버 환경변수 방식(LOCAL_AI_*)은 자체 호스팅·
 * 터널 주소일 때만 동작하는 보조 경로로 유지한다.
 *
 * 원칙: 로컬 LLM 결과는 초안·정리용이다. 채점 근거(법령 조문 등)로 쓰지
 * 않으며, 근거 없는 감점 금지 원칙은 그대로 유지한다.
 */
import { localAiChatUrl, normalizeLocalAiBaseUrl } from "./tutor.ts";

export interface LocalLlmPreset {
  id: string;
  label: string;
  baseUrl: string;
  /** 사용자가 따라 할 설치·실행 안내 */
  guide: string;
  /** 추천 소형 모델 예시 (한국어 가능, 무료) */
  modelHint: string;
}

export const LOCAL_LLM_PRESETS: LocalLlmPreset[] = [
  {
    id: "ollama",
    label: "Ollama (무료, 권장)",
    baseUrl: "http://localhost:11434",
    guide:
      "ollama.com에서 설치 후 터미널에서 `ollama pull qwen2.5:7b` 로 모델을 받고, 이 앱 주소에서 호출이 막히면 환경변수 OLLAMA_ORIGINS에 이 앱 주소를 넣어 Ollama를 다시 시작하세요.",
    modelHint: "qwen2.5:7b, llama3.1:8b, gemma3:4b 등",
  },
  {
    id: "lmstudio",
    label: "LM Studio (무료)",
    baseUrl: "http://localhost:1234",
    guide:
      "LM Studio에서 모델을 내려받아 불러온 뒤 Developer 탭에서 로컬 서버를 켜세요. CORS 허용(Enable CORS)을 켜야 브라우저에서 호출됩니다.",
    modelHint: "불러온 모델명이 그대로 표시됩니다",
  },
  {
    id: "llamacpp",
    label: "llama.cpp 서버 (무료)",
    baseUrl: "http://localhost:8080",
    guide:
      "`llama-server -m 모델.gguf --port 8080` 로 실행하세요. OpenAI 호환 /v1 경로를 제공합니다.",
    modelHint: "서버에 올린 모델명",
  },
  {
    id: "ds4",
    label: "ds4 / DwarfStar (고사양 로컬, 선택)",
    baseUrl: "http://localhost:8000",
    guide:
      "antirez/ds4는 DeepSeek 등 대형 모델을 Metal·CUDA·ROCm에서 돌리는 네이티브 엔진입니다. 64GB 이상 메모리급 하드웨어와 베타 품질이 전제라 일반 PC에는 Ollama가 맞습니다. ds4-server를 실행한 뒤 주소가 다르면 직접 고치세요.",
    modelHint: "ds4-server에 올린 모델명",
  },
  {
    id: "custom",
    label: "직접 입력 (터널·자체 호스팅 포함)",
    baseUrl: "",
    guide:
      "OpenAI 호환 /v1/chat/completions를 제공하는 주소면 됩니다. 다른 기기에서 쓰려면 터널(예: Cloudflare Tunnel)이나 자체 호스팅 주소가 필요합니다.",
    modelHint: "제공자가 알려주는 모델명",
  },
];

export interface LocalLlmSettings {
  presetId: string;
  baseUrl: string;
  model: string;
  /** 튜터 질문 시 브라우저 로컬 LLM을 먼저 시도할지 */
  useForTutor: boolean;
}

export const DEFAULT_LOCAL_LLM: LocalLlmSettings = {
  presetId: "ollama",
  baseUrl: "http://localhost:11434",
  model: "",
  useForTutor: true,
};

export const LOCAL_LLM_STORAGE_KEY = "appraiser-study-local-llm-v1";

/** 저장된 설정을 안전하게 정규화한다. 손상 값은 기본값으로 되돌린다. */
export function normalizeLocalLlmSettings(raw: unknown): LocalLlmSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_LOCAL_LLM };
  const r = raw as Record<string, unknown>;
  const preset = LOCAL_LLM_PRESETS.find((p) => p.id === r.presetId);
  return {
    presetId: preset ? preset.id : DEFAULT_LOCAL_LLM.presetId,
    baseUrl:
      typeof r.baseUrl === "string" && r.baseUrl.trim()
        ? r.baseUrl.trim().slice(0, 300)
        : DEFAULT_LOCAL_LLM.baseUrl,
    model: typeof r.model === "string" ? r.model.trim().slice(0, 200) : "",
    useForTutor: r.useForTutor !== false,
  };
}

export function loadLocalLlmSettings(): LocalLlmSettings {
  try {
    const raw = localStorage.getItem(LOCAL_LLM_STORAGE_KEY);
    return normalizeLocalLlmSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_LOCAL_LLM };
  }
}

export function saveLocalLlmSettings(settings: LocalLlmSettings): void {
  try {
    localStorage.setItem(
      LOCAL_LLM_STORAGE_KEY,
      JSON.stringify(normalizeLocalLlmSettings(settings)),
    );
  } catch {
    // 저장 실패 시에도 이번 화면에서는 쓸 수 있게 조용히 넘어간다.
  }
}

/** 브라우저에서 호출할 주소 검증. 메타데이터·자격증명 포함 주소는 막는다. */
export function normalizeBrowserLocalUrl(raw: string): string | null {
  return normalizeLocalAiBaseUrl(raw);
}

export function localModelsUrl(baseUrl: string): string {
  return baseUrl.endsWith("/v1") ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
}

export { localAiChatUrl };

/**
 * https로 열린 앱에서 http 사설 IP를 부르면 혼합 콘텐츠로 막힐 수 있다.
 * localhost·127.0.0.1은 신뢰 출처로 취급돼 보통 허용된다.
 */
export function mixedContentWarning(baseUrl: string, pageProtocol: string): string {
  if (pageProtocol !== "https:") return "";
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return "";
  }
  if (url.protocol !== "http:") return "";
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return "";
  return "https 앱에서 http 사설 IP 주소는 브라우저 혼합 콘텐츠 정책으로 막힐 수 있습니다. 같은 PC의 localhost를 쓰거나 https 터널 주소를 쓰세요.";
}

/** OpenAI 호환 /v1/models와 Ollama /api/tags 응답에서 모델명을 뽑는다. */
export function parseModelNames(data: unknown): string[] {
  if (!data || typeof data !== "object") return [];
  const names: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && v.trim() && !names.includes(v.trim())) {
      names.push(v.trim());
    }
  };
  const d = data as { data?: unknown; models?: unknown };
  if (Array.isArray(d.data)) {
    for (const item of d.data) {
      if (item && typeof item === "object") push((item as { id?: unknown }).id);
    }
  }
  if (Array.isArray(d.models)) {
    for (const item of d.models) {
      if (item && typeof item === "object") {
        const m = item as { name?: unknown; id?: unknown };
        push(m.name ?? m.id);
      }
    }
  }
  return names.slice(0, 100);
}

export type LocalTaskId =
  | "summarize"
  | "card-draft"
  | "explain-easy"
  | "outline-draft"
  | "wrong-note";

export interface LocalTask {
  id: LocalTaskId;
  label: string;
  placeholder: string;
}

export const LOCAL_TASKS: LocalTask[] = [
  {
    id: "summarize",
    label: "자료 요약",
    placeholder: "조문·해설·강의 메모를 붙여 넣으세요. 핵심만 추려드립니다.",
  },
  {
    id: "card-draft",
    label: "암기 카드 초안",
    placeholder: "외울 내용을 붙여 넣으세요. 앞면(질문)/뒷면(답) 카드 초안을 만듭니다.",
  },
  {
    id: "explain-easy",
    label: "쉽게 풀어 설명",
    placeholder: "어려운 개념이나 해설을 붙여 넣으세요.",
  },
  {
    id: "outline-draft",
    label: "논술 목차 초안",
    placeholder: "2차 문제 지문을 붙여 넣으세요. 목차 뼈대 초안만 만듭니다.",
  },
  {
    id: "wrong-note",
    label: "오답 이유 정리",
    placeholder: "틀린 문제와 내 선택, 정답 해설을 붙여 넣으세요.",
  },
];

const DRAFT_RULE =
  "규칙: 결과는 학습용 초안입니다. 법령 조문 번호·판례를 새로 지어내지 말고, 입력에 없는 근거는 '확인 필요'로 표시하세요. 채점이나 합격 판단은 하지 마세요.";

export function buildLocalTaskPrompt(taskId: LocalTaskId, input: string): string {
  const body = input.trim().slice(0, 6000);
  const head: Record<LocalTaskId, string> = {
    summarize:
      "감정평가사 수험 자료를 요약하세요. 핵심 개념 5개 이내, 시험에서 헷갈리는 지점, 한 줄 암기법 순서로 간결하게 쓰세요.",
    "card-draft":
      "아래 내용으로 암기 카드 초안을 만드세요. 각 카드는 '앞면: 질문'과 '뒷면: 답' 한 쌍으로, 최대 8장까지만 만드세요.",
    "explain-easy":
      "아래 내용을 처음 배우는 사람도 이해하게 쉽게 풀어 설명하세요. 비유는 한 개만 쓰고, 마지막에 시험용 한 줄 정리를 붙이세요.",
    "outline-draft":
      "아래 2차 논술 문제의 목차 뼈대 초안만 만드세요. 쟁점 순서와 각 목차에서 다룰 키워드만 적고, 답안 본문은 쓰지 마세요.",
    "wrong-note":
      "아래 오답을 정리하세요. 틀린 이유, 다음에 볼 신호, 한 줄 교훈 순서로 쓰세요.",
  };
  return [head[taskId], DRAFT_RULE, "", "입력:", body].join("\n");
}

/** 브라우저에서 로컬 LLM 채팅을 호출한다. 실패하면 오류를 던진다. */
export async function callBrowserLocalLlm(
  settings: LocalLlmSettings,
  prompt: string,
  timeoutMs = 120_000,
): Promise<{ text: string; tokensIn: number; tokensOut: number }> {
  const base = normalizeBrowserLocalUrl(settings.baseUrl);
  if (!base) throw new Error("로컬 LLM 주소 형식이 올바르지 않습니다.");
  if (!settings.model.trim()) throw new Error("로컬 LLM 모델을 먼저 선택하세요.");
  const res = await fetch(localAiChatUrl(base), {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: settings.model.trim(),
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
    }),
  });
  if (!res.ok) throw new Error(`로컬 LLM HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new Error("로컬 LLM이 빈 응답을 보냈습니다.");
  return {
    text,
    tokensIn: data.usage?.prompt_tokens ?? 0,
    tokensOut: data.usage?.completion_tokens ?? 0,
  };
}

/** 연결 테스트: 모델 목록을 가져온다. */
export async function fetchLocalModels(
  baseUrl: string,
  timeoutMs = 10_000,
): Promise<string[]> {
  const base = normalizeBrowserLocalUrl(baseUrl);
  if (!base) throw new Error("로컬 LLM 주소 형식이 올바르지 않습니다.");
  const res = await fetch(localModelsUrl(base), {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`로컬 LLM HTTP ${res.status}`);
  return parseModelNames(await res.json());
}
