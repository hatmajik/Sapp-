// Recordings live in IndexedDB on the device: {id, name, date, sampleRate,
// duration, wav: ArrayBuffer}. The list view reads metadata only.

const DB_NAME = 'ovt';
const STORE = 'recordings';
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function store(mode) {
  const db = await openDb();
  return db.transaction(STORE, mode).objectStore(STORE);
}

export async function saveRecording(rec) {
  const id = rec.id ?? `rec-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
  await done((await store('readwrite')).put({ ...rec, id }));
  return id;
}

export async function listRecordings() {
  const all = await done((await store('readonly')).getAll());
  return all.map(({ wav, ...meta }) => meta).sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function getRecording(id) {
  return (await done((await store('readonly')).get(id))) ?? null;
}

export async function deleteRecording(id) {
  await done((await store('readwrite')).delete(id));
}

export async function renameRecording(id, name) {
  const rec = await getRecording(id);
  if (!rec) return;
  await done((await store('readwrite')).put({ ...rec, name }));
}
