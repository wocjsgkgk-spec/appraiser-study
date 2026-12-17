import type { AppState } from "./types.ts";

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
  const at = iso.slice(0, 10);
  const start = new Date(`${today}T00:00:00`);
  start.setDate(start.getDate() - 6);
  const startKey = start.toISOString().slice(0, 10);
  return at >= startKey && at <= today;
}

/** 최근 7일 1차 풀이와 2차 답안 수를 같은 비중 목표로 비교한다. */
export function weeklyBalance(state: AppState, today: string): WeeklyBalance {
  const first = state.attempts.filter((a) => inLast7Days(a.at, today)).length;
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
  if (e.target && e.score < e.target) return `목표 ${e.target}점까지 ${e.target - e.score}점 부족합니다.`;
  return "영어 성적 기준을 충족한 상태로 기록돼 있습니다.";
}
