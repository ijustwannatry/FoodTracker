/**
 * @typedef {Object} StorageAdapter
 * @property {(key: string) => any} load - Read and JSON-parse the value stored under `key`; returns null if absent or unreadable.
 * @property {(key: string, value: any) => void} save - JSON-serialize `value` and store it under `key`.
 */

/** StorageAdapter implementation backed by window.localStorage with an `ft:` key prefix. */
export class LocalStorageAdapter {
  /** @param {string} [prefix='ft:'] key prefix applied to every storage key */
  constructor(prefix = 'ft:') {
    this.prefix = prefix;
  }

  /**
   * Load a JSON value under the given key.
   * @param {string} key logical key (without prefix)
   * @returns {any|null} parsed value, or null when absent/corrupt
   */
  load(key) {
    const raw = localStorage.getItem(this.prefix + key);
    if (raw === null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null; // corrupt payload: treat as absent, never crash
    }
  }

  /**
   * Save a value under the given key.
   * @param {string} key logical key (without prefix)
   * @param {*} value any JSON-serializable value
   */
  save(key, value) {
    localStorage.setItem(this.prefix + key, JSON.stringify(value));
  }
}

/** Singleton storage adapter used across the data layer. */
export const storage = new LocalStorageAdapter();
