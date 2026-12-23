// 배치 42: 공개 자료 팩 분포 감사(얇은 단원·정답 위치·출처 누락).
// 순수 로직만 둔다. 법령 탭 팩 카드 안 접이식 점검 표시와 테스트가 쓴다.

import type { Card, EssayQuestion, Question, Statute } from "./types";

export interface PackAudit {
  statutes: number;
  cards: number;
  questions: number;
  essays: number;
  /** 정답 위치(1~5번)별 연습 문제 수. */
  answerIndexCounts: number[];
  /** 연습 문제가 1개뿐인 과목/단원(다음 수집 우선순위). */
  thinUnits: string[];
  /** 중복 id·앞면·지문 수 합계. */
  duplicates: number;
  /** 출처·확인일·해설 근거가 비어 있는 항목 수 합계. */
  missingBasis: number;
}

function duplicateCount(values: string[]): number {
  return values.length - new Set(values).size;
}

export function packAudit(
  statutes: Statute[],
  cards: Card[],
  questions: Question[],
  essays: EssayQuestion[],
): PackAudit {
  const answerIndexCounts = [0, 0, 0, 0, 0];
  for (const q of questions) {
    if (q.answerIndex >= 0 && q.answerIndex < 5) {
      answerIndexCounts[q.answerIndex] += 1;
    }
  }
  const unitCounts = new Map<string, number>();
  for (const q of questions) {
    const key = `${q.subject}/${q.unit ?? "단원 없음"}`;
    unitCounts.set(key, (unitCounts.get(key) ?? 0) + 1);
  }
  const thinUnits = [...unitCounts.entries()]
    .filter(([, n]) => n <= 1)
    .map(([key]) => key)
    .sort();
  const duplicates =
    duplicateCount(statutes.map((s) => s.id)) +
    duplicateCount(statutes.map((s) => `${s.lawName}|${s.article}`)) +
    duplicateCount(cards.map((c) => c.id)) +
    duplicateCount(cards.map((c) => c.front)) +
    duplicateCount(questions.map((q) => q.id)) +
    duplicateCount(questions.map((q) => q.stem)) +
    duplicateCount(essays.map((e) => e.id)) +
    duplicateCount(essays.map((e) => e.title));
  const missingBasis =
    statutes.filter((s) => !s.sourceUrl || !s.checkedAt || !s.body).length +
    cards.filter((c) => !/확인|출처/.test(c.back)).length +
    questions.filter(
      (q) => !q.stem.includes("[연습용]") || !q.explanation || q.choices.length !== 5,
    ).length +
    essays.filter(
      (e) =>
        !e.rubric.some((r) => r.axis === "law" && r.legalBasis) ||
        !e.rubric.some((r) => r.axis === "ai"),
    ).length;
  return {
    statutes: statutes.length,
    cards: cards.length,
    questions: questions.length,
    essays: essays.length,
    answerIndexCounts,
    thinUnits,
    duplicates,
    missingBasis,
  };
}
