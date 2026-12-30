/**
 * 배치 48: 남은 사항 순수 로직.
 * - 저장 봉투 세대 판정: IndexedDB 본과 localStorage 폴백본 중 최신본을 고른다.
 * - 팩 내용 지문: 사용자가 고친 팩 항목을 재적용 때 되돌리지 않는다.
 * - 검색 항목 이동 대상과 다크 모드 대비 계산.
 */
import type { EssayQuestion, Question } from "./types.ts";

export interface StoredEnvelope {
  /** AppState JSON 원문 */
  json: string;
  /** 저장 세대. 클수록 최신. 구버전 원문은 0. */
  generation: number;
  /** 저장 시각(ms). 구버전 원문은 0. */
  savedAt: number;
  legacy: boolean;
}

const ENVELOPE_MARK = "__appraiserStoredV1";

/** 상태 JSON을 세대·시각 봉투로 감싼다. */
export function wrapStoredState(json: string, generation: number, savedAt: number): string {
  return JSON.stringify({
    [ENVELOPE_MARK]: true,
    generation: Math.max(0, Math.floor(generation)),
    savedAt: Math.max(0, Math.floor(savedAt)),
    state: json,
  });
}

/**
 * 저장 원문을 봉투로 해석한다. 봉투가 아니면 구버전 원문(세대 0)으로 본다.
 * 봉투 모양이지만 깨졌으면 원문 그대로 돌려줘 손상 복구 경로가 처리하게 한다.
 */
export function parseStoredEnvelope(raw: string): StoredEnvelope {
  try {
    const data: unknown = JSON.parse(raw);
    if (
      typeof data === "object" && data !== null && !Array.isArray(data) &&
      (data as Record<string, unknown>)[ENVELOPE_MARK] === true &&
      typeof (data as Record<string, unknown>).state === "string"
    ) {
      const rec = data as Record<string, unknown>;
      const generation = typeof rec.generation === "number" && Number.isFinite(rec.generation)
        ? Math.max(0, Math.floor(rec.generation)) : 0;
      const savedAt = typeof rec.savedAt === "number" && Number.isFinite(rec.savedAt)
        ? Math.max(0, Math.floor(rec.savedAt)) : 0;
      return { json: rec.state as string, generation, savedAt, legacy: false };
    }
  } catch { /* 구버전 원문 또는 손상본 */ }
  return { json: raw, generation: 0, savedAt: 0, legacy: true };
}

/**
 * 저장시각 → 세대 순으로 최신인지 비교한다. 같으면 0.
 * 배치 70(P0): generation은 탭마다 따로 세는 로컬 카운터라, 새 탭이
 * 낮게 시작한 최신 본이 옛 폴백본의 높은 세대에 패배해 역전됐다.
 * 같은 기기 안에서는 저장시각이 실제 최신을 가리키므로 시각을 먼저
 * 보고, 세대는 같은 시각(또는 구버전 원문 savedAt=0)일 때만 보조로 쓴다.
 */
export function compareStored(a: StoredEnvelope, b: StoredEnvelope): number {
  if (a.savedAt !== b.savedAt) return a.savedAt - b.savedAt;
  return a.generation - b.generation;
}

/**
 * 초기 로드 후보를 최신본부터 정렬한다. 저장시각이 같으면 세대,
 * 그것도 같으면 IndexedDB를 먼저 둔다(배치 70: 세대 우선 역전 수정).
 * 내용이 같은 중복본은 한 번만 남긴다.
 */
export function orderStoredCandidates(
  idbRaw: string | null,
  localRaw: string | null,
): { raw: string; source: "idb" | "local"; generation: number; savedAt: number }[] {
  const all: { raw: string; source: "idb" | "local"; generation: number; savedAt: number }[] = [];
  if (idbRaw) {
    const env = parseStoredEnvelope(idbRaw);
    all.push({ raw: env.json, source: "idb", generation: env.generation, savedAt: env.savedAt });
  }
  if (localRaw) {
    const env = parseStoredEnvelope(localRaw);
    if (!all.some((c) => c.raw === env.json)) {
      all.push({ raw: env.json, source: "local", generation: env.generation, savedAt: env.savedAt });
    }
  }
  return all.sort((a, b) => {
    const byTime = b.savedAt - a.savedAt;
    if (byTime !== 0) return byTime;
    const byGen = b.generation - a.generation;
    if (byGen !== 0) return byGen;
    return a.source === "idb" ? -1 : 1;
  });
}

/** 내용 지문(FNV-1a). 팩 적용 시점 내용과 현재 내용을 비교하는 용도다. */
export function contentFingerprint(value: unknown): string {
  const text = JSON.stringify(value) ?? "";
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

/**
 * 팩 지문 대상 내용의 단일 정의(배치 70 P1 통일).
 * 이전에는 batch63·gichul·publicData가 각자 정의해 difficulty나
 * acceptedAnswers·examRound·examNumber·needsOriginal이 한쪽에만
 * 있었고, 같은 packFingerprints를 공유하면서도 판정이 어긋났다.
 * 전 내용 필드를 포함하되 bookmarked는 사용자 상태라 제외한다
 * (북마크 토글이 팩 수정으로 오판되지 않게). createdAt·source도
 * 내용 수정이 아니므로 제외한다.
 * 주의: 정의가 바뀌어 기존 저장 지문과 달라지므로, 팩 내용이 함께
 * 바뀐 항목은 첫 재적용 때 preservedEdits가 일시적으로 늘 수 있다.
 * 재적용하면 새 정의 지문으로 기록돼 이후 판정은 정상화된다.
 */
export function questionPackContent(q: Question) {
  return {
    subject: q.subject, stem: q.stem, choices: q.choices,
    answerIndex: q.answerIndex,
    // 빈 배열과 없음은 같은 뜻이라 정규화해 지문이 갈리지 않게 한다.
    acceptedAnswers: q.acceptedAnswers?.length ? q.acceptedAnswers : undefined,
    explanation: q.explanation, unit: q.unit, year: q.year,
    examRound: q.examRound, examNumber: q.examNumber,
    // 배치 69: 저장 정규화가 needsOriginal:false를 undefined로 바꿔
    // 재로드 뒤 지문이 어긋나던 문제(P0). boolean으로 통일한다.
    needsOriginal: q.needsOriginal === true,
    difficulty: q.difficulty, sourceMemo: q.sourceMemo,
  };
}

export function essayPackContent(e: EssayQuestion) {
  return {
    subject: e.subject, title: e.title, prompt: e.prompt,
    modelAnswer: e.modelAnswer, rubric: e.rubric,
    year: e.year, examRound: e.examRound, examNumber: e.examNumber,
  };
}

export type PackMergeDecision = "keep" | "update" | "preserve-edit";

/**
 * 팩 항목 병합 판정.
 * - 현재 내용이 새 팩과 같으면 keep.
 * - 적용 때 기록한 지문과 현재 내용이 같으면 사용자가 고치지 않은 것이므로
 *   새 팩으로 update.
 * - 그 외(지문이 없는데 내용이 다름 포함)는 사용자 수정으로 보고
 *   preserve-edit. 조용히 되돌리지 않는다.
 */
export function packMergeDecision(
  currentFingerprint: string,
  packFingerprint: string,
  storedFingerprint: string | undefined,
): PackMergeDecision {
  if (currentFingerprint === packFingerprint) return "keep";
  if (storedFingerprint && currentFingerprint === storedFingerprint) return "update";
  return "preserve-edit";
}

/** 검색 결과 이동 대상: 탭 + 항목 id. */
export interface SearchTarget {
  tab: string;
  id: string;
  kind: string;
  nonce: number;
}

/** #rrggbb 색의 상대 휘도(WCAG). */
export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** 두 색의 대비 비율(WCAG). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
