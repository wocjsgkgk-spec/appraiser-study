import type { Attempt, Question, Subject1, WrongNote } from "./types.ts";
import { SUBJECTS_1 } from "./types.ts";

export interface SubjectStat {
  subject: Subject1;
  total: number;
  correct: number;
  /** 0-100, 풀이가 없으면 null */
  accuracy: number | null;
  /** 정답률이 40% 미만이면 과락 위험(과목 40점 미만 기준에 대응) */
  failRisk: boolean;
}

export function subjectStats(attempts: Attempt[]): SubjectStat[] {
  return SUBJECTS_1.map((subject) => {
    const mine = attempts.filter((a) => a.subject === subject);
    const correct = mine.filter((a) => a.correct).length;
    const accuracy =
      mine.length === 0 ? null : Math.round((correct / mine.length) * 100);
    return {
      subject,
      total: mine.length,
      correct,
      accuracy,
      failRisk: accuracy !== null && accuracy < 40,
    };
  });
}

/** 풀이 결과를 오답 노트에 반영한다. 틀리면 수집, 맞히면 졸업 처리. */
export function applyAttemptToWrongNotes(
  notes: WrongNote[],
  questionId: string,
  correct: boolean,
  at: string,
): WrongNote[] {
  const existing = notes.find((n) => n.questionId === questionId);
  if (!correct) {
    if (existing) {
      return notes.map((n) =>
        n.questionId === questionId
          ? { ...n, wrongCount: n.wrongCount + 1, lastWrongAt: at, graduated: false }
          : n,
      );
    }
    return [...notes, { questionId, wrongCount: 1, lastWrongAt: at, graduated: false }];
  }
  if (existing && !existing.graduated) {
    return notes.map((n) =>
      n.questionId === questionId ? { ...n, graduated: true } : n,
    );
  }
  return notes;
}

export function activeWrongQuestions(
  questions: Question[],
  notes: WrongNote[],
): Question[] {
  const active = new Set(
    notes.filter((n) => !n.graduated).map((n) => n.questionId),
  );
  return questions.filter((q) => active.has(q.id));
}
