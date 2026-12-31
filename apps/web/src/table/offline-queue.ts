import { openDb } from "./persistence.js";

const OFFLINE_STORE = "offline-queue";

export interface QueuedEvent {
  clientId: string;
  event: Record<string, unknown> & { type: string };
  enqueuedAt: string;
  /** The last event of the server's that we had: this one can only be in its log after it. */
  after?: number;
}

interface QueueRecord {
  code: string;
  items: QueuedEvent[];
}

export async function enqueueOfflineEvent(
  code: string,
  item: Omit<QueuedEvent, "enqueuedAt">,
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

export async function removeOfflineEvent(code: string, clientId: string): Promise<void> {
  await updateQueue(code, (items) => items.filter((item) => item.clientId !== clientId));
}

export async function clearOfflineQueue(code: string): Promise<void> {
  await updateQueue(code, () => []);
}

/**
 * Changes a table's queue. Reading and writing share one transaction: with two, events saved at
 * the same moment would overwrite each other.
 */
async function updateQueue(
  code: string,
  change: (items: QueuedEvent[]) => QueuedEvent[],
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, "readwrite");
    const store = tx.objectStore(OFFLINE_STORE);
    const req = store.get(code);
    req.onsuccess = () => {
      const items = (req.result as QueueRecord | undefined)?.items ?? [];
      store.put({ code, items: change(items) } satisfies QueueRecord);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
