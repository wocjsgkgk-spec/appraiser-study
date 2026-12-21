/**
 * 답안 임시저장(초안) 직렬화·검증.
 * 탭 이동·새로고침·브라우저 종료로 긴 답안이 사라지지 않도록
 * localStorage에 따로 저장하고, 복원할 때 형태를 방어적으로 검증한다.
 */

export interface EssayDraft {
  essayId: string;
  text: string;
  savedAt: string;
}

export interface MockDraft {
  essayIds: string[];
  answers: Record<string, string>;
  limitMinutes: number;
  savedAt: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

export function parseEssayDraft(raw: string | null): EssayDraft | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    if (typeof data.essayId !== "string" || typeof data.text !== "string") return null;
    if (!data.text.trim()) return null;
    return {
      essayId: data.essayId,
      text: data.text,
      savedAt: typeof data.savedAt === "string" ? data.savedAt : "",
    };
  } catch {
    return null;
  }
}

export function parseMockDraft(raw: string | null): MockDraft | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    if (!Array.isArray(data.essayIds) || data.essayIds.length === 0) return null;
    if (!data.essayIds.every((id) => typeof id === "string" && id.length <= 100)) return null;
    const essayIds = [...new Set(data.essayIds as string[])].slice(0, 10);
    if (!isRecord(data.answers)) return null;
    const answers: Record<string, string> = {};
    for (const id of essayIds) {
      const v = data.answers[id];
      if (typeof v === "string") answers[id] = v.slice(0, 100_000);
    }
    if (!Object.values(answers).some((v) => v.trim())) return null;
    return {
      essayIds,
      answers,
      limitMinutes:
        typeof data.limitMinutes === "number" && data.limitMinutes > 0
          ? Math.min(600, data.limitMinutes)
          : 100,
      savedAt: typeof data.savedAt === "string" ? data.savedAt : "",
    };
  } catch {
    return null;
  }
}

/** 저장 시각 표시 (HH:MM). 잘못된 값이면 빈 문자열. */
export function draftSavedLabel(savedAt: string): string {
  const d = new Date(savedAt);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** 문항별 초안 보관함 (배치 27): 문항을 오가도 서로 덮어쓰지 않는다. */
export type EssayDraftMap = Record<string, EssayDraft>;

export const MAX_DRAFT_CHARS = 100_000;
export const MAX_DRAFT_ESSAYS = 50;

function cleanDraft(v: unknown): EssayDraft | null {
  if (!isRecord(v)) return null;
  if (typeof v.essayId !== "string" || !v.essayId) return null;
  if (typeof v.text !== "string" || !v.text.trim()) return null;
  return {
    essayId: v.essayId.slice(0, 100),
    text: v.text.slice(0, MAX_DRAFT_CHARS),
    savedAt: typeof v.savedAt === "string" ? v.savedAt : "",
  };
}

/**
 * 보관함 JSON을 검증한다. 구버전 단일 초안({essayId,text})도 읽어
 * 보관함 형태로 옮긴다(마이그레이션).
 */
export function parseEssayDraftMap(raw: string | null): EssayDraftMap {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return {};
    const single = cleanDraft(data);
    if (single) return { [single.essayId]: single };
    const out: EssayDraftMap = {};
    for (const [key, value] of Object.entries(data)) {
      const draft = cleanDraft(value);
      if (draft && draft.essayId === key) out[key] = draft;
      if (Object.keys(out).length >= MAX_DRAFT_ESSAYS) break;
    }
    return out;
  } catch {
    return {};
  }
}

/** 초안을 보관함에 넣거나(빈 텍스트면) 지운 새 보관함을 만든다. 원본 불변. */
export function upsertEssayDraft(
  map: EssayDraftMap,
  essayId: string,
  text: string,
  savedAt: string,
): EssayDraftMap {
  const next = { ...map };
  if (!text.trim()) {
    delete next[essayId];
    return next;
  }
  next[essayId] = { essayId, text: text.slice(0, MAX_DRAFT_CHARS), savedAt };
  const keys = Object.keys(next);
  if (keys.length > MAX_DRAFT_ESSAYS) {
    // 가장 오래된 초안부터 정리한다(지금 쓰는 문항은 남긴다).
    const sorted = keys
      .filter((k) => k !== essayId)
      .sort((a, b) => (next[a].savedAt < next[b].savedAt ? -1 : 1));
    for (const k of sorted.slice(0, keys.length - MAX_DRAFT_ESSAYS)) delete next[k];
  }
  return next;
}
