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

/**
 * 슬롯 배열을 상한 없이 검증한다(배치 80). 유효 슬롯과 깨진 항목
 * 수를 함께 돌려줘, 엄격 판정이 상한 절단과 손상을 구분할 수 있게 한다.
 */
function collectSnapshotSlots(v: unknown[]): { slots: SnapshotSlot[]; invalid: number } {
  const slots: SnapshotSlot[] = [];
  let invalid = 0;
  for (const s of v) {
    if (
      typeof s === "object" && s !== null &&
      typeof (s as SnapshotSlot).id === "string" &&
      typeof (s as SnapshotSlot).json === "string" &&
      (s as SnapshotSlot).json.length > 0
    ) {
      const slot = s as SnapshotSlot;
      slots.push({
        id: slot.id.slice(0, 100),
        createdAt: typeof slot.createdAt === "string" ? slot.createdAt : "",
        label: typeof slot.label === "string" ? slot.label.slice(0, 120) : "교체 전 상태",
        json: slot.json,
      });
    } else {
      invalid += 1;
    }
  }
  return { slots, invalid };
}

export function parseSnapshotSlots(raw: string | null): SnapshotSlot[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return collectSnapshotSlots(v).slots.slice(0, MAX_SNAPSHOTS);
  } catch {
    return [];
  }
}

export type SnapshotSlotsParse =
  | { status: "empty"; slots: SnapshotSlot[] }
  | { status: "ok"; slots: SnapshotSlot[] }
  | { status: "corrupt"; slots: SnapshotSlot[] };

/**
 * 슬롯 원문의 엄격 판정(배치 79): 빈 저장소와 손상을 구분한다.
 * 예전 parseSnapshotSlots는 손상 JSON도 []로 돌려줘, 저장 경로가
 * 빈 슬롯으로 오인하고 전체를 덮어써 기존 슬롯을 잃었다. 손상이면
 * 읽을 수 있는 슬롯만 후보로 보여주되 덮어쓰기는 중단해야 한다.
 * 항목 하나라도 모양이 깨졌으면(미래 형식 포함) 손상으로 본다.
 * 문자열이 아닌 원문(객체 등)도 손상이다.
 */
export function parseSnapshotSlotsStrict(raw: unknown): SnapshotSlotsParse {
  if (raw === null || raw === undefined || raw === "") {
    return { status: "empty", slots: [] };
  }
  if (typeof raw !== "string") return { status: "corrupt", slots: [] };
  let v: unknown;
  try {
    v = JSON.parse(raw) as unknown;
  } catch {
    return { status: "corrupt", slots: [] };
  }
  if (!Array.isArray(v)) return { status: "corrupt", slots: [] };
  // 배치 80(P2): 상한(5개)을 넘는 유효 슬롯이 있어도 손상이 아니다.
  // 예전에는 절단된 개수와 원본 개수를 비교해 6개 이상이면 전부
  // corrupt로 오판했고, 저장 경로가 덮어쓰기를 중단해 슬롯이 굳었다.
  // 전 항목을 검증한 뒤에만 상한으로 자른다(최신 우선 순서 유지).
  const { slots: valid, invalid } = collectSnapshotSlots(v);
  const slots = valid.slice(0, MAX_SNAPSHOTS);
  if (invalid > 0) return { status: "corrupt", slots };
  return { status: slots.length === 0 ? "empty" : "ok", slots };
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
