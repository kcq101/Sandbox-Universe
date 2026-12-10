// The Spirit of the Valley: the player's role.
//
// Villagers hold some faith in an unseen spirit (0–100). Their faith feeds the spirit's favor, the
// power the player spends on miracles. Villagers in real trouble (a drought, hunger, a failing shop,
// grief, an election, a grudge) pray. Answering costs favor and has real effects, often good for one
// villager and bad for another. A miracle is an ordinary recorded event: it spreads as a rumour, and
// everyone who hears of it believes a little more. Unanswered prayers erode faith; faith also fades
// on its own. When nobody believes any more, the spirit is forgotten.
//
// Everything here is deterministic and lives in the simulation state; answering and ignoring are
// recorded interventions, so the Lab can replay a game exactly.
import type { Agent, Business, Household, Prayer, PrayerKind, SimEvent, SimState, SpiritState } from './types';
import type { Sim } from './sim';
import { clamp, hash01 } from './rng';
import { ageOf, BUSINESS_DEFS, dateLabel, MIN_PER_DAY } from './constants';
import { fullName, getRel } from './people';
import { isFamily, pantryFood, retag } from './agents';
import { findLot, placeBuilding } from './placement';
import { joinJob, vacantHomes } from './society';

export const BELIEVER = 50;
export const DOUBTER = 20;
const PRAYER_HOURS = 36;
const MAX_OPEN = 5;

export const PRAYER_ICON: Record<PrayerKind, string> = { rain: '🌧️', food: '🍞', customers: '🛒', work: '🔨', love: '💗', comfort: '🕯️', victory: '🗳️', vengeance: '🗡️', home: '🏠' };

/** What each power costs in favor (when the spirit's rules are on). */
export function powerCost(kind: string): number {
  const c: Record<string, number> = {
    rain: 12, storm: 25, drought: 25, flood: 30, blight: 30, bumper_harvest: 35, fish_bloom: 20,
    caravan: 15, gift_treasury: 40, drain_treasury: 30, remove_food: 20, newcomers: 30, festival: 15, scandal: 15,
    fire: 20, tech: 45, discord: 12, alliance: 12, gift_person: 15, set_tax: 10,
    place_building: 20, demolish: 15, paint: 1, found_settlement: 40,
  };
  return c[kind] ?? 0;
}

// ------------------------------------------------------------------ setup

const initialFaith = (s: SimState, a: Agent) =>
  Math.round(clamp(9 + a.traits.openness * 30 + a.traits.neuroticism * 12 + (ageOf(a.birthDay, Math.floor(s.minute / MIN_PER_DAY)) > 50 ? 8 : 0) + hash01(s.seed * 7 + 3, a.id) * 22, 0, 90));

/** Give a world its spirit (new worlds, and older saves made before the spirit existed). */
export function ensureSpirit(s: SimState): SpiritState {
  if (!s.spirit) {
    s.spirit = { rules: true, favor: 40, prayers: [], nextId: 1, answered: 0, unanswered: 0, asleep: false, forgotten: false, emptyDays: 0, lastPrayer: {}, favored: null, shrineId: -1, history: [] };
  }
  for (const a of s.agents) if (a.alive && a.faith === undefined) {
    // children take after their parents
    const ps = a.parents.map((id) => s.agents[id]).filter((p) => p && p.faith !== undefined);
    a.faith = ps.length ? Math.round(ps.reduce((t, p) => t + p.faith!, 0) / ps.length * 0.8 + initialFaith(s, a) * 0.2) : initialFaith(s, a);
  }
  return s.spirit;
}

export const faithOf = (a: Agent) => a.faith ?? 0;
export const faithWord = (f: number) => (f >= 80 ? 'Devout' : f >= BELIEVER ? 'Believer' : f >= DOUBTER ? 'Unsure' : 'Doubter');

export function spiritStats(s: SimState) {
  const living = s.agents.filter((a) => a.alive);
  const total = living.reduce((t, a) => t + faithOf(a), 0) / 100;
  const shrine = s.spirit && s.spirit.shrineId >= 0 && s.buildings[s.spirit.shrineId]?.built;
  return {
    believers: living.filter((a) => faithOf(a) >= BELIEVER).length,
    unsure: living.filter((a) => faithOf(a) >= DOUBTER && faithOf(a) < BELIEVER).length,
    doubters: living.filter((a) => faithOf(a) < DOUBTER).length,
    income: (4 + total * 0.6) * (shrine ? 1.3 : 1),
    cap: Math.round(30 + total * 2 + (shrine ? 20 : 0)),
  };
}

// ------------------------------------------------------------------ the clock

export function hourlySpirit(sim: Sim) {
  const s = sim.s;
  const sp = ensureSpirit(s);
  const st = spiritStats(s);
  sp.favor = Math.min(st.cap, sp.favor + st.income / 24);
  if (sp.asleep || sp.forgotten || !sp.rules) return;
  // prayers that went unanswered
  for (const p of sp.prayers.slice()) if (s.minute >= p.expires) unanswered(sim, p, false);
  const h = sim.hour;
  if (h >= 6 && h <= 21 && sp.prayers.length < MAX_OPEN) newPrayers(sim);
}

export function dailySpirit(sim: Sim) {
  const s = sim.s;
  const sp = ensureSpirit(s);
  const shrine = sp.shrineId >= 0 && s.buildings[sp.shrineId]?.built;
  for (const a of s.agents) {
    if (!a.alive) continue;
    // faith fades unless fed; a little wonder never quite dies; a shrine keeps believers close
    const f = faithOf(a);
    a.faith = clamp(f + (f > 15 ? -0.5 : f < 8 ? 0.2 : 0) + (shrine && f >= 40 ? 0.4 : 0), 0, 100);
  }
  const st = spiritStats(s);
  sp.history.push({ day: sim.day, believers: st.believers, favor: Math.round(sp.favor) });
  if (sp.history.length > 120) sp.history.shift();
  if (sp.favored && sp.favored.until < sim.day) sp.favored = null;
  if (!sp.rules || sp.asleep) return;
  // a shrine, once enough people believe
  if (sp.shrineId < 0 && st.believers >= 15 && sp.answered >= 5) raiseShrine(sim);
  // forgotten: three days with no believers left and hardly anyone even unsure (never in the first two weeks)
  const living = st.believers + st.unsure + st.doubters;
  sp.emptyDays = st.believers === 0 && st.unsure < living * 0.25 ? sp.emptyDays + 1 : 0;
  if (sp.emptyDays >= 3 && sp.history.length >= 14 && !sp.forgotten) {
    sp.forgotten = true;
    sp.prayers = [];
    const well = s.buildings.find((b) => b.kind === 'well');
    sim.addEvent({ cat: 'spirit', type: 'forgotten', importance: 4, text: `${s.village.name} forgot its spirit. Nobody prays any more.`, x: well?.door.x ?? -1, y: well?.door.y ?? -1, noBeliefs: true });
  }
}

// ------------------------------------------------------------------ prayers

type Need = { kind: PrayerKind; urgency: number; target: number; text: string; why: string[]; ripple: string; cost: number };

/** The troubles a villager might pray about, each grounded in the simulation's state. */
function needsOf(sim: Sim, a: Agent): Need[] {
  const s = sim.s, day = sim.day, out: Need[] = [];
  const hh = sim.household(a.householdId);
  const R = (k: number) => hash01(s.minute + a.id * 13, k);
  const pick = <X,>(arr: X[], k: number) => arr[Math.floor(R(k) * arr.length) % arr.length];
  const biz = a.businessId >= 0 ? sim.business(a.businessId) : undefined;
  // rain for the fields
  if (s.world.drySpell >= 3 && a.occupation === 'farmer') out.push({
    kind: 'rain', urgency: 0.6 + s.world.drySpell * 0.08, target: -1, cost: 12,
    text: pick(['Please, send rain. My fields are cracking.', 'Rain, I beg you. The seedlings are dying.'], 1),
    why: [`No rain for ${s.world.drySpell} days`, biz ? `Works the fields of ${biz.name}` : 'Farms for a living'],
    ripple: 'Rain falls on the whole valley.',
  });
  // food for the family
  if (hh && (a.hungryDays >= 1 || (a.needs.hunger < 25 && hh.purse < 8 && pantryFood(hh) < 1))) out.push({
    kind: 'food', urgency: 1 + a.hungryDays * 0.4, target: hh.id, cost: 4 + 2 * hh.members.length,
    text: hh.members.length > 1 ? pick(['We\'ve nothing left to eat. Please, anything.', 'The little ones are hungry. Help us.'], 2) : 'I haven\'t eaten in days. Please.',
    why: [a.hungryDays ? `${a.hungryDays} hungry day${a.hungryDays > 1 ? 's' : ''}` : 'Pantry is empty', `${Math.round(hh.purse)}c in the purse`, `${hh.members.length} to feed`],
    ripple: '',
  });
  // customers for a failing business
  if (biz && biz.open && biz.ownerId === a.id && biz.daysLosing >= 3) {
    const rivals = s.businesses.filter((r) => r.open && r.id !== biz.id && r.kind === biz.kind);
    const retail = BUSINESS_DEFS[biz.kind].sellsRetail.length > 0;
    out.push({
      kind: 'customers', urgency: 0.5 + biz.daysLosing * 0.12, target: biz.id, cost: 14,
      text: `Send customers to ${biz.name}, or I'll have to close.`,
      why: [`Losing money for ${biz.daysLosing} days`, `${biz.employees.length} worker${biz.employees.length === 1 ? '' : 's'} depend on it`],
      ripple: retail && rivals.length ? `Trade would be drawn away from ${rivals.map((r) => r.name).join(' and ')}.` : '',
    });
  }
  // work
  if (a.occupation === 'unemployed' && ageOf(a.birthDay, day) >= 16) out.push({
    kind: 'work', urgency: 0.6 + (hh && hh.purse < 15 ? 0.4 : 0), target: -1, cost: 10,
    text: pick(['Let someone take me on. Any honest work.', 'I need work. Please.'], 3),
    why: ['Out of work', hh ? `${Math.round(hh.purse)}c left at home` : ''],
    ripple: '',
  });
  // love
  if (a.spouseId < 0 && a.partnerId < 0) {
    const crush = a.memories.find((m) => m.text.startsWith('Fell for ') && m.about.length);
    const ageA = ageOf(a.birthDay, day);
    // never family, never someone spoken for, never a child
    const fits = (o: Agent | undefined) => !!o && o.alive && o.id !== a.id && o.spouseId < 0 && o.partnerId < 0 && o.sex !== a.sex && Math.abs(ageOf(o.birthDay, day) - ageA) <= 12 && ageOf(o.birthDay, day) >= 18 && !isFamily(a, o) && o.householdId !== a.householdId;
    let t = crush ? sim.agent(crush.about[0]) : undefined;
    if (!fits(t) && a.ambition === 'romance') t = Object.entries(a.rel).filter(([id, r]) => r.affection > 30 && fits(sim.agent(+id))).sort((x, y) => y[1].affection - x[1].affection).map(([id]) => sim.agent(+id))[0];
    if (t && fits(t) && ageA >= 18) {
      const rival = s.agents.find((o) => o.alive && o.id !== a.id && o.memories.some((m) => m.text === `Fell for ${t.first}` && m.about.includes(t.id)));
      out.push({
        kind: 'love', urgency: 0.45, target: t.id, cost: 12,
        text: `Let ${t.first} see me the way I see ${t.sex === 'f' ? 'her' : 'him'}.`,
        why: [crush && crush.about[0] === t.id ? `Fell for ${t.first} on ${dateLabel(crush.day * MIN_PER_DAY)}` : `Fond of ${t.first} for a while now`, `${t.first} is unattached`],
        ripple: rival ? `${rival.first} ${rival.last} also has eyes for ${t.first}.` : '',
      });
    }
  }
  // comfort in grief
  const grief = a.memories.find((m) => m.text.startsWith('Mourned ') && day - m.day <= 3);
  if (grief) out.push({
    kind: 'comfort', urgency: 0.7, target: grief.about[0] ?? -1, cost: 4,
    text: `Help me bear it. I miss ${grief.text.slice(8)} so much.`,
    why: [`Lost ${grief.text.slice(8)} ${day - grief.day <= 0 ? 'today' : `${day - grief.day} day${day - grief.day > 1 ? 's' : ''} ago`}`],
    ripple: '',
  });
  // victory at the election
  const v = s.village;
  if (v.candidates.includes(a.id) && v.nextElection - day >= 0 && v.nextElection - day <= 3) {
    const rivals = v.candidates.filter((id) => id !== a.id).map((id) => sim.agent(id)).filter((c): c is Agent => !!c && c.alive);
    out.push({
      kind: 'victory', urgency: 0.5, target: rivals[0]?.id ?? -1, cost: 25,
      text: 'Let the village choose me as elder.',
      why: [`The election is ${v.nextElection === day ? 'today' : `in ${v.nextElection - day} day${v.nextElection - day > 1 ? 's' : ''}`}`, rivals.length ? `Standing against ${rivals.map((r) => r.first + ' ' + r.last).join(' and ')}` : 'Unopposed'],
      ripple: rivals.length ? `Votes would turn away from ${rivals.map((r) => r.first).join(' and ')}.` : '',
    });
  }
  // vengeance: the dark prayer
  const grudge = a.memories.find((m) => m.valence <= -0.5 && day - m.day <= 3 && m.about.length && sim.agent(m.about[0])?.alive && (a.rel[m.about[0]]?.rivalry ?? 0) > 50);
  if (grudge && faithOf(a) >= 35 && (s.spirit!.lastPrayer[-1 - a.id] ?? -99) <= day - 6) {
    const t = sim.agent(grudge.about[0])!;
    const kin = t.spouseId >= 0 ? sim.agent(t.spouseId) : undefined;
    out.push({
      kind: 'vengeance', urgency: 0.25 + (a.rel[t.id]?.rivalry ?? 0) / 300, target: t.id, cost: 8,
      text: `Make ${t.first} pay for what ${t.sex === 'f' ? 'she' : 'he'} did.`,
      why: [`${grudge.text} (${dateLabel(grudge.day * MIN_PER_DAY)})`, `Rivalry with ${t.first}: ${Math.round(a.rel[t.id]?.rivalry ?? 0)}`],
      ripple: `Brings misfortune on ${t.first} ${t.last}${kin && kin.alive ? ` and ${kin.first}` : ''}.`,
    });
  }
  // a home
  if (hh && hh.homeId < 0 && hh.members.length) out.push({
    kind: 'home', urgency: 1, target: hh.id, cost: 22,
    text: 'We need a roof over our heads.',
    why: ['The household has no home'],
    ripple: '',
  });
  return out.map((n) => ({ ...n, why: n.why.filter(Boolean) }));
}

function newPrayers(sim: Sim) {
  const s = sim.s, sp = s.spirit!, day = sim.day;
  const open = new Set(sp.prayers.map((p) => p.agentId));
  for (const a of s.agents) {
    if (sp.prayers.length >= MAX_OPEN) break;
    if (!a.alive || open.has(a.id) || ageOf(a.birthDay, day) < 13) continue;
    if ((sp.lastPrayer[a.id] ?? -99) > day - 2) continue;
    const needs = needsOf(sim, a);
    if (!needs.length) continue;
    const n = needs.sort((x, y) => y.urgency - x.urgency)[0];
    // the faithful pray readily; the desperate pray whatever they believe
    const p = 0.07 * n.urgency * (0.25 + faithOf(a) / 55) * (n.kind === 'food' || n.kind === 'home' ? 1.6 : 1);
    if (!sim.rng.chance(clamp(p, 0, 0.5))) continue;
    const ev = sim.addEvent({ cat: 'spirit', type: 'prayer', importance: 1, secret: true, noBeliefs: true, life: false, actors: [a.id], x: Math.round(a.x), y: Math.round(a.y), text: `${fullName(a)} prayed: “${n.text}”`, data: { kind: n.kind } });
    sp.prayers.push({ id: sp.nextId++, kind: n.kind, agentId: a.id, target: n.target, minute: s.minute, expires: s.minute + PRAYER_HOURS * 60, cost: n.cost, text: n.text, why: n.why, ripple: n.ripple, eventId: ev.id });
    sp.lastPrayer[a.id] = day;
    if (n.kind === 'vengeance') sp.lastPrayer[-1 - a.id] = day; // grudges are prayed over at most weekly
    open.add(a.id);
  }
}

function unanswered(sim: Sim, p: Prayer, dismissed: boolean) {
  const sp = sim.s.spirit!;
  sp.prayers = sp.prayers.filter((x) => x.id !== p.id);
  sp.unanswered++;
  const a = sim.agent(p.agentId);
  if (!a || !a.alive) return;
  a.faith = clamp(faithOf(a) - 9, 0, 100);
  sim.remember(a, 'The spirit did not answer my prayer', -0.4, 0.6, [], p.eventId);
  // and their family's faith wavers with them
  for (const id of sim.household(a.householdId)?.members ?? []) { const m = sim.agent(id); if (m && m.id !== a.id) m.faith = clamp(faithOf(m) - 3, 0, 100); }
  void dismissed;
}

// ------------------------------------------------------------------ answering

/** The player answers a prayer. Returns the miracle, or null if it can't be done. */
export function answerPrayer(sim: Sim, prayerId: number): SimEvent | null {
  const s = sim.s, sp = ensureSpirit(s);
  const p = sp.prayers.find((x) => x.id === prayerId);
  const a = p ? sim.agent(p.agentId) : undefined;
  if (!p || !a || !a.alive || sp.forgotten) return null;
  if (sp.rules && sp.favor < p.cost) return null;
  const ev = miracle(sim, p, a);
  if (!ev) return null;
  if (sp.rules) sp.favor -= p.cost;
  sp.prayers = sp.prayers.filter((x) => x.id !== p.id);
  sp.answered++;
  a.faith = clamp(faithOf(a) + 25, 0, 100);
  sim.remember(a, 'The spirit answered my prayer', 0.9, 1, [], ev.id);
  return ev;
}

export function dismissPrayer(sim: Sim, prayerId: number): boolean {
  const p = ensureSpirit(sim.s).prayers.find((x) => x.id === prayerId);
  if (!p) return false;
  unanswered(sim, p, true);
  return true;
}

function miracle(sim: Sim, p: Prayer, a: Agent): SimEvent | null {
  const s = sim.s, day = sim.day;
  const base = { cat: 'spirit' as const, type: 'miracle', importance: 3, causes: [p.eventId], data: { kind: p.kind, prayer: p.id } };
  const at = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
  const name = fullName(a);
  switch (p.kind) {
    case 'rain': {
      s.world.weather = 'rain'; s.world.weatherDays = 1; s.world.drySpell = 0;
      return sim.addEvent({ ...base, actors: [a.id], ...at(a.x, a.y), text: `Rain broke the dry spell, just as ${name} had prayed` });
    }
    case 'food': {
      const hh = sim.household(p.target);
      if (!hh) return null;
      hh.pantry.bread = (hh.pantry.bread ?? 0) + 2 * hh.members.length;
      hh.pantry.produce = (hh.pantry.produce ?? 0) + hh.members.length;
      const home = sim.building(hh.homeId);
      return sim.addEvent({ ...base, actors: [a.id], ...(home ? { buildingId: home.id } : at(a.x, a.y)), text: `${name} found a basket of bread on the doorstep after praying for help` });
    }
    case 'customers': {
      const biz = sim.business(p.target);
      if (!biz || !biz.open) return null;
      const retail = BUSINESS_DEFS[biz.kind].sellsRetail.length > 0;
      if (retail) biz.blessedUntil = day + 3; else biz.cash += 60;
      biz.daysLosing = 0;
      return sim.addEvent({ ...base, actors: [a.id], businessId: biz.id, buildingId: biz.buildingId, text: retail ? `Customers began to favour ${biz.name} after ${name} prayed for them` : `A lowland merchant paid ${biz.name} handsomely, the day after ${name} prayed` });
    }
    case 'work': {
      const biz = s.businesses.filter((b) => b.open && b.ownerId !== a.id && b.employees.length < BUSINESS_DEFS[b.kind].maxWorkers).sort((x, y) => Number(y.hiring) - Number(x.hiring) || y.cash - x.cash)[0];
      if (!biz) return null;
      joinJob(sim, a, biz);
      const owner = sim.agent(biz.ownerId);
      return sim.addEvent({ ...base, actors: [a.id, ...(owner ? [owner.id] : [])], businessId: biz.id, buildingId: biz.buildingId, text: `${owner ? fullName(owner) : biz.name} took ${name} on at ${biz.name}, an answer to ${a.first}'s prayers` });
    }
    case 'love': {
      const t = sim.agent(p.target);
      if (!t || !t.alive || t.spouseId >= 0 || t.partnerId >= 0 || isFamily(a, t)) return null;
      for (const [x, y] of [[a, t], [t, a]] as const) {
        const r = getRel(x, y.id);
        r.affection = clamp(r.affection + 40, -100, 100); r.trust = clamp(r.trust + 20, -100, 100); r.fam = clamp(r.fam + 30, 0, 100);
        retag(sim, x, y.id);
      }
      return sim.addEvent({ ...base, importance: 2, actors: [a.id, t.id], ...at(t.x, t.y), text: `${fullName(t)} began to look at ${name} in a new light` });
    }
    case 'comfort': {
      sim.remember(a, 'Felt the spirit\'s comfort in my grief', 0.7, 0.9);
      return sim.addEvent({ ...base, importance: 2, actors: [a.id], ...at(a.x, a.y), text: `${name} felt a strange warmth in the midst of grief` });
    }
    case 'victory': {
      s.spirit!.favored = { agentId: a.id, until: s.village.nextElection };
      return sim.addEvent({ ...base, importance: 2, actors: [a.id], ...at(a.x, a.y), text: `Villagers found themselves warming to ${name} ahead of the election` });
    }
    case 'vengeance': {
      const t = sim.agent(p.target);
      if (!t || !t.alive) return null;
      const hh = sim.household(t.householdId);
      const lost = hh ? Math.round(Math.min(hh.purse, Math.max(15, hh.purse * 0.3))) : 0;
      if (hh) hh.purse -= lost;
      const tb = t.businessId >= 0 ? sim.business(t.businessId) : undefined;
      if (tb && tb.open && tb.ownerId === t.id) tb.reputation = clamp(tb.reputation - 12, 0, 100);
      sim.remember(t, 'Struck by a run of bad luck', -0.6, 0.8);
      const ev = sim.addEvent({ ...base, actors: [a.id, t.id], ...at(t.x, t.y), text: `A run of bad luck struck ${fullName(t)}${lost ? `, costing ${lost} coins` : ''}, after ${name} prayed for it`, data: { ...base.data, curse: 1 } });
      // the victim's family feel it; fear of the spirit is not love of it
      for (const id of hh?.members ?? [t.id]) { const m = sim.agent(id); if (m) m.faith = clamp(faithOf(m) - 15, 0, 100); }
      return ev;
    }
    case 'home': {
      const hh = sim.household(p.target);
      if (!hh || hh.homeId >= 0) return null;
      let home = vacantHomes(sim)[0];
      if (!home) {
        const st = s.settlements[0];
        const lot = findLot(s.world, 'cottage', st.cx, st.cy, { radius: 18 });
        if (!lot) return null;
        home = placeBuilding(s, sim.rng, 'cottage', lot, { name: `${hh.name} Cottage`, built: true });
        sim.rebuildCaches();
      }
      hh.homeId = home.id; home.householdId = hh.id; home.vacantSince = -1;
      return sim.addEvent({ ...base, actors: hh.members.slice(0, 2), buildingId: home.id, text: `The ${hh.name} family found a home in ${home.name}, as ${a.first} had prayed` });
    }
  }
  return null;
}

// ------------------------------------------------------------------ word of miracles

/** Called whenever a villager comes to believe something: hearing of a miracle feeds their faith. */
export function heardOf(sim: Sim, a: Agent, ev: SimEvent, conf: number) {
  if (ev.type !== 'miracle' || ev.actors.includes(a.id)) return;
  const skeptic = a.traits.openness < 0.3 && a.traits.conscientiousness > 0.6;
  const gain = (ev.data.curse ? 1.5 : 1.5 + 3.5 * a.traits.openness) * conf * (skeptic ? 0.35 : 1);
  a.faith = clamp(faithOf(a) + gain, 0, 100);
}

/** An election: the candidate the spirit favoured gets a lift with every voter. */
export function electionFavor(s: SimState, candidateId: number): number {
  return s.spirit?.favored?.agentId === candidateId ? 14 : 0;
}

/** Shops the spirit has blessed draw customers. */
export const blessed = (biz: Business, day: number) => (biz.blessedUntil ?? -1) >= day;

function raiseShrine(sim: Sim) {
  const s = sim.s, sp = s.spirit!;
  const devout = s.agents.filter((a) => a.alive && faithOf(a) >= BELIEVER).sort((x, y) => faithOf(y) - faithOf(x));
  const lead = devout[0];
  if (!lead) return;
  // believers pool what they can spare
  let funds = 0;
  const givers: Household[] = [];
  for (const a of devout) {
    const hh = sim.household(a.householdId);
    if (!hh || givers.includes(hh) || hh.purse < 25) continue;
    const give = Math.min(12, Math.round(hh.purse * 0.1));
    hh.purse -= give; funds += give; givers.push(hh);
  }
  const plaza = s.settlements[0];
  const lot = findLot(s.world, 'shrine', plaza.cx + 3, plaza.cy + 3, { radius: 10, margin: 0 });
  if (!lot) return;
  const b = placeBuilding(s, sim.rng, 'shrine', lot, { name: 'Shrine of the Valley Spirit', built: false, sponsor: 'village', purpose: 'shrine', funds: funds + 40 });
  sp.shrineId = b.id;
  sim.rebuildCaches();
  sim.addEvent({ cat: 'spirit', type: 'shrine', importance: 3, actors: [lead.id], buildingId: b.id, text: `${devout.length} believers, led by ${fullName(lead)}, began raising a shrine to the spirit`, detail: `${givers.length} households gave ${funds} coins between them.` });
}
