// Finding lots and placing buildings on the grid. Shared by world generation, villagers and the player.
import type { Building, BuildingKind, SimState, TileType, WorldState } from './types';
import { BUILDING_FOOTPRINT, BUILDING_LABEL, BUILD_COST } from './constants';
import { inB } from './world';
import { RNG } from './rng';

const BUILDABLE: Partial<Record<TileType, boolean>> = { grass: true, meadow: true, forest: true, sand: true, farmland: false };
const FRONT: Partial<Record<TileType, boolean>> = { road: true, path: true, plaza: true, bridge: false };

export interface Lot { x: number; y: number; w: number; h: number; door: { x: number; y: number } }

export function settlementFor(s: SimState, x: number, y: number): number {
  let best = 0, bd = Infinity;
  for (const st of s.settlements) { const d = Math.hypot(st.cx - x, st.cy - y); if (d < bd) { bd = d; best = st.id; } }
  return best;
}

export function lotFree(w: WorldState, x: number, y: number, bw: number, bh: number, opts: { allowPlaza?: boolean; margin?: number; allowFarmland?: boolean } = {}): boolean {
  const margin = opts.margin ?? 1;
  for (let j = y; j < y + bh; j++) for (let i = x; i < x + bw; i++) {
    if (!inB(w, i, j)) return false;
    const t = w.tiles[j * w.w + i];
    if (t.b >= 0) return false;
    const ok = BUILDABLE[t.t] || (opts.allowPlaza && t.t === 'plaza') || (opts.allowFarmland && t.t === 'farmland');
    if (!ok) return false;
  }
  if (margin > 0) {
    for (let j = y - margin; j < y + bh + margin; j++) for (let i = x - margin; i < x + bw + margin; i++) {
      if (!inB(w, i, j)) continue;
      if (w.tiles[j * w.w + i].b >= 0) return false;
    }
  }
  return true;
}

/** Search outward from a target for a lot whose front faces a road. Prefers doors on visible (south-facing) sides. */
export function findLot(w: WorldState, kind: BuildingKind, tx: number, ty: number, opts: { radius?: number; allowPlaza?: boolean; needRoad?: boolean; margin?: number } = {}): Lot | null {
  const [bw, bh] = BUILDING_FOOTPRINT[kind];
  const R = opts.radius ?? 16;
  const needRoad = opts.needRoad ?? true;
  let best: Lot | null = null, bestScore = Infinity;
  for (let y = Math.max(0, ty - R); y <= Math.min(w.h - bh, ty + R); y++) {
    for (let x = Math.max(0, tx - R); x <= Math.min(w.w - bw, tx + R); x++) {
      const d = Math.hypot(x + bw / 2 - tx, y + bh / 2 - ty);
      if (d > R || d >= bestScore) continue;
      if (!lotFree(w, x, y, bw, bh, { allowPlaza: opts.allowPlaza, margin: opts.margin })) continue;
      // door candidates: tiles adjacent to the footprint
      let door: { x: number; y: number } | null = null, doorScore = Infinity;
      const consider = (dx: number, dy: number, visible: boolean) => {
        if (!inB(w, dx, dy)) return;
        const t = w.tiles[dy * w.w + dx];
        if (t.b >= 0) return;
        const front = FRONT[t.t];
        if (needRoad && !front) return;
        if (!needRoad && (t.t === 'water' || t.t === 'deep')) return;
        const sc = (visible ? 0 : 1.6) + (front ? 0 : 3);
        if (sc < doorScore) { doorScore = sc; door = { x: dx, y: dy }; }
      };
      for (let i = x; i < x + bw; i++) { consider(i, y + bh, true); consider(i, y - 1, false); }
      for (let j = y; j < y + bh; j++) { consider(x + bw, j, true); consider(x - 1, j, false); }
      if (!door) continue;
      const score = d + doorScore;
      if (score < bestScore) { bestScore = score; best = { x, y, w: bw, h: bh, door }; }
    }
  }
  return best;
}

export function placeBuilding(s: SimState, rng: RNG, kind: BuildingKind, lot: Lot, opts: { name?: string; built?: boolean; sponsor?: string; purpose?: string; funds?: number } = {}): Building {
  const w = s.world;
  const b: Building = {
    id: s.nextId.building++, kind, name: opts.name ?? BUILDING_LABEL[kind], x: lot.x, y: lot.y, w: lot.w, h: lot.h,
    door: lot.door, settlementId: settlementFor(s, lot.x, lot.y),
    style: {
      wall: rng.int(0, 7), roof: rng.int(0, 6),
      roofType: kind === 'cottage' || kind === 'farmhouse' ? 'thatch' : kind === 'hall' || kind === 'store' ? 'hip' : kind === 'market' || kind === 'dock' || kind === 'well' || kind === 'shrine' ? 'flat' : rng.chance(0.75) ? 'gable' : 'hip',
      floors: kind === 'hall' || kind === 'tavern' || (kind === 'house' && rng.chance(0.4)) ? 2 : 1,
      seed: rng.int(0, 1e6),
    },
    householdId: -1, businessId: -1, condition: 1, built: opts.built ?? true, construction: null, foundedDay: Math.floor(s.minute / 1440),
    capacity: kind === 'house' ? 6 : kind === 'cottage' ? 4 : kind === 'farmhouse' ? 7 : 0, burning: 0, removed: false, vacantSince: -1,
  };
  if (!b.built) {
    const cost = BUILD_COST[kind] ?? { work: 2000, wood: 20, stone: 10 };
    b.construction = { workLeft: cost.work, wood: cost.wood, stone: cost.stone, funds: opts.funds ?? 0, sponsor: opts.sponsor ?? 'village', purpose: opts.purpose ?? 'public' };
  }
  s.buildings.push(b);
  for (let j = lot.y; j < lot.y + lot.h; j++) for (let i = lot.x; i < lot.x + lot.w; i++) {
    const t = w.tiles[j * w.w + i];
    t.b = b.id; t.tree = 0; t.deco = 0;
  }
  // clear trees in a ring so buildings breathe
  for (let j = lot.y - 1; j <= lot.y + lot.h; j++) for (let i = lot.x - 1; i <= lot.x + lot.w; i++) {
    if (!inB(w, i, j)) continue;
    const t = w.tiles[j * w.w + i];
    if (t.b < 0 && t.tree) { t.tree = 0; if (t.t === 'forest') t.t = 'grass'; }
  }
  const dt = w.tiles[lot.door.y * w.w + lot.door.x];
  if (dt.t === 'forest' || dt.t === 'grass' || dt.t === 'meadow') { dt.t = 'path'; dt.tree = 0; dt.deco = 0; }
  w.rev++;
  return b;
}

export function removeBuilding(s: SimState, b: Building) {
  const w = s.world;
  b.removed = true;
  for (let j = b.y; j < b.y + b.h; j++) for (let i = b.x; i < b.x + b.w; i++) {
    if (!inB(w, i, j)) continue;
    const t = w.tiles[j * w.w + i];
    if (t.b === b.id) { t.b = -1; t.deco = 2; if (t.t === 'water' || t.t === 'deep') t.deco = 0; }
  }
  w.rev++;
}
