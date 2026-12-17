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
    if (!data.essayIds.every((id) => typeof id === "string")) return null;
    if (!isRecord(data.answers)) return null;
    const answers: Record<string, string> = {};
    for (const [k, v] of Object.entries(data.answers)) {
      if (typeof v === "string") answers[k] = v;
    }
    if (!Object.values(answers).some((v) => v.trim())) return null;
    return {
      essayIds: data.essayIds as string[],
      answers,
      limitMinutes:
        typeof data.limitMinutes === "number" && data.limitMinutes > 0
          ? data.limitMinutes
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
