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
import type { SnapshotSlot } from "./batch72.ts";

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
