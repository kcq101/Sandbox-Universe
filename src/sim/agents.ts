// Tier 1 autonomous behaviour: needs, utility-scored routines, movement and everyday social contact.
import type { Sim } from './sim';
import type { Action, ActionKind, Agent, Building, Business, Household } from './types';
import { FOODS } from './types';
import { BUSINESS_DEFS, MIN_PER_DAY, NUTRITION, WALK_SPEED, ageOf, dayOfSeason, seasonOf, RETIRE_AGE } from './constants';
import { SPEED_MULT, nearestTile, walkable, inB } from './world';
import { clamp } from './rng';
import { getRel, fullName } from './people';
import { buyFood, buyRetail, tavernMeal, produce, constructionWork } from './economy';
import { writeConversation, LINE_MINUTES, type Line } from './dialogue';
import { blessed } from './spirit';

// ------------------------------------------------------------------ helpers

export const ageNow = (sim: Sim, a: Agent) => ageOf(a.birthDay, sim.day);
export const isRestDay = (day: number) => dayOfSeason(day) === 7;
export const pantryFood = (h: Household | undefined) => (h ? FOODS.reduce((t, g) => t + (h.pantry[g] ?? 0), 0) : 0);

export function homeBuilding(sim: Sim, a: Agent): Building | undefined {
  const h = sim.household(a.householdId);
  const b = h && h.homeId >= 0 ? sim.building(h.homeId) : undefined;
  if (b && b.built && !b.removed) return b;
  // homeless: shelter at the hall, else the tavern
  return sim.s.buildings.find((x) => x.kind === 'hall' && x.built && !x.removed) ?? sim.s.buildings.find((x) => x.kind === 'tavern' && x.built && !x.removed);
}

export function workHours(biz: Business): [number, number] { return BUSINESS_DEFS[biz.kind].hours; }

function isSleeping(a: Agent) { return a.action?.kind === 'sleep' && a.action.arrived; }

function setPath(sim: Sim, a: Agent, tx: number, ty: number): boolean {
  const sx = Math.round(a.x), sy = Math.round(a.y);
  const p = sim.pf.find(sim.s.world, sx, sy, tx, ty);
  if (!p) return false;
  a.path = p; a.pathIdx = 0;
  if (a.inside >= 0) a.inside = -1;
  return true;
}

function startAction(sim: Sim, a: Agent, kind: ActionKind, tx: number, ty: number, buildingId: number, data = -1): boolean {
  const act: Action = { kind, targetBuilding: buildingId, tx, ty, until: 0, duration: 0, arrived: false, data };
  if (!setPath(sim, a, tx, ty)) return false;
  a.action = act;
  if (a.path.length === 0) arrive(sim, a);
  return true;
}

// ------------------------------------------------------------------ per-minute

export function agentMinute(sim: Sim, a: Agent) {
  // the next line of an ongoing conversation
  if (a.script && a.script[0].at <= sim.s.minute) {
    const l = a.script.shift()!;
    a.bubble = l.text; a.bubbleUntil = l.until;
    if (!a.script.length) delete a.script;
  }
  const act = a.action;
  if (act) {
    if (!act.arrived) move(sim, a);
    else if (sim.s.minute >= act.until) complete(sim, a);
  } else if (sim.s.minute >= a.nextThink) {
    think(sim, a);
  }
}

function move(sim: Sim, a: Agent) {
  const w = sim.s.world;
  const tx0 = Math.round(a.x), ty0 = Math.round(a.y);
  const t = inB(w, tx0, ty0) ? w.tiles[ty0 * w.w + tx0] : undefined;
  const age = ageNow(sim, a);
  const ageMul = age < 10 ? 0.9 : age > 65 ? 0.75 : 1;
  const weatherMul = sim.s.world.weather === 'snow' ? 0.8 : sim.s.world.weather === 'storm' ? 0.85 : 1;
  let rem = WALK_SPEED * (t ? SPEED_MULT[t.t] : 1) * ageMul * weatherMul;
  while (rem > 0 && a.pathIdx < a.path.length) {
    const nx = a.path[a.pathIdx], ny = a.path[a.pathIdx + 1];
    const dx = nx - a.x, dy = ny - a.y;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
      // facing in iso space: 0=SE(+x) 1=SW(+y) 2=NW(-x) 3=NE(-y)
      a.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3;
    }
    if (d <= rem) { a.x = nx; a.y = ny; rem -= d; a.pathIdx += 2; }
    else { a.x += (dx / d) * rem; a.y += (dy / d) * rem; rem = 0; }
  }
  if (a.pathIdx >= a.path.length) arrive(sim, a);
}

const INDOOR: Partial<Record<ActionKind, boolean>> = { sleep: true, eat: true, shop: true, study: true, visit: true };

function arrive(sim: Sim, a: Agent) {
  const act = a.action!;
  act.arrived = true;
  a.path = []; a.pathIdx = 0;
  const m = sim.s.minute;
  const r = sim.rng;
  const h = sim.hour;
  let dur = 30;
  switch (act.kind) {
    case 'sleep': {
      const wake = 5.5 + r.range(0, 1.5);
      dur = h >= 18 ? (24 - h + wake) * 60 : h < wake ? (wake - h) * 60 : 90;
      break;
    }
    case 'eat': dur = 25 + r.int(0, 15); break;
    case 'work': {
      const biz = sim.business(act.data);
      if (biz) {
        const [, end] = workHours(biz);
        dur = clamp((end - h) * 60, 30, 260);
      } else dur = 120;
      break;
    }
    case 'build': dur = clamp((16.5 - h) * 60, 30, 240); break;
    case 'shop': {
      dur = 15 + r.int(0, 10);
      doShopping(sim, a, act);
      break;
    }
    case 'eat_out': {
      dur = 50 + r.int(0, 40);
      const biz = sim.business(act.data);
      if (biz) tavernMeal(sim, a, biz);
      break;
    }
    case 'socialize': {
      dur = h >= 17 ? clamp((22.5 - h) * 60 + r.int(-30, 30), 40, 200) : 60 + r.int(0, 60);
      const tav = act.data >= 0 ? sim.business(act.data) : undefined;
      const hh = sim.household(a.householdId);
      // a mug of ale, brewed from the tavern's grain
      if (tav && hh && hh.purse > 10 && (tav.inventory.grain ?? 0) >= 0.3) { const drink = 2.5; tav.inventory.grain! -= 0.3; hh.purse -= drink; tav.cash += drink * (1 - sim.s.village.taxRate); sim.s.village.treasury += drink * sim.s.village.taxRate; tav.todayIncome += drink; tav.todaySales += 0.3; }
      break;
    }
    case 'visit': dur = 60 + r.int(0, 60); break;
    case 'leisure': dur = 40 + r.int(0, 80); break;
    case 'play': dur = 50 + r.int(0, 70); break;
    case 'forage': dur = 100 + r.int(0, 40); break;
    case 'study': dur = clamp((12 - h) * 60, 30, 240); break;
    case 'campaign': dur = 90; break;
    default: dur = 20 + r.int(0, 25);
  }
  act.duration = Math.round(dur);
  act.until = m + act.duration;
  const indoor = INDOOR[act.kind] || (act.kind === 'work' && isIndoorWork(sim, act.data)) || (act.kind === 'eat_out');
  if (indoor && act.targetBuilding >= 0) a.inside = act.targetBuilding;
}

function isIndoorWork(sim: Sim, bizId: number) {
  const b = sim.business(bizId);
  if (!b) return true;
  if (b.kind === 'farm' && seasonOf(sim.day) === 3) return true;
  return !BUSINESS_DEFS[b.kind].outdoor;
}

function complete(sim: Sim, a: Agent) {
  const act = a.action!;
  const hh = sim.household(a.householdId);
  if (act.kind === 'eat' && hh) eatFromPantry(a, hh);
  if (act.kind === 'forage' && hh) {
    const season = seasonOf(sim.day);
    const got = [0.9, 1.1, 1.3, 0.25][season] * sim.rng.range(0.5, 1.2);
    hh.pantry.produce = (hh.pantry.produce ?? 0) + got;
  }
  a.action = null;
  a.nextThink = sim.s.minute;
  // stay inside until the next action moves them
}

function eatFromPantry(a: Agent, hh: Household) {
  let need = 0.5;
  let gain = 0;
  for (const g of ['bread', 'fish', 'produce', 'grain'] as const) {
    const have = hh.pantry[g] ?? 0;
    if (have <= 0 || need <= 0) continue;
    const take = Math.min(have, need);
    hh.pantry[g] = have - take;
    need -= take;
    gain += take * (NUTRITION[g] ?? 0.5) * 100;
  }
  a.needs.hunger = clamp(a.needs.hunger + gain, 0, 100);
}

// ------------------------------------------------------------------ Tier 1 decision

interface Cand { kind: ActionKind; score: number }

export function think(sim: Sim, a: Agent) {
  const r = sim.rng;
  const h = sim.hour;
  const day = sim.day;
  const age = ageNow(sim, a);
  const hh = sim.household(a.householdId);
  const food = pantryFood(hh);
  const purse = hh?.purse ?? 0;
  const t = a.traits;
  const n = a.needs;
  const rest = isRestDay(day);
  const night = h >= 21.5 || h < 5.5;
  const biz = sim.business(a.businessId);
  const c: Cand[] = [];

  // sleep
  c.push({ kind: 'sleep', score: night ? 2.2 + (100 - n.energy) / 100 : n.energy < 22 ? 2.4 : (100 - n.energy) / 160 });
  // eat
  const mealTime = Math.min(Math.abs(h - 7), Math.abs(h - 12.5), Math.abs(h - 18.5)) < 1;
  const hungerU = (100 - n.hunger) / 42 + (mealTime && n.hunger < 80 ? 0.5 : 0);
  if (food >= 0.15) c.push({ kind: 'eat', score: hungerU });
  else if (purse > 9 && age >= 12 && h > 11 && h < 22) c.push({ kind: 'eat_out', score: hungerU * 0.9 });
  if (food >= 0.15 && purse > 120 && age >= 16 && h > 11.5 && h < 21) c.push({ kind: 'eat_out', score: hungerU * 0.75 + 0.15 });
  // work
  if (biz && biz.open && age >= 14 && age < RETIRE_AGE + 6 && a.occupation !== 'retired') {
    const [s0, e0] = workHours(biz);
    const workday = !rest || biz.kind === 'tavern' || biz.kind === 'bakery';
    if (workday && h >= s0 - 0.5 && h < e0 - 0.5 && a.workedToday < 9 * 60) {
      let sc = 1.5 + t.conscientiousness * 0.7;
      if (n.hunger < 20) sc -= 1.2;
      if (n.energy < 15) sc -= 1.5;
      c.push({ kind: 'work', score: sc });
    }
  } else if ((a.occupation === 'laborer' || a.occupation === 'unemployed') && age >= 16 && !rest && h >= 7 && h < 16) {
    // volunteer/paid labour on construction sites
    if (sim.s.buildings.some((b) => !b.built && !b.removed && b.construction && b.construction.workLeft > 0 && b.construction.funds > 0)) {
      c.push({ kind: 'build', score: 1.3 + t.conscientiousness * 0.4 });
    }
  }
  // shopping
  const members = hh ? hh.members.length : 1;
  if (age >= 13 && hh && h >= 7 && h < 19 && !hh.members.some((id) => id !== a.id && sim.agent(id)?.action?.kind === 'shop')) {
    if (food < members * 1.6 && purse > 3) c.push({ kind: 'shop', score: 1.1 + (members * 1.6 - food) / members * 0.6 });
    else if (purse > 90 && hh.furniture < members * 1.5 && r.chance(0.06)) c.push({ kind: 'shop', score: 0.9 });
    else if (purse > 70 && r.chance(0.04)) c.push({ kind: 'shop', score: 0.8 });
  }
  // forage when desperate
  if (food < 0.4 && purse < 6 && !night) c.push({ kind: 'forage', score: 1.6 + (100 - n.hunger) / 60 });
  // social life
  const eveningish = h >= 17 && h < 22.5;
  const free = rest || eveningish || a.occupation === 'retired' || a.occupation === 'unemployed';
  if (!night && age >= 13) {
    const single = a.spouseId < 0 && age >= 18 && age < 50;
    c.push({ kind: 'socialize', score: ((100 - n.social) / 100) * (0.5 + t.extraversion) + (free ? 0.45 : -0.4) + (rest && h > 15 ? 0.3 : 0) + (single ? 0.2 : 0) + (a.ambition === 'romance' ? 0.15 : 0) });
    c.push({ kind: 'visit', score: ((100 - n.social) / 100) * (0.4 + t.agreeableness * 0.6) + (free ? 0.2 : -0.6) });
  }
  if (!night) c.push({ kind: 'leisure', score: ((100 - n.fun) / 100) * (0.4 + t.openness * 0.6) + (free ? 0.2 : -0.5) });
  // children
  if (age < 13 && !night) {
    const school = age >= 6 && !rest && h >= 8 && h < 11.5 && sim.s.buildings.some((b) => b.kind === 'hall' && b.built && !b.removed);
    if (school) c.push({ kind: 'study', score: 2.2 });
    c.push({ kind: 'play', score: 1.0 + (100 - n.fun) / 80 + (age < 6 ? -0.2 : 0) });
  }
  // campaigning before an election
  if (!night && sim.s.village.nextElection - day <= 3 && sim.s.village.nextElection - day >= 0 && a.orgs.length >= 0 && candidates(sim).includes(a.id)) {
    c.push({ kind: 'campaign', score: 1.2 + t.extraversion });
  }
  c.push({ kind: 'idle', score: 0.25 });

  // choose with a little personal noise
  let best: Cand | null = null, bestScore = -Infinity;
  for (const x of c) {
    const sc = x.score + r.range(0, 0.25);
    if (sc > bestScore) { bestScore = sc; best = x; }
  }
  if (!best || !plan(sim, a, best.kind)) {
    if (!plan(sim, a, 'idle')) {
      a.nextThink = sim.s.minute + 30;
    }
  }
  updateShortGoal(sim, a);
}

export function candidates(sim: Sim): number[] {
  return sim.s.village.candidates;
}

function randomNear(sim: Sim, x: number, y: number, r: number): [number, number] {
  const w = sim.s.world;
  for (let i = 0; i < 12; i++) {
    const tx = Math.round(x + sim.rng.range(-r, r)), ty = Math.round(y + sim.rng.range(-r, r));
    if (walkable(w, tx, ty)) return [tx, ty];
  }
  return [Math.round(x), Math.round(y)];
}

function plan(sim: Sim, a: Agent, kind: ActionKind): boolean {
  const s = sim.s;
  const home = homeBuilding(sim, a);
  const r = sim.rng;
  switch (kind) {
    case 'sleep':
    case 'eat':
      if (!home) return startAction(sim, a, 'idle', Math.round(a.x), Math.round(a.y), -1);
      return startAction(sim, a, kind, home.door.x, home.door.y, home.id);
    case 'work': {
      const biz = sim.business(a.businessId);
      if (!biz) return false;
      const b = sim.building(biz.buildingId);
      if (!b || b.removed) return false;
      // carpenters build when there are construction projects
      if (biz.kind === 'carpentry') {
        const site = s.buildings.find((x) => !x.built && !x.removed && x.construction && x.construction.workLeft > 0);
        if (site && r.chance(0.8)) {
          const [tx, ty] = randomNear(sim, site.door.x, site.door.y, 1.5);
          return startAction(sim, a, 'work', tx, ty, -1, biz.id);
        }
      }
      const spot = workSpot(sim, a, biz, b);
      return startAction(sim, a, 'work', spot[0], spot[1], b.id, biz.id);
    }
    case 'build': {
      const sites = s.buildings.filter((b) => !b.built && !b.removed && b.construction && b.construction.workLeft > 0 && b.construction.funds > 0);
      if (!sites.length) return false;
      const site = sites[0];
      const [tx, ty] = randomNear(sim, site.door.x, site.door.y, 1.5);
      return startAction(sim, a, 'build', tx, ty, -1, site.id);
    }
    case 'shop': {
      const target = chooseShop(sim, a);
      if (!target) return false;
      return startAction(sim, a, 'shop', target.x, target.y, target.b, target.biz);
    }
    case 'eat_out': {
      const tav = bestTavern(sim, a);
      if (!tav) return false;
      const b = sim.building(tav.buildingId)!;
      return startAction(sim, a, 'eat_out', b.door.x, b.door.y, b.id, tav.id);
    }
    case 'socialize': {
      const tav = bestTavern(sim, a);
      const hh = sim.household(a.householdId);
      const nice = s.world.weather !== 'rain' && s.world.weather !== 'storm' && s.world.weather !== 'snow';
      if (tav && (hh?.purse ?? 0) > 10 && r.chance(0.35 + a.traits.extraversion * 0.4) && sim.hour > 11) {
        const b = sim.building(tav.buildingId)!;
        if (nice) {
          const [tx, ty] = randomNear(sim, b.door.x, b.door.y, 1.6);
          return startAction(sim, a, 'socialize', tx, ty, -1, tav.id);
        }
        return startAction(sim, a, 'eat_out', b.door.x, b.door.y, b.id, tav.id);
      }
      const plaza = s.buildings.find((b) => b.kind === 'well' && !b.removed);
      if (plaza) {
        const [tx, ty] = randomNear(sim, plaza.door.x, plaza.door.y, 3);
        return startAction(sim, a, 'socialize', tx, ty, -1);
      }
      return false;
    }
    case 'visit': {
      const friend = pickFriendToVisit(sim, a);
      if (!friend) return false;
      const fh = homeBuilding(sim, friend);
      if (!fh || fh.id === home?.id) return false;
      return startAction(sim, a, 'visit', fh.door.x, fh.door.y, fh.id, friend.id);
    }
    case 'leisure': {
      if (!sim.scenic.length) return false;
      // prefer nearby scenic spots
      let best: [number, number] | null = null, bd = Infinity;
      for (let i = 0; i < 6; i++) {
        const p = sim.scenic[r.int(0, sim.scenic.length - 1)];
        const d = Math.hypot(p[0] - a.x, p[1] - a.y) + r.range(0, 8);
        if (d < bd) { bd = d; best = p; }
      }
      if (!best) return false;
      return startAction(sim, a, 'leisure', best[0], best[1], -1);
    }
    case 'play': {
      const base = home ?? s.buildings.find((b) => b.kind === 'well');
      if (!base) return false;
      const plaza = s.buildings.find((b) => b.kind === 'well' && !b.removed);
      const center = plaza && r.chance(0.45) && ageNow(sim, a) >= 5 ? plaza.door : base.door;
      const [tx, ty] = randomNear(sim, center.x, center.y, 2.5);
      return startAction(sim, a, 'play', tx, ty, -1);
    }
    case 'study': {
      const hall = s.buildings.find((b) => b.kind === 'hall' && b.built && !b.removed);
      if (!hall) return false;
      return startAction(sim, a, 'study', hall.door.x, hall.door.y, hall.id);
    }
    case 'forage': {
      const p = nearestTile(s.world, a.x, a.y, 18, (t, x, y) => t.t === 'forest' && t.b < 0 && walkable(s.world, x, y));
      if (!p) return false;
      return startAction(sim, a, 'forage', p[0], p[1], -1);
    }
    case 'campaign': {
      const plaza = s.buildings.find((b) => b.kind === 'well' && !b.removed);
      if (!plaza) return false;
      const [tx, ty] = randomNear(sim, plaza.door.x, plaza.door.y, 2);
      return startAction(sim, a, 'campaign', tx, ty, -1);
    }
    case 'idle': {
      const anchor = home && Math.hypot(home.door.x - a.x, home.door.y - a.y) > 4 && r.chance(0.5) ? home.door : { x: a.x, y: a.y };
      const [tx, ty] = randomNear(sim, anchor.x, anchor.y, 1.5);
      return startAction(sim, a, 'idle', tx, ty, -1);
    }
  }
  return false;
}

function workSpot(sim: Sim, a: Agent, biz: Business, b: Building): [number, number] {
  const w = sim.s.world;
  const r = sim.rng;
  const season = seasonOf(sim.day);
  switch (biz.kind) {
    case 'farm': {
      if (season === 3 || !biz.fields.length) return [b.door.x, b.door.y];
      const ti = biz.fields[r.int(0, biz.fields.length - 1)];
      return [ti % w.w, Math.floor(ti / w.w)];
    }
    case 'lumber': {
      const p = nearestTile(w, b.door.x + r.int(-3, 3), b.door.y + r.int(-3, 3), 16, (t, x, y) => t.tree > 0 && t.res > 0 && t.b < 0 && walkable(w, x, y));
      return p ?? [b.door.x, b.door.y];
    }
    case 'quarry':
    case 'mine': {
      const want = biz.kind === 'quarry' ? 'rock' : 'ore';
      const p = nearestTile(w, b.door.x, b.door.y, 14, (t, x, y) => t.t === want && t.res > 0 && walkable(w, x, y));
      return p ?? [b.door.x, b.door.y];
    }
    case 'fishery':
      return [b.door.x, b.door.y];
    default:
      return [b.door.x, b.door.y];
  }
}

function chooseShop(sim: Sim, a: Agent): { x: number; y: number; b: number; biz: number } | null {
  const s = sim.s;
  const hh = sim.household(a.householdId);
  if (!hh) return null;
  const food = pantryFood(hh);
  const members = hh.members.length;
  if (food < members * 1.6) {
    // bread from a bakery if affordable, otherwise the market stalls
    const bakery = bestShopFor(sim, a, 'bread');
    if (bakery && sim.rng.chance(0.6)) {
      const b = sim.building(bakery.buildingId)!;
      return { x: b.door.x, y: b.door.y, b: b.id, biz: bakery.id };
    }
    const stalls = s.buildings.filter((b) => b.kind === 'market' && !b.removed);
    if (stalls.length) {
      const st = stalls[sim.rng.int(0, stalls.length - 1)];
      return { x: st.door.x, y: st.door.y, b: -1, biz: -1 };
    }
    return null;
  }
  // non-food shopping
  if (hh.purse > 90 && hh.furniture < members * 1.5) {
    const c = bestShopFor(sim, a, 'furniture');
    if (c) { const b = sim.building(c.buildingId)!; return { x: b.door.x, y: b.door.y, b: b.id, biz: c.id }; }
  }
  const st = bestShopFor(sim, a, 'wares');
  if (st) { const b = sim.building(st.buildingId)!; return { x: b.door.x, y: b.door.y, b: b.id, biz: st.id }; }
  return null;
}

/** Customers choose between competing shops on price, distance, stock and how they feel about the owner. */
export function bestShopFor(sim: Sim, a: Agent, good: 'bread' | 'tools' | 'furniture' | 'wares'): Business | null {
  let best: Business | null = null, bs = -Infinity;
  for (const biz of sim.s.businesses) {
    if (!biz.open || (biz.inventory[good] ?? 0) < 1) continue;
    if (!BUSINESS_DEFS[biz.kind].sellsRetail.includes(good)) continue;
    const b = sim.building(biz.buildingId);
    if (!b || b.removed) continue;
    const price = biz.prices[good] ?? 99;
    const dist = Math.hypot(b.door.x - a.x, b.door.y - a.y);
    const rel = a.rel[biz.ownerId];
    const relBonus = rel ? (rel.affection + rel.trust) / 100 - rel.rivalry / 60 : 0;
    // rumors that a shop cheats or is failing put people off
    let rumor = 0;
    for (const bl of a.beliefs) {
      const ev = sim.s.events[bl.eventId];
      if (ev && ev.businessId === biz.id && (ev.type === 'shortchanged' || ev.cat === 'conflict')) rumor -= bl.confidence;
    }
    const score = -price * 0.35 - dist * 0.06 + relBonus + biz.reputation / 60 + rumor + (blessed(biz, sim.day) ? 1.5 : 0) + sim.rng.range(0, 0.4);
    if (score > bs) { bs = score; best = biz; }
  }
  return best;
}

function bestTavern(sim: Sim, a: Agent): Business | null {
  let best: Business | null = null, bs = -Infinity;
  for (const biz of sim.s.businesses) {
    if (!biz.open || biz.kind !== 'tavern') continue;
    const b = sim.building(biz.buildingId);
    if (!b || b.removed) continue;
    const dist = Math.hypot(b.door.x - a.x, b.door.y - a.y);
    const rel = a.rel[biz.ownerId];
    const score = -dist * 0.05 + (rel ? rel.affection / 80 : 0) + biz.reputation / 50 - (biz.prices.bread ?? 7) * 0.1;
    if (score > bs) { bs = score; best = biz; }
  }
  return best;
}

function doShopping(sim: Sim, a: Agent, act: Action) {
  const hh = sim.household(a.householdId);
  if (!hh) return;
  if (act.data >= 0) {
    const biz = sim.business(act.data);
    if (!biz) return;
    const kind = biz.kind;
    if (kind === 'bakery') {
      buyRetail(sim, a, hh, biz, 'bread', Math.max(1, Math.ceil(hh.members.length * 1.4)));
      buyFood(sim, a, hh, 0.5);
    } else if (kind === 'carpentry') buyRetail(sim, a, hh, biz, 'furniture', 1);
    else if (kind === 'store') buyRetail(sim, a, hh, biz, 'wares', 1);
  } else {
    buyFood(sim, a, hh, 1);
  }
}

function pickFriendToVisit(sim: Sim, a: Agent): Agent | null {
  let best: Agent | null = null, bs = 10;
  for (const [ids, r] of Object.entries(a.rel)) {
    const o = sim.agent(+ids);
    if (!o || !o.alive || o.householdId === a.householdId) continue;
    const sc = r.affection + r.fam * 0.3 + sim.rng.range(0, 25);
    if (sc > bs) { bs = sc; best = o; }
  }
  return best;
}

function updateShortGoal(sim: Sim, a: Agent) {
  const hh = sim.household(a.householdId);
  const age = ageNow(sim, a);
  let g = '';
  if (age < 13) g = a.action?.kind === 'study' ? 'Learn letters at the hall' : 'Play and explore';
  else if (pantryFood(hh) < 0.5 && (hh?.purse ?? 0) < 6) g = 'Find food for the family';
  else if (a.occupation === 'unemployed') g = 'Find steady work';
  else if (a.partnerId >= 0) g = `Win over ${sim.agent(a.partnerId)?.first ?? 'their sweetheart'}`;
  else if (a.ambition === 'own_business' && a.businessId >= 0 && sim.business(a.businessId)?.ownerId !== a.id) g = `Save for a ${a.ambitionDetail || 'shop'} of their own`;
  else if (a.ambition === 'leadership') g = 'Earn the respect of the village';
  else if (a.ambition === 'mastery') g = `Hone their ${BUSINESS_DEFS[sim.business(a.businessId)?.kind ?? 'farm'].skill} craft`;
  else if (a.ambition === 'wealth') g = 'Put coins aside';
  else if (a.ambition === 'family') g = a.spouseId >= 0 ? 'Grow the family' : 'Find a partner to settle with';
  else if (a.ambition === 'community') g = 'Bring neighbours together';
  else g = 'Keep life steady';
  a.shortGoal = g;
}

// ------------------------------------------------------------------ per-tick (10 min)

export function agentTick(sim: Sim, a: Agent) {
  const act = a.action;
  const arrived = !!act?.arrived;
  const asleep = act?.kind === 'sleep' && arrived;
  const n = a.needs;
  const cold = sim.s.world.temperature < 2 ? 1.15 : 1;
  n.hunger = clamp(n.hunger - (asleep ? 0.4 : 0.9) * cold, 0, 100);
  n.energy = clamp(n.energy + (asleep ? 2.3 : -0.85), 0, 100);
  n.social = clamp(n.social - 0.55, 0, 100);
  n.fun = clamp(n.fun - 0.45, 0, 100);
  if (arrived && act) {
    switch (act.kind) {
      case 'socialize': n.social += 2.5; n.fun += 1.5; break;
      case 'eat_out': n.social += 2; n.fun += 1.5; break;
      case 'visit': n.social += 3; n.fun += 1; break;
      case 'leisure': n.fun += 3.2; n.energy += 0.2; break;
      case 'play': n.fun += 4; n.social += 1.5; n.energy -= 0.5; break;
      case 'campaign': n.social += 1.5; break;
      case 'study': n.fun -= 0.3; for (const k of ['leadership', 'trade'] as const) a.skills[k] = clamp(a.skills[k] + 0.04, 0, 100); break;
      case 'work': {
        const biz = sim.business(act.data);
        if (biz && biz.open) {
          a.workedToday += 10;
          if (act.targetBuilding < 0 && biz.kind === 'carpentry') constructionWork(sim, a, 10);
          else produce(sim, a, biz, 10);
        }
        n.fun -= 0.2 * (1 - a.traits.conscientiousness);
        break;
      }
      case 'build': constructionWork(sim, a, 10); a.workedToday += 10; break;
      case 'sleep': case 'eat': {
        // company at home
        const hh = sim.household(a.householdId);
        if (hh && !asleep) for (const id of hh.members) if (id !== a.id && sim.agent(id)?.inside === a.inside) { n.social += 0.6; break; }
        break;
      }
    }
    n.social = clamp(n.social, 0, 100); n.fun = clamp(n.fun, 0, 100); n.energy = clamp(n.energy, 0, 100);
  }
  if (a.bubble && sim.s.minute > a.bubbleUntil) { a.bubble = ''; if (!a.script) a.talkingTo = -1; }
  if (sim.s.minute % 60 === 0) updateMood(sim, a);
}

function updateMood(sim: Sim, a: Agent) {
  const n = a.needs;
  const hh = sim.household(a.householdId);
  const needsAvg = (n.hunger * 1.3 + n.energy + n.social + n.fun * 0.7) / 4;
  const wealth = hh ? clamp(hh.purse / (Math.max(1, hh.members.length) * 18), 0, 1) * 100 : 30;
  let bonds = 25;
  for (const r of Object.values(a.rel)) {
    if (r.tag === 'spouse' || r.tag === 'partner') bonds += 22;
    else if (r.tag === 'close') bonds += 10;
    else if (r.tag === 'friend') bonds += 4;
    else if (r.tag === 'family') bonds += 3;
    else if (r.tag === 'enemy') bonds -= 8;
  }
  bonds = clamp(bonds, 0, 100);
  // the colour of one's life so far (older memories count for less), and the feelings of the last few days
  let mv = 0, mw = 0, feel = 0;
  const today = sim.day;
  for (const m of a.memories) {
    const age = Math.max(0, today - m.day);
    const keep = 0.35 + 0.65 * Math.exp(-age / 14);
    mv += m.valence * m.weight * keep; mw += m.weight * keep;
    feel += m.valence * m.weight * Math.exp(-age / 3);
  }
  const memory = 50 + 50 * (mw > 0 ? mv / Math.max(mw, 1.2) : 0);
  const fresh = clamp(feel * 18, -30, 25);
  const spirit = (sim.s.village.spirit ?? 0) * (0.45 + 0.3 * a.traits.extraversion);
  const comfort = hh ? clamp(hh.furniture / Math.max(1, hh.members.length), 0, 1.2) * 60 + 30 : 20;
  const work = a.occupation === 'unemployed' ? 25 : 60;
  const mood = needsAvg * 0.36 + wealth * 0.14 + bonds * 0.18 + memory * 0.18 + comfort * 0.07 + work * 0.07;
  a.mood = clamp(mood + fresh + spirit + (a.traits.neuroticism - 0.5) * -10, 0, 100);
  a.happiness += (a.mood - a.happiness) * 0.025;
}

// ------------------------------------------------------------------ conversations

const TALK_P: Partial<Record<ActionKind, number>> = {
  socialize: 0.6, visit: 0.7, play: 0.55, campaign: 0.8, eat: 0.18, idle: 0.35, leisure: 0.25, shop: 0.3, work: 0.12, study: 0.2, eat_out: 0.5, build: 0.15,
};

export function conversations(sim: Sim) {
  const s = sim.s;
  const m = s.minute;
  const buckets = new Map<string, Agent[]>();
  for (const a of s.agents) {
    if (!a.alive || !a.action || !a.action.arrived || a.action.kind === 'sleep' || a.action.kind === 'forage') continue;
    if (m - a.lastConversation < 40) continue;
    const key = a.inside >= 0 ? `b${a.inside}` : `${Math.round(a.x) >> 1},${Math.round(a.y) >> 1}`;
    let arr = buckets.get(key);
    if (!arr) { arr = []; buckets.set(key, arr); }
    arr.push(a);
  }
  for (const arr of buckets.values()) {
    if (arr.length < 2) continue;
    sim.rng.shuffle(arr);
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (m - a.lastConversation < 40) continue;
      const p = (TALK_P[a.action!.kind] ?? 0.2) * (0.55 + a.traits.extraversion * 0.9);
      if (!sim.rng.chance(p)) continue;
      for (let j = 0; j < arr.length; j++) {
        const b = arr[j];
        if (b === a || m - b.lastConversation < 40) continue;
        if (a.inside < 0 && Math.hypot(a.x - b.x, a.y - b.y) > 2.2) continue;
        converse(sim, a, b);
        break;
      }
    }
  }
}

export function isFamily(a: Agent, b: Agent) {
  if (a.parents.includes(b.id) || b.parents.includes(a.id)) return true;
  if (a.parents.length && a.parents.some((p) => b.parents.includes(p))) return true;
  return a.rel[b.id]?.tag === 'family' || a.rel[b.id]?.tag === 'spouse';
}

export function converse(sim: Sim, a: Agent, b: Agent) {
  const s = sim.s;
  const r = sim.rng;
  const m = s.minute;
  const evBefore = s.events.length;
  const ra = getRel(a, b.id), rb = getRel(b, a.id);
  a.lastConversation = b.lastConversation = m;
  a.needs.social = clamp(a.needs.social + 16, 0, 100);
  b.needs.social = clamp(b.needs.social + 16, 0, 100);
  ra.fam = clamp(ra.fam + 3, 0, 100); rb.fam = clamp(rb.fam + 3, 0, 100);
  const ta = a.traits, tb = b.traits;
  const compat = clamp(1 - (Math.abs(ta.extraversion - tb.extraversion) * 0.8 + Math.abs(ta.openness - tb.openness) * 0.7 + Math.abs(ta.agreeableness - tb.agreeableness) * 0.5) / 1.6, 0, 1);
  const avgA = (ta.agreeableness + tb.agreeableness) / 2;
  const avgN = (ta.neuroticism + tb.neuroticism) / 2;
  const fam = isFamily(a, b);
  const riv = Math.max(ra.rivalry, rb.rivalry);
  const positivity = 0.5 + 0.25 * avgA + 0.22 * compat - 0.005 * riv - 0.15 * avgN + 0.003 * ((a.mood + b.mood) / 2 - 50) + (fam ? 0.22 : 0);
  let mood: 'good' | 'bad' = 'good';
  if (r.chance(positivity)) {
    const g = 1.5 + 4 * compat * r.next();
    ra.affection = clamp(ra.affection + g, -100, 100); rb.affection = clamp(rb.affection + g * r.range(0.7, 1.2), -100, 100);
    ra.trust = clamp(ra.trust + r.range(0.5, 2), -100, 100); rb.trust = clamp(rb.trust + r.range(0.5, 2), -100, 100);
    ra.respect = clamp(ra.respect + 0.4, -100, 100); rb.respect = clamp(rb.respect + 0.4, -100, 100);
    ra.rivalry = clamp(ra.rivalry - 0.6, 0, 100); rb.rivalry = clamp(rb.rivalry - 0.6, 0, 100);
    if (a.partnerId === b.id || a.spouseId === b.id) { ra.affection = clamp(ra.affection + 1.5, -100, 100); rb.affection = clamp(rb.affection + 1.5, -100, 100); }
  } else {
    mood = 'bad';
    const d = 1 + 3 * r.next();
    ra.affection = clamp(ra.affection - d, -100, 100); rb.affection = clamp(rb.affection - d, -100, 100);
    const rg = (1 + 3 * (1 - avgA)) * (fam ? 0.35 : 1);
    ra.rivalry = clamp(ra.rivalry + rg, 0, 100); rb.rivalry = clamp(rb.rivalry + rg, 0, 100);
    ra.trust = clamp(ra.trust - 1, -100, 100); rb.trust = clamp(rb.trust - 1, -100, 100);
    if (Math.max(ra.rivalry, rb.rivalry) > 52 && r.chance(0.25 + 0.35 * (1 - avgA))) argument(sim, a, b);
  }
  // gossip: the more talkative one shares news the other hasn't heard
  const [teller, listener] = ta.extraversion + r.range(-0.2, 0.2) > tb.extraversion ? [a, b] : [b, a];
  const shared = r.chance(0.6) ? shareGossip(sim, teller, listener) : null;
  // (two draws kept so the world unfolds exactly as before the dialogue was rewritten)
  if (mood === 'bad' && !shared) r.next();
  if (mood !== 'bad') r.next();
  retag(sim, a, b.id); retag(sim, b, a.id);
  const fell = maybeRomance(sim, a, b, compat);
  // word it: a few lines back and forth, built from what these two know and feel
  const argued = s.events.length > evBefore && s.events.slice(evBefore).some((e) => (e.type === 'argument' || e.type === 'brawl') && e.actors.includes(a.id) && e.actors.includes(b.id));
  const lines = writeConversation(sim, { teller, listener, mood, news: shared ?? undefined, argued }, m * 7 + teller.id * 131 + listener.id);
  if (fell) lines.push({ by: a.id, text: '❤' }, { by: b.id, text: '❤' });
  speak(sim, teller, listener, lines, m);
}

/** Schedule a conversation's lines on each speaker; the first is said now. */
function speak(sim: Sim, teller: Agent, listener: Agent, lines: Line[], m: number) {
  const both = [teller, listener];
  for (const p of both) { p.script = []; p.talkingTo = p === teller ? listener.id : teller.id; p.bubble = ''; }
  lines.forEach((l, i) => {
    const who = l.by === teller.id ? teller : listener;
    // hearts appear together at the end
    const at = l.text === '❤' ? m + (lines.length - 2) * LINE_MINUTES : m + i * LINE_MINUTES;
    const until = at + LINE_MINUTES + 3;
    if (at <= m) { who.bubble = l.text; who.bubbleUntil = until; } else who.script!.push({ at, until, text: l.text });
  });
  for (const p of both) if (!p.script!.length) delete p.script;
  logTalk(teller, listener.id, m, lines[0]?.text ?? '', lines);
  logTalk(listener, teller.id, m, lines.find((l) => l.by === listener.id)?.text ?? '', lines);
}

function logTalk(a: Agent, withId: number, minute: number, line: string, lines?: Line[]) {
  a.talk.unshift({ minute, withId, line, lines });
  if (a.talk.length > 8) a.talk.length = 8;
}

function argument(sim: Sim, a: Agent, b: Agent) {
  const recent = sim.s.events.slice(-60).some((e) => e.type === 'argument' && e.actors.includes(a.id) && e.actors.includes(b.id) && sim.day - e.day < 3);
  if (recent) return;
  const riv = Math.max(a.rel[b.id]?.rivalry ?? 0, b.rel[a.id]?.rivalry ?? 0);
  const place = a.inside >= 0 ? `at ${sim.building(a.inside)?.name ?? 'home'}` : 'in the street';
  const brawl = !isFamily(a, b) && riv > 85 && a.traits.agreeableness < 0.35 && b.traits.agreeableness < 0.45 && sim.rng.chance(0.3);
  const causes: number[] = [];
  const prior = [...sim.s.events].reverse().find((e) => e.cat === 'conflict' && e.actors.includes(a.id) && e.actors.includes(b.id));
  if (prior) causes.push(prior.id);
  const ev = sim.addEvent({
    cat: 'conflict', type: brawl ? 'brawl' : 'argument', importance: brawl ? 3 : 2,
    text: brawl ? `${fullName(a)} and ${fullName(b)} came to blows ${place}` : isFamily(a, b) ? `${fullName(a)} and ${fullName(b)} had a family row ${place}` : `${fullName(a)} and ${fullName(b)} quarrelled ${place}`,
    detail: `Their rivalry had been building (rivalry ${Math.round(riv)}).`,
    actors: [a.id, b.id], x: Math.round(a.x), y: Math.round(a.y), buildingId: a.inside, causes,
  });
  for (const [p, q] of [[a, b], [b, a]] as const) {
    const rr = getRel(p, q.id);
    rr.rivalry = clamp(rr.rivalry + (brawl ? 14 : 7), 0, 100);
    rr.trust = clamp(rr.trust - 6, -100, 100);
    sim.remember(p, `Quarrelled with ${q.first}`, -0.6, brawl ? 0.9 : 0.6, [q.id], ev.id);
  }
  for (const wid of ev.witnesses) {
    const w = sim.agent(wid);
    if (!w) continue;
    for (const p of [a, b]) { const rr = getRel(w, p.id); rr.respect = clamp(rr.respect - (brawl ? 6 : 2), -100, 100); }
  }
  a.reputation = clamp(a.reputation - (brawl ? 4 : 1.5), 0, 100);
  b.reputation = clamp(b.reputation - (brawl ? 4 : 1.5), 0, 100);
}

function shareGossip(sim: Sim, teller: Agent, listener: Agent): { eventId: number; claim: string } | null {
  const s = sim.s;
  let best = null as null | (typeof teller.beliefs)[number], bs = 0.06;
  const known = new Set(listener.beliefs.map((b) => b.eventId));
  for (const bl of teller.beliefs) {
    if (known.has(bl.eventId)) continue;
    const ev = s.events[bl.eventId];
    if (!ev) continue;
    // people don't spread their own misdeeds
    if (ev.actors[0] === teller.id && (ev.type === 'embezzlement' || ev.type === 'shortchanged')) continue;
    let sal = sim.beliefSalience(bl);
    if (ev.actors.some((id) => listener.rel[id])) sal += 0.15;
    if (sal > bs) { bs = sal; best = bl; }
  }
  if (!best) return null;
  const ev = s.events[best.eventId];
  const tech = s.village.technologies.includes('notice_board');
  const distortP = (0.06 + (1 - teller.traits.honesty) * 0.3 + teller.traits.neuroticism * 0.08) * (tech ? 0.4 : 1);
  let claim = best.claim;
  let distorted = best.distorted;
  if (!distorted && sim.rng.chance(distortP)) { claim = sim.rumorOf(teller, ev); distorted = claim !== ev.text; }
  const trust = listener.rel[teller.id]?.trust ?? 0;
  const conf = clamp(best.confidence * (0.55 + 0.45 * clamp(trust / 60, -0.5, 1)) * (tech ? 1.15 : 1), 0.05, 0.95);
  sim.giveBelief(listener, ev, 'heard', teller.id, conf, claim, distorted, best.hops + 1);
  // opinions shift with what people hear
  const negative = ev.cat === 'conflict' || ev.type === 'embezzlement' || ev.type === 'business_closed' || ev.type === 'shortchanged';
  const positive = ev.type === 'rescue' || ev.type === 'discovery' || ev.type === 'elected' || ev.type === 'festival' || ev.type === 'business_opened';
  const subjects = distorted && ev.type === 'embezzlement' ? [] : ev.actors;
  for (const id of subjects) {
    if (id === listener.id) continue;
    const rr = getRel(listener, id);
    if (negative) { rr.trust = clamp(rr.trust - 3 * conf, -100, 100); rr.respect = clamp(rr.respect - 2 * conf, -100, 100); }
    if (positive) rr.respect = clamp(rr.respect + 2.5 * conf, -100, 100);
  }
  return { eventId: ev.id, claim };
}

export function retag(sim: Sim, a: Agent, otherId: number) {
  const r = a.rel[otherId];
  if (!r) return;
  if (r.tag === 'spouse' || r.tag === 'partner' || r.tag === 'family') return;
  const prev = r.tag;
  let tag: typeof r.tag = '';
  if (r.rivalry >= 70 && r.affection < -20) tag = 'enemy';
  else if (r.rivalry >= 50) tag = 'rival';
  else if (r.affection >= 60 && r.trust >= 35) tag = 'close';
  else if (r.affection >= 25) tag = 'friend';
  else if (prev === 'ex') tag = 'ex';
  if (tag !== prev) {
    r.tag = tag; r.since = sim.day;
    if (tag === 'close' && otherId > a.id) {
      const o = sim.agent(otherId);
      if (o && o.rel[a.id]?.affection >= 50) {
        sim.addEvent({ cat: 'social', type: 'friendship', importance: 1, text: `${fullName(a)} and ${fullName(o)} became close friends`, actors: [a.id, o.id], x: Math.round(a.x), y: Math.round(a.y), noBeliefs: true });
        sim.remember(a, `Became close with ${o.first}`, 0.5, 0.5, [o.id]);
        sim.remember(o, `Became close with ${a.first}`, 0.5, 0.5, [a.id]);
      }
    }
    if (tag === 'enemy' && otherId > a.id) {
      const o = sim.agent(otherId);
      if (o) sim.addEvent({ cat: 'conflict', type: 'feud', importance: 2, text: `A feud has opened between ${fullName(a)} and ${fullName(o)}`, actors: [a.id, o.id], x: Math.round(a.x), y: Math.round(a.y) });
    }
  }
}

function maybeRomance(sim: Sim, a: Agent, b: Agent, compat: number): boolean {
  const day = sim.day;
  if (a.partnerId >= 0 || b.partnerId >= 0 || a.spouseId >= 0 || b.spouseId >= 0) return false;
  const aa = ageOf(a.birthDay, day), ab = ageOf(b.birthDay, day);
  if (aa < 18 || ab < 18 || Math.abs(aa - ab) > 15 || isFamily(a, b)) return false;
  const ra = a.rel[b.id], rb = b.rel[a.id];
  if (!ra || !rb || ra.affection < 40 || rb.affection < 35 || ra.fam < 25) return false;
  if (!sim.rng.chance(0.08 + compat * 0.1 + (a.ambition === 'romance' || b.ambition === 'romance' ? 0.08 : 0))) return false;
  a.partnerId = b.id; b.partnerId = a.id;
  ra.tag = 'partner'; rb.tag = 'partner'; ra.since = rb.since = day;
  const ev = sim.addEvent({ cat: 'family', type: 'romance', importance: 2, text: `${fullName(a)} and ${fullName(b)} began courting`, actors: [a.id, b.id], x: Math.round(a.x), y: Math.round(a.y) });
  sim.remember(a, `Fell for ${b.first}`, 0.8, 0.8, [b.id], ev.id);
  sim.remember(b, `Fell for ${a.first}`, 0.8, 0.8, [a.id], ev.id);
  return true;
}

export function resetDailyCounters(sim: Sim) {
  for (const a of sim.s.agents) if (a.alive) a.workedToday = 0;
}

export { MIN_PER_DAY };
