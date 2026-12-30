import type { Attempt, Confidence, Question, Subject1, WrongNote } from "./types.ts";
import { SUBJECTS_1 } from "./types.ts";
import { addDays, todayKey } from "./cards.ts";

export interface SubjectStat {
  subject: Subject1;
  /** 연습용 샘플·직접 등록·공식 기출 합산(관련 자격 제외) */
  total: number;
  correct: number;
  /** 0-100, 풀이가 없으면 null (연습 포함) */
  accuracy: number | null;
  /** 공식 기출 풀이만 센 수치 (배치 70 분리 표기) */
  officialTotal: number;
  officialCorrect: number;
  officialAccuracy: number | null;
  /** 정답률이 40% 미만이면 과락 위험(과목 40점 미만 기준에 대응, 연습 포함 기준) */
  failRisk: boolean;
}

export type AttemptSource = NonNullable<Attempt["source"]>;

/**
 * 풀이 기록의 출처 판정 (배치 70). 기록에 스냅샷(source)이 있으면
 * 그것이 우선한다 — 문제가 삭제됐거나 팩 미적용 상태로 복원돼 현재
 * 문제 목록에 없어도, 또 문제 출처가 나중에 바뀌어도 풀이 시점
 * 출처로 센다. 스냅샷이 없는 구버전 기록만 현재 문제 목록에서
 * 역추적하고, 문제까지 없으면 출처 불명(undefined)으로 둔다.
 */
export function attemptSource(
  attempt: Attempt,
  questions?: Question[] | ReadonlyMap<string, Question>,
): AttemptSource | undefined {
  if (attempt.source) return attempt.source;
  if (!questions) return undefined;
  const q = Array.isArray(questions)
    ? questions.find((x) => x.id === attempt.questionId)
    : questions.get(attempt.questionId);
  return q?.source;
}

/**
 * 배치 67·70: 관련 자격 기출 풀이는 감정평가사 과목 통계·준비도·약점
 * 판정에 섞지 않는다(배치 59 분리 원칙). 스냅샷이 있으면 그걸로,
 * 없으면 현재 문제 목록 역추적으로 판정한다. 출처를 알 수 없는
 * 구버전 기록(문제 삭제됨)은 기존처럼 그대로 둔다.
 */
export function coreAttempts(attempts: Attempt[], questions: Question[]): Attempt[] {
  const relatedIds = new Set(
    questions.filter((q) => q.source === "related").map((q) => q.id),
  );
  return attempts.filter((a) =>
    a.source ? a.source !== "related" : !relatedIds.has(a.questionId),
  );
}

/**
 * 공식 기출 풀이만 (배치 70). 연습용 샘플·직접 등록 문제 풀이와
 * 섞인 정답률을 공식 기출 실력으로 오인하지 않게 분리해 센다.
 * 스냅샷이 없는 구버전 기록은 현재 문제 출처가 official일 때만 센다.
 */
export function officialAttempts(attempts: Attempt[], questions?: Question[]): Attempt[] {
  const officialIds = questions
    ? new Set(questions.filter((q) => q.source === "official").map((q) => q.id))
    : null;
  return attempts.filter((a) =>
    a.source ? a.source === "official" : officialIds?.has(a.questionId) ?? false,
  );
}

export function subjectStats(attempts: Attempt[], questions?: Question[]): SubjectStat[] {
  // 문제 목록이 없어도 스냅샷이 있는 관련 자격 풀이는 제외한다.
  const core = questions
    ? coreAttempts(attempts, questions)
    : attempts.filter((a) => a.source !== "related");
  const official = officialAttempts(attempts, questions);
  return SUBJECTS_1.map((subject) => {
    const mine = core.filter((a) => a.subject === subject);
    const correct = mine.filter((a) => a.correct).length;
    const accuracy =
      mine.length === 0 ? null : Math.round((correct / mine.length) * 100);
    const mineOfficial = official.filter((a) => a.subject === subject);
    const officialCorrect = mineOfficial.filter((a) => a.correct).length;
    return {
      subject,
      total: mine.length,
      correct,
      accuracy,
      officialTotal: mineOfficial.length,
      officialCorrect,
      officialAccuracy:
        mineOfficial.length === 0
          ? null
          : Math.round((officialCorrect / mineOfficial.length) * 100),
      failRisk: accuracy !== null && accuracy < 40,
    };
  });
}

/**
 * 문제 편집 시 복수·전원 정답 인정 목록 (배치 70). 정답(answerIndex)을
 * 바꾸면 옛 인정 목록이 남아 판정이 오염되므로 비운다. 정답을 안 바꾸면
 * 기존 목록을 유지한다. 폼에서 인정 보기를 다시 고른 경우에만 그 값을 쓴다.
 */
export function resolveAcceptedAnswers(
  original: Pick<Question, "answerIndex" | "acceptedAnswers">,
  nextAnswerIndex: number,
  formAccepted?: number[],
): number[] | undefined {
  const picked = formAccepted
    ? [...new Set(formAccepted.filter((n) => Number.isInteger(n) && n >= 0 && n <= 4))].sort((a, b) => a - b)
    : undefined;
  if (nextAnswerIndex !== original.answerIndex) {
    // 폼에서 명시적으로 다시 고른 목록만 인정한다(옛값 자동 유지 금지).
    return picked && picked.length > 0 ? picked : undefined;
  }
  if (picked !== undefined) return picked.length > 0 ? picked : undefined;
  return original.acceptedAnswers?.length ? [...original.acceptedAnswers] : undefined;
}

/**
 * 오답 간격 복습 사다리(배치 71). 확실 정답을 간격을 두고
 * 1일→3일→7일 뒤에 다시 확인하고, 마지막 단계를 넘기면 졸업한다.
 * 같은 세션에서 방금 틀린 문항을 맞혀 바로 졸업하던 단기 기억
 * 졸업을 막는다. 틀리면 처음(내일)으로, 애매 정답은 2일 뒤로 둔다.
 */
export const WRONG_INTERVAL_LADDER = [1, 3, 7] as const;

function wrongDue(at: string, intervalDays: number): string {
  // 배치 74: ISO 시각(UTC)의 날짜 부분을 그대로 쓰면 한국시간
  // 자정 직후 풀이가 전날 기준으로 밀린다. 현지 날짜로 환산한다.
  // 날짜만 있는 값은 그 날짜 그대로 쓴다.
  const day = /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : todayKey(new Date(at));
  return addDays(day, intervalDays);
}

/**
 * 풀이 결과를 오답 노트에 반영한다 (PRD 6.3, 배치 71 간격 복습).
 * 틀리면 수집+내일, 애매·찍음 정답은 수집+2일 뒤,
 * 확실 정답은 사다리를 한 칸 오르고 마지막 칸을 넘기면 졸업.
 * 확신도를 안 넘기면 확실로 취급한다.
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
    const schedule = { dueDate: wrongDue(at, 1), intervalDays: 1, lastReviewedAt: at };
    if (existing) {
      return notes.map((n) =>
        n.questionId === questionId
          ? { ...n, wrongCount: n.wrongCount + 1, lastWrongAt: at, graduated: false, uncertain: false, correctStreak: 0, ...schedule }
          : n,
      );
    }
    return [...notes, { questionId, wrongCount: 1, lastWrongAt: at, graduated: false, correctStreak: 0, ...schedule }];
  }
  const uncertain = confidence === "vague" || confidence === "guess";
  if (uncertain) {
    const schedule = { dueDate: wrongDue(at, 2), intervalDays: 2, lastReviewedAt: at };
    if (existing) {
      return notes.map((n) =>
        n.questionId === questionId
          ? { ...n, graduated: false, uncertain: true, correctStreak: (n.correctStreak ?? 0) + 1, ...schedule }
          : n,
      );
    }
    return [...notes, { questionId, wrongCount: 0, lastWrongAt: at, graduated: false, uncertain: true, correctStreak: 1, ...schedule }];
  }
  if (existing && !existing.graduated) {
    // 배치 76: 기한 전 정답은 기록만 하고 사다리를 올리지 않는다.
    // 같은 자리에서 3회 맞혀 졸업하는 단기 기억 졸업을 막는다.
    const day = /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : todayKey(new Date(at));
    if (existing.dueDate && existing.dueDate > day) {
      return notes.map((n) =>
        n.questionId === questionId
          ? { ...n, correctStreak: (n.correctStreak ?? 0) + 1, lastReviewedAt: at }
          : n,
      );
    }
    // 사다리: 현재 간격보다 큰 다음 칸으로. 마지막 칸(7일)을 이미
    // 거쳤으면 졸업한다. 구버전 노트(간격 없음)는 첫 칸부터.
    const current = existing.intervalDays ?? 0;
    const next = WRONG_INTERVAL_LADDER.find((d) => d > current);
    return notes.map((n) =>
      n.questionId === questionId
        ? next === undefined
          ? { ...n, graduated: true, uncertain: false, correctStreak: (n.correctStreak ?? 0) + 1, lastReviewedAt: at }
          : {
              ...n, graduated: false, uncertain: false,
              correctStreak: (n.correctStreak ?? 0) + 1,
              dueDate: wrongDue(at, next), intervalDays: next, lastReviewedAt: at,
            }
        : n,
    );
  }
  return notes;
}

/**
 * 애매·찍음으로 맞혀 아직 졸업하지 못한 문제.
 * 배치 70: 관련 자격 문제는 제외한다 — 통계에서 제외하면서 오답·애매
 * 복습 우선순위만 차지하는 불일치를 없앤다. 관련 자격 모드에서는
 * 전체 관련 문제를 그대로 풀 수 있다.
 */
export function uncertainQuestions(questions: Question[], notes: WrongNote[]): Question[] {
  const ids = new Set(notes.filter((n) => !n.graduated && n.uncertain).map((n) => n.questionId));
  return questions.filter((q) => q.source !== "related" && ids.has(q.id));
}

export interface UnitStat {
  subject: Subject1; unit: string;
  /** 연습 포함(관련 자격 제외) */
  total: number; correct: number; accuracy: number | null;
  /** 공식 기출만 (배치 70 분리 표기) */
  officialTotal: number; officialCorrect: number; officialAccuracy: number | null;
  questions: number;
}

/** 단원별 정답률·등록 분포 (약한 단원 순 정렬은 호출 측) */
export function unitStats(questions: Question[], attempts: Attempt[]): UnitStat[] {
  // 배치 67: 관련 자격 기출의 단원·풀이는 감정평가사 단원 통계에서 제외한다.
  const coreQuestions = questions.filter((q) => q.source !== "related");
  const byId = new Map(coreQuestions.map((q) => [q.id, q]));
  const map = new Map<string, UnitStat>();
  const key = (s: string, u: string) => `${s}|${u}`;
  for (const q of coreQuestions) {
    const unit = q.unit?.trim() || "(단원 미지정)";
    const cur = map.get(key(q.subject, unit)) ?? { subject: q.subject, unit, total: 0, correct: 0, accuracy: null, officialTotal: 0, officialCorrect: 0, officialAccuracy: null, questions: 0 };
    cur.questions++; map.set(key(q.subject, unit), cur);
  }
  for (const a of coreAttempts(attempts, questions)) {
    const q = byId.get(a.questionId);
    const unit = q?.unit?.trim() || "(단원 미지정)";
    const cur = map.get(key(a.subject, unit)) ?? { subject: a.subject, unit, total: 0, correct: 0, accuracy: null, officialTotal: 0, officialCorrect: 0, officialAccuracy: null, questions: 0 };
    cur.total++; if (a.correct) cur.correct++;
    if (a.source ? a.source === "official" : q?.source === "official") {
      cur.officialTotal++; if (a.correct) cur.officialCorrect++;
    }
    map.set(key(a.subject, unit), cur);
  }
  return [...map.values()].map((u) => ({
    ...u,
    accuracy: u.total ? Math.round((u.correct / u.total) * 100) : null,
    officialAccuracy: u.officialTotal ? Math.round((u.officialCorrect / u.officialTotal) * 100) : null,
  }));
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

/**
 * 졸업하지 않은 오답 문제. 배치 70: 관련 자격 문제는 제외한다
 * (통계 제외와 일치, 오늘 큐·콕핏 카운트도 이 함수를 써서 자동 반영).
 * 관련 자격 오답은 관련 자격 모드에서 풀 수 있고, 확실히 맞히면
 * 오답 노트 자체는 졸업 처리된다.
 */
export function activeWrongQuestions(
  questions: Question[],
  notes: WrongNote[],
): Question[] {
  const byId = new Map(
    notes.filter((n) => !n.graduated).map((n) => [n.questionId, n]),
  );
  // 기한이 이른 순, 같으면 많이 틀린 순(배치 71). 기한 없는
  // 구버전 노트는 오늘 기한으로 취급해 맨 앞에 둔다.
  return questions
    .filter((q) => q.source !== "related" && byId.has(q.id))
    .sort((a, b) => {
      const na = byId.get(a.id)!;
      const nb = byId.get(b.id)!;
      const dueA = na.dueDate ?? "";
      const dueB = nb.dueDate ?? "";
      if (dueA !== dueB) return dueA < dueB ? -1 : 1;
      return nb.wrongCount - na.wrongCount;
    });
}

/** 오늘 복습 기한이 된 오답(배치 71). 오늘 큐·콕핏 카운트용. */
export function dueWrongQuestions(
  questions: Question[],
  notes: WrongNote[],
  today: string,
): Question[] {
  const due = new Set(
    notes
      .filter((n) => !n.graduated && (!n.dueDate || n.dueDate <= today))
      .map((n) => n.questionId),
  );
  return activeWrongQuestions(questions, notes).filter((q) => due.has(q.id));
}
