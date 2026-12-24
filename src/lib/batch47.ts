// 배치 47: 과목별 정답 위치 편중 점검(순수 로직).
// 전체 분포가 고르게 보여도 과목 안에서는 한 번호에 몰릴 수 있다
// (관계법규 2번 60%). 보기 섞기가 켜져 있으면 완화되지만, 팩 자체의
// 편중은 새 문제 정답 배치로 계속 교정해야 한다.

export interface SubjectAnswerBias {
  subject: string;
  total: number;
  counts: number[];
  /** 가장 몰린 번호(1~5)와 그 비율(0~1). */
  topPosition: number;
  topRatio: number;
  /** topRatio가 40%를 넘으면 편중 경고. */
  biased: boolean;
}

export function subjectAnswerBias(
  questions: { subject: string; answerIndex: number }[],
): SubjectAnswerBias[] {
  const bySubject = new Map<string, number[]>();
  for (const q of questions) {
    if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 4) continue;
    const counts = bySubject.get(q.subject) ?? [0, 0, 0, 0, 0];
    counts[q.answerIndex] += 1;
    bySubject.set(q.subject, counts);
  }
  return [...bySubject.entries()]
    .map(([subject, counts]) => {
      const total = counts.reduce((a, b) => a + b, 0);
      const top = Math.max(...counts);
      const topRatio = total > 0 ? top / total : 0;
      return {
        subject,
        total,
        counts,
        topPosition: counts.indexOf(top) + 1,
        topRatio,
        biased: total >= 10 && topRatio > 0.4,
      };
    })
    .sort((a, b) => b.topRatio - a.topRatio);
}
