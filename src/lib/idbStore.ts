// jakearchibald/idb 8.0.4 (ISC) — 출처 docs/NOTICE.md
import { openDB, type IDBPDatabase } from "idb";
import { orderStoredCandidates } from "./batch48.ts";

const DB_NAME = "appraiser-study-db";
const STORE = "state";
const KEY = "app-state-v1";
let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE);
      },
    }).catch((e) => {
      // 열기 실패를 캐시에 남기지 않는다. 다음 저장에서 다시 시도한다.
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}

/** IndexedDB에서 상태 JSON을 읽는다. 미지원·실패 시 null을 돌려 localStorage 폴백으로 이어진다. */
export async function loadStateFromIdb(): Promise<string | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const value = await (await db()).get(STORE, KEY);
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/** IndexedDB에 상태 JSON을 저장한다. 성공 여부를 돌려준다. */
export async function saveStateToIdb(json: string): Promise<boolean> {
  if (typeof indexedDB === "undefined") return false;
  try {
    await (await db()).put(STORE, json, KEY);
    return true;
  } catch {
    return false;
  }
}

const SNAPSHOT_IDB_KEY = "pre-import-snapshot-v1";

/**
 * 교체 전 스냅샷(배치 64): 팩 적용 상태 JSON이 약 6.76MB라
 * localStorage에는 스냅샷 2개째부터 QuotaExceededError로 보관이
 * 조용히 실패했다. 스냅샷을 IndexedDB에 둔다.
 */
export async function saveSnapshotToIdb(json: string): Promise<boolean> {
  if (typeof indexedDB === "undefined") return false;
  try {
    await (await db()).put(STORE, json, SNAPSHOT_IDB_KEY);
    return true;
  } catch {
    return false;
  }
}

export async function loadSnapshotFromIdb(): Promise<string | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const value = await (await db()).get(STORE, SNAPSHOT_IDB_KEY);
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/**
 * 마이그레이션 판정: IndexedDB가 비어 있고 localStorage에 기존 데이터가 있으면
 * 그 데이터를 그대로 옮긴다. 둘 다 있으면 IndexedDB를 우선한다.
 */
export function pickInitialRaw(idbRaw: string | null, localRaw: string | null): { raw: string | null; migrate: boolean } {
  if (idbRaw) return { raw: idbRaw, migrate: false };
  if (localRaw) return { raw: localRaw, migrate: true };
  return { raw: null, migrate: false };
}

/**
 * 저장 직렬화기(배치 27): 연속 update에서 IndexedDB 쓰기가 겹쳐
 * 옛 상태가 새 상태를 덮지 않도록, 마지막 값만 순서대로 쓴다.
 * write가 false를 돌리면 onFail(폴백 저장)을 같은 순서로 호출한다.
 */
export function createSaveSerializer(
  write: (json: string) => Promise<boolean>,
  onFail: (json: string) => void,
  onOk: () => void,
): (json: string) => void {
  let chain: Promise<void> = Promise.resolve();
  let latest: string | null = null;
  let scheduled = false;
  return (json: string) => {
    latest = json;
    if (scheduled) return;
    scheduled = true;
    chain = chain.then(async () => {
      scheduled = false;
      const value = latest;
      latest = null;
      if (value === null) return;
      const ok = await write(value).catch(() => false);
      if (ok) onOk();
      else onFail(value);
    });
  };
}

/**
 * 초기 데이터 후보 순서(배치 27, 48): 저장 세대·시각이 최신인 본부터,
 * 손상됐으면 다음 후보로 폴백할 수 있게 후보 목록을 만든다.
 * 구버전 원문(세대 0)끼리는 IndexedDB를 먼저 둔다.
 */
export function initialRawCandidates(
  idbRaw: string | null,
  localRaw: string | null,
): { raw: string; source: "idb" | "local"; generation: number; savedAt: number }[] {
  return orderStoredCandidates(idbRaw, localRaw);
}
