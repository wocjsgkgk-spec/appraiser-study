/**
 * 기기 간 동기화 페이로드 검증 (순수 로직, 테스트 가능).
 * 실제 Supabase 호출은 src/app/api/sync/route.ts 가 맡는다.
 * 동기화 단위는 AppState 전체 한 덩어리(id='main' 행 하나)다.
 * 자필 파일 본문은 parseImportedState 정규화에서 걸러져 올라가지 않는다.
 */
import { parseImportedState } from "./store.ts";
import type { AppState } from "./types.ts";

/** 동기화 페이로드 상한. 개인 학습 데이터로는 충분하고, 과대 업로드를 막는다. */
export const MAX_SYNC_BYTES = 4_000_000;

export interface SyncUpload {
  state: AppState;
  /** 클라이언트가 마지막으로 확인한 서버 updated_at. 충돌 감지에 쓴다. */
  baseUpdatedAt: string | null;
  /** 충돌을 알고도 덮어쓰겠다는 명시적 확인 */
  force: boolean;
}

export type SyncValidation =
  | { ok: true; upload: SyncUpload }
  | { ok: false; error: string };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * 업로드 본문 { state, baseUpdatedAt?, force? } 을 검증·정규화한다.
 * state 형태가 백업 JSON과 같아야 하며, 깨진 항목은 정규화로 걸러진다.
 */
export function validateSyncPayload(body: unknown): SyncValidation {
  if (!isRecord(body) || !isRecord(body.state)) {
    return { ok: false, error: "state가 필요합니다." };
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(body.state);
  } catch {
    return { ok: false, error: "state를 직렬화할 수 없습니다." };
  }
  if (new TextEncoder().encode(serialized).length > MAX_SYNC_BYTES) {
    return {
      ok: false,
      error: `동기화 데이터가 너무 큽니다(최대 ${Math.floor(MAX_SYNC_BYTES / 1_000_000)}MB). JSON 백업으로 옮기세요.`,
    };
  }
  let state: AppState;
  try {
    state = parseImportedState(serialized);
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "state 형식이 올바르지 않습니다.",
    };
  }
  const base =
    typeof body.baseUpdatedAt === "string" &&
    !Number.isNaN(Date.parse(body.baseUpdatedAt))
      ? body.baseUpdatedAt
      : null;
  return { ok: true, upload: { state, baseUpdatedAt: base, force: body.force === true } };
}

/**
 * 충돌 판정(배치 48): 서버에 행이 있는데 클라이언트 기준 시각이 없으면
 * 이 기기가 서버 상태를 확인한 적이 없는 것이므로 충돌로 본다.
 * 기준 시각이 있고 서버 시각과 다르면 다른 기기가 먼저 올린 것이다.
 * 서버 행이 없을 때만 충돌이 아니다(첫 업로드).
 */
export function hasSyncConflict(
  serverUpdatedAt: string | null,
  baseUpdatedAt: string | null,
): boolean {
  if (!serverUpdatedAt) return false;
  const server = Date.parse(serverUpdatedAt);
  if (Number.isNaN(server)) return true;
  if (!baseUpdatedAt) return true;
  const base = Date.parse(baseUpdatedAt);
  if (Number.isNaN(base)) return true;
  return server !== base;
}

/** Supabase REST 기본 URL을 검증·정규화한다. http/https가 아니면 null. */
export function normalizeSupabaseUrl(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().replace(/\/+$/, "");
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return value;
  } catch {
    return null;
  }
}

export interface SyncRow {
  state: AppState;
  updatedAt: string;
}

/** Supabase REST 조회 응답(행 배열)을 검증한다. 행이 없으면 null, 깨졌으면 오류. */
export function parseSyncRow(data: unknown): SyncRow | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const row = data[0];
  if (!isRecord(row) || !isRecord(row.state)) {
    throw new Error("서버 동기화 데이터 형식이 올바르지 않습니다.");
  }
  const state = parseImportedState(JSON.stringify(row.state));
  const updatedAt =
    typeof row.updated_at === "string" && !Number.isNaN(Date.parse(row.updated_at))
      ? row.updated_at
      : "";
  return { state, updatedAt };
}

/** 동기화 데이터 규모 요약 (다운로드 확인 문구용) */
export function syncStateSummary(state: AppState): string {
  return `문제 ${state.questions.length}개 · 답안 ${state.answers.length}건 · 카드 ${state.cards.length}장 · 조문 ${state.statutes.length}개`;
}

/**
 * 업로드 쓰기 방식(배치 74).
 * - force: 확인 후 덮어쓰기(upsert)
 * - base 있음: updated_at 조건부 PATCH(원자적 충돌 검사, 배치 68)
 * - base 없음(첫 업로드): insert-only. 조회와 쓰기 사이에 다른
 *   기기가 먼저 넣으면 PK 충돌 409로 막아 덮어쓰지 않는다.
 */
export type SyncWriteMode = "force-upsert" | "conditional-patch" | "insert-only";
export function syncWriteMode(force: boolean, baseUpdatedAt: string | null): SyncWriteMode {
  if (force) return "force-upsert";
  return baseUpdatedAt ? "conditional-patch" : "insert-only";
}
