import type { AppState, Card, RubricItem } from "./types";
import { localDateKey } from "./exam.ts";

/** 2027년 사전공고 일정. 최종 시행계획 공고로 재확인이 필요하다. */
export const EXAM_PRESET_2027 = {
  first: "2027-04-03",
  second: "2027-07-03",
  applyStart: "2027-02-01",
  applyEnd: "2027-02-05",
  note: "2027년 사전공고 기준입니다. 최종 시행계획 공고(Q-Net)로 다시 확인하세요.",
} as const;

/* 로그인 시도 제한: 같은 주소에서 짧은 시간에 실패가 쌓이면 잠시 막는다.
   서버리스 인스턴스 메모리 기반이라 완전한 차단은 아니지만 무차별 대입 속도를 늦춘다. */
export interface ThrottleEntry { fails: number; firstAt: number; blockedUntil: number }
export const THROTTLE_MAX_FAILS = 5;
export const THROTTLE_WINDOW_MS = 10 * 60 * 1000;
export const THROTTLE_BLOCK_MS = 10 * 60 * 1000;

export function throttleCheck(entry: ThrottleEntry | undefined, now: number): { blocked: boolean; retryAfterSec: number } {
  if (!entry || entry.blockedUntil <= now) return { blocked: false, retryAfterSec: 0 };
  return { blocked: true, retryAfterSec: Math.ceil((entry.blockedUntil - now) / 1000) };
}

export function throttleFail(entry: ThrottleEntry | undefined, now: number): ThrottleEntry {
  const fresh = !entry || now - entry.firstAt > THROTTLE_WINDOW_MS;
  const fails = fresh ? 1 : entry.fails + 1;
  return {
    fails,
    firstAt: fresh ? now : entry.firstAt,
    blockedUntil: fails >= THROTTLE_MAX_FAILS ? now + THROTTLE_BLOCK_MS : 0,
  };
}

/** 자주 잊는 카드(lapses 많거나 모름 반복)를 따로 골라낸다. */
export function leechCards(cards: Card[], limit = 10): Card[] {
  return cards
    .filter((c) => (c.fsrs?.lapses ?? 0) >= 3 || (c.reviews >= 5 && c.lastRating === "unknown"))
    .sort((a, b) => (b.fsrs?.lapses ?? 0) - (a.fsrs?.lapses ?? 0))
    .slice(0, limit);
}

/** 마지막 동기화 이후 지난 일수. 기록이 없으면 null. */
export function syncAgeDays(state: AppState, today: string): number | null {
  const at = state.lastSyncAt;
  if (!at || Number.isNaN(Date.parse(at))) return null;
  const ms = Date.parse(`${today}T00:00:00`) - Date.parse(`${localDateKey(at)}T00:00:00`);
  return Math.max(0, Math.round(ms / 86400000));
}

export function syncStale(state: AppState, today: string, thresholdDays = 7): boolean {
  const age = syncAgeDays(state, today);
  return age !== null && age > thresholdDays;
}

/** 채점 기준표로 논술 목차 틀을 만든다. 답안 작성 전 쟁점 누락 방지용. */
export function outlineScaffold(title: string, rubric: RubricItem[]): string {
  const law = rubric.filter((r) => r.axis === "law");
  const ai = rubric.filter((r) => r.axis !== "law");
  const lines = [`[${title}] 목차 틀`, "", "Ⅰ. 서론 — 문제 제기와 검토 범위", ""];
  let n = 2;
  const numerals = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ", "Ⅷ", "Ⅸ", "Ⅹ"];
  for (const item of [...law, ...ai]) {
    lines.push(`${numerals[n - 1] ?? n}. ${item.name} (${item.maxScore}점${item.axis === "law" ? ", 법령 근거" : ""})`);
    if (item.legalBasis) lines.push(`   - 근거: ${item.legalBasis}`);
    if (item.keywords.length) lines.push(`   - 키워드: ${item.keywords.join(", ")}`);
    lines.push("   - ");
    n += 1;
  }
  lines.push(`${numerals[n - 1] ?? n}. 결론 — 핵심 판단 요약`);
  return lines.join("\n");
}
