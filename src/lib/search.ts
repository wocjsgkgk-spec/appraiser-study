// 초성 검색: toss/es-hangul 2.4.0 (MIT), 퍼지 검색: krisk/Fuse 7.5.0 (Apache-2.0). 출처 docs/NOTICE.md
import Fuse from "fuse.js";
import { getChoseong } from "es-hangul";
import type { AppState } from "./types.ts";

const CHOSEONG = /^[ㄱ-ㅎ\s]+$/;

export function isChoseongQuery(query: string): boolean {
  return CHOSEONG.test(query.trim()) && query.trim().length > 0;
}

/** 일반 부분 문자열 또는 초성(예: ㄱㅈㅍㄱ) 매칭 */
export function matchesQuery(text: string, query: string): boolean {
  const q = query.trim();
  if (!q) return false;
  if (text.toLowerCase().includes(q.toLowerCase())) return true;
  if (isChoseongQuery(q)) {
    return getChoseong(text.replace(/\s+/g, "")).includes(q.replace(/\s+/g, ""));
  }
  // 혼합 검색: "감ㅈ"처럼 음절+초성이 섞이면 초성열로 변환해 비교한다.
  if (/[ㄱ-ㅎ]/.test(q)) {
    const queryChoseong = getChoseong(q.replace(/\s+/g, ""));
    return getChoseong(text.replace(/\s+/g, "")).includes(queryChoseong);
  }
  return false;
}

export interface SearchHit {
  /** 항목 id(배치 48: 탭이 아니라 항목까지 이동) */
  id: string;
  kind: "1차 문제" | "2차 문항" | "법령 조문" | "암기 카드";
  title: string;
  detail: string;
  tab: "quiz" | "essay" | "law" | "cards";
}

interface IndexedHit extends SearchHit { text: string; id: string }

function allHits(state: AppState): IndexedHit[] {
  return [
    ...state.questions.map((q) => ({ id: q.id, kind: "1차 문제" as const, title: q.stem, detail: q.subject, tab: "quiz" as const, text: `${q.subject} ${q.stem} ${q.explanation}` })),
    ...state.essays.map((e) => ({ id: e.id, kind: "2차 문항" as const, title: e.title, detail: e.subject, tab: "essay" as const, text: `${e.subject} ${e.title} ${e.prompt}` })),
    ...state.statutes.map((s) => ({ id: s.id, kind: "법령 조문" as const, title: `${s.lawName} ${s.article}`, detail: s.body.slice(0, 80), tab: "law" as const, text: `${s.lawName} ${s.article} ${s.body}` })),
    ...state.cards.map((c) => ({ id: c.id, kind: "암기 카드" as const, title: c.front, detail: c.back.slice(0, 80), tab: "cards" as const, text: `${c.front} ${c.back}` })),
  ];
}

/**
 * 통합 검색: 정확한 부분 문자열·초성 일치를 먼저, 그다음 Fuse 퍼지 일치(오타 허용)를
 * 점수 순으로 붙인다. 초성 질의는 퍼지 검색을 건너뛴다.
 */
export function searchAll(state: AppState, query: string, limit = 20): SearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const indexed = allHits(state);
  const exact = indexed.filter((h) => matchesQuery(h.text, q));
  const seen = new Set(exact.map((h) => `${h.kind}:${h.id}`));
  let fuzzy: IndexedHit[] = [];
  if (!isChoseongQuery(q) && q.length >= 2) {
    const fuse = new Fuse(indexed, { keys: ["title", "text"], threshold: 0.35, ignoreLocation: true, minMatchCharLength: 2 });
    fuzzy = fuse.search(q).map((r) => r.item).filter((h) => !seen.has(`${h.kind}:${h.id}`));
  }
  return [...exact, ...fuzzy].slice(0, limit).map((h) => ({ id: h.id, kind: h.kind, title: h.title, detail: h.detail, tab: h.tab }));
}
