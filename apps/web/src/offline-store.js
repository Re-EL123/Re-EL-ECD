'use strict';
/**
 * Tiny IndexedDB wrapper shared by the page and the service worker.
 * Loaded as a classic script in both contexts via importScripts.
 */
(function (scope) {
  const DB_NAME = 'reel-offline';
  const DB_VERSION = 2;
  const STORES = ['kv', 'responses', 'packs', 'outbox'];

  function open() {
    return new Promise((resolve, reject) => {
      if (!scope.indexedDB) { reject(new Error('IndexedDB is unavailable.')); return; }
      const request = scope.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open offline storage.'));
    });
  }

  function tx(store, mode, run) {
    return open().then((db) => new Promise((resolve, reject) => {
      const transaction = db.transaction(store, mode);
      const objectStore = transaction.objectStore(store);
      let result;
      transaction.oncomplete = () => { try { db.close(); } catch (error) { /* ignore */ } resolve(result); };
      transaction.onerror = () => { try { db.close(); } catch (error) { /* ignore */ } reject(transaction.error); };
      result = run(objectStore);
    }));
  }

  function get(store, key) {
    return tx(store, 'readonly', (objectStore) => objectStore.get(key)).then((request) => request && request.result);
  }
  function put(store, key, value) {
    return tx(store, 'readwrite', (objectStore) => objectStore.put(value, key));
  }
  function remove(store, key) {
    return tx(store, 'readwrite', (objectStore) => objectStore.delete(key));
  }
  function keys(store) {
    return tx(store, 'readonly', (objectStore) => objectStore.getAllKeys()).then((request) => request && request.result);
  }
  function clear(store) {
    return tx(store, 'readwrite', (objectStore) => objectStore.clear());
  }
  function all(store) {
    return tx(store, 'readonly', (objectStore) => objectStore.getAll()).then((request) => request && request.result || []);
  }

  function putOutbox(record) { return put('outbox', record.id, record); }
  function listOutbox(scopeKey) {
    return all('outbox').then((rows) => !scopeKey ? rows : rows.filter((row) => row.scope === scopeKey));
  }
  function removeOutbox(id) { return remove('outbox', id); }
  function clearOutboxScope(scopeKey) {
    return listOutbox(scopeKey).then((rows) => Promise.all(rows.map((row) => removeOutbox(row.id))));
  }

  scope.ReelOfflineStore = {
    open, get, put, remove, keys, clear, all,
    putOutbox, listOutbox, removeOutbox, clearOutboxScope, STORES
  };
})(typeof self !== 'undefined' ? self : window);
