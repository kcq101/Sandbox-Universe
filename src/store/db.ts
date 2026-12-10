// Persistent local storage for worlds and snapshots. IndexedDB when available, memory otherwise.
import type { SimState } from '../sim/types';

export interface SaveMeta {
  id: string;
  name: string;
  timeline: string;
  minute: number;
  pop: number;
  createdAt: number;
  kind: 'autosave' | 'save' | 'snapshot';
  seed: number;
}
interface SaveRow extends SaveMeta { state: string }

const DB = 'sandbox-universe';
const STORE = 'worlds';
let dbp: Promise<IDBDatabase | null> | null = null;
const memory = new Map<string, SaveRow>();

function open(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      setTimeout(() => resolve(null), 2500);
    } catch { resolve(null); }
  });
  return dbp;
}

export async function storageMode(): Promise<'indexeddb' | 'memory'> { return (await open()) ? 'indexeddb' : 'memory'; }

export async function putWorld(meta: SaveMeta, state: SimState): Promise<void> {
  const row: SaveRow = { ...meta, state: JSON.stringify(state) };
  const db = await open();
  if (!db) { memory.set(row.id, row); return; }
  await new Promise<void>((res) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(row);
      tx.oncomplete = () => res(); tx.onerror = () => { memory.set(row.id, row); res(); };
    } catch { memory.set(row.id, row); res(); }
  });
}

export async function getWorld(id: string): Promise<SimState | null> {
  const db = await open();
  const fromRow = (r?: SaveRow) => (r ? (JSON.parse(r.state) as SimState) : null);
  if (!db) return fromRow(memory.get(id));
  return new Promise((res) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      req.onsuccess = () => res(fromRow(req.result as SaveRow | undefined) ?? fromRow(memory.get(id)));
      req.onerror = () => res(fromRow(memory.get(id)));
    } catch { res(fromRow(memory.get(id))); }
  });
}

export async function listWorlds(): Promise<SaveMeta[]> {
  const db = await open();
  const strip = (r: SaveRow): SaveMeta => { const { state, ...m } = r; void state; return m; };
  const mem = [...memory.values()].map(strip);
  if (!db) return mem.sort((a, b) => b.createdAt - a.createdAt);
  return new Promise((res) => {
    try {
      const out: SaveMeta[] = [];
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) { out.push(strip(c.value as SaveRow)); c.continue(); }
        else res([...out, ...mem.filter((m) => !out.some((o) => o.id === m.id))].sort((a, b) => b.createdAt - a.createdAt));
      };
      req.onerror = () => res(mem);
    } catch { res(mem); }
  });
}

export async function deleteWorld(id: string): Promise<void> {
  memory.delete(id);
  const db = await open();
  if (!db) return;
  await new Promise<void>((res) => {
    try { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(id); tx.oncomplete = () => res(); tx.onerror = () => res(); } catch { res(); }
  });
}

export function downloadJSON(name: string, state: SimState) {
  const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[^a-z0-9 _.-]/gi, '_') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
