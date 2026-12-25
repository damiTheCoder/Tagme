import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export const OFFLINE_DB_NAME = "tagly-offline";
export const ORDER_OUTBOX_STORE = "order-outbox";
export const ORDER_SYNC_TAG = "order-sync";
export const ORDER_QUEUE_CHANGED_EVENT = "tagly:offline-orders-changed";
export const ORDER_SYNCED_EVENT = "tagly:order-synced";

export type OfflineOrderPayload = Record<string, unknown>;

export type PendingOrder = {
  id?: number;
  payload: OfflineOrderPayload;
  createdAt: string;
  attempts: number;
};

interface TaglyOfflineDB extends DBSchema {
  "order-outbox": {
    key: number;
    value: PendingOrder;
    indexes: { "by-created-at": string };
  };
}

let dbPromise: Promise<IDBPDatabase<TaglyOfflineDB>> | null = null;

export function isOfflineQueueAvailable(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window;
}

function getDb(): Promise<IDBPDatabase<TaglyOfflineDB>> {
  if (!isOfflineQueueAvailable()) {
    return Promise.reject(new Error("IndexedDB is not available."));
  }

  if (!dbPromise) {
    dbPromise = openDB<TaglyOfflineDB>(OFFLINE_DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(ORDER_OUTBOX_STORE)) {
          const store = db.createObjectStore(ORDER_OUTBOX_STORE, {
            keyPath: "id",
            autoIncrement: true,
          });
          store.createIndex("by-created-at", "createdAt");
        }
      },
      terminated() {
        dbPromise = null;
      },
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }

  return dbPromise;
}

function emitQueueChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ORDER_QUEUE_CHANGED_EVENT));
  }
}

export async function enqueueOrder(payload: OfflineOrderPayload): Promise<number> {
  const db = await getDb();
  const id = await db.add(ORDER_OUTBOX_STORE, {
    payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
  });
  emitQueueChanged();
  return id;
}

export async function getPendingOrders(): Promise<PendingOrder[]> {
  const db = await getDb();
  const pending = await db.getAll(ORDER_OUTBOX_STORE);
  return pending.sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return (a.id ?? 0) - (b.id ?? 0);
  });
}

export async function removeOrder(id: number): Promise<void> {
  const db = await getDb();
  await db.delete(ORDER_OUTBOX_STORE, id);
  emitQueueChanged();
}

export async function updateAttempts(id: number, attempts: number): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(ORDER_OUTBOX_STORE, "readwrite");
  const store = tx.objectStore(ORDER_OUTBOX_STORE);
  const existing = await store.get(id);
  if (existing) {
    await store.put({ ...existing, attempts });
  }
  await tx.done;
}
