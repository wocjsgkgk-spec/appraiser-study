/**
 * 배치 73: 작성 폼 초안·스냅샷 초안·자필 해시/용량 순수 로직.
 *
 * 감사 발견:
 * - 문제·카드·조문·논술 문항 등록 폼은 탭 이동 한 번에 입력이 사라졌다.
 * - 교체 전 스냅샷은 상태만 담아 가져오기로 덮인 초안을 되돌릴 수 없었다.
 * - 자필 원본 저장이 실패하면 안내가 없고, 새로고침 자동 복원이
 *   파일명 불일치로 전사·메모·획 초안을 지워 다시 저장했다(P0).
 * - 자필 동일성 판정이 파일명뿐이라 같은 이름 다른 내용·다른 이름
 *   같은 내용을 구분하지 못했고, 총 용량 예산·정리가 없었다.
 */

export const FORM_DRAFT_KEY = "appraiser-form-draft-v1";
export type FormDraftKind = "quiz" | "card" | "law" | "essay" | "model";

export interface FormDraft {
  fields: Record<string, unknown>;
  savedAt: string;
  editingId?: string;
}
export type FormDraftMap = Partial<Record<FormDraftKind, FormDraft>>;

const KINDS: FormDraftKind[] = ["quiz", "card", "law", "essay", "model"];
const MAX_FIELD_CHARS = 100_000;
const MAX_TOTAL_CHARS = 400_000;

function cleanValue(v: unknown, depth = 0): unknown {
  if (typeof v === "string") return v.slice(0, MAX_FIELD_CHARS);
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "boolean" || v === null) return v;
  if (Array.isArray(v) && depth < 3) return v.slice(0, 50).map((x) => cleanValue(x, depth + 1));
  if (v && typeof v === "object" && depth < 3) {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>).slice(0, 50)) {
      out[k.slice(0, 60)] = cleanValue(val, depth + 1);
    }
    return out;
  }
  return undefined;
}

export function parseFormDraftMap(raw: string | null): FormDraftMap {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== "object") return {};
    const out: FormDraftMap = {};
    for (const kind of KINDS) {
      const v = data[kind] as Record<string, unknown> | undefined;
      if (!v || typeof v !== "object" || !v.fields || typeof v.fields !== "object") continue;
      const fields = cleanValue(v.fields) as Record<string, unknown>;
      if (JSON.stringify(fields).length > MAX_TOTAL_CHARS) continue;
      out[kind] = {
        fields,
        savedAt: typeof v.savedAt === "string" ? v.savedAt : "",
        editingId: typeof v.editingId === "string" && v.editingId ? v.editingId.slice(0, 200) : undefined,
      };
    }
    return out;
  } catch {
    return {};
  }
}

/** meaningful이 거짓이면 항목을 지운다(빈 폼·등록 완료 후 되살아남 방지). 원본 불변. */
export function upsertFormDraft(
  map: FormDraftMap,
  kind: FormDraftKind,
  fields: Record<string, unknown>,
  savedAt: string,
  meaningful: boolean,
  editingId?: string | null,
): FormDraftMap {
  const next = { ...map };
  if (!meaningful) {
    delete next[kind];
    return next;
  }
  const cleaned = cleanValue(fields) as Record<string, unknown>;
  if (JSON.stringify(cleaned).length > MAX_TOTAL_CHARS) return map;
  next[kind] = { fields: cleaned, savedAt, editingId: editingId || undefined };
  return next;
}

export function loadFormDraft(kind: FormDraftKind): FormDraft | null {
  if (typeof window === "undefined") return null;
  try {
    return parseFormDraftMap(localStorage.getItem(FORM_DRAFT_KEY))[kind] ?? null;
  } catch {
    return null;
  }
}

export type FormDraftSaveResult =
  | { status: "saved"; savedAt: string }
  | { status: "conflict"; savedAt: string; stored: FormDraft }
  | { status: "error"; savedAt: string };

/**
 * 배치 74: 다중 탭 폼 초안 쓰기 가드. 불러온 시점(baseSavedAt)보다
 * 저장소 항목이 새롭고 내용이 다르면 덮지 않고 conflict와 저장본을
 * 돌려준다(호출부가 불러오기/덮기 배너를 띄운다). force면 덮는다.
 */
export function saveFormDraftGuarded(
  kind: FormDraftKind,
  fields: Record<string, unknown>,
  meaningful: boolean,
  editingId: string | null | undefined,
  baseSavedAt: string,
  force = false,
): FormDraftSaveResult {
  const savedAt = new Date().toISOString();
  if (typeof window === "undefined") return { status: "saved", savedAt };
  try {
    const map = parseFormDraftMap(localStorage.getItem(FORM_DRAFT_KEY));
    const stored = map[kind];
    if (!force && stored && stored.savedAt > baseSavedAt) {
      const nextContent = meaningful
        ? JSON.stringify({ fields, editingId: editingId ?? null })
        : "";
      const storedContent = JSON.stringify({
        fields: stored.fields,
        editingId: stored.editingId ?? null,
      });
      if (storedContent !== nextContent) {
        return { status: "conflict", savedAt: baseSavedAt, stored };
      }
    }
    const next = upsertFormDraft(map, kind, fields, savedAt, meaningful, editingId);
    localStorage.setItem(FORM_DRAFT_KEY, JSON.stringify(next));
    return { status: "saved", savedAt: meaningful ? savedAt : "" };
  } catch {
    return { status: "error", savedAt: baseSavedAt };
  }
}

/** 폼 초안을 기기 로컬에 저장한다. 실패하면 false(호출부가 안내). */
export function saveFormDraft(
  kind: FormDraftKind,
  fields: Record<string, unknown>,
  meaningful: boolean,
  editingId?: string | null,
): boolean {
  if (typeof window === "undefined") return true;
  try {
    const map = upsertFormDraft(
      parseFormDraftMap(localStorage.getItem(FORM_DRAFT_KEY)),
      kind, fields, new Date().toISOString(), meaningful, editingId,
    );
    localStorage.setItem(FORM_DRAFT_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

export function clearFormDraft(kind: FormDraftKind): void {
  saveFormDraft(kind, {}, false);
}

/* 자필 동일성·용량 -------------------------------------------------- */

export type HandwrittenDecision = "keep" | "warn-keep" | "reset";

/**
 * 자필 파일 교체 판정. 해시가 있으면 해시가 기준이고, 없으면 파일명.
 * 자동 복원(restored) 경로에서는 불일치여도 초안을 지우지 않는다(P0):
 * 원본 저장이 실패해 옛 원본이 남은 경우 새 파일 기준 초안이 사라진다.
 */
export function decideHandwrittenAccept(input: {
  expectedHash?: string;
  actualHash?: string;
  expectedName?: string;
  actualName?: string;
  restored?: boolean;
  editing?: boolean;
}): HandwrittenDecision {
  const { expectedHash, actualHash, expectedName, actualName, restored, editing } = input;
  let mismatch: boolean | null = null;
  if (expectedHash && actualHash) mismatch = expectedHash !== actualHash;
  else if (expectedName?.trim() && actualName?.trim()) {
    mismatch = expectedName.trim() !== actualName.trim();
  }
  if (mismatch === null) return "warn-keep";
  if (!mismatch) return "keep";
  if (restored || editing) return "warn-keep";
  return "reset";
}

/** 파일 바이트 SHA-256(hex). Web Crypto가 없으면 빈 문자열. */
export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}

export const HANDWRITTEN_BUDGET_BYTES = 500 * 1024 * 1024;

export interface HandwrittenEntry {
  essayId: string;
  bytes: number;
  savedAt: string;
}

/** 예산 초과 시 오래된 원본부터 정리 대상을 고른다(keepId는 제외). */
export function planHandwrittenPrune(
  entries: HandwrittenEntry[],
  budget = HANDWRITTEN_BUDGET_BYTES,
  keepId?: string,
): string[] {
  let total = entries.reduce((sum, e) => sum + Math.max(0, e.bytes), 0);
  if (total <= budget) return [];
  const oldest = [...entries]
    .filter((e) => e.essayId !== keepId)
    .sort((a, b) => (a.savedAt < b.savedAt ? -1 : 1));
  const out: string[] = [];
  for (const e of oldest) {
    if (total <= budget) break;
    out.push(e.essayId);
    total -= Math.max(0, e.bytes);
  }
  return out;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/* 스냅샷 슬롯 중복 제거 ---------------------------------------------- */

/** 같은 json 본문 슬롯은 최신 1벌만 남긴다(교체 1회에 슬롯 2벌 소모 방지). */
export function dedupeSnapshotSlots<T extends { json: string }>(slots: T[]): T[] {
  const seen = new Set<string>();
  return slots.filter((s) => {
    if (seen.has(s.json)) return false;
    seen.add(s.json);
    return true;
  });
}
