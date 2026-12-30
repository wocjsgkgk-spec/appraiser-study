import type { AppState, StudyLog } from "./types.ts";
import { localDateKey } from "./exam.ts";
import { coreAttempts } from "./quiz.ts";

export interface WeeklyBalance {
  first: number;
  second: number;
  firstGoal: number;
  secondGoal: number;
  firstRate: number;
  secondRate: number;
  recommendation: string;
}

function inLast7Days(iso: string, today: string): boolean {
  // UTC slice를 쓰면 한국시간 새벽 활동이 전날로 밀린다. 현지 날짜로 비교한다.
  const at = localDateKey(iso);
  const start = new Date(`${today}T00:00:00`);
  start.setDate(start.getDate() - 6);
  const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  return at >= startKey && at <= today;
}

/** 영어 성적 만료까지 남은 일수. 만료일 없으면 null */
export function englishDaysLeft(state: AppState, today: string): number | null {
  const exp = state.englishScore?.expiresAt;
  if (!exp || !/^\d{4}-\d{2}-\d{2}$/.test(exp)) return null;
  const diff = new Date(`${exp}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime();
  return Math.round(diff / 86_400_000);
}

/** 최근 7일 1차 풀이와 2차 답안 수를 같은 비중 목표로 비교한다. */
export function weeklyBalance(state: AppState, today: string): WeeklyBalance {
  const first = coreAttempts(state.attempts, state.questions).filter((a) => inLast7Days(a.at, today)).length;
  const second = state.answers.filter((a) => inLast7Days(a.createdAt, today)).length;
  const firstGoal = Math.max(1, state.studyGoals?.weeklyFirst ?? 70);
  const secondGoal = Math.max(1, state.studyGoals?.weeklySecond ?? 7);
  const firstRate = Math.min(100, Math.round((first / firstGoal) * 100));
  const secondRate = Math.min(100, Math.round((second / secondGoal) * 100));
  const recommendation =
    firstRate + 20 < secondRate
      ? "1차 풀이가 뒤처져 있습니다. 오늘은 오답 복습부터 하세요."
      : secondRate + 20 < firstRate
        ? "2차 답안이 뒤처져 있습니다. 오늘 논술 1문항을 쓰세요."
        : "1차와 2차가 균형을 이루고 있습니다.";
  return { first, second, firstGoal, secondGoal, firstRate, secondRate, recommendation };
}

export function englishStatus(state: AppState, today: string): string {
  const e = state.englishScore;
  if (!e?.score) return "영어 성적이 등록되지 않았습니다. 응시 연도 공고의 기준 점수를 확인하세요.";
  if (e.expiresAt && e.expiresAt < today) return "영어 성적 유효기간이 지났습니다. 재응시가 필요합니다.";
  const left = englishDaysLeft(state, today);
  const parts: string[] = [];
  if (e.target && e.score < e.target) parts.push(`목표 ${e.target}점까지 ${e.target - e.score}점 부족합니다.`);
  if (left !== null && left <= 90) parts.push(`유효기간이 ${left}일 남았습니다. 만료 전에 재응시 일정을 잡으세요.`);
  return parts.length > 0 ? parts.join(" ") : "영어 성적 기준을 충족한 상태로 기록돼 있습니다.";
}

export interface StudySummary {
  todayMinutes: number; weekMinutes: number; monthMinutes: number;
  bySubject: { subject: string; minutes: number; share: number }[];
  dailyGoal: number; todayRate: number;
}

/** 공부 시간 기록 집계 (PRD 6.12): 오늘·최근 7일·이번 달·과목별 비중 */
export function studySummary(logs: StudyLog[] | undefined, today: string, dailyGoal = 60): StudySummary {
  const list = (logs ?? []).filter((l) => l && Number.isFinite(l.minutes) && l.minutes > 0);
  const weekStart = new Date(`${today}T00:00:00`); weekStart.setDate(weekStart.getDate() - 6);
  const weekKey = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, "0")}-${String(weekStart.getDate()).padStart(2, "0")}`;
  const monthKey = today.slice(0, 7);
  const sum = (pred: (l: StudyLog) => boolean) => list.filter(pred).reduce((s, l) => s + l.minutes, 0);
  const todayMinutes = sum((l) => l.date === today);
  const byMap = new Map<string, number>();
  for (const l of list.filter((x) => x.date >= weekKey && x.date <= today)) {
    byMap.set(l.subject || "기타", (byMap.get(l.subject || "기타") ?? 0) + l.minutes);
  }
  const weekMinutes = sum((l) => l.date >= weekKey && l.date <= today);
  return {
    todayMinutes, weekMinutes,
    monthMinutes: sum((l) => l.date.slice(0, 7) === monthKey),
    bySubject: [...byMap.entries()].map(([subject, minutes]) => ({
      subject, minutes, share: weekMinutes ? Math.round((minutes / weekMinutes) * 100) : 0,
    })).sort((a, b) => b.minutes - a.minutes),
    dailyGoal,
    todayRate: dailyGoal > 0 ? Math.min(100, Math.round((todayMinutes / dailyGoal) * 100)) : 0,
  };
}
