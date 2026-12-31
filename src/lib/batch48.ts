/**
 * 배치 48: 남은 사항 순수 로직.
 * - 저장 봉투 세대 판정: IndexedDB 본과 localStorage 폴백본 중 최신본을 고른다.
 * - 팩 내용 지문: 사용자가 고친 팩 항목을 재적용 때 되돌리지 않는다.
 * - 검색 항목 이동 대상과 다크 모드 대비 계산.
 */
import type { Card, EssayQuestion, Question, Statute } from "./types.ts";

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

/** 카드 팩 내용(복습 진행 제외). 지문·병합 판정의 단일 정의(배치 79). */
export function cardPackContent(c: Pick<Card, "front" | "back" | "kind">) {
  return { front: c.front, back: c.back, kind: c.kind };
}

/**
 * 조문 팩 내용(배치 79). checkedAt·needsCheck는 확인 메타데이터라
 * 제외한다. 사용자가 본문을 고치면 지문이 달라져 보존 판정을 받고,
 * 확인일만 새로 찍는 행위는 내용 수정으로 오판하지 않는다.
 */
export function statutePackContent(
  s: Pick<Statute, "lawName" | "article" | "body" | "promulgatedAt" | "effectiveAt" | "revisedAt" | "sourceUrl">,
) {
  return {
    lawName: s.lawName, article: s.article, body: s.body,
    promulgatedAt: s.promulgatedAt, effectiveAt: s.effectiveAt,
    revisedAt: s.revisedAt, sourceUrl: s.sourceUrl,
  };
}

/** cyrb53 해시(16진수 16자리). 안정 ID용이라 암호학적 강도는 필요 없다. */
export function stableContentHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * 팩 카드 안정 ID(배치 79): 배열 인덱스(public-card-N) 대신 앞면
 * 내용 해시를 쓴다. 팩 중간에 카드가 삽입·재정렬돼도 기존 카드의
 * ID와 복습 진행이 어긋나지 않는다. 앞면 자체가 팩에서 교정되면
 * ID가 바뀌므로, 병합 매칭(지문·앞면·레거시 인덱스)이 진행을
 * 이어받는다(publicData.mergePublicPack).
 */
export function stablePackCardId(front: string): string {
  return `public-card-h-${stableContentHash(front)}`;
}

/** 배치 79 이전의 인덱스 기반 팩 카드 ID인지. */
export function isLegacyPackCardId(id: string): boolean {
  return /^public-card-\d+$/.test(id);
}

/**
 * 팩에서 온 항목 ID인지(툼스톤 대상). 사용자 항목은 해당 없다.
 * 배치 80(P1): 공개 자료 팩(public-)만 인정하면 공식 1·2차 기출
 * (gichul1-/gichul2-)과 관련 자격 기출(related-) 삭제가 툼스톤에
 * 남지 않아 팩 재적용·동기화 때 되살아났다. 팩 접두사를 전부 인정한다.
 */
export const PACK_ITEM_ID_PREFIXES = [
  "public-",
  "gichul1-",
  "gichul2-",
  "related-",
] as const;

export function isPackItemId(id: string): boolean {
  return PACK_ITEM_ID_PREFIXES.some((prefix) => id.startsWith(prefix));
}

export const MAX_PACK_TOMBSTONES = 5000;

/**
 * 삭제한 팩 항목 툼스톤(배치 79): 팩 재적용·동기화 병합에서
 * 되살아나지 않게 삭제한 팩 항목 id를 남긴다. 사용자 항목 삭제는
 * 기록하지 않는다(팩이 다시 만들지 않으므로). 상한을 넘으면
 * 오래된 것부터 버린다(그 항목은 재적용 때 되살아날 수 있다).
 */
export function addPackTombstone(
  tombstones: string[] | undefined,
  id: string,
): string[] | undefined {
  if (!isPackItemId(id)) return tombstones;
  const next = [...(tombstones ?? []).filter((t) => t !== id), id];
  return next.slice(-MAX_PACK_TOMBSTONES);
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

/**
 * 병합 뒤 저장할 지문(배치 79 정책 변경).
 * - keep·update: 현재 내용이 팩과 같아지므로 팩 지문이 새 기준(base)이다.
 * - preserve-edit: 기준을 전진시키지 않는다. 예전에는 팩 지문으로
 *   덮어써서, 사용자가 편집을 되돌려 원래 팩 내용으로 돌아가도
 *   현재 내용≠기준이라 영원히 preserve-edit에 갇혀 팩 갱신을
 *   받지 못했다. 기준을 그대로 두면 되돌린 순간 update로 풀린다.
 *   지문이 없던 레거시 preserve도 없는 채로 둔다(기준을 지어내지
 *   않는다). 조문 레거시만 예외로 기준을 입양한다(publicData 참고).
 */
export function packFingerprintAfterMerge(
  decision: PackMergeDecision,
  storedFingerprint: string | undefined,
  packFingerprint: string,
): string | undefined {
  return decision === "preserve-edit" ? storedFingerprint : packFingerprint;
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
