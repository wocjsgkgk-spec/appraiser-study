import type { AppState } from "./types.ts";

const ARRAY_KEYS = [
  "questions",
  "attempts",
  "wrongNotes",
  "essays",
  "answers",
  "cards",
  "statutes",
  "usage",
] as const;

/** 가져오기 JSON이 AppState 형태인지 검증한다. 아니면 오류 메시지를 던진다. */
export function parseImportedState(json: string): AppState {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("JSON 형식이 아닙니다.");
  }
  if (typeof data !== "object" || data === null) {
    throw new Error("백업 데이터 형식이 아닙니다.");
  }
  const obj = data as Record<string, unknown>;
  for (const key of ARRAY_KEYS) {
    if (!Array.isArray(obj[key])) {
      throw new Error(`백업 데이터에 ${key} 목록이 없습니다.`);
    }
  }
  if (typeof obj.completions !== "object" || obj.completions === null) {
    throw new Error("백업 데이터에 completions가 없습니다.");
  }
  const state = obj as unknown as AppState;
  // 구버전 백업 호환: 나중에 추가된 목록은 없으면 빈 배열로 채운다.
  return {
    ...state,
    version: 1,
    mockExams: Array.isArray(state.mockExams) ? state.mockExams : [],
    essayMocks: Array.isArray(state.essayMocks) ? state.essayMocks : [],
    calcAttempts: Array.isArray(state.calcAttempts) ? state.calcAttempts : [],
    clozeAttempts: Array.isArray(state.clozeAttempts) ? state.clozeAttempts : [],
  };
}

export function exportState(state: AppState): string {
  return JSON.stringify(state, null, 2);
}
