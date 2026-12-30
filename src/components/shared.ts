import type { AppState, EssayQuestion, GradeResult } from "@/lib/types";
// nanoid 6.0.2 (MIT, https://github.com/ai/nanoid) 버전 고정 — 충돌 적은 식별자
import { nanoid } from "nanoid";
import type { PromptVariantId } from "@/lib/promptLab";
import { fetchWithTimeout, FETCH_TIMEOUTS } from "@/lib/batch77";

export interface UpdateOptions {
  /**
   * 배치 65: 저장 디바운스(400ms)를 건너뛰고 즉시 저장한다.
   * 동기화 다운로드·가져오기·복원 같은 교체 작업에만 쓴다.
   */
  immediate?: boolean;
}

/**
 * 상태 업데이트. fn은 적용 시점 최신 상태를 받아 정확히 한 번
 * 호출된다(교체 작업의 스냅샷 캡처가 이 계약에 의존한다).
 * 다른 탭 최신본을 먼저 불러와야 하면 그 완료 Promise를 돌려준다.
 */
export type Updater = (
  fn: (s: AppState) => AppState,
  options?: UpdateOptions,
) => Promise<void> | void;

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
  const res = await fetchWithTimeout("/api/grade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ essay, answerText, variant }),
  }, FETCH_TIMEOUTS.grade);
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
