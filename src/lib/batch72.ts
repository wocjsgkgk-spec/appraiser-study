/**
 * 배치 72: 남은 범위 — 탭 작업 상태 복원, 스냅샷 다중 슬롯,
 * 동기화 기준 스냅샷 선택의 순수 로직.
 * 탭 상태와 스냅샷은 기기 로컬 전용이라 백업·동기화에 넣지 않는다.
 */

export const TAB_STATE_KEY = "appraiser-study-tab-state-v1";
export const MAX_SNAPSHOTS = 5;

export interface QuizTabState {
  mode: string;
  unitFilter: string;
  yearFilter: string;
  explanationFilter: string;
  originalFilter: string;
  index: number;
  questionId: string | null;
}
export interface CardsTabState {
  listQuery: string;
  listKind: string;
  index: number;
}
export interface LawTabState {
  statuteFilter: string;
  openGroups: string[];
}
export interface TabWorkState {
  quiz?: QuizTabState;
  cards?: CardsTabState;
  law?: LawTabState;
}

const str = (v: unknown, max = 200): string =>
  typeof v === "string" ? v.slice(0, max) : "";
const idx = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0
    ? Math.min(Math.floor(v), 100000)
    : 0;

/** 깨진 저장본에서도 안전한 탭 상태만 건진다. */
export function parseTabWorkState(raw: string | null): TabWorkState {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: TabWorkState = {};
    const q = v.quiz as Record<string, unknown> | undefined;
    if (q && typeof q === "object") {
      out.quiz = {
        mode: str(q.mode, 40) || "all",
        unitFilter: str(q.unitFilter),
        yearFilter: str(q.yearFilter, 20),
        explanationFilter: str(q.explanationFilter, 40) || "all",
        originalFilter: str(q.originalFilter, 40) || "all",
        index: idx(q.index),
        questionId: typeof q.questionId === "string" ? q.questionId.slice(0, 200) : null,
      };
    }
    const c = v.cards as Record<string, unknown> | undefined;
    if (c && typeof c === "object") {
      out.cards = { listQuery: str(c.listQuery), listKind: str(c.listKind, 60) || "전체", index: idx(c.index) };
    }
    const l = v.law as Record<string, unknown> | undefined;
    if (l && typeof l === "object") {
      out.law = {
        statuteFilter: str(l.statuteFilter),
        openGroups: Array.isArray(l.openGroups)
          ? l.openGroups.filter((x): x is string => typeof x === "string").slice(0, 50).map((x) => x.slice(0, 200))
          : [],
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function loadTabWorkState(): TabWorkState {
  if (typeof window === "undefined") return {};
  try {
    return parseTabWorkState(localStorage.getItem(TAB_STATE_KEY));
  } catch {
    return {};
  }
}

export function saveTabWorkState(patch: Partial<TabWorkState>): void {
  if (typeof window === "undefined") return;
  try {
    const next = { ...loadTabWorkState(), ...patch };
    localStorage.setItem(TAB_STATE_KEY, JSON.stringify(next));
  } catch {
    /* 기기 설정 저장 실패는 학습 기록과 무관하므로 조용히 둔다 */
  }
}

/* 스냅샷 다중 슬롯 -------------------------------------------------- */

export interface SnapshotSlot {
  id: string;
  createdAt: string;
  label: string;
  /** exportState JSON 본문 */
  json: string;
}

/** 새 스냅샷을 맨 앞에 넣고 상한을 넘는 오래된 슬롯을 버린다. */
export function pushSnapshotSlot(
  slots: SnapshotSlot[],
  slot: SnapshotSlot,
  cap = MAX_SNAPSHOTS,
): SnapshotSlot[] {
  return [slot, ...slots.filter((s) => s.id !== slot.id)].slice(0, cap);
}

export function parseSnapshotSlots(raw: string | null): SnapshotSlot[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter(
        (s): s is SnapshotSlot =>
          typeof s === "object" && s !== null &&
          typeof (s as SnapshotSlot).id === "string" &&
          typeof (s as SnapshotSlot).json === "string" &&
          (s as SnapshotSlot).json.length > 0,
      )
      .map((s) => ({
        id: s.id.slice(0, 100),
        createdAt: typeof s.createdAt === "string" ? s.createdAt : "",
        label: typeof s.label === "string" ? s.label.slice(0, 120) : "교체 전 상태",
        json: s.json,
      }))
      .slice(0, MAX_SNAPSHOTS);
  } catch {
    return [];
  }
}

/**
 * 동기화 기준 스냅샷 사용 판정: 저장된 기준 시각이 마지막으로
 * 확인한 서버 시각과 같을 때만 공통 조상으로 믿는다.
 * 어긋나면(가져오기·복원·다른 기기 업로드 뒤) 합집합 병합으로 돌아간다.
 */
export function canUseSyncBaseSnapshot(
  baseUpdatedAt: string | null,
  snapshotUpdatedAt: string | null,
): boolean {
  return Boolean(baseUpdatedAt && snapshotUpdatedAt && baseUpdatedAt === snapshotUpdatedAt);
}
