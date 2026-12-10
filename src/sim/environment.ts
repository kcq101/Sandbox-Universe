// World system: weather, seasons, ecology (trees, fish, soil), disasters and discoveries.
import type { Sim } from './sim';
import type { Building, Weather } from './types';
import { TECHNOLOGIES, seasonOf, dayOfSeason, SEASON_NAMES, yearOf } from './constants';
import { clamp } from './rng';
import { fullName } from './people';
import { inB } from './world';
import { closeBusiness } from './society';
import { removeBuilding } from './placement';

const WEATHER_TABLE: Record<number, [Weather, number][]> = {
  0: [['clear', 0.4], ['cloudy', 0.28], ['rain', 0.25], ['storm', 0.04], ['fog', 0.03]],
  1: [['clear', 0.56], ['cloudy', 0.2], ['rain', 0.14], ['storm', 0.1]],
  2: [['clear', 0.3], ['cloudy', 0.3], ['rain', 0.25], ['storm', 0.07], ['fog', 0.08]],
  3: [['clear', 0.25], ['cloudy', 0.25], ['snow', 0.4], ['fog', 0.1]],
};

export function hourlyEnvironment(sim: Sim) {
  const w = sim.s.world;
  w.wind = clamp(w.wind + sim.rng.normal(0, 0.08) + (w.weather === 'storm' ? 0.05 : -0.01), 0.05, 1);
  for (const b of sim.s.buildings) if (b.burning > 0 && !b.removed) burn(sim, b);
}

export function dailyEnvironment(sim: Sim) {
  const s = sim.s;
  const w = s.world;
  const r = sim.rng;
  const day = sim.day;
  const season = seasonOf(day);
  // --- tomorrow's weather
  const prev = w.weather;
  let next: Weather = prev;
  if (!r.chance(0.38) || (season === 3) !== (prev === 'snow' || prev === 'fog' || prev === 'clear' || prev === 'cloudy')) {
    const table = WEATHER_TABLE[season].map(([k, p]) => [k, k === 'rain' && w.drySpell > 4 ? p * 0.5 : p] as [Weather, number]);
    next = r.weighted(table.map((x) => x[0]), table.map((x) => x[1]));
  }
  if (season !== 3 && next === 'snow') next = 'rain';
  w.weatherDays = next === prev ? w.weatherDays + 1 : 1;
  w.weather = next;
  const harsh = s.events.some((e) => e.type === 'harsh_winter' && day - e.day < 7);
  w.temperature = [12, 22, 11, -2][season] + r.normal(0, 3) - (harsh ? 6 : 0) + (next === 'clear' ? 2 : 0);
  const dry = next === 'clear' || next === 'cloudy';
  const well = s.buildings.find((b) => b.kind === 'well');
  if (dry && season === 1) w.drySpell++;
  else if (!dry) {
    if (w.drySpell >= 6) sim.addEvent({ cat: 'environment', type: 'drought_end', importance: 2, text: 'Rain finally broke the drought', x: well?.door.x, y: well?.door.y, noBeliefs: true });
    w.drySpell = 0;
  }
  if (w.drySpell === 6) sim.addEvent({ cat: 'environment', type: 'drought', importance: 3, text: `A drought has settled over the valley; crops are wilting`, x: well?.door.x, y: well?.door.y });
  if (next === 'storm') storm(sim);
  if ((next === 'rain' || next === 'storm') && w.weatherDays >= 3 && season !== 3 && r.chance(0.3)) flood(sim, -1);
  if (dayOfSeason(day + 1) === 1 && seasonOf(day + 1) === 3 && r.chance(0.3)) {
    sim.addEvent({ cat: 'environment', type: 'harsh_winter', importance: 3, text: `A bitter winter descends on ${s.village.name}: the lake is freezing over`, x: well?.door.x, y: well?.door.y });
  }
  if (dayOfSeason(day + 1) === 1) {
    sim.addEvent({ cat: 'environment', type: 'season', importance: 1, text: `${SEASON_NAMES[seasonOf(day + 1)]} arrived in Year ${yearOf(day + 1)}`, noBeliefs: true, life: false });
  }
  // --- ecology
  w.fishStock = clamp(w.fishStock + 0.09 * w.fishStock * (1 - w.fishStock / 1200) + 3, 0, 1200);
  const rot = s.village.technologies.includes('crop_rotation');
  for (let i = 0; i < 260; i++) {
    const x = r.int(0, w.w - 1), y = r.int(0, w.h - 1);
    const t = w.tiles[y * w.w + x];
    if (t.tree > 0 && t.res < 100) t.res = Math.min(100, t.res + 6);
    if (t.b >= 0 || t.tree > 0) continue;
    if ((t.t === 'grass' || t.t === 'meadow') && season !== 3) {
      let n = 0, sp = 1;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!inB(w, x + dx, y + dy)) continue;
        const o = w.tiles[(y + dy) * w.w + x + dx];
        if (o.tree > 0) { n++; sp = o.tree; }
      }
      if ((n >= 2 && r.chance(0.04)) || (t.deco === 7 && r.chance(0.05))) {
        t.tree = sp; t.res = 12; t.t = 'forest'; t.deco = 0; w.rev++;
      }
    }
  }
  for (const t of w.tiles) {
    if (t.t !== 'farmland') continue;
    t.fert = clamp(t.fert + (t.owner >= 0 && season !== 3 && !rot ? -0.002 : 0.006), 0.15, 1);
  }
  // --- upkeep: buildings slowly repaired by whoever uses them
  for (const b of s.buildings) {
    if (b.removed || !b.built || b.condition >= 1 || b.burning > 0) continue;
    const hh = sim.household(b.householdId);
    const biz = sim.business(b.businessId);
    const payer = biz?.open && biz.cash > 4 ? 'biz' : hh && hh.purse > 4 ? 'hh' : b.kind === 'hall' || b.kind === 'well' || b.kind === 'market' ? 'village' : '';
    if (!payer) continue;
    b.condition = Math.min(1, b.condition + 0.06);
    if (payer === 'biz') biz!.cash -= 2; else if (payer === 'hh') hh!.purse -= 2; else s.village.treasury -= 2;
  }
  // --- fire risk
  for (const b of s.buildings) {
    if (b.removed || !b.built || b.burning > 0) continue;
    const base = b.kind === 'bakery' || b.kind === 'smithy' ? 0.0012 : b.kind === 'tavern' ? 0.0007 : 0.00018;
    const p = base * (w.drySpell > 4 ? 3 : 1) * (season === 1 ? 1.4 : 1) * (next === 'rain' || next === 'snow' ? 0.3 : 1);
    if (r.chance(p)) startFire(sim, b, -1);
  }
  discoveries(sim);
}

function storm(sim: Sim) {
  const s = sim.s;
  const r = sim.rng;
  const hit: Building[] = [];
  for (const b of s.buildings) {
    if (b.removed || !b.built || b.kind === 'well') continue;
    if (r.chance(0.05)) { b.condition = clamp(b.condition - r.range(0.12, 0.35), 0.05, 1); hit.push(b); }
  }
  // a few trees come down
  const w = s.world;
  let felled = 0;
  for (let i = 0; i < 40; i++) {
    const x = r.int(0, w.w - 1), y = r.int(0, w.h - 1);
    const t = w.tiles[y * w.w + x];
    if (t.tree > 0 && r.chance(0.3)) { t.tree = 0; t.t = 'grass'; t.deco = 7; felled++; }
  }
  if (felled) w.rev++;
  const well = s.buildings.find((b) => b.kind === 'well');
  sim.addEvent({
    cat: 'environment', type: 'storm', importance: hit.length ? 2 : 1,
    text: hit.length ? `A storm battered ${s.village.name}, damaging ${hit.map((b) => b.name).slice(0, 3).join(', ')}` : `A storm rolled through ${s.village.name}${felled ? `, felling ${felled} trees` : ''}`,
    x: well?.door.x, y: well?.door.y, noBeliefs: !hit.length,
  });
}

export function flood(sim: Sim, causeId: number) {
  const s = sim.s;
  const w = s.world;
  let ruined = 0;
  const hitFarms = new Set<number>();
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
    const t = w.tiles[y * w.w + x];
    if (t.t !== 'farmland') continue;
    let near = false;
    for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3 && !near; dx++) {
      if (!inB(w, x + dx, y + dy)) continue;
      const o = w.tiles[(y + dy) * w.w + x + dx].t;
      if (o === 'water' || o === 'deep') near = true;
    }
    if (near) { t.fert = clamp(t.fert - 0.35, 0.1, 1); ruined++; if (t.owner >= 0) hitFarms.add(t.owner); }
  }
  for (const id of hitFarms) { const b = sim.business(id); if (b) { b.inventory.grain = (b.inventory.grain ?? 0) * 0.5; b.inventory.produce = (b.inventory.produce ?? 0) * 0.3; } }
  const well = s.buildings.find((b) => b.kind === 'well');
  return sim.addEvent({
    cat: 'environment', type: 'flood', importance: ruined ? 3 : 2,
    text: ruined ? `The river burst its banks, swamping ${ruined} fields${hitFarms.size ? ` on ${[...hitFarms].map((id) => sim.business(id)?.name).join(' and ')}` : ''}` : 'The river rose high but spared the fields',
    x: well?.door.x, y: well?.door.y, causes: causeId >= 0 ? [causeId] : [],
  });
}

export function startFire(sim: Sim, b: Building, causeId: number) {
  b.burning = 180 + sim.rng.int(0, 120);
  const ev = sim.addEvent({ cat: 'emergency', type: 'fire', importance: 3, text: `Fire broke out at ${b.name}!`, buildingId: b.id, causes: causeId >= 0 ? [causeId] : [] });
  // neighbours rush to help
  for (const a of sim.s.agents) {
    if (!a.alive || (a.action?.kind === 'sleep' && a.action.arrived)) continue;
    const ageY = (sim.day - a.birthDay) / 28;
    if (ageY < 14 || ageY > 75) continue;
    if (Math.hypot(a.x - b.door.x, a.y - b.door.y) > 14) continue;
    const courage = a.traits.agreeableness * 0.6 + a.traits.extraversion * 0.3 + (1 - a.traits.neuroticism) * 0.3;
    if (!sim.rng.chance(courage)) continue;
    a.helpedFire = b.id;
    const p = sim.pf.find(sim.s.world, Math.round(a.x), Math.round(a.y), b.door.x, b.door.y);
    if (p) {
      a.inside = -1; a.path = p; a.pathIdx = 0;
      a.action = { kind: 'idle', targetBuilding: -1, tx: b.door.x, ty: b.door.y, until: 0, duration: 0, arrived: false, data: -1 };
      a.bubble = '🔥!'; a.bubbleUntil = sim.s.minute + 30;
    }
  }
  return ev;
}

function burn(sim: Sim, b: Building) {
  const s = sim.s;
  const helpers = s.agents.filter((a) => a.alive && a.helpedFire === b.id && Math.hypot(a.x - b.door.x, a.y - b.door.y) < 3);
  b.burning -= 50 + helpers.length * 30 + (s.world.weather === 'rain' || s.world.weather === 'storm' ? 80 : 0);
  b.condition = clamp(b.condition - (0.11 - helpers.length * 0.015), 0, 1);
  const fireEv = [...s.events].reverse().find((e) => e.type === 'fire' && e.buildingId === b.id);
  if (b.condition <= 0.12) {
    b.burning = 0;
    for (const a of s.agents) if (a.helpedFire === b.id) a.helpedFire = -1;
    const biz = sim.business(b.businessId);
    const hh = sim.household(b.householdId);
    const ev = sim.addEvent({ cat: 'emergency', type: 'destroyed', importance: 4, text: `${b.name} burned to the ground`, detail: hh ? `The ${hh.name} household lost their home.` : biz ? `${biz.name} is gone.` : '', buildingId: b.id, causes: fireEv ? [fireEv.id] : [], actors: hh ? hh.members.slice() : biz ? [biz.ownerId] : [] });
    if (biz?.open) closeBusiness(sim, biz, 'The building was destroyed by fire', ev.id);
    if (hh) { hh.homeId = -1; for (const id of hh.members) sim.remember(sim.agent(id), 'Lost our home to fire', -0.9, 1, [], ev.id); }
    for (const a of s.agents) if (a.inside === b.id) a.inside = -1;
    removeBuilding(s, b);
    return;
  }
  if (b.burning <= 0) {
    b.burning = 0;
    const hero = helpers.sort((x, y) => y.traits.agreeableness - x.traits.agreeableness)[0];
    for (const a of s.agents) if (a.helpedFire === b.id) { a.helpedFire = -1; sim.remember(a, `Helped put out the fire at ${b.name}`, 0.5, 0.6, [], fireEv?.id ?? -1); a.reputation = clamp(a.reputation + 3, 0, 100); }
    sim.addEvent({ cat: 'emergency', type: 'rescue', importance: 2, text: hero ? `${fullName(hero)} led ${helpers.length} neighbours in saving ${b.name} from the flames` : `The fire at ${b.name} burned itself out`, actors: hero ? helpers.map((h) => h.id) : [], buildingId: b.id, causes: fireEv ? [fireEv.id] : [] });
  }
}

function discoveries(sim: Sim) {
  const s = sim.s;
  const r = sim.rng;
  const has = (t: string) => s.village.technologies.includes(t);
  const tryTech = (tech: string, who: (typeof s.agents)[number] | undefined, p: number) => {
    if (!who || has(tech) || !r.chance(p)) return;
    s.village.technologies.push(tech);
    const ev = sim.addEvent({ cat: 'discovery', type: 'discovery', importance: 4, text: `${fullName(who)} developed ${TECHNOLOGIES[tech].label}: ${TECHNOLOGIES[tech].desc.toLowerCase()}`, actors: [who.id], x: Math.round(who.x), y: Math.round(who.y), data: { tech } });
    sim.remember(who, `Invented ${TECHNOLOGIES[tech].label}`, 0.9, 1, [], ev.id);
    who.reputation = clamp(who.reputation + 10, 0, 100);
  };
  const worker = (occ: string, skill: keyof (typeof s.agents)[number]['skills'], min: number, extra = (a: (typeof s.agents)[number]) => true) =>
    s.agents.find((a) => a.alive && a.occupation === occ && a.skills[skill] >= min && a.workedToday > 0 && extra(a));
  tryTech('crop_rotation', worker('farmer', 'farming', 68, (a) => a.traits.openness > 0.5), 0.004);
  tryTech('iron_plough', worker('smith', 'smithing', 62), 0.003);
  tryTech('bellows', worker('smith', 'smithing', 72), 0.003);
  tryTech('fishing_nets', worker('fisher', 'fishing', 60), 0.004);
  tryTech('water_mill', worker('baker', 'cooking', 66, (a) => a.traits.openness > 0.55), 0.003);
  tryTech('bookkeeping', worker('merchant', 'trade', 55), 0.003);
  tryTech('notice_board', s.agents.find((a) => a.alive && a.skills.leadership > 55 && a.traits.openness > 0.6), 0.002);
  tryTech('herbal_medicine', s.agents.find((a) => a.alive && a.traits.openness > 0.8 && a.traits.agreeableness > 0.6 && a.action?.kind === 'forage'), 0.05);
  // miners find new seams
  const miner = worker('miner', 'masonry', 50);
  if (miner && r.chance(0.006)) {
    const mine = s.buildings.find((b) => b.kind === 'mine' && !b.removed);
    if (mine) {
      const w = s.world;
      let added = 0;
      for (let i = 0; i < 40 && added < 5; i++) {
        const x = mine.x + r.int(-6, 6), y = mine.y + r.int(-6, 6);
        if (!inB(w, x, y)) continue;
        const t = w.tiles[y * w.w + x];
        if (t.b >= 0 || t.t === 'water' || t.t === 'deep' || t.t === 'road') continue;
        t.t = 'ore'; t.res = 100; t.tree = 0; added++;
      }
      if (added) {
        w.rev++;
        sim.addEvent({ cat: 'discovery', type: 'ore_seam', importance: 3, text: `${fullName(miner)} struck a fresh seam of iron near the mine`, actors: [miner.id], buildingId: mine.id });
        miner.reputation = clamp(miner.reputation + 5, 0, 100);
      }
    }
  }
}
