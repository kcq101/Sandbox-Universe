// Creates the initial world: Westhaven — terrain, river and lake, roads, buildings, families and their histories.
import { ensureSpirit } from './spirit';
import type { Agent, Building, BusinessKind, Household, SimState, Tile, TileType } from './types';
import { GOODS } from './types';
import { RNG, clamp } from './rng';
import { Sim } from './sim';
import { BASE_PRICE, BUSINESS_DEFS, DAYS_PER_YEAR, MIN_PER_DAY, START_MINUTE, ageOf } from './constants';
import { findLot, placeBuilding } from './placement';
import { inB } from './world';
import { SURNAMES, TAVERN_NAMES } from './names';
import { getRel, makeAgent, pickAmbition, fullName } from './people';
import { newBusiness } from './economy';
import { claimFields, newHousehold } from './society';

export const WORLD_W = 60, WORLD_H = 60;

function valueNoise(rng: RNG, W: number, H: number, cell: number) {
  const gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2;
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = rng.next();
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const fx = x / cell, fy = y / cell;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = sm(fx - ix), ty = sm(fy - iy);
    const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  };
}

function emptyState(seed: number): SimState {
  const zero = () => Object.fromEntries(GOODS.map((g) => [g, 0])) as Record<(typeof GOODS)[number], number>;
  return {
    version: 1, seed, rng: [0, 0, 0, 0], minute: START_MINUTE,
    world: { w: WORLD_W, h: WORLD_H, tiles: [], weather: 'clear', weatherDays: 1, temperature: 14, drySpell: 0, wind: 0.3, fishStock: 850, rev: 1 },
    buildings: [], agents: [], households: [], businesses: [], settlements: [], orgs: [], events: [], histories: [],
    market: { stock: zero(), price: { ...BASE_PRICE }, history: [], soldToday: {}, boughtToday: {}, demand: zero() },
    village: { name: 'Westhaven', elderId: -1, taxRate: 0.08, treasury: 700, nextElection: DAYS_PER_YEAR, lastElection: -26, technologies: [], reliefDays: 0, festivalDay: -1, candidates: [], shortage: false, priceSpike: false, caravanEvery: 7, stats: [] },
    interventions: [],
    nextId: { agent: 0, building: 0, household: 0, business: 0, event: 0, org: 0, settlement: 0, history: 0 },
    timelineName: 'Prime', parentTimeline: '', branchMinute: 0,
  };
}

function setTile(t: Tile, type: TileType) { t.t = type; t.tree = 0; t.deco = 0; }

function raster(s: SimState, pts: [number, number][], type: TileType) {
  const w = s.world;
  for (let i = 0; i < pts.length - 1; i++) {
    let [x, y] = pts[i];
    const [x1, y1] = pts[i + 1];
    for (;;) {
      if (inB(w, x, y)) {
        const t = w.tiles[y * w.w + x];
        if (t.t === 'water' || t.t === 'deep') setTile(t, 'bridge');
        else if (t.t !== 'plaza' && t.t !== 'bridge' && !(type === 'path' && t.t === 'road')) setTile(t, type);
      }
      if (x === x1 && y === y1) break;
      if (x !== x1) x += Math.sign(x1 - x); else y += Math.sign(y1 - y);
    }
  }
}

export function createWesthaven(seed = 1847): Sim {
  const rng = new RNG(seed);
  const s = emptyState(seed);
  const w = s.world;
  const W = WORLD_W, H = WORLD_H;
  const moist = valueNoise(rng, W, H, 9), forestN = valueNoise(rng, W, H, 6), hillN = valueNoise(rng, W, H, 5), fine = valueNoise(rng, W, H, 3), fertN = valueNoise(rng, W, H, 7);

  // ---- base terrain
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    w.tiles.push({ t: moist(x, y) > 0.62 ? 'meadow' : 'grass', v: rng.int(0, 255), b: -1, tree: 0, deco: 0, res: 0, fert: clamp(0.45 + fertN(x, y) * 0.5, 0, 1), owner: -1 });
  }
  const T = (x: number, y: number) => w.tiles[y * W + x];
  const CX = 28, CY = 28;

  // ---- lake
  const LX = 46, LY = 46;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = ((x - LX) / 8.2) ** 2 + ((y - LY) / 6.4) ** 2 + (fine(x, y) - 0.5) * 0.5;
    if (d < 1) setTile(T(x, y), d < 0.42 ? 'deep' : 'water');
  }
  // ---- river: from the north edge down into the lake, then out east
  const phase = rng.range(0, 6);
  for (let i = 0; i <= 400; i++) {
    const t = i / 400;
    const py = -1 + t * 42;
    const px = 37 + Math.sin(py / 6.5 + phase) * 2.2 + t * 7;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = Math.round(px + dx * 0.6), y = Math.round(py + dy * 0.6);
      if (inB(w, x, y) && Math.hypot(x - px, y - py) < 1.05) setTile(T(x, y), 'water');
    }
  }
  for (let i = 0; i <= 80; i++) {
    const t = i / 80;
    const px = 54 + t * 6, py = 47 + Math.sin(t * 3) * 1.5 + t * 2;
    const x = Math.round(px), y = Math.round(py);
    if (inB(w, x, y)) setTile(T(x, y), 'water');
    if (inB(w, x, y + 1) && i % 2) setTile(T(x, y + 1), 'water');
  }
  // ---- shores: sand around the lake, reeds along the river
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = T(x, y);
    if (t.t === 'water' || t.t === 'deep') continue;
    let water = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      if (inB(w, x + dx, y + dy) && (T(x + dx, y + dy).t === 'water' || T(x + dx, y + dy).t === 'deep')) water = true;
    }
    if (!water) continue;
    if (Math.hypot(x - LX, y - LY) < 11) setTile(t, 'sand');
    else if (rng.chance(0.45)) t.deco = 4;
  }
  // ---- hills with stone and iron in the north-east
  for (let y = 0; y < 22; y++) for (let x = 42; x < W; x++) {
    const t = T(x, y);
    if (t.t === 'water' || t.t === 'deep' || t.t === 'sand') continue;
    const hgt = hillN(x, y) + (x - 42) / 26 + (22 - y) / 40;
    if (Math.hypot(x - 53, y - 8) < 2.3 + fine(x, y) * 1.2) { setTile(t, 'ore'); t.res = 100; }
    else if (hgt > 1.05) { setTile(t, 'rock'); t.res = 100; }
  }
  // ---- forests
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = T(x, y);
    if (t.t !== 'grass' && t.t !== 'meadow') continue;
    const dc = Math.hypot(x - CX, y - CY);
    const farmZone = x < 27 && y > 30;
    let f = forestN(x, y) * 0.85 + fine(x, y) * 0.2;
    f += y < 18 ? ((18 - y) / 18) * 0.55 : 0;
    f += x < 7 ? ((7 - x) / 7) * 0.45 : 0;
    f += x > 49 && y > 20 && y < 38 ? 0.25 : 0;
    f -= dc < 12 ? 1 : dc < 16 ? 0.2 : 0;
    f -= farmZone ? 0.45 : 0;
    if (f > 0.74) {
      t.t = 'forest';
      t.tree = y < 12 || (x > 44 && y < 24) ? rng.pick([2, 2, 2, 1]) : rng.pick([1, 1, 3, 3, 2]);
      t.res = 100;
      if (rng.chance(0.12)) t.deco = 5;
    } else if (dc > 13 && rng.chance(0.025) && !farmZone) { t.tree = rng.pick([1, 3, 4]); t.res = 60; }
    else if (t.t === 'meadow' && rng.chance(0.35)) t.deco = 1;
    else if (rng.chance(0.03)) t.deco = rng.pick([2, 3]);
  }

  // ---- roads and lanes
  for (let y = CY - 2; y <= CY + 2; y++) for (let x = CX - 2; x <= CX + 2; x++) setTile(T(x, y), 'plaza');
  raster(s, [[CX + 3, CY], [45, CY], [45, CY + 1], [W - 1, CY + 1]], 'road');
  raster(s, [[CX - 3, CY], [14, CY], [14, CY - 1], [0, CY - 1]], 'road');
  raster(s, [[CX, CY - 3], [CX, 16], [CX - 1, 16], [CX - 1, 2]], 'road');
  raster(s, [[CX, CY + 3], [CX, H - 1]], 'road');
  raster(s, [[47, CY + 1], [47, 11]], 'road');
  raster(s, [[CX - 7, CY - 7], [CX + 7, CY - 7], [CX + 7, CY + 7], [CX - 7, CY + 7], [CX - 7, CY - 7]], 'path');
  raster(s, [[4, 38], [CX - 1, 38]], 'path');
  raster(s, [[4, 48], [CX - 1, 48]], 'path');
  raster(s, [[13, CY], [13, 54]], 'path');
  // path to the lake shore
  {
    let x = CX + 1, y = 41;
    const pts: [number, number][] = [[x, y]];
    while (inB(w, x, y) && T(x, y).t !== 'sand' && x < 50) { x++; if (x % 3 === 0) y++; }
    pts.push([x - 1, y]);
    raster(s, [[x - 1, 41], [x - 1, y]].length ? pts : pts, 'path');
  }

  // ---- the Sim takes over the RNG from here
  s.rng = rng.state();
  s.settlements.push({ id: s.nextId.settlement++, name: 'Westhaven', cx: CX, cy: CY, foundedDay: -42 * DAYS_PER_YEAR, founder: 'founders' });
  const sim = new Sim(s);
  const r = sim.rng;

  const place = (kind: Building['kind'], tx: number, ty: number, name?: string, opts: { radius?: number; allowPlaza?: boolean; margin?: number } = {}) => {
    const lot = findLot(w, kind, tx, ty, { radius: opts.radius ?? 12, allowPlaza: opts.allowPlaza, margin: opts.margin });
    if (!lot) return null;
    const b = placeBuilding(s, r, kind, lot, { name });
    b.foundedDay = -r.int(5, 40) * DAYS_PER_YEAR;
    return b;
  };

  // civic heart
  const well = placeBuilding(s, r, 'well', { x: CX, y: CY, w: 1, h: 1, door: { x: CX + 1, y: CY + 1 } }, { name: 'Village Well' });
  well.foundedDay = -42 * DAYS_PER_YEAR;
  for (const [x, y] of [[CX - 2, CY - 2], [CX + 2, CY - 2], [CX - 2, CY + 2], [CX + 2, CY + 2]]) {
    placeBuilding(s, r, 'market', { x, y, w: 1, h: 1, door: { x: x + (x < CX ? 1 : -1), y: y + (y < CY ? 1 : -1) } }, { name: 'Market Stall' });
  }
  const hall = place('hall', CX, CY - 5, 'Westhaven Hall')!;
  const tavernB = place('tavern', CX + 4, CY - 4, r.pick(TAVERN_NAMES))!;
  const bakeryB = place('bakery', CX - 4, CY - 4)!;
  const smithyB = place('smithy', CX - 4, CY + 4)!;
  const carpB = place('carpentry', CX + 5, CY + 4)!;
  const storeB = place('store', CX + 4, CY + 1)!;
  place('mill', 18, 41, 'Old Mill', { radius: 8 });
  const lumberB = place('lumber', CX - 1, 12, undefined, { radius: 8 })!;
  // quarry and mine near their deposits
  const near = (pred: (t: Tile) => boolean): [number, number] => {
    let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pred(T(x, y))) { sx += x; sy += y; n++; }
    return n ? [Math.round(sx / n), Math.round(sy / n)] : [CX, CY];
  };
  const [qx, qy] = near((t) => t.t === 'rock');
  const [mx, my] = near((t) => t.t === 'ore');
  const quarryB = place('quarry', Math.round((qx + 47) / 2), qy + 2, undefined, { radius: 10 })!;
  const mineB = place('mine', mx - 3, my + 3, undefined, { radius: 10 })!;
  // dock on the lake shore at the end of the lake path
  let dockB: Building | null = null;
  {
    let best: { x: number; y: number; dx: number; dy: number } | null = null, bd = Infinity;
    for (let y = 30; y < H; y++) for (let x = 30; x < W; x++) {
      if (T(x, y).t !== 'sand') continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (!inB(w, x + dx * 2, y + dy * 2)) continue;
        if ((T(x + dx, y + dy).t === 'water' || T(x + dx, y + dy).t === 'deep') && (T(x + dx * 2, y + dy * 2).t === 'water' || T(x + dx * 2, y + dy * 2).t === 'deep')) {
          const d = Math.hypot(x - 39, y - 43);
          if (d < bd) { bd = d; best = { x, y, dx, dy }; }
        }
      }
    }
    if (best) {
      dockB = placeBuilding(s, r, 'dock', { x: best.x + best.dx, y: best.y + best.dy, w: best.dx ? 2 : 1, h: best.dy ? 2 : 1, door: { x: best.x, y: best.y } }, { name: 'Lakeside Dock' });
      raster(s, [[CX, 41], [best.x, 41], [best.x, best.y]], 'path');
    }
  }
  const farmTargets: [number, number][] = [[22, 35], [22, 45], [9, 35], [9, 45]];
  const farmhouses = farmTargets.map(([x, y]) => place('farmhouse', x, y, undefined, { radius: 8 })!).filter(Boolean);
  // pre-existing farmland near each farmhouse
  for (const fh of farmhouses) {
    for (let y = fh.y - 4; y <= fh.y + 5; y++) for (let x = fh.x - 5; x <= fh.x + 6; x++) {
      if (!inB(w, x, y)) continue;
      const t = T(x, y);
      if (t.b >= 0 || (t.t !== 'grass' && t.t !== 'meadow') || t.tree) continue;
      if (Math.abs(x - fh.x - 1) + Math.abs(y - fh.y) < 3) continue;
      t.t = 'farmland'; t.deco = 6;
    }
  }

  // ---- households
  const usedNames = new Set<string>();
  const surname = () => { let n = r.pick(SURNAMES); while (usedNames.has(n)) n = r.pick(SURNAMES); usedNames.add(n); return n; };
  const houseTargets: [number, number][] = [];
  for (let i = 0; i < 26; i++) {
    const ang = (i / 26) * Math.PI * 2 + r.range(-0.1, 0.1);
    const rad = i % 2 ? 8.5 : 5.5;
    houseTargets.push([Math.round(CX + Math.cos(ang) * rad), Math.round(CY + Math.sin(ang) * rad)]);
  }
  let hti = 0;
  const nextHouse = (): Building => {
    while (hti < houseTargets.length) {
      const [x, y] = houseTargets[hti++];
      const kind = r.chance(0.6) ? 'house' : 'cottage';
      const b = place(kind, x, y, undefined, { radius: 4 });
      if (b) return b;
    }
    return place('cottage', CX + r.int(-12, 12), CY + r.int(-12, 12), undefined, { radius: 16 })!;
  };

  interface PSpec { age: number; sex?: 'f' | 'm'; job?: BusinessKind | 'unemployed' | 'retired' | 'child' | 'student'; owner?: boolean; skill?: number }
  const all: Agent[] = [];
  const bizByKind = new Map<BusinessKind, number[]>();
  const households: { hh: Household; members: Agent[] }[] = [];

  const makeFamily = (specs: PSpec[], home: Building, opts: { purse: number; couple?: boolean; spouseOf?: [number, number] }) => {
    const name = surname();
    const hh = newHousehold(sim, name, home.id);
    hh.purse = opts.purse;
    home.name = home.kind === 'farmhouse' ? `${name} Farmhouse` : home.kind === 'cottage' ? `${name} Cottage` : `${name} House`;
    const members: Agent[] = [];
    for (const sp of specs) {
      const a = makeAgent(s, r, { sex: sp.sex, last: name, ageYears: sp.age, householdId: hh.id, origin: r.chance(0.75) ? 'born' : 'newcomer' });
      a.occupation = sp.job === 'child' ? 'child' : sp.job === 'student' ? 'student' : sp.job === 'retired' ? 'retired' : 'unemployed';
      a.x = home.door.x; a.y = home.door.y; a.inside = home.id;
      (a as Agent & { _spec?: PSpec })._spec = sp;
      s.agents.push(a); hh.members.push(a.id); members.push(a); all.push(a);
    }
    households.push({ hh, members });
    return { hh, members, name };
  };

  // 1-4 farm families living in their farmhouses
  const famSpecs: PSpec[][] = [
    [{ age: 42, job: 'farm', owner: true }, { age: 40, job: 'farm' }, { age: 14, job: 'student' }, { age: 9, job: 'child' }],
    [{ age: 55, job: 'farm', owner: true }, { age: 53, job: 'farm' }, { age: 22, job: 'farm' }, { age: 78, job: 'retired' }],
    [{ age: 36, job: 'farm', owner: true }, { age: 34, job: 'farm' }, { age: 8, job: 'child' }, { age: 5, job: 'child' }, { age: 2, job: 'child' }],
    [{ age: 61, job: 'farm', owner: true }, { age: 27, job: 'farm' }, { age: 26, job: 'farm' }, { age: 3, job: 'child' }],
  ];
  const families: { specs: PSpec[]; home: () => Building; purse: number; kind?: BusinessKind; site?: Building }[] = [];
  famSpecs.forEach((sp, i) => families.push({ specs: sp, home: () => farmhouses[i], purse: r.int(80, 150), kind: 'farm', site: farmhouses[i] }));
  families.push({ specs: [{ age: 38, job: 'bakery', owner: true, skill: 62 }, { age: 39, job: 'bakery' }, { age: 7, job: 'child' }], home: nextHouse, purse: 120, kind: 'bakery', site: bakeryB });
  families.push({ specs: [{ age: 45, job: 'tavern', owner: true }, { age: 44, job: 'tavern' }, { age: 41, job: 'lumber' }], home: nextHouse, purse: 140, kind: 'tavern', site: tavernB });
  families.push({ specs: [{ age: 50, job: 'smithy', owner: true, sex: 'm', skill: 68 }, { age: 15, job: 'student' }], home: nextHouse, purse: 90, kind: 'smithy', site: smithyB });
  families.push({ specs: [{ age: 33, job: 'carpentry', owner: true }, { age: 31, job: 'carpentry' }, { age: 6, job: 'child' }, { age: 4, job: 'child' }], home: nextHouse, purse: 100, kind: 'carpentry', site: carpB });
  families.push({ specs: [{ age: 47, job: 'store', owner: true, skill: 58 }, { age: 46, job: 'unemployed' }, { age: 19, job: 'lumber' }], home: nextHouse, purse: 200, kind: 'store', site: storeB });
  families.push({ specs: [{ age: 68, job: 'retired' }, { age: 66, job: 'retired' }], home: nextHouse, purse: 160 });
  families.push({ specs: [{ age: 40, job: 'fishery', owner: true }, { age: 37, job: 'fishery' }, { age: 13, job: 'child' }, { age: 11, job: 'child' }], home: nextHouse, purse: 90, kind: 'fishery', site: dockB ?? undefined });
  families.push({ specs: [{ age: 35, job: 'lumber', owner: true }, { age: 34, job: 'quarry' }, { age: 1, job: 'child' }], home: nextHouse, purse: 70, kind: 'lumber', site: lumberB });
  families.push({ specs: [{ age: 29, job: 'mine', owner: true }, { age: 26, job: 'mine' }], home: nextHouse, purse: 60, kind: 'mine', site: mineB });
  families.push({ specs: [{ age: 44, job: 'quarry', owner: true }], home: nextHouse, purse: 70, kind: 'quarry', site: quarryB });
  families.push({ specs: [{ age: 32, job: 'unemployed', sex: 'f' }, { age: 10, job: 'child' }, { age: 6, job: 'child' }], home: nextHouse, purse: 15 });
  families.push({ specs: [{ age: 24, job: 'fishery' }, { age: 23, job: 'quarry' }], home: nextHouse, purse: 40 });
  families.push({ specs: [{ age: 27, job: 'unemployed' }], home: nextHouse, purse: 125 });

  const famObjs = families.map((f) => ({ f, ...makeFamily(f.specs, f.home(), { purse: f.purse }) }));

  // businesses
  for (const { f, members } of famObjs) {
    if (!f.kind || !f.site) continue;
    const owner = members[0];
    const name = f.kind === 'tavern' ? f.site.name : `${owner.last} ${({ farm: 'Farm', fishery: 'Fishery', lumber: 'Timber', quarry: 'Quarry', mine: 'Ironworks', bakery: 'Bakery', smithy: 'Forge', carpentry: 'Joinery', store: 'Mercantile', tavern: '' } as Record<BusinessKind, string>)[f.kind]}`;
    if (f.kind !== 'farm') f.site.name = name;
    const biz = newBusiness(sim, f.kind, owner.id, f.site.id, name, r.int(60, 140));
    biz.foundedDay = -r.int(3, Math.max(4, Math.floor(ageOf(owner.birthDay, 0) - 20))) * DAYS_PER_YEAR;
    const arr = bizByKind.get(f.kind) ?? []; arr.push(biz.id); bizByKind.set(f.kind, arr);
    if (f.kind === 'farm') claimFields(sim, biz, f.site);
  }
  // assign jobs
  for (const a of all) {
    const sp = (a as Agent & { _spec?: PSpec })._spec!;
    if (!sp.job || sp.job === 'unemployed' || sp.job === 'retired' || sp.job === 'child') continue;
    let kind: BusinessKind | undefined = sp.job === 'student' ? undefined : sp.job;
    if (sp.job === 'student') {
      const parentBiz = s.businesses.find((b) => s.households[a.householdId].members.includes(b.ownerId));
      if (parentBiz) { parentBiz.employees.push(a.id); a.businessId = parentBiz.id; }
      continue;
    }
    // owners already employed; for farm families employees join their own farm
    const own = s.businesses.find((b) => b.kind === kind && s.households[a.householdId].members.includes(b.ownerId));
    const biz = own ?? s.businesses.find((b) => b.kind === kind && b.employees.length < BUSINESS_DEFS[b.kind].maxWorkers);
    if (!biz) continue;
    if (!biz.employees.includes(a.id)) biz.employees.push(a.id);
    a.businessId = biz.id;
    a.occupation = BUSINESS_DEFS[biz.kind].occupation;
  }
  for (const a of all) {
    const sp = (a as Agent & { _spec?: PSpec })._spec!;
    delete (a as Agent & { _spec?: PSpec })._spec;
    const ag = sp.age;
    const biz = s.businesses[a.businessId];
    if (biz) {
      const sk = BUSINESS_DEFS[biz.kind].skill;
      a.skills[sk] = clamp(sp.skill ?? (sp.job === 'student' ? r.int(14, 26) : 25 + (ag - 18) * 2.2 + r.int(-8, 8)), 0, 88);
    }
    a.skills.leadership = clamp(a.skills.leadership + (ag > 30 ? r.int(0, 25) : 0), 0, 100);
    if (sp.job === 'child' && ag < 14) a.occupation = 'child';
  }

  // the elder
  const elderFam = famObjs.find((f) => f.f.specs[0].age === 68)!;
  const elder = elderFam.members[0];
  elder.skills.leadership = 72; elder.traits.honesty = 0.34; elder.traits.ambition = 0.62; elder.traits.extraversion = clamp(elder.traits.extraversion + 0.2, 0, 1);
  s.village.elderId = elder.id;
  // the newcomer with a dream
  const dreamer = famObjs[famObjs.length - 1].members[0];
  dreamer.skills.cooking = 56; dreamer.traits.ambition = 0.85; dreamer.origin = 'newcomer';

  // couples & families
  for (const { members } of famObjs) {
    const adults = members.filter((m) => ageOf(m.birthDay, 0) >= 18);
    const kids = members.filter((m) => ageOf(m.birthDay, 0) < 18);
    // first two adults of compatible age form the couple (except siblings households)
    const siblings = members.length === 2 && Math.abs(ageOf(members[0].birthDay, 0) - ageOf(members[1].birthDay, 0)) < 5 && members[0].businessId >= 0 && s.businesses[members[0].businessId]?.kind === 'mine';
    let couple: [Agent, Agent] | null = null;
    if (adults.length >= 2 && !siblings && Math.abs(ageOf(adults[0].birthDay, 0) - ageOf(adults[1].birthDay, 0)) < 9) couple = [adults[0], adults[1]];
    if (couple) {
      const [a, b] = couple;
      if (a.sex === b.sex && r.chance(0.8)) { b.sex = a.sex === 'f' ? 'm' : 'f'; b.look.hairStyle = b.sex === 'f' ? r.pick([0, 1, 2, 5]) : r.pick([3, 4, 2]); b.look.beard = 0; }
      a.spouseId = b.id; b.spouseId = a.id;
      for (const [p, q] of [[a, b], [b, a]] as const) { const rr = getRel(p, q.id); rr.tag = 'spouse'; rr.affection = r.range(55, 92); rr.trust = r.range(50, 90); rr.respect = r.range(30, 70); rr.fam = 95; }
      for (const k of kids) { k.parents = [a.id, b.id]; a.children.push(k.id); b.children.push(k.id); k.look.skin = r.chance(0.5) ? a.look.skin : b.look.skin; k.look.hair = r.chance(0.5) ? a.look.hair : b.look.hair; }
    } else if (adults.length) {
      for (const k of kids) { k.parents = [adults[0].id]; adults[0].children.push(k.id); }
    }
    // older generations
    const old = members.filter((m) => ageOf(m.birthDay, 0) >= 60 && (!couple || !couple.includes(m)));
    const young = members.filter((m) => ageOf(m.birthDay, 0) >= 18 && ageOf(m.birthDay, 0) < 30 && (!couple || !couple.includes(m)));
    if (couple) for (const y of young) if (ageOf(couple[0].birthDay, 0) - ageOf(y.birthDay, 0) > 17) { y.parents = [couple[0].id, couple[1].id]; couple[0].children.push(y.id); couple[1].children.push(y.id); }
    if (couple && old.length) for (const o of old) { couple[0].parents = [o.id]; o.children.push(couple[0].id); }
    // farm 4: widowed owner, adult child & spouse, grandchild
    if (!couple && adults.length === 3) {
      const [owner, child, inlaw] = adults;
      child.parents = [owner.id]; owner.children.push(child.id);
      child.spouseId = inlaw.id; inlaw.spouseId = child.id;
      for (const [p, q] of [[child, inlaw], [inlaw, child]] as const) { const rr = getRel(p, q.id); rr.tag = 'spouse'; rr.affection = r.range(60, 90); rr.trust = r.range(55, 85); rr.fam = 95; }
      for (const k of kids) { k.parents = [child.id, inlaw.id]; child.children.push(k.id); inlaw.children.push(k.id); }
      inlaw.last = owner.last;
    }
    for (const p of members) for (const q of members) {
      if (p === q) continue;
      const rr = getRel(p, q.id);
      if (rr.tag !== 'spouse') { rr.tag = 'family'; rr.affection = Math.max(rr.affection, r.range(35, 80)); rr.trust = Math.max(rr.trust, r.range(35, 75)); rr.fam = 90; }
    }
  }

  // ambitions for adults
  for (const a of all) if (ageOf(a.birthDay, 0) >= 16) { const am = pickAmbition(r, a, 0); a.ambition = am.kind; a.ambitionDetail = am.detail; }
  elder.ambition = 'leadership';
  dreamer.ambition = 'own_business'; dreamer.ambitionDetail = 'bakery';

  // community ties: coworkers, neighbours, acquaintances
  const link = (a: Agent, b: Agent, aff: number, fam: number, trust = aff * 0.6) => {
    if (a === b) return;
    for (const [p, q] of [[a, b], [b, a]] as const) {
      const rr = getRel(p, q.id);
      if (rr.tag === 'family' || rr.tag === 'spouse') continue;
      rr.affection = clamp(rr.affection + aff + r.range(-8, 8), -100, 100); rr.fam = clamp(Math.max(rr.fam, fam), 0, 100); rr.trust = clamp(rr.trust + trust, -100, 100); rr.respect = clamp(rr.respect + r.range(-5, 25), -100, 100);
    }
  };
  for (const biz of s.businesses) for (const i of biz.employees) for (const j of biz.employees) if (i < j) link(s.agents[i], s.agents[j], r.range(8, 30), 45);
  for (const a of all) for (const b of all) {
    if (a.id >= b.id || a.householdId === b.householdId) continue;
    const ha = s.buildings[s.households[a.householdId].homeId], hb = s.buildings[s.households[b.householdId].homeId];
    if (ha && hb && Math.hypot(ha.x - hb.x, ha.y - hb.y) < 7) link(a, b, r.range(2, 18), 25);
  }
  const grownups = all.filter((a) => ageOf(a.birthDay, 0) >= 14);
  for (const a of grownups) for (let k = 0; k < 4; k++) link(a, r.pick(grownups), r.range(-12, 32), r.range(10, 40));
  const kidsAll = all.filter((a) => ageOf(a.birthDay, 0) < 14 && ageOf(a.birthDay, 0) >= 4);
  for (const a of kidsAll) for (let k = 0; k < 3; k++) link(a, r.pick(kidsAll), r.range(10, 40), 40);
  // story seeds: an old land dispute between two farmers; a budding romance; old friends
  const [f1, , f3] = famObjs.slice(0, 3).map((f) => f.members[0]);
  for (const [p, q] of [[f1, f3], [f3, f1]] as const) { const rr = getRel(p, q.id); rr.rivalry = 58; rr.affection = -28; rr.trust = -20; rr.fam = 70; rr.tag = 'rival'; }
  const youngFarmer = famObjs[1].members[2], storeKid = famObjs[8].members[2];
  if (youngFarmer && storeKid) { link(youngFarmer, storeKid, 46, 45, 25); }
  const tavernKeeper = famObjs[5].members[0], smith = famObjs[6].members[0];
  link(tavernKeeper, smith, 60, 80, 40);
  for (const a of all) for (const id of Object.keys(a.rel)) {
    const rr = a.rel[+id];
    if (rr.tag === '' || rr.tag === 'friend' || rr.tag === 'close') rr.tag = rr.affection >= 60 && rr.trust >= 35 ? 'close' : rr.affection >= 25 ? 'friend' : rr.rivalry >= 50 ? 'rival' : '';
  }

  // ---- starting stocks
  const m = s.market;
  Object.assign(m.stock, { grain: 110, produce: 55, fish: 14, wood: 42, stone: 30, ore: 12 });
  Object.assign(m.demand, { grain: 18, produce: 16, fish: 5, wood: 6, stone: 2, ore: 4 });
  for (const { hh } of households) { hh.pantry = { bread: hh.members.length * 1.2, produce: hh.members.length * 1.3, grain: 2 }; hh.purse += 40; }
  for (const biz of s.businesses) {
    const inv: Record<string, number> = { farm: 0, bakery: 0 };
    void inv;
    switch (biz.kind) {
      case 'farm': biz.inventory.grain = 10; biz.inventory.produce = 6; break;
      case 'bakery': biz.inventory.grain = 24; biz.inventory.bread = 16; break;
      case 'tavern': biz.inventory.produce = 8; biz.inventory.fish = 4; biz.mealPrice = 7; break;
      case 'smithy': biz.inventory.ore = 6; biz.inventory.wood = 4; biz.inventory.tools = 4; break;
      case 'carpentry': biz.inventory.wood = 12; biz.inventory.furniture = 2; break;
      case 'store': biz.inventory.wares = 10; break;
      case 'fishery': biz.inventory.fish = 3; break;
    }
  }
  for (const { hh } of households) hh.furniture = r.int(1, Math.max(1, hh.members.length - 1));

  // spare buildings for the village to grow into
  place('shop', CX - 5, CY - 8, 'Empty Shopfront', { radius: 7 });
  const spare = nextHouse(); spare.name = 'Vacant House'; spare.vacantSince = 0;

  // ---- history: founding, businesses, marriages, births, the last election
  const hist = (day: number, text: string, actors: number[], imp = 2, extra: Partial<{ buildingId: number; businessId: number }> = {}) => {
    const keep = s.minute;
    s.minute = day * MIN_PER_DAY + 9 * 60;
    const ev = sim.addEvent({ cat: 'history', type: 'history', importance: imp, text, actors, noBeliefs: true, witnesses: [], life: false, ...extra });
    s.minute = keep;
    for (const id of actors) s.agents[id]?.life.push(ev.id);
    return ev;
  };
  hist(-42 * DAYS_PER_YEAR, `Westhaven was founded on the bend of the river by a handful of families`, [], 3, { buildingId: well.id });
  type HistItem = { day: number; text: string; actors: number[]; imp: number; b?: number; biz?: number };
  const items: HistItem[] = [];
  for (const a of all) {
    if (a.origin === 'born') items.push({ day: a.birthDay, text: `${fullName(a)} was born in Westhaven`, actors: [a.id], imp: 1 });
    else {
      const ag = ageOf(a.birthDay, 0);
      const arrive = -Math.max(1, Math.floor((ag - 16) * r.range(0.2, 0.9))) * DAYS_PER_YEAR - r.int(0, 20);
      items.push({ day: arrive, text: `${fullName(a)} arrived in Westhaven from the lowlands`, actors: [a.id], imp: 1 });
    }
  }
  for (const a of all) if (a.spouseId > a.id) {
    const b = s.agents[a.spouseId];
    const youngest = Math.min(ageOf(a.birthDay, 0), ageOf(b.birthDay, 0));
    const oldestKid = a.children.map((id) => ageOf(s.agents[id].birthDay, 0)).reduce((x, y) => Math.max(x, y), 0);
    const yearsAgo = Math.max(oldestKid + 1, Math.min(youngest - 19, r.int(1, Math.max(1, youngest - 19))));
    items.push({ day: -Math.round(yearsAgo * DAYS_PER_YEAR) - r.int(0, 20), text: `${fullName(a)} and ${fullName(b)} were married`, actors: [a.id, b.id], imp: 2 });
  }
  for (const biz of s.businesses) items.push({ day: biz.foundedDay, text: `${fullName(s.agents[biz.ownerId])} opened ${biz.name}`, actors: [biz.ownerId], imp: 2, b: biz.buildingId, biz: biz.id });
  items.push({ day: -9 * DAYS_PER_YEAR, text: `${fullName(elder)} was first elected elder of Westhaven`, actors: [elder.id], imp: 3, b: hall.id });
  items.push({ day: -26, text: `${fullName(elder)} was re-elected elder, unopposed`, actors: [elder.id], imp: 2, b: hall.id });
  items.push({ day: -3 * DAYS_PER_YEAR - 5, text: `A quarrel over a boundary hedge set ${fullName(f1)} and ${fullName(f3)} against each other`, actors: [f1.id, f3.id], imp: 2 });
  items.sort((a, b) => a.day - b.day);
  for (const it of items) hist(it.day, it.text, it.actors, it.imp, { buildingId: it.b ?? -1, businessId: it.biz ?? -1 });
  sim.remember(f1, `Still angry at ${f3.first} about the hedge`, -0.4, 0.7, [f3.id]);
  sim.remember(f3, `${f1.first} accused me over the hedge`, -0.4, 0.7, [f1.id]);

  sim.addEvent({ cat: 'history', type: 'chronicle_begins', importance: 2, text: `The Westhaven Chronicle begins: ${all.length} souls live in the village this spring`, noBeliefs: true, life: false, x: well.door.x, y: well.door.y });
  s.village.stats.push({ day: -1, pop: all.length, happiness: 62, wealth: 0, foodPrice: BASE_PRICE.bread * 1.15, employed: 0, businesses: s.businesses.length, treasury: s.village.treasury, gini: 0 });
  sim.rebuildCaches();
  sim.s.rng = sim.rng.state();
  ensureSpirit(sim.s);
  return sim;
}
