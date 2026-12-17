// 초성 검색: toss/es-hangul 2.4.0 (MIT) getChoseong 사용. 출처 docs/NOTICE.md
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
  return false;
}

export interface SearchHit {
  kind: "1차 문제" | "2차 문항" | "법령 조문" | "암기 카드";
  title: string;
  detail: string;
  tab: "quiz" | "essay" | "law" | "cards";
}

export function searchAll(state: AppState, query: string, limit = 20): SearchHit[] {
  if (!query.trim()) return [];
  const hits: SearchHit[] = [];
  for (const q of state.questions) {
    if (matchesQuery(`${q.subject} ${q.stem} ${q.explanation}`, query))
      hits.push({ kind: "1차 문제", title: q.stem, detail: q.subject, tab: "quiz" });
  }
  for (const e of state.essays) {
    if (matchesQuery(`${e.subject} ${e.title} ${e.prompt}`, query))
      hits.push({ kind: "2차 문항", title: e.title, detail: e.subject, tab: "essay" });
  }
  for (const s of state.statutes) {
    if (matchesQuery(`${s.lawName} ${s.article} ${s.body}`, query))
      hits.push({ kind: "법령 조문", title: `${s.lawName} ${s.article}`, detail: s.body.slice(0, 80), tab: "law" });
  }
  for (const c of state.cards) {
    if (matchesQuery(`${c.front} ${c.back}`, query))
      hits.push({ kind: "암기 카드", title: c.front, detail: c.back.slice(0, 80), tab: "cards" });
  }
  return hits.slice(0, limit);
}
