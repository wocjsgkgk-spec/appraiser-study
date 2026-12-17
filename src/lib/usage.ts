import type { UsageRecord } from "./types.ts";

export interface UsageSummary {
  todayCalls: number;
  monthCalls: number;
  monthTokens: number;
  dailyCallLimit: number;
  monthlyTokenLimit: number;
  /** 무료 한도 대비 남은 추정량 (음수면 0) */
  remainingTodayCalls: number;
  remainingMonthTokens: number;
}

export function summarizeUsage(
  usage: UsageRecord[],
  now: Date,
  limits: { dailyCallLimit: number; monthlyTokenLimit: number },
): UsageSummary {
  const todayPrefix = now.toISOString().slice(0, 10);
  const monthPrefix = now.toISOString().slice(0, 7);
  const today = usage.filter((u) => u.at.slice(0, 10) === todayPrefix);
  const month = usage.filter((u) => u.at.slice(0, 7) === monthPrefix);
  const monthTokens = month.reduce((s, u) => s + u.tokensIn + u.tokensOut, 0);
  return {
    todayCalls: today.length,
    monthCalls: month.length,
    monthTokens,
    dailyCallLimit: limits.dailyCallLimit,
    monthlyTokenLimit: limits.monthlyTokenLimit,
    remainingTodayCalls: Math.max(0, limits.dailyCallLimit - today.length),
    remainingMonthTokens: Math.max(0, limits.monthlyTokenLimit - monthTokens),
  };
}
