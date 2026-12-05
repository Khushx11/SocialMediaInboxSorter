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
async function transact(name, mode, action) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(name, mode);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error || new Error('Browser storage transaction failed.'));
    action(transaction.objectStore(name), value => { result = value; });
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
export async function patchRow(id, patch) {
  const result = await transact('mentions', 'readwrite', (store, done) => {
    store.get(id).onsuccess = event => {
      const row = event.target.result;
      if (!row) return;
      const updated = {...row, ...patch};
      store.put(updated);
      done(updated);
    };
  });
  if (result) updates.postMessage('mentions');
  return result;
}
export const onRowsChanged = listener => { updates.onmessage = listener; };

export async function resetRows(exampleId) {
  if (exampleId) await setView(exampleId, true);
  await setView('selected', undefined);
  await setView('pinned', undefined);
  await transact('mentions', 'readwrite', store => store.clear());
  updates.postMessage('mentions');
}

export async function removeUnreviewedExamples() {
  const removed = await transact('mentions', 'readwrite', (store, done) => {
    store.getAll().onsuccess = event => {
      let count = 0;
      for (const row of event.target.result) {
        if (/^demo-00[1-8]$/.test(row.post_id) && row.source_label === 'Synthetic demo'
            && ['New', 'unreviewed'].includes(row.status) && !row.note) {
          store.delete(row.id);
          count++;
        }
      }
      done(count);
    };
  });
  if (removed) updates.postMessage('mentions');
  return removed;
}
