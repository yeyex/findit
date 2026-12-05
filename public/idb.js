// Small offline storage helper (Module 5), shared by the page and the service worker.
// "outbox" = posts written while offline, waiting to be sent.
// "kv"     = tiny key/value box; we keep the sign-in token here so the service worker can use it.
(function (root) {
  const DB_NAME = 'findit';

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'client_id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function run(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const result = fn(tx.objectStore(store));
      tx.oncomplete = () => { db.close(); resolve(result && result.result !== undefined ? result.result : undefined); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }

  const FindItDB = {
    setKV: (key, value) => run('kv', 'readwrite', (s) => s.put(value, key)),
    getKV: (key) => run('kv', 'readonly', (s) => s.get(key)),
    addToOutbox: (post) => run('outbox', 'readwrite', (s) => s.put(post)),
    getOutbox: () => run('outbox', 'readonly', (s) => s.getAll()),
    removeFromOutbox: (clientId) => run('outbox', 'readwrite', (s) => s.delete(clientId)),

    // Sends every waiting post. Returns { sent, dropped, waiting }.
    // Throws if something should be retried later (offline, expired token, rate limited),
    // which tells Background Sync to try again.
    async flushOutbox() {
      const posts = await FindItDB.getOutbox();
      if (!posts.length) return { sent: 0, dropped: 0, waiting: 0 };
      const token = await FindItDB.getKV('token');
      if (!token) throw new Error('not-signed-in');

      let sent = 0;
      let dropped = 0;
      for (const post of posts) {
        const res = await fetch('/api/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify(post),
        });
        if (res.status === 201 || res.status === 200) {
          await FindItDB.removeFromOutbox(post.client_id);
          sent += 1;
        } else if (res.status === 400) {
          await FindItDB.removeFromOutbox(post.client_id); // invalid post, retrying will never fix it
          dropped += 1;
        } else {
          throw new Error('retry-later-' + res.status); // 401, 429, 5xx...
        }
      }
      return { sent, dropped, waiting: 0 };
    },
  };

  root.FindItDB = FindItDB;
})(typeof self !== 'undefined' ? self : window);
