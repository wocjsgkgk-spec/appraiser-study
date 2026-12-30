import type { Question } from "./types.ts";

/**
 * 해설 메모 판정·필터·커버리지 (배치 61·62 로직, 배치 67 분리).
 *
 * 원래 batch61.ts에 데이터 행과 함께 있었는데, 튜터 근거 빌더
 * (batch39)가 isThinExplanationMemo 하나 때문에 데이터 행까지
 * 첫 로드 번들에 끌고 왔다. 로직만 이 모듈에 두고 batch61.ts는
 * 재수출로 호환을 유지한다.
 */

export type ExplanationFilter = "all" | "with" | "without" | "thin";

/** 직접 작성 해설 메모가 붙은 문항인지 판정한다(공식 해설 아님 표시 기준). */
export function hasExplanationMemo(q: Pick<Question, "explanation">): boolean {
  return (q.explanation ?? "").includes("직접 작성 해설 메모");
}

/**
 * 배치 62: 메모는 있지만 정답 근거 없이 일반 안내만 있는 문항.
 * 감사에서 391문항이 이 유형이라 커버리지가 실제보다 좋아 보였다.
 */
export function isThinExplanationMemo(q: Pick<Question, "explanation">): boolean {
  const text = q.explanation ?? "";
  if (!hasExplanationMemo(q)) return false;
  return (
    text.includes("관련 문항입니다. 법령 탭 조문 원문에서 요건을 확인") ||
    text.includes("요건을 확인하고 각 보기와 대조하세요")
  );
}

export function applyExplanationFilter<T extends Pick<Question, "explanation" | "source">>(
  list: T[],
  filter: ExplanationFilter,
): T[] {
  if (filter === "all") return list;
  // 배치 69: 라벨이 "기출" 기준이므로 연습·사용자·관련 자격 문제는
  // 해설 유무 필터에서 제외한다(전부 "해설 없음"으로 분류되던 문제).
  const official = list.filter((q) => q.source === undefined || q.source === "official");
  if (filter === "with") return official.filter(hasExplanationMemo);
  if (filter === "without") return official.filter((q) => !hasExplanationMemo(q));
  return official.filter(isThinExplanationMemo);
}

export function explanationFilterLabel(filter: ExplanationFilter): string {
  switch (filter) {
    case "with": return "해설 있는 기출만";
    case "without": return "해설 없는 기출만";
    case "thin": return "해설 보강 필요만";
    default: return "해설 전체";
  }
}

export interface ExplanationCoverage {
  subject: string;
  total: number;
  withMemo: number;
  withoutMemo: number;
  percent: number;
}

/** 공식 기출(source="official") 기준 과목별 해설 메모 커버리지. */
export function explanationCoverage(questions: Question[]): ExplanationCoverage[] {
  const by = new Map<string, { total: number; withMemo: number }>();
  for (const q of questions) {
    if (q.source !== "official") continue;
    const row = by.get(q.subject) ?? { total: 0, withMemo: 0 };
    row.total += 1;
    if (hasExplanationMemo(q)) row.withMemo += 1;
    by.set(q.subject, row);
  }
  return [...by.entries()].map(([subject, row]) => ({
    subject,
    total: row.total,
    withMemo: row.withMemo,
    withoutMemo: row.total - row.withMemo,
    percent: row.total > 0 ? Math.round((row.withMemo / row.total) * 100) : 0,
  }));
}
