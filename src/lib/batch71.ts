import type { Question, Subject1 } from "./types.ts";
import { SUBJECTS_1 } from "./types.ts";
import { tabFromHash, type TabId } from "./batch29.ts";

/**
 * 배치 71: 액션 딥링크·원본확인 등급·백업 봉투 순수 로직.
 *
 * 감사 발견:
 * - 오늘 큐 "하러 가기"가 탭까지만 가서 오답 과제를 눌러도 전체
 *   모드 첫 문항이 열렸다. 해시에 모드를 실어 목적지까지 간다.
 * - 원본확인 285문항 중 전사가 실제로 비어 있는 것(자리표시·상자
 *   문자)과 OCR 전사 후 플래그만 남은 것을 구분할 수 없어, 표가
 *   비어 있는 문항이 모의고사에 그대로 나올 수 있었다.
 * - 백업 JSON에 초안(논술·자필·모의·계산)이 빠져, 기기를 바꾸면
 *   작성 중 답안이 사라졌다. 봉투 형식으로 초안을 함께 담되
 *   구버전 백업(상태만 있는 JSON)도 그대로 읽는다.
 */

export type QuizIntentMode =
  | "all" | "wrong" | "bookmark" | "random" | "uncertain" | "related" | Subject1;

export interface HashAction {
  tab: TabId;
  mode?: QuizIntentMode;
}

const INTENT_MODES = new Set<string>([
  "all", "wrong", "bookmark", "random", "uncertain", "related", ...SUBJECTS_1,
]);

/** "#quiz?mode=wrong" 형태를 탭+액션으로. 알 수 없는 모드는 버린다. */
export function parseHashAction(hash: string): HashAction {
  const tab = tabFromHash(hash);
  const query = hash.split("?")[1] ?? "";
  const mode = new URLSearchParams(query).get("mode") ?? "";
  if (tab === "quiz" && INTENT_MODES.has(mode)) {
    return { tab, mode: mode as QuizIntentMode };
  }
  return { tab };
}

export function hashForAction(action: HashAction): string {
  return action.mode && action.tab === "quiz"
    ? `#quiz?mode=${encodeURIComponent(action.mode)}`
    : `#${action.tab}`;
}

/**
 * 원본확인 등급.
 * - missing: 지문·보기에 [원문참조]·[원본 확인] 자리표시나 □ 상자
 *   문자가 있어 표·수식이 실제로 비어 있다. 원본 없이는 풀 수 없다.
 * - transcribed: 전사는 있으나 스캔 OCR 검수본이라 원본 대조 전에는
 *   완전성을 보장할 수 없다.
 * - none: 원본확인 표시 없음.
 */
export type OriginalGrade = "missing" | "transcribed" | "none";

export function originalGrade(q: Pick<Question, "needsOriginal" | "stem" | "choices">): OriginalGrade {
  if (!q.needsOriginal) return "none";
  const text = `${q.stem}\n${q.choices.join("\n")}`;
  if (text.includes("[원문참조]") || text.includes("[원본 확인]") || text.includes("□")) {
    return "missing";
  }
  return "transcribed";
}

export function originalGradeLabel(grade: OriginalGrade): string {
  return grade === "missing"
    ? "표·수식 누락 — Q-Net 원본 필요"
    : grade === "transcribed"
      ? "전사 확인 필요 — Q-Net 원본 대조"
      : "";
}

export type OriginalFilter = "all" | "only" | "exclude" | "missingOnly";

export function applyOriginalFilter<T extends Pick<Question, "needsOriginal" | "stem" | "choices">>(
  pool: T[],
  filter: OriginalFilter,
): T[] {
  switch (filter) {
    case "only":
      return pool.filter((q) => q.needsOriginal);
    case "exclude":
      return pool.filter((q) => !q.needsOriginal);
    case "missingOnly":
      return pool.filter((q) => originalGrade(q) === "missing");
    default:
      return pool;
  }
}

/** 모의·무작위 풀에서 표·수식이 비어 있는 문항을 뺀다(원본 없이 풀 수 없음). */
export function excludeMissingOriginal<T extends Pick<Question, "needsOriginal" | "stem" | "choices">>(
  pool: T[],
): T[] {
  return pool.filter((q) => originalGrade(q) !== "missing");
}

/* ------------------------------------------------------------------ */
/* 백업 봉투 (초안 포함)                                                */
/* ------------------------------------------------------------------ */

export const BACKUP_FORMAT = "appraiser-study-backup";

/** 백업에 함께 담는 초안 localStorage 키. 이 목록 밖 키는 복원하지 않는다. */
export const DRAFT_BACKUP_KEYS = [
  "appraiser-study-essay-draft-v1",
  "appraiser-study-handwritten-draft-v1",
  "appraiser-study-mock-draft-v1",
  "appraiser-first-mock-draft-v1",
  "appraiser-calc-draft-v1",
  "appraiser-form-draft-v1",
] as const;

const MAX_DRAFT_VALUE_CHARS = 8_000_000;

export interface BackupEnvelope {
  format: typeof BACKUP_FORMAT;
  version: 2;
  exportedAt: string;
  state: unknown;
  drafts: Record<string, string>;
}

/** 상태 JSON 문자열과 초안 원문 맵을 봉투 JSON으로 묶는다. */
export function buildBackupEnvelope(
  stateJson: string,
  drafts: Record<string, string | null | undefined>,
  exportedAt: string,
): string {
  const clean: Record<string, string> = {};
  for (const key of DRAFT_BACKUP_KEYS) {
    const value = drafts[key];
    if (typeof value === "string" && value && value.length <= MAX_DRAFT_VALUE_CHARS) {
      clean[key] = value;
    }
  }
  const envelope: BackupEnvelope = {
    format: BACKUP_FORMAT,
    version: 2,
    exportedAt,
    state: JSON.parse(stateJson) as unknown,
    drafts: clean,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * 백업 JSON에서 상태 본문과 초안을 꺼낸다.
 * 구버전 백업(상태만 있는 JSON)은 상태 그대로, 초안 없음으로 읽는다.
 */
export function unwrapBackup(json: string): {
  stateJson: string;
  drafts: Record<string, string>;
  /** 봉투 백업인지. 스냅샷 복원은 봉투에 없는 초안 키를 지워야 정확하다(배치 73). */
  isEnvelope: boolean;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { stateJson: json, drafts: {}, isEnvelope: false };
  }
  if (
    !parsed || typeof parsed !== "object" ||
    (parsed as Record<string, unknown>).format !== BACKUP_FORMAT ||
    !("state" in (parsed as Record<string, unknown>))
  ) {
    return { stateJson: json, drafts: {}, isEnvelope: false };
  }
  const envelope = parsed as Record<string, unknown>;
  const drafts: Record<string, string> = {};
  if (envelope.drafts && typeof envelope.drafts === "object") {
    for (const key of DRAFT_BACKUP_KEYS) {
      const value = (envelope.drafts as Record<string, unknown>)[key];
      if (typeof value === "string" && value && value.length <= MAX_DRAFT_VALUE_CHARS) {
        // 깨진 JSON 초안은 복원하지 않는다.
        try {
          JSON.parse(value);
          drafts[key] = value;
        } catch {
          /* 버린다 */
        }
      }
    }
  }
  return { stateJson: JSON.stringify(envelope.state), drafts, isEnvelope: true };
}
