import { SUBJECTS_1, SUBJECTS_2, type AppState } from "./types.ts";
import { localDateKey } from "./exam.ts";
import { finalGradeTotal } from "./score.ts";
import { isValidDateKey } from "./batch30.ts";
import { coreAttempts } from "./quiz.ts";
import { isSuspendedCard } from "./cards.ts";

/** 배치 24: 7일 학습 계획표·복습 예보·주간 페이스. 합격 예측이 아닌 계획 보조다. */

export function addDaysKey(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateKey;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weekdayLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  return ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()];
}

/** 날짜별 복습 예정 카드 수. 오늘 이전 기한은 오늘로 합친다. */
export function reviewForecast(state: AppState, today: string, days = 7): { date: string; count: number }[] {
  const out = Array.from({ length: days }, (_, i) => ({ date: addDaysKey(today, i), count: 0 }));
  const index = new Map(out.map((d, i) => [d.date, i]));
  for (const card of state.cards) {
    if (isSuspendedCard(card)) continue; // 배치 74: 유예 카드는 예보에서 제외
    if (card.dueDate <= today) out[0].count += 1;
    else if (index.has(card.dueDate)) out[index.get(card.dueDate)!].count += 1;
  }
  return out;
}

function weakFirst(state: AppState): string[] {
  return SUBJECTS_1.map((subject) => {
    const attempts = coreAttempts(state.attempts, state.questions).filter((a) => a.subject === subject);
    const rate = attempts.length ? attempts.filter((a) => a.correct).length / attempts.length : null;
    return { subject, rate, n: attempts.length };
  }).sort((a, b) => (a.rate ?? 0.5) - (b.rate ?? 0.5) || a.n - b.n).map((x) => x.subject);
}

function weakSecond(state: AppState): string[] {
  return SUBJECTS_2.map((subject) => {
    const ids = new Set(state.essays.filter((e) => e.subject === subject).map((e) => e.id));
    const graded = state.answers.filter((a) => ids.has(a.essayId) && a.grade);
    const rate = graded.length
      ? graded.reduce((s, a) => s + (a.grade!.maxTotal ? finalGradeTotal(a.grade!) / a.grade!.maxTotal : 0), 0) / graded.length
      : null;
    return { subject, rate, n: graded.length };
  }).sort((a, b) => (a.rate ?? 0.5) - (b.rate ?? 0.5) || a.n - b.n).map((x) => x.subject);
}

export interface PlanDay {
  date: string;
  weekday: string;
  firstSubject: string;
  secondSubject: string;
  firstTask: string;
  secondTask: string;
  dueCards: number;
  targetMinutes: number;
  isToday: boolean;
}

/** 7일 계획: 매일 1차·2차를 같은 시간 비중으로 배치하고 약한 과목부터 돌린다. */
export function weeklyPlan(state: AppState, today: string): PlanDay[] {
  const first = weakFirst(state);
  const second = weakSecond(state);
  const forecast = reviewForecast(state, today, 7);
  const daily = Math.max(30, state.studyGoals?.dailyMinutes ?? 60);
  const weeklyFirst = state.studyGoals?.weeklyFirst ?? 70;
  const weeklySecond = state.studyGoals?.weeklySecond ?? 7;
  const perDayFirst = Math.max(5, Math.round(weeklyFirst / 7));
  const perDaySecond = Math.max(1, Math.round(weeklySecond / 7));
  return forecast.map((f, i) => ({
    date: f.date,
    weekday: weekdayLabel(f.date),
    firstSubject: first[i % first.length],
    secondSubject: second[i % second.length],
    firstTask: `${first[i % first.length]} ${perDayFirst}문항 + 오답 복습`,
    secondTask: `${second[i % second.length]} 답안 ${perDaySecond}문항 목차·첨삭`,
    dueCards: f.count,
    targetMinutes: daily,
    isToday: i === 0,
  }));
}

export interface WeeklyPace {
  firstDone: number; firstGoal: number; firstRate: number;
  secondDone: number; secondGoal: number; secondRate: number;
  studyMinutes: number; studyGoal: number; studyRate: number;
  verdict: string;
}

/** 최근 7일 실적과 주간 목표를 비교한다. 부족하면 단정하지 않고 남은 양을 말한다. */
export function weeklyPace(state: AppState, today: string): WeeklyPace {
  const from = addDaysKey(today, -6);
  // UTC slice는 한국시간 새벽 기록을 전날로 밀어낸다(배치 29). 현지 날짜로 비교한다.
  const inRange = (iso: string) => { const k = localDateKey(iso); return k >= from && k <= today; };
  const firstDone = coreAttempts(state.attempts, state.questions).filter((a) => inRange(a.at)).length;
  const secondDone = state.answers.filter((a) => inRange(a.createdAt)).length;
  const studyMinutes = (state.studyLogs ?? []).filter((l) => l.date >= from && l.date <= today)
    .reduce((s, l) => s + l.minutes, 0);
  const firstGoal = state.studyGoals?.weeklyFirst ?? 70;
  const secondGoal = state.studyGoals?.weeklySecond ?? 7;
  const studyGoal = (state.studyGoals?.dailyMinutes ?? 60) * 7;
  const rate = (done: number, goal: number) => goal > 0 ? Math.min(100, Math.round((done / goal) * 100)) : 0;
  const firstRate = rate(firstDone, firstGoal);
  const secondRate = rate(secondDone, secondGoal);
  const behind = firstRate < secondRate ? "1차" : secondRate < firstRate ? "2차" : "";
  const verdict = firstDone === 0 && secondDone === 0
    ? "최근 7일 기록이 없습니다. 오늘 계획표의 첫날부터 표본을 쌓아 보세요."
    : behind
      ? `${behind}가 뒤처져 있습니다. 남은 7일 계획에서 ${behind} 비중을 먼저 채우세요.`
      : "1차와 2차가 같은 속도로 가고 있습니다. 지금 균형을 유지하세요.";
  return {
    firstDone, firstGoal, firstRate, secondDone, secondGoal, secondRate,
    studyMinutes, studyGoal, studyRate: rate(studyMinutes, studyGoal), verdict,
  };
}

export function planMarkdown(plan: PlanDay[], pace: WeeklyPace): string {
  const lines = [
    "# 7일 학습 계획표",
    "",
    `주간 페이스: 1차 ${pace.firstDone}/${pace.firstGoal}문항 (${pace.firstRate}%) · 2차 ${pace.secondDone}/${pace.secondGoal}답안 (${pace.secondRate}%) · 공부 ${pace.studyMinutes}/${pace.studyGoal}분 (${pace.studyRate}%)`,
    pace.verdict,
    "",
    "| 날짜 | 1차 | 2차 | 복습 카드 | 목표 |",
    "|---|---|---|---|---|",
    ...plan.map((d) => `| ${d.date} (${d.weekday})${d.isToday ? " 오늘" : ""} | ${d.firstTask} | ${d.secondTask} | ${d.dueCards}장 | ${d.targetMinutes}분 |`),
  ];
  return lines.join("\n");
}

export function normalizePlanChecks(v: unknown): Record<string, string[]> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, string[]> = {};
  for (const [date, ids] of Object.entries(v as Record<string, unknown>)) {
    if (isValidDateKey(date) && Array.isArray(ids)) {
      out[date] = [...new Set(ids.filter((id): id is string => typeof id === "string").map((id) => id.slice(0, 40)))].slice(0, 10);
    }
  }
  return out;
}

export function togglePlanCheck(
  checks: Record<string, string[]> | undefined, date: string, id: string, checked: boolean,
): Record<string, string[]> {
  const next = { ...(checks ?? {}) };
  const set = new Set(next[date] ?? []);
  if (checked) set.add(id); else set.delete(id);
  next[date] = [...set];
  return next;
}
