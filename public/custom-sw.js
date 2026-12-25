/* Tagly custom service worker handlers.
 * Imported into the generated /sw.js via Workbox's importScripts option.
 */

const TAGLY_OFFLINE_DB = "tagly-offline";
const TAGLY_OUTBOX_STORE = "order-outbox";
const TAGLY_ORDER_SYNC_ENDPOINT = "/api/chat/interact";
const TAGLY_ORDER_SYNC_TAG = "order-sync";
const TAGLY_ORDER_URL = "/dashboard/orders";

/* ------------------------------------------------------------ push events */

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const title =
    payload && typeof payload.title === "string" && payload.title.trim()
      ? payload.title
      : "New order on Tagly";
  const body =
    payload && typeof payload.body === "string" && payload.body.trim()
      ? payload.body
      : "You have a new pending order.";
  const data =
    payload && payload.data && typeof payload.data === "object" ? payload.data : {};
  const url =
    typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//")
      ? data.url
      : TAGLY_ORDER_URL;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192x192.png",
      badge: "/icons/icon-192x192.png",
      data: { url },
      tag: "order-alert",
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const rawUrl = typeof data.url === "string" && data.url ? data.url : TAGLY_ORDER_URL;
  let targetUrl;
  try {
    targetUrl = new URL(rawUrl, self.location.origin);
  } catch {
    targetUrl = new URL(TAGLY_ORDER_URL, self.location.origin);
  }
  if (targetUrl.origin !== self.location.origin) {
    targetUrl = new URL(TAGLY_ORDER_URL, self.location.origin);
  }

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      const exact = windowClients.find((client) => client.url === targetUrl.href);
      if (exact) return exact.focus();

      const sameOrigin = windowClients.find((client) => {
        try {
          return new URL(client.url).origin === targetUrl.origin;
        } catch {
          return false;
        }
      });
      if (sameOrigin) {
        if ("navigate" in sameOrigin) {
          try {
            await sameOrigin.navigate(targetUrl.href);
          } catch {
            // Focus the existing window even if navigation is not allowed.
          }
        }
        return sameOrigin.focus();
      }

      if (self.clients.openWindow) return self.clients.openWindow(targetUrl.href);
      return undefined;
    })()
  );
});

/* ------------------------------------------------- offline order outbox sync */

function openOutboxDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(TAGLY_OFFLINE_DB, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TAGLY_OUTBOX_STORE)) {
        const store = db.createObjectStore(TAGLY_OUTBOX_STORE, {
          keyPath: "id",
          autoIncrement: true,
        });
        store.createIndex("by-created-at", "createdAt");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error("Could not open offline order queue"));
  });
}

function readOutbox(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TAGLY_OUTBOX_STORE, "readonly");
    const request = tx.objectStore(TAGLY_OUTBOX_STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error || new Error("Could not read outbox"));
    tx.onerror = () => reject(tx.error || new Error("Could not read outbox"));
  });
}

function putOutboxItem(db, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TAGLY_OUTBOX_STORE, "readwrite");
    tx.objectStore(TAGLY_OUTBOX_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not update outbox"));
    tx.onabort = () => reject(tx.error || new Error("Could not update outbox"));
  });
}

function deleteOutboxItem(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TAGLY_OUTBOX_STORE, "readwrite");
    tx.objectStore(TAGLY_OUTBOX_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not remove synced order"));
    tx.onabort = () => reject(tx.error || new Error("Could not remove synced order"));
  });
}

async function syncPendingOrdersInSW() {
  const db = await openOutboxDb();
  try {
    const items = await readOutbox(db);
    let networkError = null;

    for (const item of items) {
      if (!item || typeof item.id !== "number") continue;

      try {
        const response = await fetch(TAGLY_ORDER_SYNC_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item.payload || {}),
          credentials: "same-origin",
        });
        const data = await response.json().catch(() => null);

        if (response.ok && data && data.ok === true) {
          await deleteOutboxItem(db, item.id);
        } else {
          await putOutboxItem(db, {
            ...item,
            attempts: (Number(item.attempts) || 0) + 1,
          });
        }
      } catch (error) {
        networkError = error;
        try {
          await putOutboxItem(db, {
            ...item,
            attempts: (Number(item.attempts) || 0) + 1,
          });
        } catch {
          // Best effort — the sync event rejection below triggers a retry.
        }
      }
    }

    if (networkError) throw networkError;
  } finally {
    db.close();
  }
}

self.addEventListener("sync", (event) => {
  if (event.tag !== TAGLY_ORDER_SYNC_TAG) return;

  event.waitUntil(
    (async () => {
      const locks = self.navigator && self.navigator.locks;
      if (locks && typeof locks.request === "function") {
        await locks.request("tagly-order-sync", syncPendingOrdersInSW);
      } else {
        await syncPendingOrdersInSW();
      }
    })()
  );
});
