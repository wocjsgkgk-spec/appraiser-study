/**
 * 암기 카드 간격 반복.
 * 스케줄링은 ts-fsrs(MIT, open-spaced-repetition/ts-fsrs) FSRS 알고리즘을 쓴다.
 * 출처·라이선스는 docs/NOTICE.md 참조. 일 단위 학습이라 단기 학습 단계는 끈다.
 */
import { createEmptyCard, fsrs, generatorParameters, Rating, type Card as FsrsCard } from "ts-fsrs";
import type { Card, CardRating } from "./types.ts";

const scheduler = fsrs(generatorParameters({ enable_short_term: false, enable_fuzz: false }));
const RATING_MAP: Record<CardRating, 1 | 2 | 3 | 4> = {
  unknown: Rating.Again,
  vague: Rating.Hard,
  known: Rating.Good,
};

export function todayKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayKey(d);
}

/**
 * 단순 간격 반복 규칙:
 * - 모름: 내일 다시 (간격 1일)
 * - 애매: 간격 유지하되 최소 2일, 최대 7일
 * - 앎: 간격 2배 (최소 3일, 최대 60일)
 */
export function nextInterval(currentDays: number, rating: CardRating): number {
  if (rating === "unknown") return 1;
  if (rating === "vague") return Math.min(7, Math.max(2, currentDays));
  return Math.min(60, Math.max(3, currentDays * 2));
}

export function reviewCard(card: Card, rating: CardRating, today: string): Card {
  const now = new Date(`${today}T00:00:00`);
  const fsrsValid =
    card.fsrs &&
    Number.isFinite(card.fsrs.stability) &&
    Number.isFinite(card.fsrs.difficulty) &&
    card.fsrs.state >= 0 &&
    card.fsrs.state <= 3;
  const base: FsrsCard = fsrsValid && card.fsrs
    ? {
        due: new Date(`${card.dueDate}T00:00:00`),
        stability: card.fsrs.stability,
        difficulty: card.fsrs.difficulty,
        scheduled_days: card.intervalDays,
        reps: card.reviews,
        lapses: card.fsrs.lapses,
        learning_steps: 0,
        state: card.fsrs.state as FsrsCard["state"],
        last_review: card.fsrs.lastReview ? new Date(card.fsrs.lastReview) : undefined,
      }
    : createEmptyCard(now);
  const { card: next } = scheduler.next(base, now, RATING_MAP[rating]);
  const interval = Math.max(1, next.scheduled_days);
  return {
    ...card,
    intervalDays: interval,
    dueDate: addDays(today, interval),
    reviews: card.reviews + 1,
    lastRating: rating,
    fsrs: {
      stability: next.stability,
      difficulty: next.difficulty,
      state: next.state,
      lapses: next.lapses,
      lastReview: now.toISOString(),
    },
  };
}

export function dueCards(cards: Card[], today: string): Card[] {
  const due = cards
    .filter((c) => c.dueDate <= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  // 같은 기한 안에서는 종류별로 번갈아 배치한다(배치 36).
  // 공개 팩처럼 한 종류가 몰려 있으면 경제·부동산·회계 카드가
  // 수십 장 뒤로 밀려 과목 균형이 깨진다. 기한이 이른 카드는 여전히 먼저다.
  const out: Card[] = [];
  let i = 0;
  while (i < due.length) {
    let j = i;
    while (j < due.length && due[j].dueDate === due[i].dueDate) j += 1;
    const group = due.slice(i, j);
    const byKind = new Map<string, Card[]>();
    for (const card of group) {
      const list = byKind.get(card.kind) ?? [];
      list.push(card);
      byKind.set(card.kind, list);
    }
    const queues = [...byKind.values()];
    let remaining = group.length;
    while (remaining > 0) {
      for (const queue of queues) {
        const next = queue.shift();
        if (next) {
          out.push(next);
          remaining -= 1;
        }
      }
    }
    i = j;
  }
  return out;
}
