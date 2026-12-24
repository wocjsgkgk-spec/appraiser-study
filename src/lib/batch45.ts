// 배치 45: 팩 건강도와 다음 보강 단원 추천(순수 로직).
// 법령 탭 팩 분포 점검 접이식과 테스트가 쓴다.

import type { PackAudit } from "./batch42";
import type { Question, Statute } from "./types";

export interface PackHealth {
  /** 0~100. 중복·근거 누락·얇은 단원·정답 편중을 감점한다. */
  score: number;
  label: string;
  /** 정답 위치 최대-최소 격차. */
  answerSpread: number;
}

/** 팩 감사 결과로 건강도를 계산한다. 자료가 늘어도 같은 기준으로 비교한다. */
export function packHealth(audit: PackAudit): PackHealth {
  const counts = audit.answerIndexCounts;
  const spread = counts.length ? Math.max(...counts) - Math.min(...counts) : 0;
  const totalQuestions = Math.max(1, audit.questions);
  const skewPenalty = Math.min(20, Math.round((spread / totalQuestions) * 100));
  const score = Math.max(
    0,
    100 -
      audit.duplicates * 10 -
      audit.missingBasis * 5 -
      audit.thinUnits.length * 2 -
      skewPenalty,
  );
  const label =
    score >= 90 ? "균형 양호" : score >= 75 ? "보강 여지 있음" : "보강 필요";
  return { score, label, answerSpread: spread };
}

export interface NextUnit {
  subject: string;
  unit: string;
  count: number;
}

/**
 * 다음 수집·학습 우선 단원: 문제가 적은 단원부터, 같은 수면 과목·단원 순.
 * 얇은 단원(1개)이 사라진 뒤에는 2개 단원이 다음 우선순위가 된다.
 */
export function nextStudyUnits(questions: Question[], limit = 8): NextUnit[] {
  const counts = new Map<string, NextUnit>();
  for (const q of questions) {
    const unit = q.unit ?? "단원 없음";
    const key = `${q.subject}/${unit}`;
    const row = counts.get(key) ?? { subject: q.subject, unit, count: 0 };
    row.count += 1;
    counts.set(key, row);
  }
  return [...counts.values()]
    .sort(
      (a, b) =>
        a.count - b.count ||
        a.subject.localeCompare(b.subject, "ko") ||
        a.unit.localeCompare(b.unit, "ko"),
    )
    .slice(0, Math.max(0, limit));
}

/** 조문을 법령별로 세어 많은 순으로 돌려준다. */
export function statuteLawCounts(
  statutes: Statute[],
): { lawName: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of statutes) {
    counts.set(s.lawName, (counts.get(s.lawName) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([lawName, count]) => ({ lawName, count }))
    .sort((a, b) => b.count - a.count || a.lawName.localeCompare(b.lawName, "ko"));
}
