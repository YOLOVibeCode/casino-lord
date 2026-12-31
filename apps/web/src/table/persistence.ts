import type { GameId, TableEvent } from "@casino-lord/core";
import { isPersistedEvent } from "@casino-lord/core";

const DB_NAME = "casino-lord";
const DB_VERSION = 3;
const STORE = "tables";
const OFFLINE_STORE = "offline-queue";
const VIRTUAL_STATE_STORE = "virtual-state";

export interface PersistedVirtualState {
  code: string;
  seriesId: string;
  seedHex: string;
  session: unknown;
  awaiting: "none" | "action" | "trigger";
}

export interface StoredTable {
  code: string;
  game: GameId;
  events: TableEvent[];
  updatedAt: string;
  /**
   * For an online table: these are the server's events and no others, so its log can be taken up
   * from the last one. Logs saved before this was written could have lost some.
   */
  fromServer?: boolean;
}

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "code" });
      }
      if (!db.objectStoreNames.contains(OFFLINE_STORE)) {
        db.createObjectStore(OFFLINE_STORE, { keyPath: "code" });
      }
      if (!db.objectStoreNames.contains(VIRTUAL_STATE_STORE)) {
        db.createObjectStore(VIRTUAL_STATE_STORE, { keyPath: "code" });
      }
    };
  });
}

export async function saveVirtualState(state: PersistedVirtualState): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VIRTUAL_STATE_STORE, "readwrite");
    const req = tx.objectStore(VIRTUAL_STATE_STORE).put(state);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
  });
}

export async function loadVirtualState(code: string): Promise<PersistedVirtualState | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VIRTUAL_STATE_STORE, "readonly");
    const req = tx.objectStore(VIRTUAL_STATE_STORE).get(code);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as PersistedVirtualState | undefined) ?? null);
  });
}

export async function deleteVirtualState(code: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VIRTUAL_STATE_STORE, "readwrite");
    const req = tx.objectStore(VIRTUAL_STATE_STORE).delete(code);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
  });
}

export async function loadTable(code: string): Promise<StoredTable | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(code);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as StoredTable | undefined) ?? null);
  });
}

export async function saveTableEvents(
  code: string,
  game: GameId,
  events: TableEvent[],
  { fromServer = false } = {},
): Promise<void> {
  const persisted = events.filter(isPersistedEvent);
  const record: StoredTable = {
    code,
    game,
    events: persisted,
    updatedAt: new Date().toISOString(),
    ...(fromServer ? { fromServer } : {}),
  };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const req = tx.objectStore(STORE).put(record);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
  });
}

export async function listRecentTables(limit = 10): Promise<StoredTable[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const rows = (req.result as StoredTable[]).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
      resolve(rows.slice(0, limit));
    };
  });
}

export function persistedEventsOnly(events: TableEvent[]): TableEvent[] {
  return events.filter(isPersistedEvent);
}
