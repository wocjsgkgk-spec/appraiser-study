import type { Attempt, Confidence, Question, Subject1, WrongNote } from "./types.ts";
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

/**
 * 배치 67: 관련 자격 기출 풀이는 감정평가사 과목 통계·준비도·약점
 * 판정에 섞지 않는다(배치 59 분리 원칙). 삭제된 문제의 기록은 출처를
 * 알 수 없어 그대로 둔다.
 */
export function coreAttempts(attempts: Attempt[], questions: Question[]): Attempt[] {
  const relatedIds = new Set(
    questions.filter((q) => q.source === "related").map((q) => q.id),
  );
  if (relatedIds.size === 0) return attempts;
  return attempts.filter((a) => !relatedIds.has(a.questionId));
}

export function subjectStats(attempts: Attempt[], questions?: Question[]): SubjectStat[] {
  const core = questions ? coreAttempts(attempts, questions) : attempts;
  return SUBJECTS_1.map((subject) => {
    const mine = core.filter((a) => a.subject === subject);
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

/**
 * 풀이 결과를 오답 노트에 반영한다 (PRD 6.3).
 * 틀리면 수집, 애매·찍음으로 맞혀도 수집(uncertain), 확실히 맞히면 졸업.
 * 확신도를 안 넘기면 확실로 취급해 기존 동작을 유지한다.
 */
export function applyAttemptToWrongNotes(
  notes: WrongNote[],
  questionId: string,
  correct: boolean,
  at: string,
  confidence?: Confidence,
): WrongNote[] {
  const existing = notes.find((n) => n.questionId === questionId);
  if (!correct) {
    if (existing) {
      return notes.map((n) =>
        n.questionId === questionId
          ? { ...n, wrongCount: n.wrongCount + 1, lastWrongAt: at, graduated: false, uncertain: false, correctStreak: 0 }
          : n,
      );
    }
    return [...notes, { questionId, wrongCount: 1, lastWrongAt: at, graduated: false, correctStreak: 0 }];
  }
  const uncertain = confidence === "vague" || confidence === "guess";
  if (uncertain) {
    if (existing) {
      return notes.map((n) =>
        n.questionId === questionId
          ? { ...n, graduated: false, uncertain: true, correctStreak: (n.correctStreak ?? 0) + 1 }
          : n,
      );
    }
    return [...notes, { questionId, wrongCount: 0, lastWrongAt: at, graduated: false, uncertain: true, correctStreak: 1 }];
  }
  if (existing && !existing.graduated) {
    return notes.map((n) =>
      n.questionId === questionId
        ? { ...n, graduated: true, uncertain: false, correctStreak: (n.correctStreak ?? 0) + 1 }
        : n,
    );
  }
  return notes;
}

/** 애매·찍음으로 맞혀 아직 졸업하지 못한 문제 */
export function uncertainQuestions(questions: Question[], notes: WrongNote[]): Question[] {
  const ids = new Set(notes.filter((n) => !n.graduated && n.uncertain).map((n) => n.questionId));
  return questions.filter((q) => ids.has(q.id));
}

export interface UnitStat { subject: Subject1; unit: string; total: number; correct: number; accuracy: number | null; questions: number; }

/** 단원별 정답률·등록 분포 (약한 단원 순 정렬은 호출 측) */
export function unitStats(questions: Question[], attempts: Attempt[]): UnitStat[] {
  // 배치 67: 관련 자격 기출의 단원·풀이는 감정평가사 단원 통계에서 제외한다.
  const coreQuestions = questions.filter((q) => q.source !== "related");
  const byId = new Map(coreQuestions.map((q) => [q.id, q]));
  const map = new Map<string, UnitStat>();
  const key = (s: string, u: string) => `${s}|${u}`;
  for (const q of coreQuestions) {
    const unit = q.unit?.trim() || "(단원 미지정)";
    const cur = map.get(key(q.subject, unit)) ?? { subject: q.subject, unit, total: 0, correct: 0, accuracy: null, questions: 0 };
    cur.questions++; map.set(key(q.subject, unit), cur);
  }
  for (const a of coreAttempts(attempts, questions)) {
    const q = byId.get(a.questionId);
    const unit = q?.unit?.trim() || "(단원 미지정)";
    const cur = map.get(key(a.subject, unit)) ?? { subject: a.subject, unit, total: 0, correct: 0, accuracy: null, questions: 0 };
    cur.total++; if (a.correct) cur.correct++;
    map.set(key(a.subject, unit), cur);
  }
  return [...map.values()].map((u) => ({ ...u, accuracy: u.total ? Math.round((u.correct / u.total) * 100) : null }));
}

/** 결정적 셔플 (무작위 풀이 모드, seed 고정 가능) */
export function shuffled<T>(items: T[], seed = 1): T[] {
  let s = seed >>> 0 || 1;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  return items.map((item) => ({ item, r: rand() })).sort((a, b) => a.r - b.r).map((x) => x.item);
}

/**
 * 보기 표시 순서(배치 37): 문제 id와 세션 씨앗으로 결정적으로 섞는다.
 * 팩 연습 문제는 정답이 2번에 몰려(58개 중 35개) 위치만 외우면 맞히는
 * 왜곡이 있어, 세션이 바뀔 때마다 보기 위치가 달라지게 한다.
 * 반환값은 표시 순서대로의 원래 보기 번호다. 풀이 기록(selected)은
 * 원래 번호로 저장해 기존 기록·모의 초안과 호환을 유지한다.
 * 같은 순서가 나오면 한 칸 돌려 원래 순서와 같아지지 않게 한다.
 */
export function choiceOrder(questionId: string, count: number, seed: number): number[] {
  const base = Array.from({ length: Math.max(0, count) }, (_, i) => i);
  if (base.length < 2) return base;
  let h = (seed >>> 0) || 1;
  for (let i = 0; i < questionId.length; i++) {
    h = ((h * 31) + questionId.charCodeAt(i)) >>> 0;
  }
  const order = shuffled(base, h || 1);
  if (order.every((v, i) => v === i)) order.push(order.shift()!);
  return order;
}

/** 오답 문제를 암기 카드 초안으로 (PRD 6.4 자동 생성) */
export function wrongToCard(q: Question): { front: string; back: string; kind: string } {
  return {
    front: `[${q.subject}${q.unit ? `·${q.unit}` : ""}] ${q.stem}`,
    back: `정답: ${(q.acceptedAnswers?.length ? q.acceptedAnswers : [q.answerIndex]).map((a) => `${a + 1}. ${q.choices[a] ?? ""}`).join(" / ")}${q.explanation ? `\n해설: ${q.explanation}` : ""}`,
    kind: "오답 복습",
  };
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
