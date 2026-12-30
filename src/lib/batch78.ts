/**
 * 배치 78: 마지막 배치 + 코드 리뷰 순수 로직.
 *
 * 감사 발견:
 * - AI 가드 월 토큰 한도가 매일 초기화되고 로컬 AI까지 카운터를 소비
 * - fetch 타임아웃이 응답 본문 읽기를 제한하지 않음 (batch77 확장)
 * - 초기 로드 IndexedDB 오류 시 오래된 폴백본으로 저장해 최신본 덮음
 * - 손상 원본 보관 실패를 성공으로 안내
 * - 자필 초안 다중 탭 덮어쓰기, 연도 세트 타이머 전체 재렌더
 * - 2차 rubric 전부 30점 고정·축 공유 키워드·법령 축 0개 43문항 상한
 * - 시스템 다크 --gold 덮어쓰기, 법령 탭 긴 링크 잘림
 */

import type { EssayQuestion, Subject2 } from "./types.ts";
import { SUBJECTS_2 } from "./types.ts";

/* 검색어 하이라이트 (자체 구현) ------------------------------------- */

export interface HighlightSegment {
  text: string;
  hit: boolean;
}

/**
 * 검색 결과 제목·상세에서 검색어 정확 일치를 <mark>로 표시하기 위한 분할.
 * react-highlight-words(MIT) 검사는 했으나 초성·퍼지 매칭은 어차피
 * 표시되지 않고 정확 일치 분할은 이 정도로 충분해 자체 구현했다
 * (docs/NOTICE.md 배치 78 항목). 대소문자 무시, 겹침 없음, 상한 있음.
 */
export function highlightSegments(
  text: string,
  query: string,
  maxHits = 20,
): HighlightSegment[] {
  const q = query.trim();
  if (!text) return [];
  if (!q) return [{ text, hit: false }];
  const lowerText = text.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const out: HighlightSegment[] = [];
  let pos = 0;
  let hits = 0;
  while (pos < text.length && hits < maxHits) {
    const idx = lowerText.indexOf(lowerQuery, pos);
    if (idx < 0) break;
    if (idx > pos) out.push({ text: text.slice(pos, idx), hit: false });
    out.push({ text: text.slice(idx, idx + q.length), hit: true });
    pos = idx + q.length;
    hits += 1;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), hit: false });
  return out.length > 0 ? out : [{ text, hit: false }];
}

/* 2차 rubric 배점 결정 ---------------------------------------------- */

/**
 * 배치 78 결정: 공식 2차 rubric 총점은 실제 문제 배점(40/30/20/10,
 * 예외 문항은 문제문 표기)을 따르고, 5축 배분은 과목별로 차등한다.
 * 실무는 계산, 보상법규는 법령 근거, 이론은 쟁점·논리 비중을 높인다.
 * 직접 작성한 예시 기준이며 공식 채점기준이 아니다.
 */
export const RUBRIC_AXIS_WEIGHTS: Record<
  Subject2,
  { lawBasis: number; calc: number; issue: number; logic: number; structure: number }
> = {
  감정평가실무: { lawBasis: 0.2, calc: 0.4, issue: 0.15, logic: 0.15, structure: 0.1 },
  감정평가이론: { lawBasis: 0.2, calc: 0.1, issue: 0.35, logic: 0.25, structure: 0.1 },
  "감정평가 및 보상법규": { lawBasis: 0.45, calc: 0.1, issue: 0.25, logic: 0.1, structure: 0.1 },
};

export const RUBRIC_ITEM_IDS = ["law-basis", "calc", "issue", "logic", "structure"] as const;

/** 문제문 첫 배점 표기. 없으면 문항 번호 기본값(1=40,2=30,3=20,4=10). */
export function essayTotalPoints(essay: Pick<EssayQuestion, "prompt" | "examNumber">): number {
  const m = essay.prompt.match(/\((\d{1,3})점\)/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 5 && n <= 100) return n;
  }
  return [40, 30, 20, 10][(essay.examNumber ?? 1) - 1] ?? 30;
}

/** 총점을 과목별 가중치로 나눈다. 소수 1자리, 합계는 총점과 정확히 일치. */
export function rubricMaxScores(subject: Subject2, total: number): number[] {
  const w = RUBRIC_AXIS_WEIGHTS[subject];
  const weights = [w.lawBasis, w.calc, w.issue, w.logic, w.structure];
  const raw = weights.map((x) => Math.round(total * x * 10) / 10);
  const diff = Math.round((total - raw.reduce((s, x) => s + x, 0)) * 10) / 10;
  raw[0] = Math.round((raw[0] + diff) * 10) / 10;
  return raw;
}

/* 2차 연도×과목 세트 ------------------------------------------------- */

export interface EssayYearSubjectSet {
  year: number;
  subject: Subject2;
  essays: EssayQuestion[];
}

/** 공식 2차 기출에서 연도×과목 4문항 세트(실전 과목 단위)를 만든다. */
export function essayYearSubjectSet(
  essays: EssayQuestion[],
  year: number,
  subject: Subject2,
): EssayYearSubjectSet {
  const picked = essays
    .filter((e) => e.source === "official" && e.year === year && e.subject === subject)
    .sort((a, b) => (a.examNumber ?? 0) - (b.examNumber ?? 0));
  return { year, subject, essays: picked };
}

export function availableEssayYears(essays: EssayQuestion[]): number[] {
  const years = new Set<number>();
  for (const e of essays) {
    if (e.source === "official" && typeof e.year === "number") years.add(e.year);
  }
  return [...years].sort((a, b) => b - a);
}

export { SUBJECTS_2 };

/* 초기 로드 저장 가드 ------------------------------------------------- */

/**
 * IndexedDB 읽기 오류로 localStorage 폴백본을 연 경우, 재읽기가
 * 성공하기 전에는 저장하면 안 된다. 폴백본이 오래됐으면 전체 상태
 * 저장이 IndexedDB 최신본을 덮는다(코드 리뷰 P1-3).
 */
export function initialLoadSaveBlocked(input: {
  idbError: boolean;
  startedFromLocalFallback: boolean;
  corruptPreserved: boolean | null;
}): boolean {
  if (input.idbError && input.startedFromLocalFallback) return true;
  // 손상 원본 보관에 실패한 채 샘플로 시작했으면 첫 저장이 원본까지 지운다.
  if (input.corruptPreserved === false) return true;
  return false;
}

/* 원본확인 검증 큐 분류 ---------------------------------------------- */

export type OriginalCheckQueueKind =
  | "spacing-fix"
  | "calc-verify"
  | "statute-compare"
  | "original-needed";

export interface OriginalCheckQueueItem {
  id: string;
  kind: OriginalCheckQueueKind;
  reason: string;
}

/**
 * 원본확인 문항을 Q-Net 대조 순서 큐로 분류한다(해설 작성 아님).
 * 전사본은 내부 신호로 검증 후보를 나누고, 누락본은 원본이 필요하다.
 */
export function classifyOriginalCheck(input: {
  id: string;
  grade: "missing" | "transcribed" | "none";
  subject: string;
  stem: string;
  choices: string[];
}): OriginalCheckQueueItem | null {
  if (input.grade === "none") return null;
  if (input.grade === "missing") {
    return { id: input.id, kind: "original-needed", reason: "표·수식 누락이라 Q-Net 원본 대조가 필요합니다." };
  }
  const text = `${input.stem} ${input.choices.join(" ")}`;
  const singleCharTokens = (text.match(/(?:^|\s)[가-힣](?=\s|$)/g) ?? []).length;
  if (singleCharTokens >= 8) {
    return { id: input.id, kind: "spacing-fix", reason: "띄어쓰기 과분할 신호가 있어 전사 교정 후보입니다." };
  }
  const numericChoices = input.choices.filter((c) => /\d/.test(c)).length;
  if (numericChoices >= 4) {
    return { id: input.id, kind: "calc-verify", reason: "숫자형 보기라 계산 재현으로 정답 보기를 역검증할 수 있습니다." };
  }
  if (input.subject === "민법" || input.subject === "감정평가관계법규") {
    return { id: input.id, kind: "statute-compare", reason: "법령형 문항이라 조문 원문 대조 후보입니다." };
  }
  return { id: input.id, kind: "original-needed", reason: "내부 신호로 검증할 수 없어 Q-Net 원본 대조가 필요합니다." };
}
