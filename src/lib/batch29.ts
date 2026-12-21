import { reviewCard } from "./cards.ts";
import type { Card, CardRating } from "./types.ts";

/**
 * 배치 29: 탭 해시 라우팅·카드 복습 미리보기·자정 롤오버 순수 로직.
 * 첫 화면에 카드를 쌓지 않고, 기존 화면의 이동·복습 흐름을 완성한다.
 */

export const TAB_IDS = [
  "today", "quiz", "essay", "calc", "cards", "law", "tutor", "stats", "backup",
] as const;
export type TabId = (typeof TAB_IDS)[number];

const TAB_TITLES: Record<TabId, string> = {
  today: "오늘 학습",
  quiz: "1차 퀴즈",
  essay: "2차 첨삭 채점",
  calc: "계산 연습",
  cards: "암기 카드",
  law: "법령",
  tutor: "AI 튜터",
  stats: "성적·모의고사",
  backup: "백업·사용량",
};

/** "#quiz"·"quiz"·"#/quiz" 형태를 탭으로. 알 수 없으면 today. */
export function tabFromHash(hash: string): TabId {
  const clean = hash.replace(/^#\/?/, "").split(/[/?&]/)[0].trim().toLowerCase();
  return (TAB_IDS as readonly string[]).includes(clean) ? (clean as TabId) : "today";
}

export function hashForTab(tab: TabId): string {
  return `#${tab}`;
}

export function tabDocumentTitle(tab: TabId): string {
  return `${TAB_TITLES[tab]} · 감정평가사 학습 프로그램`;
}

/** 다음 현지 자정까지 남은 ms. 앱을 켜 둔 채 날짜가 바뀌면 큐·미션을 새로 잡는다. */
export function msUntilNextMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1_000, next.getTime() - now.getTime());
}

export interface RatingPreview {
  rating: CardRating;
  label: string;
  intervalDays: number;
  dueDate: string;
  /** 버튼에 붙이는 짧은 안내: "내일" / "3일 뒤" */
  dueLabel: string;
}

const RATING_LABEL: Record<CardRating, string> = {
  unknown: "모름",
  vague: "애매",
  known: "앎",
};

export function dueInLabel(intervalDays: number): string {
  if (intervalDays <= 1) return "내일";
  return `${intervalDays}일 뒤`;
}

/**
 * 평가를 누르기 전에 다음 복습 간격을 보여준다.
 * 실제 저장과 같은 reviewCard 계산을 쓰므로 미리보기와 결과가 어긋나지 않는다.
 */
export function ratingPreviews(card: Card, today: string): RatingPreview[] {
  return (Object.keys(RATING_LABEL) as CardRating[]).map((rating) => {
    const next = reviewCard(card, rating, today);
    return {
      rating,
      label: RATING_LABEL[rating],
      intervalDays: next.intervalDays,
      dueDate: next.dueDate,
      dueLabel: dueInLabel(next.intervalDays),
    };
  });
}

/** 이번 복습 세션 진행률(%). 남은 카드가 없으면 100. */
export function reviewProgress(reviewed: number, remaining: number): number {
  const total = Math.max(0, reviewed) + Math.max(0, remaining);
  if (total === 0) return 100;
  return Math.round((Math.max(0, reviewed) / total) * 100);
}
