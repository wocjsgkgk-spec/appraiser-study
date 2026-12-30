import { parseImportedState } from "./store.ts";
import { unwrapBackup } from "./batch71.ts";
import type { AppState } from "./types.ts";

/**
 * 배치 66: 가져오기 정규화 결과 보고(투명성).
 *
 * 감사 발견: 백업 가져오기는 정규화 과정에서 형식 오류 항목을 버리고
 * 긴 필드를 잘라내는데, 사용자에게는 최종 건수만 보여 무엇이 빠졌는지
 * 알 수 없었다. 원본 JSON과 정규화 결과를 대조해 버린 항목 수와
 * 잘린 필드 수를 함께 보고한다. 정규화 규칙 자체는 store.ts가 맡는다.
 */

export interface ImportReport {
  state: AppState;
  /** 정규화에서 버려진 항목 수(형식 오류·중복·필수값 없음) */
  dropped: Record<string, number>;
  droppedTotal: number;
  /** 길이 상한을 넘어 잘린 필드 수 */
  truncatedFields: number;
}

const CATEGORIES = [
  "questions", "attempts", "wrongNotes", "essays", "answers", "cards",
  "statutes", "usage", "mockExams", "essayMocks", "calcAttempts",
  "clozeAttempts", "studyLogs", "quickNotes",
] as const;

/** store.ts 정규화 길이 상한과 같은 값. 상한이 바뀌면 함께 고친다. */
const FIELD_CAPS: Record<string, Record<string, number>> = {
  questions: { stem: 10000, explanation: 10000, sourceMemo: 500, unit: 50 },
  cards: { front: 5000, back: 10000 },
  essays: { title: 500, prompt: 20000, modelAnswer: 50000 },
  answers: { text: 200000 },
  statutes: { lawName: 200, article: 200, body: 50000 },
  studyLogs: { memo: 200 },
  quickNotes: { text: 2000 },
};

function countTruncated(raw: Record<string, unknown>): number {
  let count = 0;
  for (const [category, caps] of Object.entries(FIELD_CAPS)) {
    const rows = raw[category];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      for (const [field, cap] of Object.entries(caps)) {
        const value = record[field];
        if (typeof value === "string" && value.length > cap) count += 1;
      }
      if (category === "questions" && Array.isArray(record.choices)) {
        for (const choice of record.choices) {
          if (typeof choice === "string" && choice.length > 2000) count += 1;
        }
      }
    }
  }
  return count;
}

export function parseImportedStateWithReport(json: string): ImportReport {
  const state = parseImportedState(json);
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(unwrapBackup(json).stateJson);
    if (parsed && typeof parsed === "object") {
      raw = parsed as Record<string, unknown>;
    }
  } catch {
    // parseImportedState가 이미 오류를 던졌으므로 여기 오지 않는다.
  }
  const dropped: Record<string, number> = {};
  let droppedTotal = 0;
  for (const category of CATEGORIES) {
    const before = Array.isArray(raw[category]) ? raw[category].length : 0;
    const after = (state[category] as unknown[] | undefined)?.length ?? 0;
    const diff = Math.max(0, before - after);
    if (diff > 0) {
      dropped[category] = diff;
      droppedTotal += diff;
    }
  }
  return { state, dropped, droppedTotal, truncatedFields: countTruncated(raw) };
}

const CATEGORY_LABEL: Record<string, string> = {
  questions: "문제", attempts: "풀이 기록", wrongNotes: "오답 기록",
  essays: "2차 문항", answers: "답안", cards: "카드", statutes: "조문",
  usage: "사용량 기록", mockExams: "모의고사 기록",
  essayMocks: "2차 모의 기록", calcAttempts: "계산 기록",
  clozeAttempts: "빈칸 기록", studyLogs: "공부 기록", quickNotes: "빠른 메모",
};

/** 버린 항목·자른 필드가 있을 때만 보여줄 한 줄. 없으면 빈 문자열. */
export function formatImportReport(report: ImportReport): string {
  const parts: string[] = [];
  if (report.droppedTotal > 0) {
    const detail = Object.entries(report.dropped)
      .map(([k, v]) => `${CATEGORY_LABEL[k] ?? k} ${v}건`)
      .join(" · ");
    parts.push(`형식 오류·중복으로 버린 항목 ${report.droppedTotal}건(${detail})`);
  }
  if (report.truncatedFields > 0) {
    parts.push(`길이 상한을 넘어 잘린 필드 ${report.truncatedFields}개`);
  }
  return parts.join(", ");
}
