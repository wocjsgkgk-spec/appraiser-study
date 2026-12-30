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

/**
 * 배치 74: IndexedDB 읽기 결과를 빈 저장소/오류/값으로 구분한다.
 * 오류를 빈 저장소로 오인하면 샘플 상태를 저장해 실제 기록을 덮을
 * 수 있다. IndexedDB 미지원 환경은 localStorage 폴백이 저장소이므로
 * empty로 본다(오류와 구분).
 */
export type IdbReadResult =
  | { status: "empty" }
  | { status: "error" }
  | { status: "value"; raw: string };

export async function loadStateFromIdbResult(): Promise<IdbReadResult> {
  if (typeof indexedDB === "undefined") return { status: "empty" };
  try {
    const value = await (await db()).get(STORE, KEY);
    return typeof value === "string" && value
      ? { status: "value", raw: value }
      : { status: "empty" };
  } catch {
    return { status: "error" };
  }
}

/** IndexedDB에서 상태 JSON을 읽는다. 미지원·실패 시 null을 돌려 localStorage 폴백으로 이어진다. */
export async function loadStateFromIdb(): Promise<string | null> {
  const result = await loadStateFromIdbResult();
  return result.status === "value" ? result.raw : null;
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

/* 배치 72: 스냅샷 다중 슬롯·동기화 기준·자필 원본 (전부 기기 로컬) */

const SNAPSHOT_SLOTS_KEY = "pre-import-snapshots-v2";
const SYNC_BASE_STATE_KEY = "sync-base-state-v1";
const HANDWRITTEN_FILE_PREFIX = "handwritten-file:";

async function idbGet(key: string): Promise<unknown> {
  if (typeof indexedDB === "undefined") return null;
  try {
    return await (await db()).get(STORE, key);
  } catch {
    return null;
  }
}
async function idbPut(key: string, value: unknown): Promise<boolean> {
  if (typeof indexedDB === "undefined") return false;
  try {
    await (await db()).put(STORE, value, key);
    return true;
  } catch {
    return false;
  }
}
async function idbDelete(key: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    await (await db()).delete(STORE, key);
  } catch {
    /* 무시 */
  }
}

export async function loadSnapshotSlotsRaw(): Promise<string | null> {
  const v = await idbGet(SNAPSHOT_SLOTS_KEY);
  return typeof v === "string" ? v : null;
}
export async function saveSnapshotSlotsRaw(json: string): Promise<boolean> {
  return idbPut(SNAPSHOT_SLOTS_KEY, json);
}

/** 동기화 기준 스냅샷: 마지막으로 서버와 맞춘 상태와 그 서버 시각. */
export interface SyncBaseSnapshot {
  updatedAt: string;
  json: string;
}
export async function saveSyncBaseSnapshot(snap: SyncBaseSnapshot): Promise<boolean> {
  return idbPut(SYNC_BASE_STATE_KEY, JSON.stringify(snap));
}
export async function loadSyncBaseSnapshot(): Promise<SyncBaseSnapshot | null> {
  const v = await idbGet(SYNC_BASE_STATE_KEY);
  if (typeof v !== "string") return null;
  try {
    const parsed = JSON.parse(v) as SyncBaseSnapshot;
    return typeof parsed.updatedAt === "string" && typeof parsed.json === "string"
      ? parsed
      : null;
  } catch {
    return null;
  }
}
export async function clearSyncBaseSnapshot(): Promise<void> {
  await idbDelete(SYNC_BASE_STATE_KEY);
}

/**
 * 자필 원본 보관(배치 72): 문항별 파일 Blob을 IndexedDB에 둔다.
 * 백업·동기화에는 포함되지 않으며, 이 기기에서만 다시 열린다.
 * 문항당 최신 1벌만 유지해 용량이 무한히 자라지 않게 한다.
 */
export interface StoredHandwrittenFiles {
  displayName: string;
  savedAt: string;
  /** 파일 내용 해시(배치 73). 구버전 보관본에는 없음 */
  hash?: string;
  files: { name: string; type: string; blob: Blob }[];
}
export async function saveHandwrittenFiles(
  essayId: string,
  stored: StoredHandwrittenFiles,
): Promise<boolean> {
  return idbPut(HANDWRITTEN_FILE_PREFIX + essayId, stored);
}
export async function loadHandwrittenFiles(
  essayId: string,
): Promise<StoredHandwrittenFiles | null> {
  const v = (await idbGet(HANDWRITTEN_FILE_PREFIX + essayId)) as
    | StoredHandwrittenFiles
    | null;
  if (!v || !Array.isArray(v.files) || v.files.length === 0) return null;
  if (!v.files.every((f) => f && f.blob instanceof Blob)) return null;
  return v;
}
export async function deleteHandwrittenFiles(essayId: string): Promise<void> {
  await idbDelete(HANDWRITTEN_FILE_PREFIX + essayId);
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

/** 자필 원본 보관 목록(배치 73): 총량 표시·예산 정리에 쓴다. */
export async function listHandwrittenEntries(): Promise<
  { essayId: string; bytes: number; savedAt: string; displayName: string }[]
> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const database = await db();
    const keys = await database.getAllKeys(STORE);
    const out: { essayId: string; bytes: number; savedAt: string; displayName: string }[] = [];
    for (const key of keys) {
      if (typeof key !== "string" || !key.startsWith(HANDWRITTEN_FILE_PREFIX)) continue;
      const v = (await database.get(STORE, key)) as StoredHandwrittenFiles | null;
      if (!v || !Array.isArray(v.files)) continue;
      out.push({
        essayId: key.slice(HANDWRITTEN_FILE_PREFIX.length),
        bytes: v.files.reduce((sum, f) => sum + (f?.blob?.size ?? 0), 0),
        savedAt: typeof v.savedAt === "string" ? v.savedAt : "",
        displayName: typeof v.displayName === "string" ? v.displayName : "",
      });
    }
    return out.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
  } catch {
    return [];
  }
}

export async function clearAllHandwrittenFiles(): Promise<number> {
  const entries = await listHandwrittenEntries();
  for (const e of entries) await deleteHandwrittenFiles(e.essayId);
  return entries.length;
}

/** 손상 원본 보관(배치 78): 팩 상태가 커서 localStorage 쿼터를 넘을 수 있어 IDB 별도 키에 둔다. */
const CORRUPT_BACKUP_KEY = "corrupt-state-backup-v1";
export async function saveCorruptBackupToIdb(raw: string): Promise<boolean> {
  const existing = await idbGet(CORRUPT_BACKUP_KEY);
  if (typeof existing === "string" && existing && existing !== raw) {
    return idbPut(`${CORRUPT_BACKUP_KEY}-latest`, raw);
  }
  return idbPut(CORRUPT_BACKUP_KEY, raw);
}
export async function loadCorruptBackupFromIdb(): Promise<string | null> {
  const v = await idbGet(CORRUPT_BACKUP_KEY);
  return typeof v === "string" ? v : null;
}
