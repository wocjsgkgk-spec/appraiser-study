import type { GradeItem, GradeResult } from "./types.ts";

/**
 * 조정 점수를 반영한 항목 최종 점수.
 * 사용자가 사유와 함께 조정한 점수가 있으면 그 값을 배점 안으로
 * 제한해 쓰고, 없으면 채점 원점수를 쓴다. 모든 통계·내보내기가
 * 같은 기준을 쓰도록 이 함수 하나로 통일한다(배치 21).
 */
export function effectiveItemScore(item: GradeItem): number {
  if (typeof item.adjustedScore === "number" && Number.isFinite(item.adjustedScore)) {
    return Math.max(0, Math.min(item.maxScore, item.adjustedScore));
  }
  if (!Number.isFinite(item.score)) return 0;
  return Math.max(0, Math.min(Math.max(0, item.maxScore), item.score));
}

/** 조정 점수를 반영한 최종 총점. 항목이 없으면 저장된 총점을 쓴다. */
export function finalGradeTotal(grade: GradeResult): number {
  if (!grade.items?.length) return Number.isFinite(grade.total) ? grade.total : 0;
  const total = grade.items.reduce((s, i) => s + effectiveItemScore(i), 0);
  return Math.round(total * 10) / 10;
}
