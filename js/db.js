// Minden adat a telefonon marad, IndexedDB-ben:
//   entries – egy megivott doboz: { id, day, takenAt, createdAt, flavorId }
//   photos / thumbs – a hozzá tartozó kép és bélyegkép (JPEG, ArrayBuffer), kulcs: entry.id
//   flavors – { id, name, lastUsed, archived }

const DB_NAME = 'monster-naplo';
const DB_VERSION = 1;

let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('entries', { keyPath: 'id' });
      db.createObjectStore('flavors', { keyPath: 'id' });
      db.createObjectStore('photos');
      db.createObjectStore('thumbs');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    request.onerror = () => { opening = null; reject(request.error); };
  });
  return opening;
}

async function begin(stores, mode) {
  try {
    return (await open()).transaction(stores, mode);
  } catch (error) {
    // Az iOS háttérben lezárhatja a kapcsolatot; ilyenkor egyszer újranyitjuk.
    if (error.name !== 'InvalidStateError') throw error;
    opening = null;
    return (await open()).transaction(stores, mode);
  }
}

async function run(stores, mode, work) {
  const tx = await begin(stores, mode);
  return new Promise((resolve, reject) => {
    const request = work(tx);
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error ?? new Error('A mentés megszakadt.'));
  });
}

const getAll = (store) => run([store], 'readonly', (tx) => tx.objectStore(store).getAll());

export const allEntries = () => getAll('entries');
export const allFlavors = () => getAll('flavors');

const getImage = async (store, id) => {
  const bytes = await run([store], 'readonly', (tx) => tx.objectStore(store).get(id));
  return bytes ? new Blob([bytes], { type: 'image/jpeg' }) : null;
};

export const getPhoto = (id) => getImage('photos', id);
export const getThumb = (id) => getImage('thumbs', id);

/** Bejegyzés mentése. A kép és az íz ugyanabban a tranzakcióban megy: vagy minden bekerül, vagy semmi. */
export const saveEntry = (entry, { photo, thumb, flavor } = {}) =>
  run(['entries', 'photos', 'thumbs', 'flavors'], 'readwrite', (tx) => {
    tx.objectStore('entries').put(entry);
    if (photo) tx.objectStore('photos').put(photo, entry.id);
    if (thumb) tx.objectStore('thumbs').put(thumb, entry.id);
    if (flavor) tx.objectStore('flavors').put(flavor);
  });

export const deleteEntry = (id) =>
  run(['entries', 'photos', 'thumbs'], 'readwrite', (tx) => {
    for (const store of ['entries', 'photos', 'thumbs']) tx.objectStore(store).delete(id);
  });

export const saveFlavor = (flavor) =>
  run(['flavors'], 'readwrite', (tx) => { tx.objectStore('flavors').put(flavor); });

export const deleteFlavor = (id) =>
  run(['flavors'], 'readwrite', (tx) => { tx.objectStore('flavors').delete(id); });

/** Két íz összevonása: az átírt bejegyzések mentése és a fölöslegessé vált íz törlése. */
export const mergeFlavor = (removedId, keptFlavor, entries) =>
  run(['entries', 'flavors'], 'readwrite', (tx) => {
    for (const entry of entries) tx.objectStore('entries').put(entry);
    tx.objectStore('flavors').put(keptFlavor);
    tx.objectStore('flavors').delete(removedId);
  });
