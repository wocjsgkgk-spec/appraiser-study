import type { AppState, Attempt, MockExamRecord, Question, WrongNote } from "./types.ts";
import { SUBJECTS_1, WRONG_REASONS } from "./types.ts";
import type { GradeResult } from "./types.ts";
import { finalGradeTotal } from "./score.ts";
import { isValidDateKey } from "./batch30.ts";
import { isCorrectAnswer } from "./gichul.ts";
import { coreAttempts } from "./quiz.ts";
import { excludeMissingOriginal } from "./batch71.ts";

/** 결정적 셔플(seed 고정 가능) 후 모의고사 문항을 고른다. 과목 균형을 맞춘다. */
export function pickMockQuestions(questions: Question[], count: number, seed = 1): Question[] {
  let s = seed >>> 0 || 1;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  // 배치 71: 표·수식이 비어 있는 원본확인 문항은 원본 없이 풀 수
  // 없어 모의 출제에서 뺀다. 전사 확인 필요 문항은 포함한다.
  const eligible = excludeMissingOriginal(questions);
  const bySubject = SUBJECTS_1.map((subject) =>
    eligible.filter((q) => q.subject === subject && q.source !== "related").map((q) => ({ q, r: rand() })).sort((a,b)=>a.r-b.r).map((x)=>x.q));
  const picked: Question[] = [];
  let round = 0;
  while (picked.length < Math.min(count, questions.length)) {
    let added = false;
    for (const list of bySubject) {
      if (list[round] && picked.length < count) { picked.push(list[round]); added = true; }
    }
    if (!added) break;
    round++;
  }
  return picked;
}

export function scoreMock(questions: Question[], answers: Record<string, number>, seconds: number, at: string, id: string, meta?: { year?: number; excludedMissing?: number }): MockExamRecord {
  const bySubject = SUBJECTS_1.map((subject) => {
    const mine = questions.filter((q) => q.subject === subject);
    return { subject, total: mine.length, correct: mine.filter((q) => isCorrectAnswer(q, answers[q.id])).length };
  }).filter((x) => x.total > 0);
  return { id, at, total: questions.length, correct: bySubject.reduce((a,b)=>a+b.correct,0), seconds, bySubject, ...(meta?.year ? { year: meta.year, questionIds: questions.map((q) => q.id), excludedMissing: meta.excludedMissing ?? 0 } : {}) };
}

/** 최근 7일 풀이·복습 활동량 */
export function last7DaysActivity(state: AppState, today: string): { date: string; attempts: number; correct: number }[] {
  const days: { date: string; attempts: number; correct: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    const mine = coreAttempts(state.attempts, state.questions).filter((a: Attempt) => localDateKey(a.at) === key);
    days.push({ date: key, attempts: mine.length, correct: mine.filter((a)=>a.correct).length });
  }
  return days;
}

/**
 * 틀린 이유 분포. questions를 넘기면 관련 자격 오답을 제외한다(배치 70,
 * 오답 풀·통계 제외와 일치). 넘기지 않으면 기존처럼 전체를 센다.
 */
export function wrongReasonStats(notes: WrongNote[], questions?: Question[]): { reason: string; count: number }[] {
  const relatedIds = questions
    ? new Set(questions.filter((q) => q.source === "related").map((q) => q.id))
    : null;
  const mine = notes.filter(
    (n) => !n.graduated && !(relatedIds?.has(n.questionId) ?? false),
  );
  return WRONG_REASONS.map((reason) => ({
    reason,
    count: mine.filter((n) => n.reason === reason).length,
  })).filter((x) => x.count > 0);
}

/** ISO 시각을 현지 날짜(yyyy-mm-dd)로. UTC slice를 쓰면 새벽 활동이 전날로 밀린다. */
export function localDateKey(at: string): string {
  if (isValidDateKey(at)) return at;
  // 날짜 키 모양이지만 없는 날짜(2026-02-30)는 Date가 다음 달로 넘기므로 차단.
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return "";
  const d = new Date(at);
  // 깨진 시각·없는 날짜는 빈 키로 돌려 집계에서 빠지게 한다(배치 30).
  if (Number.isNaN(d.getTime())) return "";
  return dateKey(d);
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * 날짜별 학습 활동 건수 (1차 풀이+논술 답안+계산+빈칸+큐 완료).
 * 연속 학습일·히트맵은 "공부했는가"라 관련 자격 풀이도 활동으로 센다.
 * 정답률 추세(trendSeries·last7DaysActivity)는 coreAttempts로 분리한다.
 */
export function dailyActivityCounts(state: AppState): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (at: string | undefined, n = 1) => {
    if (!at) return;
    const key = localDateKey(at);
    if (!key) return;
    counts.set(key, (counts.get(key) ?? 0) + n);
  };
  state.attempts.forEach((a) => add(a.at));
  state.answers.forEach((a) => add(a.createdAt));
  (state.calcAttempts ?? []).forEach((a) => add(a.at));
  (state.clozeAttempts ?? []).forEach((a) => add(a.at));
  Object.entries(state.completions).forEach(([date, ids]) => add(date, ids.length));
  return counts;
}

/** 오늘(없으면 어제)부터 거꾸로 이어지는 연속 학습일 */
export function studyStreak(state: AppState, today: string): number {
  const counts = dailyActivityCounts(state);
  const cursor = new Date(`${today}T00:00:00`);
  if (!counts.get(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (counts.get(dateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** 최근 weeks주 히트맵 셀 (오래된 날부터, 요일 열 정렬 없이 날짜 순) */
export function activityHeatmap(state: AppState, today: string, weeks = 12): { date: string; count: number; level: number }[] {
  const counts = dailyActivityCounts(state);
  const cells: { date: string; count: number; level: number }[] = [];
  for (let i = weeks * 7 - 1; i >= 0; i--) {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - i);
    const key = dateKey(d);
    const count = counts.get(key) ?? 0;
    const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4;
    cells.push({ date: key, count, level });
  }
  return cells;
}

/** 채점된 논술 답안의 평균 득점률(%). 배점 0인 기록은 제외한다. */
export function essayAverageRate(answers: { grade?: GradeResult }[]): number | null {
  const graded = answers.filter((a) => a.grade && a.grade.maxTotal > 0);
  if (graded.length === 0) return null;
  return Math.round(
    graded.reduce((sum, a) => sum + (finalGradeTotal(a.grade!) / a.grade!.maxTotal) * 100, 0) / graded.length,
  );
}

/** 최근 days일 풀이 수·정답률 추세 (uPlot 차트용). 풀이 없는 날 정답률은 null. */
export function trendSeries(state: AppState, today: string, days = 28): { date: string; attempts: number; accuracy: number | null }[] {
  const out: { date: string; attempts: number; accuracy: number | null }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - i);
    const key = dateKey(d);
    const mine = coreAttempts(state.attempts, state.questions).filter((a) => localDateKey(a.at) === key);
    out.push({
      date: key,
      attempts: mine.length,
      accuracy: mine.length ? Math.round((mine.filter((a) => a.correct).length / mine.length) * 100) : null,
    });
  }
  return out;
}
