/**
 * 배치 48: 남은 사항 순수 로직.
 * - 저장 봉투 세대 판정: IndexedDB 본과 localStorage 폴백본 중 최신본을 고른다.
 * - 팩 내용 지문: 사용자가 고친 팩 항목을 재적용 때 되돌리지 않는다.
 * - 검색 항목 이동 대상과 다크 모드 대비 계산.
 */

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

/** 세대 → 저장시각 순으로 최신인지 비교한다. 같으면 0. */
export function compareStored(a: StoredEnvelope, b: StoredEnvelope): number {
  if (a.generation !== b.generation) return a.generation - b.generation;
  return a.savedAt - b.savedAt;
}

/**
 * 초기 로드 후보를 최신본부터 정렬한다. 같은 세대·시각이면 IndexedDB를
 * 먼저 둔다. 내용이 같은 중복본은 한 번만 남긴다.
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
    const byGen = b.generation - a.generation;
    if (byGen !== 0) return byGen;
    const byTime = b.savedAt - a.savedAt;
    if (byTime !== 0) return byTime;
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
