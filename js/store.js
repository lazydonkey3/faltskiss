// Lokal lagring: IndexedDB som huvudlager och localStorage som snabb reservkopia
// av det öppna projektet (skrivs synkront så att inget går förlorat när telefonen låses).

const DB_NAME = 'styrdox-faltskiss';
const STORE = 'projects';
const BACKUP_KEY = 'sdx.backup';
let dbp = null;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB saknas'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const t = d.transaction(STORE, mode);
        const st = t.objectStore(STORE);
        let result;
        Promise.resolve(fn(st)).then((r) => (result = r));
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function listProjects() {
  try {
    const all = await tx('readonly', (st) => reqP(st.getAll()));
    return all.map((p) => ({ id: p.id, name: p.name, modified: p.modified, sheets: p.sheets.length })).sort((a, b) => (b.modified || '').localeCompare(a.modified || ''));
  } catch (e) {
    const b = readBackup();
    return b ? [{ id: b.id, name: b.name, modified: b.modified, sheets: b.sheets.length }] : [];
  }
}

export async function getProject(id) {
  let p = null;
  try { p = await tx('readonly', (st) => reqP(st.get(id))); } catch (e) { /* reserv nedan */ }
  const b = readBackup();
  if (b && b.id === id && (!p || (b.modified || '') > (p.modified || ''))) p = b;
  return p || null;
}

export function writeBackup(p) {
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(p)); } catch (e) { /* fullt – IndexedDB räcker */ }
}
export function readBackup() {
  try { const s = localStorage.getItem(BACKUP_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
}

export async function putProject(p) {
  writeBackup(p);
  try { await tx('readwrite', (st) => reqP(st.put(JSON.parse(JSON.stringify(p))))); return true; } catch (e) { return false; }
}

export async function deleteProject(id) {
  const b = readBackup();
  if (b && b.id === id) localStorage.removeItem(BACKUP_KEY);
  try { await tx('readwrite', (st) => reqP(st.delete(id))); } catch (e) { /* ignoreras */ }
}

export function getPref(k, d) {
  try { const v = localStorage.getItem('sdx.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
}
export function setPref(k, v) {
  try { localStorage.setItem('sdx.' + k, JSON.stringify(v)); } catch (e) { /* ignoreras */ }
}

export async function requestPersist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* ignoreras */ }
  return false;
}
