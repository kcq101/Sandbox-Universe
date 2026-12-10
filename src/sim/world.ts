// World geometry helpers and A* pathfinding over the tile grid.
import type { Building, Tile, TileType, WorldState } from './types';

export const idx = (w: WorldState, x: number, y: number) => y * w.w + x;
export const inB = (w: WorldState, x: number, y: number) => x >= 0 && y >= 0 && x < w.w && y < w.h;
export const tileAt = (w: WorldState, x: number, y: number): Tile | undefined => (inB(w, x, y) ? w.tiles[y * w.w + x] : undefined);

const COST: Record<TileType, number> = {
  road: 1, bridge: 1, plaza: 1, path: 1.15, grass: 1.7, meadow: 1.8, sand: 2, farmland: 2.2, forest: 3.2,
  rock: 3.5, ore: 3.5, water: Infinity, deep: Infinity,
};
export const SPEED_MULT: Record<TileType, number> = {
  road: 1.35, bridge: 1.35, plaza: 1.3, path: 1.2, grass: 1, meadow: 0.95, sand: 0.85, farmland: 0.85, forest: 0.65,
  rock: 0.6, ore: 0.6, water: 0.5, deep: 0.5,
};

export function tileCost(t: Tile): number {
  if (t.b >= 0) return Infinity;
  return COST[t.t];
}
export const walkable = (w: WorldState, x: number, y: number) => inB(w, x, y) && tileCost(w.tiles[y * w.w + x]) < Infinity;

// Binary heap keyed by f-score
class Heap {
  items: number[] = []; prio: number[] = [];
  push(v: number, p: number) {
    const a = this.items, b = this.prio; a.push(v); b.push(p);
    let i = a.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (b[j] <= b[i]) break;
      [a[i], a[j]] = [a[j], a[i]]; [b[i], b[j]] = [b[j], b[i]]; i = j;
    }
  }
  pop(): number {
    const a = this.items, b = this.prio;
    const top = a[0];
    const lv = a.pop()!, lp = b.pop()!;
    if (a.length) {
      a[0] = lv; b[0] = lp;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && b[l] < b[m]) m = l;
        if (r < a.length && b[r] < b[m]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]]; [b[i], b[m]] = [b[m], b[i]]; i = m;
      }
    }
    return top;
  }
  get size() { return this.items.length; }
}

export class PathFinder {
  cache = new Map<string, number[] | null>();
  rev = -1;
  private g: Float32Array = new Float32Array(0);
  private came: Int32Array = new Int32Array(0);
  private stamp: Uint32Array = new Uint32Array(0);
  private cur = 1;

  find(w: WorldState, sx: number, sy: number, tx: number, ty: number): number[] | null {
    if (this.rev !== w.rev) { this.cache.clear(); this.rev = w.rev; }
    const key = `${sx},${sy},${tx},${ty}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    const res = this.astar(w, sx, sy, tx, ty);
    if (this.cache.size > 4000) this.cache.clear();
    this.cache.set(key, res);
    return res;
  }

  private astar(w: WorldState, sx: number, sy: number, tx: number, ty: number): number[] | null {
    const W = w.w, H = w.h, N = W * H;
    if (this.g.length !== N) { this.g = new Float32Array(N); this.came = new Int32Array(N); this.stamp = new Uint32Array(N); }
    if (!inB(w, sx, sy) || !inB(w, tx, ty)) return null;
    if (sx === tx && sy === ty) return [tx, ty];
    const stamp = ++this.cur;
    const start = sy * W + sx, goal = ty * W + tx;
    const g = this.g, came = this.came, st = this.stamp;
    const heap = new Heap();
    g[start] = 0; came[start] = -1; st[start] = stamp;
    heap.push(start, 0);
    const closed = new Set<number>();
    const dirs = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1];
    let iter = 0;
    while (heap.size) {
      const c = heap.pop();
      if (c === goal) break;
      if (closed.has(c)) continue;
      closed.add(c);
      if (++iter > 12000) return null;
      const cx = c % W, cy = (c / W) | 0;
      for (let d = 0; d < 16; d += 2) {
        const nx = cx + dirs[d], ny = cy + dirs[d + 1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        const t = w.tiles[n];
        let cost = n === goal ? 1 : tileCost(t);
        if (cost === Infinity) continue;
        const diag = d >= 8;
        if (diag) {
          // no corner cutting
          if (tileCost(w.tiles[cy * W + nx]) === Infinity || tileCost(w.tiles[ny * W + cx]) === Infinity) continue;
          cost *= 1.414;
        }
        const ng = g[c] + cost;
        if (st[n] !== stamp || ng < g[n]) {
          st[n] = stamp; g[n] = ng; came[n] = c;
          const h = Math.hypot(nx - tx, ny - ty) * 1.0;
          heap.push(n, ng + h);
        }
      }
    }
    if (st[goal] !== stamp) return null;
    const out: number[] = [];
    let c = goal;
    while (c !== -1 && c !== start) { out.push(c % W, (c / W) | 0); c = came[c]; }
    // reverse pairs
    const res: number[] = [];
    for (let i = out.length - 2; i >= 0; i -= 2) res.push(out[i], out[i + 1]);
    return res;
  }
}

export function footprintTiles(b: Building): [number, number][] {
  const out: [number, number][] = [];
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) out.push([x, y]);
  return out;
}

/** Find nearest tile satisfying pred within radius, scanning rings outward. */
export function nearestTile(w: WorldState, cx: number, cy: number, r: number, pred: (t: Tile, x: number, y: number) => boolean): [number, number] | null {
  cx = Math.round(cx); cy = Math.round(cy);
  for (let d = 0; d <= r; d++) {
    for (let dy = -d; dy <= d; dy++) {
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const x = cx + dx, y = cy + dy;
        if (!inB(w, x, y)) continue;
        if (pred(w.tiles[y * w.w + x], x, y)) return [x, y];
      }
    }
  }
  return null;
}

/** A walkable tile adjacent to (x,y) */
export function adjacentWalkable(w: WorldState, x: number, y: number): [number, number] | null {
  const opts = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  for (const [dx, dy] of opts) if (walkable(w, x + dx, y + dy)) return [x + dx, y + dy];
  return null;
}
