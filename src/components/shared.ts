import type { AppState, EssayQuestion, GradeResult } from "@/lib/types";
// nanoid 6.0.2 (MIT, https://github.com/ai/nanoid) 버전 고정 — 충돌 적은 식별자
import { nanoid } from "nanoid";
import type { PromptVariantId } from "@/lib/promptLab";

export type Updater = (fn: (s: AppState) => AppState) => void;

export function uid(): string {
  return nanoid(12);
}

export const AXIS_LABEL = { law: "법령 근거", ai: "AI 판단" } as const;

export const ANNOTATION_LABEL: Record<string, string> = {
  good: "잘 쓴 부분",
  missing: "쟁점 누락",
  "law-error": "법규 확인",
  structure: "구성·표현",
  suggestion: "개선 제안",
};

export interface GradeResponse {
  grade: GradeResult;
  usage?: { provider: string; tokensIn: number; tokensOut: number };
  note?: string;
}

/** /api/grade 호출 공통 처리. 실패하면 오류 메시지를 던진다. */
export async function gradeEssayViaApi(
  essay: EssayQuestion,
  answerText: string,
  variant: PromptVariantId = "balanced",
): Promise<GradeResponse> {
  const res = await fetch("/api/grade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ essay, answerText, variant }),
  });
  const data = (await res.json()) as {
    grade?: GradeResult;
    usage?: GradeResponse["usage"];
    note?: string;
    error?: string;
  };
  if (!res.ok || !data.grade) {
    throw new Error(data.error ?? "채점에 실패했습니다.");
  }
  return { grade: data.grade, usage: data.usage, note: data.note };
}
