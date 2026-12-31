/**
 * 답안 임시저장(초안) 직렬화·검증.
 * 탭 이동·새로고침·브라우저 종료로 긴 답안이 사라지지 않도록
 * localStorage에 따로 저장하고, 복원할 때 형태를 방어적으로 검증한다.
 */

import { normalizePageMemos, normalizePageStrokes } from "./handwriting.ts";
import type { PageMemo, PageStroke } from "./types.ts";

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
  /** 배치 78: 연도×과목 세트 출처 */
  year?: number;
  subject?: string;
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
    const essayIds = [...new Set(data.essayIds as string[])].slice(0, 20);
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
      ...(typeof data.year === "number" && data.year >= 2000 && data.year <= 2100
        ? { year: Math.floor(data.year), subject: typeof data.subject === "string" ? data.subject.slice(0, 50) : undefined }
        : {}),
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

/* ------------------------------------------------------------------ */
/* 자필 초안 보관 (배치 65)                                             */
/* ------------------------------------------------------------------ */

/**
 * 자필 답안 작업 초안: 전사 텍스트·첨삭 메모·펜 획을 문항별로 보관한다.
 * 파일 본문(PDF·이미지 바이트)은 담지 않는다. 다시 올린 파일명이
 * fileName과 다르면 메모·획이 다른 답안에 오귀속될 수 있어 경고한다.
 */
export interface HandwrittenDraft {
  essayId: string;
  transcript: string;
  memos: PageMemo[];
  strokes: PageStroke[];
  /** 초안이 붙어 있던 파일 표시명. 파일 없이 메모만 불러온 경우 없음 */
  fileName?: string;
  /** 파일 내용 SHA-256(hex). 이름보다 우선하는 동일성 기준(배치 73) */
  fileHash?: string;
  savedAt: string;
}

export type HandwrittenDraftMap = Record<string, HandwrittenDraft>;

/** 자필 초안 보관함 localStorage 키 (문항 id -> 초안) */
export const HANDWRITTEN_DRAFT_KEY = "appraiser-study-handwritten-draft-v1";

function cleanHandwrittenDraft(v: unknown): HandwrittenDraft | null {
  if (!isRecord(v)) return null;
  if (typeof v.essayId !== "string" || !v.essayId) return null;
  const transcript =
    typeof v.transcript === "string" ? v.transcript.slice(0, MAX_DRAFT_CHARS) : "";
  const memos = normalizePageMemos(v.memos) ?? [];
  const strokes = normalizePageStrokes(v.strokes) ?? [];
  if (!transcript.trim() && memos.length === 0 && strokes.length === 0) return null;
  return {
    essayId: v.essayId.slice(0, 100),
    transcript,
    memos,
    strokes,
    fileName:
      typeof v.fileName === "string" && v.fileName.trim()
        ? v.fileName.slice(0, 200)
        : undefined,
    fileHash:
      typeof v.fileHash === "string" && /^[0-9a-f]{64}$/.test(v.fileHash)
        ? v.fileHash
        : undefined,
    savedAt: typeof v.savedAt === "string" ? v.savedAt : "",
  };
}

/** 자필 초안 보관함 JSON을 검증한다. 깨진 항목·파일 본문 필드는 버린다. */
export function parseHandwrittenDraftMap(raw: string | null): HandwrittenDraftMap {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return {};
    const out: HandwrittenDraftMap = {};
    for (const [key, value] of Object.entries(data)) {
      const draft = cleanHandwrittenDraft(value);
      if (draft && draft.essayId === key) out[key] = draft;
      if (Object.keys(out).length >= MAX_DRAFT_ESSAYS) break;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * 자필 초안을 보관함에 넣거나(내용이 비면) 지운 새 보관함을 만든다. 원본 불변.
 * 메모·획은 정규화를 거쳐 상한(획 200·총점 15,000) 안에서만 저장된다.
 */
export function upsertHandwrittenDraft(
  map: HandwrittenDraftMap,
  draft: HandwrittenDraft,
): HandwrittenDraftMap {
  const next = { ...map };
  const cleaned = cleanHandwrittenDraft(draft);
  if (!cleaned) {
    delete next[draft.essayId];
    return next;
  }
  next[cleaned.essayId] = cleaned;
  const keys = Object.keys(next);
  if (keys.length > MAX_DRAFT_ESSAYS) {
    const sorted = keys
      .filter((k) => k !== cleaned.essayId)
      .sort((a, b) => (next[a].savedAt < next[b].savedAt ? -1 : 1));
    for (const k of sorted.slice(0, keys.length - MAX_DRAFT_ESSAYS)) delete next[k];
  }
  return next;
}

/** 컴퓨터 작성 초안을 보관함에서 지운 새 보관함(문항 삭제 때). 원본 불변. */
export function removeEssayDraft(
  map: EssayDraftMap,
  essayId: string,
): EssayDraftMap {
  if (!(essayId in map)) return map;
  const next = { ...map };
  delete next[essayId];
  return next;
}

/**
 * 삭제된 문항의 초안 재저장 차단(배치 80).
 * 문항을 지우면 자필 패널이 언마운트되면서 모아 둔 초안을 즉시
 * 저장하고, 진행 중이던 원본 Blob 저장도 늦게 끝날 수 있어 방금
 * 지운 초안·파일이 고아로 되살아났다. 삭제 시점에 표시해 두면
 * 패널의 늦은 저장이 이를 보고 건너뛴다. 같은 문항이 팩 재적용
 * 등으로 다시 생겨 패널이 새로 열리면 표시를 푼다.
 */
const discardedEssayDrafts = new Set<string>();

export function markEssayDraftDiscarded(essayId: string): void {
  if (essayId) discardedEssayDrafts.add(essayId);
}

export function isEssayDraftDiscarded(essayId: string): boolean {
  return discardedEssayDrafts.has(essayId);
}

export function clearEssayDraftDiscarded(essayId: string): void {
  discardedEssayDrafts.delete(essayId);
}

/** 보관함에서 문항 초안을 지운 새 보관함 (채점 완료·초기화 때). 원본 불변. */
export function removeHandwrittenDraft(
  map: HandwrittenDraftMap,
  essayId: string,
): HandwrittenDraftMap {
  if (!(essayId in map)) return map;
  const next = { ...map };
  delete next[essayId];
  return next;
}

/**
 * 다시 올린 파일이 초안·편집 기록의 파일과 다른지 판정한다.
 * 양쪽 이름이 다 있을 때만 불일치로 본다(이름을 모르면 경고하지 않는다).
 */
export function handwrittenFileNameMismatch(
  expectedName: string | undefined,
  actualName: string | undefined,
): boolean {
  if (!expectedName?.trim() || !actualName?.trim()) return false;
  return expectedName.trim() !== actualName.trim();
}
