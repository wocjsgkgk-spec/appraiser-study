/**
 * 배치 74: 코드 리뷰 P0·남은 범위 청산의 순수 로직.
 *
 * 감사 발견:
 * - 인증 fail-open, IndexedDB 오류를 빈 저장소로 오인해 샘플 저장,
 *   foreign-save 무한 재시도, 채점 중 수정한 답안 초안 삭제,
 *   동기화 첫 업로드 동시 실행 시 덮어쓰기.
 * - 모범답안 편집 초안 없음, 다중 탭 초안 덮어쓰기, 스냅샷 성공
 *   판정·복원 후보·시각·중복 판정의 불일치.
 */

import type { FormDraft } from "./batch73.ts";
import { unwrapBackup } from "./batch71.ts";
import {
  parseSnapshotSlotsStrict,
  pushSnapshotSlot,
  type SnapshotSlot,
} from "./batch72.ts";

/* 다중 탭 초안 쓰기 가드 ---------------------------------------------- */

/**
 * 불러온 시점 savedAt(baseSavedAt)보다 저장소의 항목이 새롭고
 * 내용이 다르면 덮지 않는다("conflict"). 같은 내용이거나 저장소가
 * 더 오래됐으면 쓴다. savedAt은 ISO 문자열 비교를 쓴다(빈 값은 가장 오래됨).
 */
export function draftWriteDecision(input: {
  baseSavedAt: string;
  storedSavedAt: string;
  storedContent: string;
  nextContent: string;
}): "write" | "conflict" {
  if (input.storedContent === input.nextContent) return "write";
  return input.storedSavedAt > input.baseSavedAt ? "conflict" : "write";
}

/** 채점 시작 텍스트와 완료 시점 초안이 같을 때만 초안을 지운다. */
export function shouldClearDraftAfterGrade(
  gradedText: string,
  currentDraftText: string,
): boolean {
  return gradedText === currentDraftText;
}

/* 모범답안 편집 초안 (batch73 "model" 종류 배선) ----------------------- */

export interface ModelDraftFields {
  text: string;
  /** 편집 시작 시점의 저장된 모범답안. 복원 시 현재값과 다르면 경고한다. */
  base: string;
}

export function parseModelDraft(
  draft: FormDraft | null | undefined,
): (ModelDraftFields & { editingId: string; savedAt: string }) | null {
  if (!draft || !draft.editingId) return null;
  const text = draft.fields.text;
  const base = draft.fields.base;
  if (typeof text !== "string" || typeof base !== "string") return null;
  return { text, base, editingId: draft.editingId, savedAt: draft.savedAt };
}

export function modelDraftMeaningful(text: string, base: string): boolean {
  return text !== base;
}

/* 스냅샷 후보·중복·병합 ---------------------------------------------- */

export type SnapshotTier = "slots" | "idb-single" | "local";

export interface SnapshotSaveResult {
  ok: boolean;
  /** 실제로 저장된 층. 실패면 null */
  tier: SnapshotTier | null;
  /** 캡처 시각(단일 값). 슬롯 createdAt·봉투 exportedAt·local -at이 공유한다. */
  capturedAt: string;
  /**
   * 배치 79: 슬롯 읽기 오류·손상으로 슬롯 층을 건너뛰고 폴백에
   * 저장했거나 저장에 실패했을 때 사용자에게 알릴 문구. 기존 슬롯은
   * 덮어쓰지 않았다는 뜻을 포함한다.
   */
  warning?: string;
}

export interface SnapshotCandidate {
  id: string;
  source: SnapshotTier;
  /** 캡처 시각. 레거시 보관본은 빈 문자열일 수 있다(가장 오래된 것으로 취급). */
  capturedAt: string;
  label: string;
  json: string;
}

/** cyrb53 해시. 중복 판정용이라 암호학적 강도는 필요 없다. */
export function contentHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}:${text.length}`;
}

/**
 * 스냅샷 중복 판정 키: 봉투면 exportedAt을 제외한 상태+초안의 해시.
 * 같은 내용을 다시 캡처해도 시각만 달라 슬롯을 이중 소모하지 않는다.
 */
export function snapshotContentKey(json: string): string {
  const un = unwrapBackup(json);
  if (!un.isEnvelope) return contentHash(json);
  const draftPart = Object.keys(un.drafts)
    .sort()
    .map((k) => `${k}=${un.drafts[k]}`)
    .join("\n");
  return contentHash(`${un.stateJson}\n${draftPart}`);
}

const SOURCE_PRIORITY: Record<SnapshotTier, number> = {
  slots: 0,
  "idb-single": 1,
  local: 2,
};

/**
 * 복원 후보를 캡처 시각 최신순으로 정렬하고 같은 내용(해시)은
 * 가장 최신 1벌만 남긴다. 빈 시각(레거시)은 맨 뒤로 간다.
 */
export function orderSnapshotCandidates(
  candidates: SnapshotCandidate[],
): SnapshotCandidate[] {
  const sorted = [...candidates]
    .filter((c) => c.json.length > 0)
    .sort((a, b) => {
      if (a.capturedAt !== b.capturedAt) return a.capturedAt < b.capturedAt ? 1 : -1;
      return SOURCE_PRIORITY[a.source] - SOURCE_PRIORITY[b.source];
    });
  const seen = new Set<string>();
  return sorted.filter((c) => {
    const key = snapshotContentKey(c.json);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 파싱에 성공하는 첫 후보를 고른다. 전부 실패하면 null. */
export function pickParseableSnapshot<T>(
  candidates: SnapshotCandidate[],
  parse: (json: string) => T,
): { candidate: SnapshotCandidate; value: T } | null {
  for (const candidate of orderSnapshotCandidates(candidates)) {
    try {
      return { candidate, value: parse(candidate.json) };
    } catch {
      /* 다음 후보로 */
    }
  }
  return null;
}

/**
 * 슬롯 저장 직전 재읽은 목록과 새 슬롯을 id 합집합으로 병합한다.
 * 다른 탭이 그 사이 추가한 슬롯을 덮지 않고, 같은 내용이면
 * 새 슬롯(최신 캡처)만 남긴다. 캡처 시각 최신순, 상한 cap.
 */
export function mergeSnapshotSlotsForSave(
  reread: SnapshotSlot[],
  slot: SnapshotSlot,
  cap = 5,
): SnapshotSlot[] {
  const byId = new Map<string, SnapshotSlot>();
  for (const s of reread) byId.set(s.id, s);
  byId.set(slot.id, slot);
  const sorted = [...byId.values()].sort((a, b) =>
    a.createdAt === b.createdAt ? 0 : a.createdAt < b.createdAt ? 1 : -1,
  );
  const seen = new Set<string>();
  const out: SnapshotSlot[] = [];
  for (const s of sorted) {
    const key = snapshotContentKey(s.json);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= cap) break;
  }
  return out;
}

/* 스냅샷 원자 갱신 계획(배치 79) ------------------------------------ */

/**
 * 슬롯 읽기-병합-쓰기를 단일 IndexedDB readwrite 트랜잭션 안에서
 * 수행할 때의 순수 판정. 트랜잭션 콜백은 동기여야 하므로(대기하면
 * 트랜잭션이 자동 종료된다) 판정을 순수 함수로 분리한다.
 * 손상 원문이면 쓰지 않는다(corrupt): 빈 슬롯으로 오인해 기존
 * 슬롯 전체를 덮던 결함을 막는다.
 */
export type SnapshotSlotsUpdatePlan =
  | { status: "ok"; json: string; slots: SnapshotSlot[] }
  | { status: "corrupt"; slots: SnapshotSlot[] };

export function planSnapshotSlotsUpdate(
  raw: unknown,
  slot: SnapshotSlot,
): SnapshotSlotsUpdatePlan {
  const parsed = parseSnapshotSlotsStrict(raw);
  if (parsed.status === "corrupt") return { status: "corrupt", slots: parsed.slots };
  const slots = mergeSnapshotSlotsForSave(parsed.slots, slot);
  return { status: "ok", json: JSON.stringify(slots), slots };
}

/**
 * 레거시 단일 보관본 → 슬롯 이전 계획(배치 79). 슬롯이 비어 있고
 * 단일 보관본이 있을 때만 이전한다. 슬롯 원문이 손상이면 이전
 * 쓰기로 덮지 않고, 단일 보관본을 후보로만 쓴다. capturedAt은
 * 봉투 exportedAt에서 호출자가 뽑아 넘긴다(없으면 빈 시각).
 */
export type SnapshotMigrationPlan =
  | { status: "migrate"; json: string; slots: SnapshotSlot[] }
  | { status: "already"; slots: SnapshotSlot[] }
  | { status: "corrupt"; slots: SnapshotSlot[] }
  | { status: "none"; slots: SnapshotSlot[] };

export function planSnapshotMigration(
  slotsRaw: unknown,
  singleRaw: unknown,
  capturedAt: string,
): SnapshotMigrationPlan {
  const parsed = parseSnapshotSlotsStrict(slotsRaw);
  if (parsed.status === "corrupt") return { status: "corrupt", slots: parsed.slots };
  if (parsed.slots.length > 0) return { status: "already", slots: parsed.slots };
  if (typeof singleRaw !== "string" || !singleRaw) {
    return { status: "none", slots: [] };
  }
  const slots = pushSnapshotSlot([], {
    id: "legacy",
    createdAt: capturedAt,
    label: "교체 전 상태(이전 보관본)",
    json: singleRaw,
  });
  return { status: "migrate", json: JSON.stringify(slots), slots };
}
