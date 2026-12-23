// 배치 41: 계산 유형별 통계·계산 초안 보관·타이머 표시 모드.
// 순수 로직만 둔다(컴포넌트는 표시와 저장 연결만 담당).

import type { CalcKind } from "./calc";

export interface CalcAttemptLike {
  kind: string;
  correctSteps: number;
  totalSteps: number;
}

export interface CalcKindStat {
  kind: CalcKind;
  attempts: number;
  correctSteps: number;
  totalSteps: number;
  /** 단계 정답률(%). 기록이 없으면 null — 약점으로 단정하지 않는다. */
  rate: number | null;
}

/** 계산 유형별 단계 정답률. 기록 없는 유형은 rate=null로 남긴다. */
export function calcKindStats(
  attempts: CalcAttemptLike[],
  kinds: CalcKind[],
): CalcKindStat[] {
  return kinds.map((kind) => {
    const mine = attempts.filter((a) => a.kind === kind);
    const correctSteps = mine.reduce((s, a) => s + Math.max(0, a.correctSteps), 0);
    const totalSteps = mine.reduce((s, a) => s + Math.max(0, a.totalSteps), 0);
    return {
      kind,
      attempts: mine.length,
      correctSteps,
      totalSteps,
      rate: totalSteps === 0 ? null : Math.round((correctSteps / totalSteps) * 100),
    };
  });
}

/**
 * 다음에 연습할 계산 유형 추천.
 * 기록이 있는 유형 중 정답률이 가장 낮은 유형을, 기록이 전혀 없으면
 * 첫 유형을 돌려준다. 표본이 1문제뿐인 유형은 단정하지 않고
 * 기록이 쌓인 유형보다 뒤로 둔다.
 */
export function weakestCalcKind(stats: CalcKindStat[]): CalcKind | null {
  if (stats.length === 0) return null;
  const practiced = stats.filter((s) => s.rate !== null);
  if (practiced.length === 0) return stats[0].kind;
  const sorted = [...practiced].sort((a, b) => {
    const aThin = a.attempts < 2 ? 1 : 0;
    const bThin = b.attempts < 2 ? 1 : 0;
    if (aThin !== bThin) return aThin - bThin;
    return (a.rate ?? 101) - (b.rate ?? 101);
  });
  return sorted[0].kind;
}

// ---- 계산 초안(탭 이동·새로고침에도 풀던 문제와 입력 유지) ----

export const CALC_DRAFT_KEY = "appraiser-calc-draft-v1";
export const CALC_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface CalcDraft {
  kind: CalcKind | "random";
  seed: number;
  inputs: string[];
  savedAt: number;
}

export function serializeCalcDraft(draft: CalcDraft): string {
  return JSON.stringify({
    kind: draft.kind,
    seed: Math.floor(draft.seed),
    inputs: draft.inputs.slice(0, 12).map((v) => String(v).slice(0, 40)),
    savedAt: draft.savedAt,
  });
}

/** 깨진 초안·오래된 초안은 버린다(입력값이 있는 초안만 복원). */
export function parseCalcDraft(
  raw: string | null,
  now: number = Date.now(),
): CalcDraft | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    const kinds = ["random", "comparison", "official", "income", "cost"];
    if (typeof data.kind !== "string" || !kinds.includes(data.kind)) return null;
    if (typeof data.seed !== "number" || !Number.isFinite(data.seed)) return null;
    if (typeof data.savedAt !== "number" || now - data.savedAt > CALC_DRAFT_MAX_AGE_MS) return null;
    if (data.savedAt > now + 60_000) return null;
    const inputs = Array.isArray(data.inputs)
      ? data.inputs.slice(0, 12).map((v) => (typeof v === "string" ? v.slice(0, 40) : ""))
      : [];
    if (!inputs.some((v) => v.trim() !== "")) return null;
    return {
      kind: data.kind as CalcDraft["kind"],
      seed: Math.floor(data.seed),
      inputs,
      savedAt: data.savedAt,
    };
  } catch {
    return null;
  }
}

// ---- 집중 타이머 표시 모드 ----

export type FocusPillMode = "edge" | "pill";

/**
 * 유휴 상태(시작 전·닫힘)에서는 화면 가장자리 탭으로 줄여
 * 본문 버튼을 가리지 않고, 실행·일시정지·열림 상태에서는
 * 남은 시간을 보여주는 알약으로 넓힌다.
 */
export function focusPillMode(started: boolean, open: boolean): FocusPillMode {
  return started || open ? "pill" : "edge";
}
