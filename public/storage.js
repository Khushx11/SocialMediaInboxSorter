/* One record per mention. IndexedDB serialises read-modify-write transactions across tabs. */
const legacyKey = 'signaldesk-mentions-v1';
let connection;
const updates = new BroadcastChannel('social-media-inbox-sorter');
const database = () => connection ??= new Promise((resolve, reject) => {
  const open = indexedDB.open('social-media-inbox-sorter', 1);
  open.onupgradeneeded = () => {
    const rows = open.result.createObjectStore('mentions', {keyPath: 'id'});
    const view = open.result.createObjectStore('view');
    let previous;
    try { previous = JSON.parse(localStorage.getItem(legacyKey) || '{}'); }
    catch { previous = {}; }
    for (const row of previous?.items || []) rows.put(row);
    if (previous?.selected) view.put(previous.selected, 'selected');
    if (previous?.pinned) view.put(previous.pinned, 'pinned');
  };
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
async function transact(names, mode, action) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(names, mode);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error || new Error('Browser storage transaction failed.'));
    action(transaction.objectStore(Array.isArray(names) ? names[0] : names), value => { result = value; }, transaction);
  });
}
export const readRows = () => transact('mentions', 'readonly', (store, done) => {
  store.getAll().onsuccess = event => done(event.target.result);
});
export const getView = key => transact('view', 'readonly', (store, done) => {
  store.get(key).onsuccess = event => done(event.target.result);
});
export const setView = (key, value) => transact('view', 'readwrite', store => {
  if (value === undefined) store.delete(key);
  else store.put(value, key);
});
export async function addRows(mentions) {
  const result = await transact('mentions', 'readwrite', (store, done) => {
    store.getAll().onsuccess = event => {
      const seen = new Set(event.target.result.map(row => (row.post_id || row.id)));
      let added = 0;
      for (const row of mentions) {
        const key = (row.post_id || row.id);
        if (seen.has(key)) continue;
        store.add(row);
        seen.add(key);
        added++;
      }
      done(added);
    };
  });
  if (result) updates.postMessage('mentions');
  return result;
}
export async function patchRow(id, patch, expected = {}) {
  const result = await transact('mentions', 'readwrite', (store, done) => {
    store.get(id).onsuccess = event => {
      const row = event.target.result;
      if (!row) return;
      if (Object.entries(expected).some(([key, value]) => row[key] !== value)) {
        done(null);
        return;
      }
      const updated = {...row, ...patch};
      store.put(updated);
      done(updated);
    };
  });
  if (result) updates.postMessage('mentions');
  return result;
}
export async function removeRow(id) {
  await transact(['mentions', 'view'], 'readwrite', (store, _done, transaction) => {
    const view = transaction.objectStore('view');
    for (const key of ['selected', 'pinned']) {
      view.get(key).onsuccess = event => {
        const value = event.target.result;
        if (value === id || value?.id === id) view.delete(key);
      };
    }
    store.delete(id);
  });
  updates.postMessage('mentions');
}

export const onRowsChanged = listener => { updates.onmessage = listener; };

export async function seedExample(exampleId, rows) {
  const inserted = await transact(['mentions', 'view'], 'readwrite', (store, done, transaction) => {
    const view = transaction.objectStore('view');
    view.get('example-reset').onsuccess = reset => {
      if (reset.target.result) return;
      view.get(exampleId).onsuccess = loaded => {
        if (loaded.target.result) return;
        store.count().onsuccess = count => {
          if (!count.target.result) {
            for (const row of rows) store.add(row);
            done(rows.length);
          }
          view.put(true, exampleId);
        };
      };
    };
  });
  if (inserted) updates.postMessage('mentions');
}

export async function resetRows() {
  await transact(['mentions', 'view'], 'readwrite', (store, _done, transaction) => {
    const view = transaction.objectStore('view');
    view.put(true, 'example-reset');
    view.delete('selected');
    view.delete('pinned');
    store.clear();
  });
  updates.postMessage('mentions');
}
