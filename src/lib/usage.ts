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
  const pad = (n: number) => String(n).padStart(2, "0");
  const todayPrefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const monthPrefix = todayPrefix.slice(0, 7);
  const localKey = (at: string) => {
    const d = new Date(at);
    return Number.isNaN(d.getTime())
      ? at.slice(0, 10)
      : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const today = usage.filter((u) => localKey(u.at) === todayPrefix);
  const month = usage.filter((u) => localKey(u.at).slice(0, 7) === monthPrefix);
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
