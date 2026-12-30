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

interface IndexedHit extends SearchHit { text: string; lower: string; choseong: string }

function allHits(state: AppState): IndexedHit[] {
  const rows: (SearchHit & { text: string })[] = [
    ...state.questions.map((q) => ({
      id: q.id, kind: "1차 문제" as const, title: q.stem,
      detail: q.source === "related" ? `${q.subject} · 관련 자격 기출` : q.subject,
      tab: "quiz" as const, text: `${q.subject} ${q.stem} ${q.explanation}`,
    })),
    ...state.essays.map((e) => ({ id: e.id, kind: "2차 문항" as const, title: e.title, detail: e.subject, tab: "essay" as const, text: `${e.subject} ${e.title} ${e.prompt}` })),
    ...state.statutes.map((s) => ({ id: s.id, kind: "법령 조문" as const, title: `${s.lawName} ${s.article}`, detail: s.body.slice(0, 80), tab: "law" as const, text: `${s.lawName} ${s.article} ${s.body}` })),
    ...state.cards.map((c) => ({ id: c.id, kind: "암기 카드" as const, title: c.front, detail: c.back.slice(0, 80), tab: "cards" as const, text: `${c.front} ${c.back}` })),
  ];
  return rows.map((r) => ({
    ...r,
    lower: r.text.toLowerCase(),
    choseong: getChoseong(r.text.replace(/\s+/g, "")),
  }));
}

/**
 * 배치 63: 색인과 Fuse 인스턴스를 한 번만 만든다.
 * 감사 실측으로 입력마다 전체 색인+Fuse 재구축이 289~890ms/회였다.
 * 배치 67: 캐시 키를 상태 전체가 아니라 색인 대상 목록(문제·논술·
 * 조문·카드) 참조로 좁혔다. 풀이 기록만 쌓여도 상태 객체가 바뀌어
 * 다음 검색에서 200ms 안팎 색인을 다시 만들던 낭비를 없앤다.
 */
let cachedParts: [unknown, unknown, unknown, unknown] | null = null;
let cachedIndex: IndexedHit[] = [];
let cachedFuse: Fuse<IndexedHit> | null = null;

function indexFor(state: AppState): { indexed: IndexedHit[]; fuse: Fuse<IndexedHit> } {
  const parts: [unknown, unknown, unknown, unknown] = [
    state.questions, state.essays, state.statutes, state.cards,
  ];
  if (!cachedFuse || !cachedParts || parts.some((p, i) => p !== cachedParts![i])) {
    cachedParts = parts;
    cachedIndex = allHits(state);
    cachedFuse = new Fuse(cachedIndex, {
      keys: ["title", "text"], threshold: 0.35, ignoreLocation: true, minMatchCharLength: 2,
    });
  }
  return { indexed: cachedIndex, fuse: cachedFuse };
}

/** 테스트·상태 교체 시 색인 캐시를 비운다. */
export function resetSearchCache(): void {
  cachedParts = null;
  cachedIndex = [];
  cachedFuse = null;
}

/**
 * 배치 67: 종류별 라운드로빈으로 섞어 상한 안에서 조문·카드·논술이
 * 1차 문제 수천 건 뒤에 묻히지 않게 한다. 종류 안 순서는 유지한다.
 */
export function interleaveByKind<T extends { kind: SearchHit["kind"] }>(hits: T[]): T[] {
  // 종류 순서는 처음 등장한 순서를 따른다(기존 상위 종류를 앞세움).
  const kinds = [...new Set(hits.map((h) => h.kind))];
  const queues = kinds.map((k) => hits.filter((h) => h.kind === k));
  const out: T[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const queue of queues) {
      const next = queue.shift();
      if (next) { out.push(next); added = true; }
    }
  }
  return out;
}

function matchesIndexed(hit: IndexedHit, q: string, qLower: string): boolean {
  if (hit.lower.includes(qLower)) return true;
  if (isChoseongQuery(q)) return hit.choseong.includes(q.replace(/\s+/g, ""));
  if (/[ㄱ-ㅎ]/.test(q)) {
    return hit.choseong.includes(getChoseong(q.replace(/\s+/g, "")));
  }
  return false;
}

/**
 * 통합 검색: 정확한 부분 문자열·초성 일치를 먼저, 그다음 Fuse 퍼지 일치(오타 허용)를
 * 점수 순으로 붙인다. 초성 질의는 퍼지 검색을 건너뛴다.
 * 정확 일치가 상한 이상이면 퍼지 검색을 생략한다(배치 63).
 */
export function searchAll(state: AppState, query: string, limit = 20): SearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const { indexed, fuse } = indexFor(state);
  const qLower = q.toLowerCase();
  // 배치 67: 제목 일치를 본문 일치보다 앞세우고, 종류별로 섞어
  // 상한 안에서 모든 종류가 드러나게 한다.
  const exact = indexed
    .filter((h) => matchesIndexed(h, q, qLower))
    .sort((a, b) =>
      Number(b.title.toLowerCase().includes(qLower)) -
      Number(a.title.toLowerCase().includes(qLower)),
    );
  const seen = new Set(exact.map((h) => `${h.kind}:${h.id}`));
  let fuzzy: IndexedHit[] = [];
  if (exact.length < limit && !isChoseongQuery(q) && q.length >= 2) {
    fuzzy = fuse.search(q).map((r) => r.item).filter((h) => !seen.has(`${h.kind}:${h.id}`));
  }
  return [...interleaveByKind(exact), ...interleaveByKind(fuzzy)]
    .slice(0, limit)
    .map((h) => ({ id: h.id, kind: h.kind, title: h.title, detail: h.detail, tab: h.tab }));
}
