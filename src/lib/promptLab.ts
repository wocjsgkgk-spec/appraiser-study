/**
 * 프롬프트 실험 (배치 20).
 *
 * google-research/harness2는 Apache-2.0이지만 Python 연구 프레임워크로,
 * Vertex AI 비용과 제한 없는 네트워크 접근을 전제해 학습 앱에 코드를
 * 벤더링할 수 없다. 대신 "프롬프트·구성을 바꿔 실험하고 안정성을
 * 측정한다"는 개념만 앱에 맞게 구현했다.
 *
 * 채점 프롬프트 변형 3종을 고를 수 있게 하고, 같은 답안을 다른 변형으로
 * 재채점하면 기존 재채점 편차 표시로 안정성을 비교할 수 있다. 어떤
 * 변형이든 법령 근거·근거 없는 감점 금지 원칙은 공통으로 유지한다.
 */
import { splitParagraphs } from "./grading.ts";
import type { EssayQuestion } from "./types.ts";

export type PromptVariantId = "balanced" | "evidence" | "concise";

export interface PromptVariant {
  id: PromptVariantId;
  label: string;
  description: string;
  /** 채점 프롬프트에 덧붙는 지시 */
  gradeInstruction: string;
  /** 작은 작업·분류 프롬프트에 덧붙는 지시 */
  taskInstruction: string;
}

export const PROMPT_VARIANTS: PromptVariant[] = [
  {
    id: "balanced",
    label: "기본 (균형)",
    description: "지금까지의 채점 방식입니다. 근거와 표현을 함께 봅니다.",
    gradeInstruction: "항목별 근거를 한두 문장으로 제시하세요.",
    taskInstruction: "핵심과 헷갈리는 지점을 균형 있게 정리하세요.",
  },
  {
    id: "evidence",
    label: "근거 강화",
    description: "법령 근거와 답안 문단 인용을 더 엄격히 요구합니다. 감점 근거가 분명해지는 대신 첨삭이 길어질 수 있습니다.",
    gradeInstruction:
      "모든 감점은 답안의 어느 문단이 왜 부족한지 인용해 설명하세요. 법령 근거 항목은 조문명을 반드시 적고, 적을 수 없으면 감점하지 말고 needsCheck=true로 표시하세요. 키워드가 있어도 적용이 틀리면 그 이유를 적으세요.",
    taskInstruction:
      "각 항목마다 입력의 어느 부분에서 그렇게 판단했는지 짧게 근거를 붙이세요. 근거를 댈 수 없으면 '확인 필요'로 표시하세요.",
  },
  {
    id: "concise",
    label: "간결",
    description: "첨삭을 짧게 받아 빠르게 훑을 때 씁니다. 세부 근거는 줄어들 수 있습니다.",
    gradeInstruction:
      "첨삭은 항목당 한 문장 이내로 짧게 쓰세요. 잘 쓴 부분은 최대 2개까지만 적으세요.",
    taskInstruction: "결과를 최대한 짧게, 핵심만 한 줄씩 쓰세요.",
  },
];

export function normalizePromptVariant(raw: unknown): PromptVariantId {
  return PROMPT_VARIANTS.some((v) => v.id === raw)
    ? (raw as PromptVariantId)
    : "balanced";
}

export function promptVariant(id: PromptVariantId): PromptVariant {
  return PROMPT_VARIANTS.find((v) => v.id === id) ?? PROMPT_VARIANTS[0];
}

/** 작은 작업·분류 프롬프트에 변형 지시를 덧붙인다. */
export function applyVariantToPrompt(prompt: string, id: PromptVariantId): string {
  if (id === "balanced") return prompt;
  return `${prompt}\n추가 지시: ${promptVariant(id).taskInstruction}`;
}

/** 2차 논술 채점 프롬프트. 변형과 무관하게 근거 원칙은 공통이다. */
export function buildGradePrompt(
  essay: EssayQuestion,
  answerText: string,
  variantId: PromptVariantId = "balanced",
): string {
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
    promptVariant(variantId).gradeInstruction,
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
