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
  /** autosave only: whether the world was paused when it was saved (a paused world waits for you) */
  paused?: boolean;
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

/** A save with its metadata (when it was taken, whether the world was paused). */
export async function getSave(id: string): Promise<{ meta: SaveMeta; state: SimState } | null> {
  const db = await open();
  const split = (r?: SaveRow) => { if (!r) return null; const { state, ...meta } = r; return { meta, state: JSON.parse(state) as SimState }; };
  if (!db) return split(memory.get(id));
  return new Promise((res) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      req.onsuccess = () => res(split((req.result as SaveRow | undefined) ?? memory.get(id)));
      req.onerror = () => res(split(memory.get(id)));
    } catch { res(split(memory.get(id))); }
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

type DownloadsNS = { save: (r: { filename: string; data: string | Blob }) => Promise<{ status: string }> } | null;
type ClaudeWin = { claude?: { use?: (n: string) => Promise<unknown> } };
let dlPromise: Promise<DownloadsNS> | null = null;
/** Inside the Claude artifact viewer, files are offered through its downloads capability. */
export function prepareDownloads() {
  if (dlPromise || typeof window === 'undefined') return;
  const c = (window as unknown as ClaudeWin).claude;
  dlPromise = c?.use ? (c.use('downloads') as Promise<DownloadsNS>).catch(() => null) : Promise.resolve(null);
}

/** Returns 'saved', 'declined', or an error code. */
export async function downloadJSON(name: string, state: SimState): Promise<string> {
  const filename = name.replace(/[^a-z0-9 _.-]/gi, '_') + '.json';
  const data = JSON.stringify(state);
  prepareDownloads();
  const dl = await Promise.race([dlPromise!, new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
  if (dl) {
    try { await dl.save({ filename, data: new Blob([data], { type: 'application/json' }) }); return 'saved'; }
    catch (e) { return (e as { code?: string })?.code ?? 'unavailable'; }
  }
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return 'saved';
}
