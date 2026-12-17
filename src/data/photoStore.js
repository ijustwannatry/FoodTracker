/**
 * Photo storage on top of IndexedDB (native API, no external deps).
 *
 * Database "ft-photos", object store "photos": out-of-line keys are the photo
 * ids; each record is a { full, thumb } pair of JPEG dataURLs. The module never
 * touches localStorage — recipes keep embedded photos until FT-50 switches over.
 */

const DB_NAME = "ft-photos";
const STORE_NAME = "photos";
const DB_VERSION = 1;

let dbPromise = null;

/**
 * Open the ft-photos database, creating it on first use.
 * A failed open is retried by the next call.
 * @returns {Promise<IDBDatabase>} resolved database instance
 */
function openDatabase() {
  if (dbPromise) return dbPromise;
  const promise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB недоступен в этом браузере"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Не удалось открыть базу «ft-photos»"));
  });
  promise.catch(() => {
    dbPromise = null; // allow a retry after a failed open
  });
  dbPromise = promise;
  return promise;
}

/**
 * Store a photo record under its id, overwriting an existing one.
 * @param {string} id unique photo identifier
 * @param {{ full: string, thumb: string }} photo JPEG dataURLs
 * @returns {Promise<void>} resolved once the record is persisted
 */
export async function putPhoto(id, photo) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(photo, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error("Не удалось сохранить фото"));
    tx.onabort = () => reject(tx.error || new Error("Транзакция сохранения прервана"));
  });
}

/**
 * Read a photo record by id. An absent id yields null, not an error.
 * @param {string} id unique photo identifier
 * @returns {Promise<{full: string, thumb: string} | null>} stored photo, or null when absent
 */
export async function getPhoto(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(new Error("Не удалось прочитать фото"));
    tx.onabort = () => reject(tx.error || new Error("Транзакция чтения прервана"));
  });
}

/**
 * Delete a photo record by id. An absent id resolves quietly.
 * @param {string} id unique photo identifier
 * @returns {Promise<void>} resolved once the deletion is persisted
 */
export async function deletePhoto(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error("Не удалось удалить фото"));
    tx.onabort = () => reject(tx.error || new Error("Транзакция удаления прервана"));
  });
}

/**
 * List all stored photo ids, in key order.
 * @returns {Promise<string[]>} stored photo ids (empty array when the store is empty)
 */
export async function listPhotoIds() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const ids = [];
    const request = tx.objectStore(STORE_NAME).openKeyCursor();
    request.onsuccess = (event) => {
      const cursor = event.target.result;
      if (!cursor) {
        resolve(ids);
        return;
      }
      ids.push(cursor.key);
      cursor.continue();
    };
    request.onerror = () => reject(new Error("Не удалось прочитать список фото"));
    tx.onabort = () => reject(tx.error || new Error("Транзакция чтения прервана"));
  });
}
