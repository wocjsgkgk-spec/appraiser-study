// jakearchibald/idb 8.0.4 (ISC) — 출처 docs/NOTICE.md
import { openDB, type IDBPDatabase } from "idb";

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

/**
 * 마이그레이션 판정: IndexedDB가 비어 있고 localStorage에 기존 데이터가 있으면
 * 그 데이터를 그대로 옮긴다. 둘 다 있으면 IndexedDB를 우선한다.
 */
export function pickInitialRaw(idbRaw: string | null, localRaw: string | null): { raw: string | null; migrate: boolean } {
  if (idbRaw) return { raw: idbRaw, migrate: false };
  if (localRaw) return { raw: localRaw, migrate: true };
  return { raw: null, migrate: false };
}
