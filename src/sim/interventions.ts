// The player's god-game powers. Every intervention is recorded (for replay & experiments) and becomes a world event.
import type { Sim } from './sim';
import type { BuildingKind, SimEvent, TileType, Weather } from './types';
import { BUILDING_LABEL, TECHNOLOGIES, GOOD_LABEL } from './constants';
import { clamp } from './rng';
import { fullName, getRel } from './people';
import { caravan } from './economy';
import { flood, startFire } from './environment';
import { closeBusiness, newcomers, vacantHomes } from './society';
import { findLot, lotFree, placeBuilding, removeBuilding } from './placement';
import { inB } from './world';
import { retag } from './agents';
import { SETTLEMENT_NAMES } from './names';

export const INTERVENTIONS: { kind: string; label: string; icon: string; desc: string; group: 'nature' | 'economy' | 'society' }[] = [
  { kind: 'rain', label: 'Summon rain', icon: '🌧️', desc: 'Break any dry spell', group: 'nature' },
  { kind: 'storm', label: 'Call a storm', icon: '⛈️', desc: 'Damages buildings and fells trees', group: 'nature' },
  { kind: 'drought', label: 'Bring drought', icon: '☀️', desc: 'Halves farm output until it rains', group: 'nature' },
  { kind: 'flood', label: 'Flood the river', icon: '🌊', desc: 'Swamps riverside fields', group: 'nature' },
  { kind: 'blight', label: 'Crop blight', icon: '🥀', desc: 'Fields and stored crops spoil', group: 'nature' },
  { kind: 'bumper_harvest', label: 'Bumper harvest', icon: '🌻', desc: 'Farms overflow with grain', group: 'nature' },
  { kind: 'fish_bloom', label: 'Fish bloom', icon: '🐟', desc: 'The lake teems with fish', group: 'nature' },
  { kind: 'caravan', label: 'Send a caravan', icon: '🐪', desc: 'Traders arrive to buy and sell now', group: 'economy' },
  { kind: 'gift_treasury', label: 'Fill the treasury', icon: '💰', desc: '+300 coins for the village', group: 'economy' },
  { kind: 'drain_treasury', label: 'Empty the treasury', icon: '🕳️', desc: 'The village coffers vanish', group: 'economy' },
  { kind: 'remove_food', label: 'Spoil the stores', icon: '🐀', desc: 'Rats eat half the market food', group: 'economy' },
  { kind: 'newcomers', label: 'Send newcomers', icon: '🧳', desc: 'A family arrives seeking a home', group: 'society' },
  { kind: 'festival', label: 'Throw a festival', icon: '🎉', desc: 'Everyone celebrates tonight', group: 'society' },
  { kind: 'scandal', label: 'Spark a rumor', icon: '🗣️', desc: 'Whispers that the elder steals', group: 'society' },
];

export function applyIntervention(sim: Sim, kind: string, p: Record<string, number | string>): SimEvent | null {
  const s = sim.s;
  const w = s.world;
  const well = s.buildings.find((b) => b.kind === 'well');
  const at = { x: well?.door.x, y: well?.door.y };
  const mark = { player: 1 };
  switch (kind) {
    case 'rain': case 'storm': case 'clear': case 'snow': {
      w.weather = (kind === 'clear' ? 'clear' : kind) as Weather;
      w.weatherDays = 1;
      if (kind === 'rain' || kind === 'storm') w.drySpell = 0;
      return sim.addEvent({ cat: 'intervention', type: `weather_${kind}`, importance: 2, text: kind === 'storm' ? 'Out of a clear sky, a violent storm swept in' : kind === 'rain' ? 'Sudden rain swept across the valley' : `The weather turned abruptly to ${kind}`, ...at, data: mark, noBeliefs: true });
    }
    case 'drought': {
      w.drySpell = 6; w.weather = 'clear';
      return sim.addEvent({ cat: 'intervention', type: 'drought', importance: 3, text: 'A scorching drought fell over the valley without warning', ...at, data: mark });
    }
    case 'flood': return flood(sim, -1);
    case 'blight': {
      for (const t of w.tiles) if (t.t === 'farmland') t.fert = clamp(t.fert - 0.4, 0.1, 1);
      for (const b of s.businesses) if (b.kind === 'farm') { b.inventory.grain = (b.inventory.grain ?? 0) * 0.4; b.inventory.produce = 0; }
      s.market.stock.produce *= 0.4; s.market.stock.grain *= 0.6;
      return sim.addEvent({ cat: 'intervention', type: 'blight', importance: 3, text: 'A creeping blight withered the crops in every field', ...at, data: mark });
    }
    case 'bumper_harvest': {
      for (const t of w.tiles) if (t.t === 'farmland') t.fert = clamp(t.fert + 0.25, 0.1, 1);
      for (const b of s.businesses) if (b.kind === 'farm' && b.open) { b.inventory.grain = (b.inventory.grain ?? 0) + 40; b.inventory.produce = (b.inventory.produce ?? 0) + 25; }
      return sim.addEvent({ cat: 'intervention', type: 'bumper_harvest', importance: 3, text: 'The fields burst with an extraordinary harvest', ...at, data: mark });
    }
    case 'fish_bloom': {
      w.fishStock = Math.min(1200, w.fishStock + 600);
      return sim.addEvent({ cat: 'intervention', type: 'fish_bloom', importance: 2, text: 'The lake is suddenly teeming with fish', ...at, data: mark, noBeliefs: true });
    }
    case 'caravan': {
      const ev = sim.addEvent({ cat: 'intervention', type: 'summoned_caravan', importance: 1, text: 'An unexpected caravan crested the hill', ...at, data: mark, noBeliefs: true });
      caravan(sim, ev.id);
      return ev;
    }
    case 'gift_treasury': {
      const amt = Number(p.amount ?? 300);
      s.village.treasury += amt;
      return sim.addEvent({ cat: 'intervention', type: 'windfall', importance: 2, text: `A mysterious chest of ${amt} coins appeared in the town hall`, buildingId: s.buildings.find((b) => b.kind === 'hall')?.id ?? -1, data: mark });
    }
    case 'drain_treasury': {
      const lost = Math.round(s.village.treasury);
      s.village.treasury = 0;
      return sim.addEvent({ cat: 'intervention', type: 'treasury_lost', importance: 3, text: `The village treasury of ${lost} coins vanished overnight`, buildingId: s.buildings.find((b) => b.kind === 'hall')?.id ?? -1, data: mark });
    }
    case 'remove_food': {
      for (const g of ['grain', 'produce', 'fish'] as const) s.market.stock[g] *= 0.5;
      return sim.addEvent({ cat: 'intervention', type: 'rats', importance: 2, text: 'Rats got into the market stores and ate half the food', ...at, data: mark });
    }
    case 'newcomers': {
      let home = vacantHomes(sim)[0];
      if (!home) {
        const st = s.settlements[Number(p.settlement ?? 0)] ?? s.settlements[0];
        const lot = findLot(w, 'cottage', st.cx + sim.rng.int(-5, 5), st.cy + sim.rng.int(-5, 5), { radius: 20 });
        if (!lot) return null;
        home = placeBuilding(s, sim.rng, 'cottage', lot, { name: 'Wayfarer Cottage' });
      }
      const ev = sim.addEvent({ cat: 'intervention', type: 'summoned_newcomers', importance: 1, text: 'Travellers were drawn to the valley', buildingId: home.id, data: mark, noBeliefs: true });
      newcomers(sim, home.id, ev.id, p.size ? Number(p.size) : undefined);
      return ev;
    }
    case 'festival': {
      s.village.festivalDay = sim.day;
      return sim.addEvent({ cat: 'intervention', type: 'festival', importance: 2, text: 'Music filled the plaza as an impromptu festival began', ...at, data: mark });
    }
    case 'scandal': {
      const elder = sim.agent(s.village.elderId);
      if (!elder) return null;
      const ev = sim.addEvent({ cat: 'intervention', type: 'whisper', importance: 1, text: `A whisper began to spread that ${fullName(elder)} steals from the treasury`, actors: [], data: mark, noBeliefs: true });
      // the rumor is false unless an embezzlement event exists; seed it in a few gossipy minds
      const fake = sim.addEvent({ cat: 'politics', type: 'embezzlement', importance: 3, text: `${fullName(elder)} took coins from the treasury`, actors: [elder.id], secret: true, witnesses: [], causes: [ev.id], data: { fabricated: 1 }, noBeliefs: true, life: false });
      const gossips = s.agents.filter((a) => a.alive && a.id !== elder.id).sort((a, b) => b.traits.extraversion - a.traits.extraversion).slice(0, 3);
      for (const g of gossips) sim.giveBelief(g, fake, 'heard', -1, 0.6, fake.text, true, 1);
      return ev;
    }
    case 'tech': {
      const tech = String(p.tech);
      if (!TECHNOLOGIES[tech] || s.village.technologies.includes(tech)) return null;
      s.village.technologies.push(tech);
      return sim.addEvent({ cat: 'intervention', type: 'tech', importance: 3, text: `Knowledge of ${TECHNOLOGIES[tech].label} reached ${s.village.name}: ${TECHNOLOGIES[tech].desc.toLowerCase()}`, ...at, data: { ...mark, tech } });
    }
    case 'fire': {
      const b = sim.building(Number(p.buildingId));
      if (!b || b.removed || b.burning > 0) return null;
      const ev = sim.addEvent({ cat: 'intervention', type: 'lightning', importance: 1, text: `Lightning struck ${b.name}`, buildingId: b.id, data: mark, noBeliefs: true });
      startFire(sim, b, ev.id);
      return ev;
    }
    case 'discord': case 'alliance': {
      const a = sim.agent(Number(p.a)), b = sim.agent(Number(p.b));
      if (!a || !b || !a.alive || !b.alive || a === b) return null;
      for (const [x, y] of [[a, b], [b, a]] as const) {
        const r = getRel(x, y.id);
        if (kind === 'discord') { r.rivalry = clamp(r.rivalry + 45, 0, 100); r.trust = clamp(r.trust - 30, -100, 100); r.affection = clamp(r.affection - 25, -100, 100); }
        else { r.affection = clamp(r.affection + 35, -100, 100); r.trust = clamp(r.trust + 30, -100, 100); r.rivalry = clamp(r.rivalry - 30, 0, 100); }
        retag(sim, x, y.id);
      }
      return sim.addEvent({ cat: kind === 'discord' ? 'conflict' : 'social', type: kind, importance: 2, text: kind === 'discord' ? `Bad blood sprang up between ${fullName(a)} and ${fullName(b)}` : `${fullName(a)} and ${fullName(b)} found an unexpected kinship`, actors: [a.id, b.id], x: Math.round(a.x), y: Math.round(a.y), data: mark });
    }
    case 'gift_person': {
      const a = sim.agent(Number(p.a));
      const hh = a ? sim.household(a.householdId) : undefined;
      if (!a || !hh) return null;
      const amt = Number(p.amount ?? 100);
      hh.purse += amt;
      sim.remember(a, `Found ${amt} coins`, 0.7, 0.6);
      return sim.addEvent({ cat: 'intervention', type: 'windfall_person', importance: 2, text: `${fullName(a)} stumbled upon a purse of ${amt} coins`, actors: [a.id], x: Math.round(a.x), y: Math.round(a.y), data: mark });
    }
    case 'place_building': {
      const bk = String(p.kind) as BuildingKind;
      const x = Number(p.x), y = Number(p.y);
      const lot = findLot(w, bk, x, y, { radius: 3, needRoad: false, allowPlaza: bk === 'well' || bk === 'market', margin: bk === 'market' || bk === 'well' ? 0 : 1 });
      if (!lot) return null;
      const b = placeBuilding(s, sim.rng, bk, lot, { name: bk === 'shop' ? 'Empty Shopfront' : bk === 'house' ? 'New House' : bk === 'cottage' ? 'New Cottage' : `New ${BUILDING_LABEL[bk]}`, built: true });
      b.vacantSince = sim.day;
      sim.rebuildCaches();
      return sim.addEvent({ cat: 'intervention', type: 'placed', importance: 2, text: `A ${BUILDING_LABEL[bk].toLowerCase()} rose overnight${b.settlementId ? ` in ${s.settlements[b.settlementId]?.name}` : ''}`, buildingId: b.id, data: { ...mark, kind: bk }, noBeliefs: true });
    }
    case 'demolish': {
      const b = sim.building(Number(p.buildingId));
      if (!b || b.removed || b.kind === 'well') return null;
      const biz = sim.business(b.businessId);
      const hh = sim.household(b.householdId);
      const ev = sim.addEvent({ cat: 'intervention', type: 'demolished', importance: 3, text: `${b.name} crumbled to dust`, buildingId: b.id, actors: hh ? hh.members.slice() : [], data: mark });
      if (biz?.open) closeBusiness(sim, biz, 'Its building vanished', ev.id);
      if (hh) { hh.homeId = -1; for (const id of hh.members) sim.remember(sim.agent(id), 'Lost our home', -0.9, 1, [], ev.id); }
      for (const a of s.agents) if (a.inside === b.id) a.inside = -1;
      removeBuilding(s, b);
      return ev;
    }
    case 'paint': {
      const t0 = String(p.tile) as TileType | 'tree';
      const cx = Number(p.x), cy = Number(p.y), r = Number(p.r ?? 1);
      let changed = 0;
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
        if (!inB(w, x, y) || Math.hypot(x - cx, y - cy) > r + 0.3) continue;
        const t = w.tiles[y * w.w + x];
        if (t.b >= 0) continue;
        if (t0 === 'tree' || t0 === 'forest') { if (t.t === 'water' || t.t === 'deep' || t.t === 'road') continue; t.t = 'forest'; t.tree = sim.rng.pick([1, 1, 2, 3]); t.res = 100; t.deco = 0; }
        else {
          if (t0 === 'water' && s.agents.some((a) => a.alive && Math.round(a.x) === x && Math.round(a.y) === y)) continue;
          t.t = t0; t.tree = 0; t.deco = 0; t.owner = t0 === 'farmland' ? t.owner : -1;
          if (t0 === 'rock' || t0 === 'ore') t.res = 100;
          if (t0 === 'farmland') { t.fert = 0.7; t.deco = 6; }
        }
        changed++;
      }
      if (!changed) return null;
      w.rev++;
      sim.rebuildCaches();
      return null;
    }
    case 'found_settlement': {
      const x = Number(p.x), y = Number(p.y);
      const name = String(p.name || SETTLEMENT_NAMES.find((n) => !s.settlements.some((st) => st.name === n)) || 'New Hamlet');
      const st = { id: s.nextId.settlement++, name, cx: x, cy: y, foundedDay: sim.day, founder: 'player' };
      s.settlements.push(st);
      // a crossroads, a well and two cottages
      for (let i = -3; i <= 3; i++) for (const [tx, ty] of [[x + i, y], [x, y + i]]) {
        if (!inB(w, tx, ty)) continue;
        const t = w.tiles[ty * w.w + tx];
        if (t.b >= 0) continue;
        t.t = t.t === 'water' || t.t === 'deep' ? 'bridge' : 'path'; t.tree = 0; t.deco = 0;
      }
      w.rev++;
      if (lotFree(w, x, y, 1, 1, { margin: 0 })) placeBuilding(s, sim.rng, 'well', { x, y, w: 1, h: 1, door: { x: x + 1, y } }, { name: `${name} Well` });
      for (let k = 0; k < 2; k++) {
        const lot = findLot(w, 'cottage', x + (k ? 3 : -3), y + (k ? 2 : -2), { radius: 6 });
        if (lot) placeBuilding(s, sim.rng, 'cottage', lot, { name: `${name} Cottage` }).vacantSince = sim.day;
      }
      sim.rebuildCaches();
      return sim.addEvent({ cat: 'intervention', type: 'settlement', importance: 3, text: `A new hamlet, ${name}, was founded at the edge of the valley`, x, y, data: mark, noBeliefs: true });
    }
    case 'set_tax': {
      s.village.taxRate = clamp(Number(p.rate), 0, 0.4);
      return sim.addEvent({ cat: 'intervention', type: 'tax_decree', importance: 2, text: `A decree set the market tax at ${Math.round(s.village.taxRate * 100)}%`, ...at, data: mark });
    }
    case 'stock': {
      const g = String(p.good) as keyof typeof s.market.stock;
      const amt = Number(p.amount);
      s.market.stock[g] = Math.max(0, s.market.stock[g] + amt);
      return sim.addEvent({ cat: 'intervention', type: amt > 0 ? 'gift_goods' : 'remove_goods', importance: 2, text: amt > 0 ? `${Math.round(amt)} ${GOOD_LABEL[g].toLowerCase()} appeared in the market stores` : `${Math.round(-amt)} ${GOOD_LABEL[g].toLowerCase()} vanished from the market`, ...at, data: mark });
    }
  }
  return null;
}
