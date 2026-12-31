import { openDb } from "./persistence.js";

const OFFLINE_STORE = "offline-queue";

export interface QueuedEvent {
  clientId: string;
  event: Record<string, unknown> & { type: string };
  enqueuedAt: string;
}

interface QueueRecord {
  code: string;
  items: QueuedEvent[];
}

export async function enqueueOfflineEvent(
  code: string,
  item: { clientId: string; event: Record<string, unknown> & { type: string } },
): Promise<void> {
  const queued = { ...item, enqueuedAt: new Date().toISOString() };
  await updateQueue(code, (items) => [...items, queued]);
}

export async function peekOfflineQueue(code: string): Promise<QueuedEvent[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(OFFLINE_STORE, "readonly").objectStore(OFFLINE_STORE).get(code);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as QueueRecord | undefined)?.items ?? []);
  });
}

export async function shiftOfflineQueue(code: string): Promise<QueuedEvent | null> {
  const before = await updateQueue(code, (items) => items.slice(1));
  return before[0] ?? null;
}

export async function clearOfflineQueue(code: string): Promise<void> {
  await updateQueue(code, () => []);
}

/**
 * Changes a table's queue and returns it as it was. Reading and writing share one transaction:
 * with two, events saved at the same moment would overwrite each other.
 */
async function updateQueue(
  code: string,
  change: (items: QueuedEvent[]) => QueuedEvent[],
): Promise<QueuedEvent[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, "readwrite");
    const store = tx.objectStore(OFFLINE_STORE);
    const req = store.get(code);
    let before: QueuedEvent[] = [];
    req.onsuccess = () => {
      before = (req.result as QueueRecord | undefined)?.items ?? [];
      store.put({ code, items: change(before) } satisfies QueueRecord);
    };
    tx.oncomplete = () => resolve(before);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
