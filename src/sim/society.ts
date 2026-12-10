// Society system + Tier 2 deliberation: life stages, families, jobs, businesses, housing, migration, politics, organizations.
import type { Sim } from './sim';
import type { Agent, Building, Business, BusinessKind, DecisionOption, Household, Organization } from './types';
import { BUSINESS_DEFS, BUILDING_LABEL, DAYS_PER_YEAR, RETIRE_AGE, ageOf, dayOfSeason, seasonOf, yearOf, BASE_PRICE, MIN_PER_DAY } from './constants';
import { clamp } from './rng';
import { blendTraits, fullName, getRel, makeAgent, pickAmbition, randomLook, relScore, possessive } from './people';
import { RNG } from './rng';
import { SURNAMES, CLUB_NAMES, FIRST_F, FIRST_M } from './names';
import { foodPriceIndex, newBusiness } from './economy';
import { pantryFood, retag } from './agents';
import { electionFavor } from './spirit';
import { findLot, placeBuilding } from './placement';
import { writeHistory } from './narrative';

// ------------------------------------------------------------------ deliberation (Tier 2)

/** Weighs options using personality, memories, relationships and beliefs, and keeps an explainable record. */
export function deliberate(sim: Sim, a: Agent, situation: string, options: DecisionOption[], eventId = -1): string {
  if (!options.length) return '';
  let best = options[0], bs = -Infinity;
  for (const o of options) {
    const sc = o.score + sim.rng.normal(0, 0.12);
    if (sc > bs) { bs = sc; best = o; }
  }
  a.decisions.unshift({
    day: sim.day, minute: sim.s.minute, situation,
    options: options.map((o) => ({ ...o, score: Math.round(o.score * 100) / 100 })).sort((x, y) => y.score - x.score),
    chosen: best.key, summary: best.label, eventId,
  });
  if (a.decisions.length > 12) a.decisions.length = 12;
  return best.key;
}

const age = (sim: Sim, a: Agent) => ageOf(a.birthDay, sim.day);
const adults = (sim: Sim) => sim.s.agents.filter((a) => a.alive && age(sim, a) >= 16);

/** How strongly an agent believes something bad about a person or business. */
function suspicion(a: Agent, sim: Sim, pred: (ev: Sim['s']['events'][number]) => boolean): number {
  let t = 0;
  for (const b of a.beliefs) { const ev = sim.s.events[b.eventId]; if (ev && pred(ev)) t = Math.max(t, b.confidence); }
  return t;
}

// ------------------------------------------------------------------ hourly

export function hourlySociety(sim: Sim) {
  const s = sim.s;
  const h = Math.round(sim.hour);
  if (h === 9 && s.village.reliefDays > 0) foodRelief(sim);
  if (h === 18 && s.village.festivalDay === sim.day) festival(sim);
}

function foodRelief(sim: Sim) {
  const s = sim.s;
  const v = s.village;
  v.reliefDays--;
  let fed = 0;
  for (const hh of s.households) {
    if (!hh.members.length) continue;
    if (pantryFood(hh) > hh.members.length || hh.purse > 30) continue;
    const units = hh.members.length * 1.5;
    const g = s.market.stock.grain > units ? 'grain' : 'produce';
    const take = Math.min(units, s.market.stock[g]);
    s.market.stock[g] -= take;
    hh.pantry[g] = (hh.pantry[g] ?? 0) + take;
    fed++;
  }
  if (fed && v.reliefDays === 0) {
    const elder = sim.agent(v.elderId);
    sim.addEvent({ cat: 'politics', type: 'relief', importance: 2, text: `The village stores fed ${fed === 1 ? 'one struggling household' : `${fed} struggling households`}${elder ? ` on ${fullName(elder)}'s order` : ''}`, actors: elder ? [elder.id] : [], buildingId: s.buildings.find((b) => b.kind === 'hall')?.id ?? -1 });
  }
}

/** How much a public event lifts or sinks the whole village's spirits. */
const SPIRIT: Record<string, number> = {
  wedding: 4, birth: 2, business_opened: 2, bumper_harvest: 6, shortage_over: 5, discovery: 4, tech: 4, elected: 2, rescue: 3,
  drought_end: 4, arrival: 1, coming_of_age: 1, fish_bloom: 2,
  death: -5, fire: -6, destroyed: -8, storm: -3, flood: -5, food_shortage: -8, harsh_winter: -5, blight: -5, drought: -4,
  business_closed: -3, brawl: -3, departure: -2, price_spike: -3, treasury_lost: -4, laid_off: -1,
};
export function liftSpirits(sim: Sim, ev: { type: string; importance: number; secret: boolean }) {
  const d = SPIRIT[ev.type];
  if (!d || ev.secret) return;
  const v = sim.s.village;
  v.spirit = clamp((v.spirit ?? 0) + d * (ev.type === 'death' && ev.importance >= 4 ? 1.6 : 1), -20, 20);
}

function festival(sim: Sim) {
  const s = sim.s;
  s.village.spirit = clamp((s.village.spirit ?? 0) + 10, -20, 20);
  for (const a of s.agents) {
    if (!a.alive) continue;
    a.needs.fun = clamp(a.needs.fun + 40, 0, 100);
    a.needs.social = clamp(a.needs.social + 30, 0, 100);
    sim.remember(a, 'Danced at the village festival', 0.6, 0.6);
  }
}

// ------------------------------------------------------------------ daily

export function dailySociety(sim: Sim) {
  const s = sim.s;
  const day = sim.day;
  s.village.spirit = (s.village.spirit ?? 0) * 0.8;
  for (const a of s.agents) {
    if (!a.alive) continue;
    // hunger bookkeeping and memory decay
    a.hungryDays = a.needs.hunger < 12 ? a.hungryDays + 1 : 0;
    for (const m of a.memories) m.weight *= 0.965;
    a.memories = a.memories.filter((m) => m.weight > 0.05);
  }
  lifeStages(sim);
  mortality(sim);
  births(sim);
  courtship(sim);
  jobMarket(sim);
  businessReviews(sim);
  housing(sim);
  migration(sim);
  politics(sim);
  organizations(sim);
  reputations(sim);
  recordStats(sim);
  if (dayOfSeason(day) === 7) {
    const season = seasonOf(day);
    const h = writeHistory(s, yearOf(day), season, day - 6, day);
    s.histories.push(h);
  }
}

// ------------------------------------------------------------------ life stages

function lifeStages(sim: Sim) {
  const s = sim.s;
  const day = sim.day;
  for (const a of s.agents) {
    if (!a.alive) continue;
    const ag = age(sim, a);
    if (a.occupation === 'child' && ag >= 14) {
      // apprenticeship with a parent's trade or anywhere hiring
      const parentBiz = a.parents.map((p) => sim.agent(p)?.businessId ?? -1).find((id) => id >= 0 && sim.business(id)?.open);
      const biz = parentBiz !== undefined ? sim.business(parentBiz) : s.businesses.find((b) => b.open && b.employees.length < BUSINESS_DEFS[b.kind].maxWorkers);
      a.occupation = 'student';
      if (biz) { a.businessId = biz.id; biz.employees.push(a.id); }
      sim.addEvent({ cat: 'family', type: 'apprentice', importance: 1, text: `${fullName(a)} began an apprenticeship${biz ? ` at ${biz.name}` : ''}`, actors: [a.id], businessId: biz?.id ?? -1, buildingId: biz?.buildingId ?? -1 });
    }
    if ((a.occupation === 'child' || a.occupation === 'student') && ag >= 16) {
      const amb = pickAmbition(sim.rng, a, day);
      a.ambition = amb.kind; a.ambitionDetail = amb.detail;
      const biz = sim.business(a.businessId);
      if (biz && a.occupation === 'student') a.occupation = BUSINESS_DEFS[biz.kind].occupation;
      else { a.occupation = 'unemployed'; a.businessId = -1; }
      sim.addEvent({ cat: 'family', type: 'coming_of_age', importance: 2, text: `${fullName(a)} came of age, dreaming to ${ambitionPhrase(a)}`, actors: [a.id], x: Math.round(a.x), y: Math.round(a.y) });
      sim.remember(a, 'Came of age', 0.5, 0.6);
    }
    if (ag >= RETIRE_AGE && a.occupation !== 'retired' && a.occupation !== 'child' && sim.s.village.elderId !== a.id) {
      const biz = sim.business(a.businessId);
      const keep = a.traits.conscientiousness * 0.6 + a.traits.ambition * 0.5 - (ag - RETIRE_AGE) * 0.05;
      const choice = deliberate(sim, a, 'Whether to retire', [
        { key: 'retire', label: 'Retire and rest', score: 0.7 + (ag - RETIRE_AGE) * 0.06, factors: [`Age ${Math.floor(ag)}`] },
        { key: 'keep', label: 'Keep working a while longer', score: keep, factors: ['Sense of duty', biz ? `Runs ${biz.name}` : 'Likes to stay busy'] },
      ]);
      if (choice === 'retire') {
        if (biz && biz.ownerId === a.id) succession(sim, biz, a, 'retired');
        leaveJob(sim, a);
        a.occupation = 'retired';
        sim.addEvent({ cat: 'family', type: 'retired', importance: 2, text: `${fullName(a)} retired after a long working life`, actors: [a.id], x: Math.round(a.x), y: Math.round(a.y) });
      }
    }
  }
}

function ambitionPhrase(a: Agent) {
  switch (a.ambition) {
    case 'own_business': return `run a ${a.ambitionDetail || 'business'} of ${possessive(a)} own`;
    case 'wealth': return 'grow rich';
    case 'family': return 'raise a big family';
    case 'leadership': return 'lead the village one day';
    case 'mastery': return 'master a craft';
    case 'community': return 'bring people together';
    case 'romance': return 'find true love';
    case 'wanderlust': return 'see the world beyond the valley';
    default: return 'live a quiet life';
  }
}

export function leaveJob(sim: Sim, a: Agent) {
  const biz = sim.business(a.businessId);
  if (biz) biz.employees = biz.employees.filter((id) => id !== a.id);
  a.businessId = -1;
  if (a.occupation !== 'retired' && a.occupation !== 'child' && a.occupation !== 'student') a.occupation = 'unemployed';
}

export function joinJob(sim: Sim, a: Agent, biz: Business) {
  leaveJob(sim, a);
  biz.employees.push(a.id);
  a.businessId = biz.id;
  a.occupation = BUSINESS_DEFS[biz.kind].occupation;
}

// ------------------------------------------------------------------ mortality

function mortality(sim: Sim) {
  const s = sim.s;
  const med = s.village.technologies.includes('herbal_medicine') ? 0.6 : 1;
  for (const a of s.agents) {
    if (!a.alive) continue;
    const ag = age(sim, a);
    let p = ag > 55 ? 0.0005 * Math.pow(1.09, ag - 55) * med : 0.00002;
    let cause = 'old age';
    if (a.hungryDays >= 4) { p += 0.035 * med; cause = 'hunger and fever'; }
    const biz = sim.business(a.businessId);
    if (biz && (biz.kind === 'mine' || biz.kind === 'quarry') && a.workedToday > 0 && sim.rng.chance(0.0004)) { p = 1; cause = `an accident at ${biz.name}`; }
    if (ag < 55 && cause === 'old age') cause = 'a sudden illness';
    if (sim.rng.chance(p)) die(sim, a, cause);
  }
}

export function die(sim: Sim, a: Agent, cause: string) {
  const s = sim.s;
  a.alive = false; a.deathDay = sim.day; a.deathCause = cause;
  a.action = null; a.path = [];
  const ag = Math.floor(age(sim, a));
  const kids = a.children.filter((id) => sim.agent(id)?.alive).length;
  const biz = s.businesses.find((b) => b.open && b.ownerId === a.id);
  const legacy: string[] = [];
  if (kids) legacy.push(`${kids} child${kids > 1 ? 'ren' : ''}`);
  if (biz) legacy.push(biz.name);
  const isElder = s.village.elderId === a.id;
  const ev = sim.addEvent({
    cat: 'family', type: 'death', importance: isElder || biz ? 4 : 3,
    text: `${fullName(a)} died of ${cause}, aged ${ag}`,
    detail: legacy.length ? `${a.first} leaves behind ${legacy.join(' and ')}.` : `${a.first} will be missed.`,
    actors: [a.id], x: Math.round(a.x), y: Math.round(a.y), noBeliefs: false,
  });
  // grief ripples through the people who cared
  for (const o of s.agents) {
    if (!o.alive) continue;
    const r = o.rel[a.id];
    if (!r) continue;
    const close = r.tag === 'spouse' || r.tag === 'family' || r.tag === 'partner' || r.affection > 45;
    if (close) sim.remember(o, `Mourned ${a.first}`, -0.85, r.tag === 'spouse' ? 1 : 0.7, [a.id], ev.id);
    if (o.spouseId === a.id) { o.spouseId = -1; r.tag = 'family'; }
    if (o.partnerId === a.id) { o.partnerId = -1; r.tag = 'ex'; }
  }
  const hh = sim.household(a.householdId);
  if (hh) hh.members = hh.members.filter((id) => id !== a.id);
  if (biz) succession(sim, biz, a, 'died', ev.id);
  leaveJob(sim, a);
  if (isElder) {
    s.village.elderId = -1;
    s.village.nextElection = sim.day + 4;
    sim.addEvent({ cat: 'politics', type: 'vacancy', importance: 3, text: `With the elder gone, ${s.village.name} will choose a new leader in four days`, causes: [ev.id] });
  }
  if (hh && hh.members.length === 0) dissolveHousehold(sim, hh);
  else if (hh) orphanCheck(sim, hh);
}

function orphanCheck(sim: Sim, hh: Household) {
  // a household of only children is taken in by relatives or neighbours
  const hasAdult = hh.members.some((id) => { const m = sim.agent(id); return m && age(sim, m) >= 16; });
  if (hasAdult || !hh.members.length) return;
  const kids = hh.members.map((id) => sim.agent(id)!).filter(Boolean);
  const relatives = new Set<number>();
  for (const k of kids) for (const p of k.parents) { const pa = sim.agent(p); if (pa) for (const gp of pa.parents) relatives.add(gp); }
  let host: Household | undefined;
  for (const id of relatives) { const r = sim.agent(id); if (r?.alive) { host = sim.household(r.householdId); if (host) break; } }
  if (!host) {
    let best = -Infinity;
    for (const h2 of sim.s.households) {
      if (h2 === hh || !h2.members.length) continue;
      const sc = h2.purse / 40 - h2.members.length + sim.rng.range(0, 1);
      if (sc > best) { best = sc; host = h2; }
    }
  }
  if (!host) return;
  for (const k of kids) moveToHousehold(sim, k, host.id);
  sim.addEvent({ cat: 'family', type: 'taken_in', importance: 2, text: `The ${host.name} family took in ${kids.map((k) => k.first).join(' and ')}`, actors: kids.map((k) => k.id) });
}

function succession(sim: Sim, biz: Business, owner: Agent, why: 'died' | 'retired' | 'left', causeId = -1) {
  const def = BUSINESS_DEFS[biz.kind];
  const heirs = owner.children.map((id) => sim.agent(id)!).filter((c) => c && c.alive && age(sim, c) >= 16);
  const spouse = owner.spouseId >= 0 ? sim.agent(owner.spouseId) : undefined;
  const pool = [...heirs, ...(spouse?.alive ? [spouse] : []), ...biz.employees.map((id) => sim.agent(id)!).filter((e) => e && e.alive && e.id !== owner.id && age(sim, e) >= 16)];
  let heir: Agent | undefined, bs = -Infinity;
  for (const c of pool) {
    if (c.id === owner.id || age(sim, c) >= RETIRE_AGE) continue;
    const sc = c.skills[def.skill] / 50 + (heirs.includes(c) ? 1 : 0) + c.traits.ambition;
    if (sc > bs) { bs = sc; heir = c; }
  }
  if (heir) {
    biz.ownerId = heir.id;
    if (heir.businessId !== biz.id) joinJob(sim, heir, biz);
    sim.addEvent({ cat: 'economy', type: 'inherited', importance: 2, text: `${fullName(heir)} took over ${biz.name} after ${owner.first} ${why === 'died' ? 'passed away' : why}`, actors: [heir.id, owner.id], businessId: biz.id, buildingId: biz.buildingId, causes: causeId >= 0 ? [causeId] : [] });
    sim.remember(heir, `Took over ${biz.name}`, 0.4, 0.7, [owner.id]);
  } else closeBusiness(sim, biz, `${owner.first} had no one to pass it on to`, causeId);
}

export function closeBusiness(sim: Sim, biz: Business, reason: string, causeId = -1) {
  if (!biz.open) return null;
  biz.open = false; biz.closedDay = sim.day;
  const owner = sim.agent(biz.ownerId);
  const staff = biz.employees.slice();
  const ev = sim.addEvent({
    cat: 'economy', type: 'business_closed', importance: 3, text: `${biz.name} closed its doors`, detail: reason,
    actors: owner ? [owner.id] : [], businessId: biz.id, buildingId: biz.buildingId, causes: causeId >= 0 ? [causeId] : [],
  });
  for (const id of staff) {
    const a = sim.agent(id);
    if (!a || !a.alive) continue;
    leaveJob(sim, a);
    sim.remember(a, `Lost work when ${biz.name} closed`, -0.6, 0.7, owner ? [owner.id] : [], ev.id);
    a.life.push(ev.id);
  }
  // remaining cash goes back to the owner's household
  if (owner) { const hh = sim.household(owner.householdId); if (hh && biz.cash > 0) hh.purse += biz.cash; owner.reputation = clamp(owner.reputation - 5, 0, 100); }
  biz.cash = 0; biz.employees = [];
  const b = sim.building(biz.buildingId);
  if (b) { b.businessId = -1; b.vacantSince = sim.day; }
  for (const ti of biz.fields) sim.s.world.tiles[ti].owner = -1;
  biz.fields = [];
  return ev;
}

// ------------------------------------------------------------------ births

function births(sim: Sim) {
  const s = sim.s;
  for (const a of s.agents) {
    if (!a.alive || a.spouseId < 0 || a.id > a.spouseId) continue;
    const b = sim.agent(a.spouseId);
    if (!b || !b.alive || b.householdId !== a.householdId) continue;
    const youngest = Math.max(age(sim, a), age(sim, b));
    if (youngest > 44 || Math.min(age(sim, a), age(sim, b)) < 19) continue;
    const kids = a.children.filter((id) => sim.agent(id)?.alive).length;
    if (kids >= 5) continue;
    const hh = sim.household(a.householdId);
    if (!hh) continue;
    const want = (a.ambition === 'family' || b.ambition === 'family' ? 1.6 : 1) * (kids >= 3 ? 0.4 : 1);
    const means = pantryFood(hh) > 1 || hh.purse > 40 ? 1 : 0.3;
    const crowd = sim.building(hh.homeId) && hh.members.length >= (sim.building(hh.homeId)!.capacity || 5) ? 0.4 : 1;
    const p = 0.009 * want * means * crowd * clamp((a.happiness + b.happiness) / 120, 0.4, 1.3);
    if (!sim.rng.chance(p)) continue;
    const sex = sim.rng.chance(0.5) ? 'f' : 'm';
    const baby = makeAgent(s, sim.rng, { sex, last: hh.name, ageYears: 0, householdId: hh.id, origin: 'born', traits: blendTraits(sim.rng, a.traits, b.traits), parents: [a.id, b.id] });
    baby.birthDay = sim.day;
    baby.look = randomLook(sim.rng, sex, sim.rng.chance(0.5) ? a.look : b.look);
    baby.occupation = 'child';
    const home = sim.building(hh.homeId);
    baby.x = home?.door.x ?? a.x; baby.y = home?.door.y ?? a.y; baby.inside = home?.id ?? -1;
    s.agents.push(baby);
    hh.members.push(baby.id);
    a.children.push(baby.id); b.children.push(baby.id);
    for (const p of [a, b]) { const r = getRel(p, baby.id); r.tag = 'family'; r.affection = 80; r.trust = 50; r.fam = 60; const rb = getRel(baby, p.id); rb.tag = 'family'; rb.affection = 70; rb.trust = 60; rb.fam = 60; }
    for (const sib of hh.members) { const o = sim.agent(sib); if (o && o.id !== baby.id && o.parents.some((x) => baby.parents.includes(x))) { getRel(o, baby.id).tag = 'family'; getRel(baby, o.id).tag = 'family'; getRel(o, baby.id).affection = 40; } }
    const ev = sim.addEvent({ cat: 'family', type: 'birth', importance: 2, text: `${fullName(a)} and ${fullName(b)} welcomed a ${sex === 'f' ? 'daughter' : 'son'}, ${baby.first}`, actors: [baby.id, a.id, b.id], buildingId: home?.id ?? -1 });
    baby.life.push(ev.id);
    sim.remember(a, `Welcomed ${baby.first}`, 0.9, 1, [baby.id], ev.id);
    sim.remember(b, `Welcomed ${baby.first}`, 0.9, 1, [baby.id], ev.id);
  }
}

// ------------------------------------------------------------------ courtship & marriage

function courtship(sim: Sim) {
  const s = sim.s;
  for (const a of s.agents) {
    if (!a.alive || a.partnerId < 0 || a.id > a.partnerId) continue;
    const b = sim.agent(a.partnerId);
    if (!b || !b.alive) { a.partnerId = -1; continue; }
    const ra = getRel(a, b.id), rb = getRel(b, a.id);
    if (ra.affection < 12 || rb.affection < 12) {
      a.partnerId = b.partnerId = -1; ra.tag = rb.tag = 'ex';
      const ev = sim.addEvent({ cat: 'family', type: 'breakup', importance: 2, text: `${fullName(a)} and ${fullName(b)} parted ways`, actors: [a.id, b.id] });
      sim.remember(a, `Parted ways with ${b.first}`, -0.6, 0.7, [b.id], ev.id); sim.remember(b, `Parted ways with ${a.first}`, -0.6, 0.7, [a.id], ev.id);
      continue;
    }
    if (sim.day - ra.since < 4 || ra.affection < 68 || rb.affection < 62 || ra.trust < 30) continue;
    const [p, q] = a.traits.extraversion >= b.traits.extraversion ? [a, b] : [b, a];
    const rp = getRel(p, q.id), rq = getRel(q, p.id);
    const choice = deliberate(sim, p, `Whether to propose to ${q.first}`, [
      { key: 'propose', label: `Propose to ${q.first}`, score: rp.affection / 100 + (p.ambition === 'family' || p.ambition === 'romance' ? 0.35 : 0) + p.traits.extraversion * 0.3, factors: [`Affection ${Math.round(rp.affection)}`, `Courting ${sim.day - rp.since} days`] },
      { key: 'wait', label: 'Wait a little longer', score: 0.55 + p.traits.neuroticism * 0.35, factors: ['Nerves', 'No rush'] },
    ]);
    if (choice !== 'propose') continue;
    const parentApproval = q.parents.map((id) => sim.agent(id)).filter((x) => x?.alive).reduce((t, par) => t + (par!.rel[p.id]?.affection ?? 0), 0) / Math.max(1, q.parents.length);
    const ph = sim.household(p.householdId);
    const ans = deliberate(sim, q, `${p.first}'s proposal`, [
      { key: 'accept', label: `Marry ${p.first}`, score: rq.affection / 100 + rq.trust / 150 + parentApproval / 250 + 0.2, factors: [`Affection ${Math.round(rq.affection)}`, `Trust ${Math.round(rq.trust)}`, parentApproval > 20 ? 'Family approves' : parentApproval < -10 ? 'Family disapproves' : 'Family is neutral'] },
      { key: 'decline', label: 'Say no', score: 0.45 + rq.rivalry / 100 + ((ph?.purse ?? 0) < 20 ? 0.15 : 0) + q.traits.neuroticism * 0.15, factors: [(ph?.purse ?? 0) < 20 ? `${p.first} has little money` : 'Doubts', q.ambition === 'wanderlust' ? 'Wants to see the world first' : 'Unsure'] },
    ]);
    if (ans === 'accept') marry(sim, p, q);
    else {
      rp.affection -= 18; rq.affection -= 6;
      const ev = sim.addEvent({ cat: 'family', type: 'proposal_declined', importance: 2, text: `${fullName(q)} turned down ${fullName(p)}'s proposal`, actors: [q.id, p.id] });
      sim.remember(p, `${q.first} said no`, -0.8, 0.9, [q.id], ev.id);
      sim.remember(q, `Turned down ${p.first}`, -0.3, 0.5, [p.id], ev.id);
    }
  }
}

function marry(sim: Sim, a: Agent, b: Agent) {
  const s = sim.s;
  a.partnerId = b.partnerId = -1;
  a.spouseId = b.id; b.spouseId = a.id;
  const ra = getRel(a, b.id), rb = getRel(b, a.id);
  ra.tag = rb.tag = 'spouse'; ra.since = rb.since = sim.day;
  ra.affection = clamp(ra.affection + 10, -100, 100); rb.affection = clamp(rb.affection + 10, -100, 100);
  const ha = sim.household(a.householdId)!, hb = sim.household(b.householdId)!;
  const hall = s.buildings.find((x) => x.kind === 'hall' && !x.removed);
  const ev = sim.addEvent({ cat: 'family', type: 'wedding', importance: 3, text: `${fullName(a)} and ${fullName(b)} were married`, actors: [a.id, b.id], buildingId: hall?.id ?? -1, x: hall?.door.x, y: hall?.door.y });
  sim.remember(a, `Married ${b.first}`, 1, 1, [b.id], ev.id); sim.remember(b, `Married ${a.first}`, 1, 1, [a.id], ev.id);
  // where will they live?
  const headOf = (h: Household, x: Agent) => h.members.filter((id) => { const m = sim.agent(id); return m && age(sim, m) >= 16 && id !== x.id; }).length === 0;
  const aIndependent = headOf(ha, a), bIndependent = headOf(hb, b);
  const vacant = vacantHomes(sim);
  if (aIndependent && !bIndependent) moveWithDependents(sim, b, ha.id);
  else if (bIndependent && !aIndependent) moveWithDependents(sim, a, hb.id);
  else if (aIndependent && bIndependent) {
    const capA = (sim.building(ha.homeId)?.capacity ?? 4) - ha.members.length, capB = (sim.building(hb.homeId)?.capacity ?? 4) - hb.members.length;
    if (capA >= capB) mergeHouseholds(sim, hb, ha); else mergeHouseholds(sim, ha, hb);
  } else if (vacant.length) {
    const home = vacant[0];
    const hh = newHousehold(sim, a.last, home.id);
    moveToHousehold(sim, a, hh.id); moveToHousehold(sim, b, hh.id);
    hh.purse += Math.min(ha.purse * 0.25, 40) + Math.min(hb.purse * 0.25, 40);
    ha.purse -= Math.min(ha.purse * 0.25, 40); hb.purse -= Math.min(hb.purse * 0.25, 40);
    sim.addEvent({ cat: 'family', type: 'new_home', importance: 2, text: `The newlyweds ${a.first} and ${b.first} set up home in ${home.name.toLowerCase().startsWith('the ') ? home.name : 'a ' + BUILDING_LABEL[home.kind].toLowerCase()}`, actors: [a.id, b.id], buildingId: home.id, causes: [ev.id] });
  } else {
    // move into the roomier family home and plan a house
    const capA = (sim.building(ha.homeId)?.capacity ?? 4) - ha.members.length, capB = (sim.building(hb.homeId)?.capacity ?? 4) - hb.members.length;
    if (capA >= capB) moveToHousehold(sim, b, ha.id); else moveToHousehold(sim, a, hb.id);
    const hh = sim.household(a.householdId)!;
    commissionHome(sim, hh, ev.id);
  }
}

export function vacantHomes(sim: Sim): Building[] {
  return sim.s.buildings.filter((b) => (b.kind === 'house' || b.kind === 'cottage' || b.kind === 'farmhouse') && b.built && !b.removed && b.householdId < 0 && b.burning <= 0);
}

export function newHousehold(sim: Sim, name: string, homeId: number): Household {
  const hh: Household = { id: sim.s.nextId.household++, name, members: [], homeId, purse: 0, pantry: {}, furniture: 0, foundedDay: sim.day, wealthHistory: [] };
  sim.s.households.push(hh);
  const b = sim.building(homeId);
  if (b) {
    b.householdId = hh.id; b.vacantSince = -1;
    if (b.kind !== 'farmhouse' && !sim.s.households.some((h) => h !== hh && h.members.length && b.name.startsWith(h.name + ' '))) b.name = `${name} ${b.kind === 'cottage' ? 'Cottage' : 'House'}`;
  }
  return hh;
}

export function moveToHousehold(sim: Sim, a: Agent, hhId: number) {
  const from = sim.household(a.householdId);
  if (from) from.members = from.members.filter((id) => id !== a.id);
  const to = sim.household(hhId)!;
  to.members.push(a.id);
  a.householdId = hhId;
  const home = sim.building(to.homeId);
  if (home) a.settlementId = home.settlementId;
  if (from && from.members.length === 0) dissolveHousehold(sim, from, to);
}

function moveWithDependents(sim: Sim, a: Agent, hhId: number) {
  const from = sim.household(a.householdId)!;
  const deps = from.members.filter((id) => { const m = sim.agent(id); return m && m.parents.includes(a.id) && age(sim, m) < 16; });
  const otherAdults = from.members.filter((id) => { const m = sim.agent(id); return m && id !== a.id && age(sim, m) >= 16; });
  moveToHousehold(sim, a, hhId);
  if (!otherAdults.length) for (const id of deps) moveToHousehold(sim, sim.agent(id)!, hhId);
}

function mergeHouseholds(sim: Sim, from: Household, into: Household) {
  into.purse += from.purse; from.purse = 0;
  for (const g of Object.keys(from.pantry) as (keyof Household['pantry'])[]) into.pantry[g] = (into.pantry[g] ?? 0) + (from.pantry[g] ?? 0);
  into.furniture += from.furniture * 0.5;
  for (const id of from.members.slice()) moveToHousehold(sim, sim.agent(id)!, into.id);
}

function dissolveHousehold(sim: Sim, hh: Household, heir?: Household) {
  const b = sim.building(hh.homeId);
  if (b && b.householdId === hh.id) { b.householdId = -1; b.vacantSince = sim.day; }
  if (heir) { heir.purse += hh.purse; } else sim.s.village.treasury += hh.purse;
  hh.purse = 0; hh.homeId = -1; hh.members = [];
}

export function commissionHome(sim: Sim, hh: Household, causeId: number, sponsor = 'household'): Building | null {
  const s = sim.s;
  if (hh.purse < 70 && sponsor === 'household') return null;
  if (s.buildings.some((b) => !b.built && !b.removed && b.construction?.purpose === `home:${hh.id}`)) return null;
  const st = s.settlements[0];
  const kind = hh.purse > 300 ? 'house' : 'cottage';
  const lot = findLot(s.world, kind, st.cx + sim.rng.int(-6, 6), st.cy + sim.rng.int(-6, 6), { radius: 18 });
  if (!lot) return null;
  const funds = sponsor === 'household' ? Math.min(hh.purse - 15, kind === 'house' ? 260 : 190) : 190;
  if (sponsor === 'household') hh.purse -= funds; else s.village.treasury -= funds;
  const b = placeBuilding(s, sim.rng, kind, lot, { name: `${hh.name} ${kind === 'house' ? 'House' : 'Cottage'}`, built: false, sponsor: `${sponsor}:${hh.id}`, purpose: `home:${hh.id}`, funds });
  sim.addEvent({ cat: 'construction', type: 'commissioned', importance: 2, text: `The ${hh.name} household broke ground on a new ${kind}`, actors: hh.members.slice(0, 2), buildingId: b.id, causes: causeId >= 0 ? [causeId] : [] });
  return b;
}

// ------------------------------------------------------------------ jobs and businesses

function jobMarket(sim: Sim) {
  const s = sim.s;
  for (const biz of s.businesses) {
    if (!biz.open) { biz.hiring = false; continue; }
    const def = BUSINESS_DEFS[biz.kind];
    biz.hiring = biz.employees.length < def.maxWorkers && biz.cash > biz.wage * 5 && biz.daysLosing < 3;
  }
  for (const a of s.agents) {
    if (!a.alive) continue;
    const ag = age(sim, a);
    if (ag < 16 || ag >= RETIRE_AGE || a.occupation === 'retired') continue;
    const biz = sim.business(a.businessId);
    const unpaid = biz && biz.unpaidDays >= 3 && biz.ownerId !== a.id;
    if (a.businessId >= 0 && !unpaid) continue;
    if (sim.rng.chance(0.35)) continue; // people don't re-evaluate every single day
    jobSearch(sim, a, !!unpaid);
  }
}

function jobSearch(sim: Sim, a: Agent, unpaid: boolean) {
  const s = sim.s;
  const hh = sim.household(a.householdId);
  const purse = hh?.purse ?? 0;
  const opts: DecisionOption[] = [];
  for (const biz of s.businesses) {
    if (!biz.open || !biz.hiring || biz.id === a.businessId) continue;
    const def = BUSINESS_DEFS[biz.kind];
    const b = sim.building(biz.buildingId);
    const dist = b ? Math.hypot(b.door.x - a.x, b.door.y - a.y) : 20;
    const owner = sim.agent(biz.ownerId);
    const rel = owner ? relScore(a, owner.id) : 0;
    const rumor = suspicion(a, sim, (ev) => ev.businessId === biz.id && (ev.type === 'shortchanged' || ev.type === 'business_closed' || ev.cat === 'conflict'));
    const factors = [`Wage ${biz.wage.toFixed(0)}c/day`, `${def.skill} skill ${Math.round(a.skills[def.skill])}`];
    if (rel > 15) factors.push(`Gets on with ${owner!.first}`);
    if (rel < -15) factors.push(`Dislikes ${owner!.first}`);
    if (rumor > 0.3) factors.push('Heard troubling rumors');
    opts.push({ key: `job:${biz.id}`, label: `Work at ${biz.name}`, score: 0.6 + biz.wage / 24 + a.skills[def.skill] / 90 + rel / 90 - rumor * 0.6 - dist / 70, factors });
  }
  // start a business?
  const dream = (a.ambitionDetail || '') as BusinessKind;
  const kind: BusinessKind | null = dream && BUSINESS_DEFS[dream] ? dream : bestGap(sim);
  if (kind) {
    const def = BUSINESS_DEFS[kind];
    const gap = marketGap(sim, kind);
    const recentOpening = s.events.slice(-200).some((e) => (e.type === 'business_opened' || (e.type === 'commissioned' && e.text.includes('broke ground on'))) && sim.day - e.day < 6);
    const elder = sim.agent(s.village.elderId);
    const vacantSite = s.buildings.some((b) => b.built && !b.removed && b.businessId < 0 && (b.kind === def.building || (b.kind === 'shop' && ['bakery', 'tavern', 'smithy', 'carpentry', 'store'].includes(kind))) && (kind !== 'farm' || b.householdId < 0));
    const canLoan = !!elder && elder.id !== a.id && s.village.treasury > 350 && vacantSite && purse < def.startup;
    if ((purse >= def.startup || canLoan) && !recentOpening && (gap > 0.3 || kind === dream)) {
      opts.push({ key: `start:${kind}`, label: `Open a ${def.label.toLowerCase()}${canLoan ? ' with a village loan' : ''}`, score: a.traits.ambition * 0.9 + (a.ambition === 'own_business' ? 0.7 : 0) + gap * 0.6 + a.skills[def.skill] / 120 - a.traits.neuroticism * 0.4 - (canLoan ? 0.25 : 0), factors: [`Savings ${Math.round(purse)}c`, gap > 0.5 ? `Village needs a ${def.label.toLowerCase()}` : 'Competition exists', `Ambition: ${a.ambition.replace('_', ' ')}`] });
    }
  }
  const ties = Object.values(a.rel).filter((r) => r.affection > 40).length;
  const hasKids = a.children.some((id) => { const c = sim.agent(id); return c && c.alive && age(sim, c) < 16; });
  opts.push({ key: 'leave', label: 'Leave Westhaven to seek fortune elsewhere', score: a.traits.openness * 0.5 + (a.ambition === 'wanderlust' ? 0.6 : 0) + a.hungryDays * 0.15 + (a.happiness < 35 ? 0.3 : 0) - ties * 0.08 - (hasKids ? 0.6 : 0) - (a.spouseId >= 0 ? 0.6 : 0), factors: [`${ties} close ties`, a.hungryDays ? `${a.hungryDays} hungry days` : 'Restless'] });
  opts.push({ key: 'wait', label: 'Wait for something better', score: 0.35 + (purse > 60 ? 0.25 : 0) - (unpaid ? 0.3 : 0), factors: [purse > 60 ? 'Has savings to fall back on' : 'Low savings'] });
  const choice = deliberate(sim, a, unpaid ? 'Wages unpaid — look for other work?' : 'Looking for work', opts);
  if (choice.startsWith('job:')) {
    const biz = sim.business(+choice.slice(4))!;
    const owner = sim.agent(biz.ownerId);
    // the owner weighs the applicant
    const accept = !owner || relScore(owner, a.id) > -25;
    if (!accept) { sim.remember(a, `Turned away by ${owner!.first}`, -0.4, 0.4, [owner!.id]); return; }
    const prev = sim.business(a.businessId);
    joinJob(sim, a, biz);
    biz.hiring = biz.employees.length < BUSINESS_DEFS[biz.kind].maxWorkers && biz.cash > biz.wage * 6;
    if (owner) { getRel(a, owner.id).fam += 10; getRel(owner, a.id).fam += 10; }
    sim.addEvent({ cat: 'economy', type: 'hired', importance: 1, text: `${fullName(a)} ${prev ? 'left ' + prev.name + ' and ' : ''}took a job at ${biz.name}`, actors: [a.id], businessId: biz.id, buildingId: biz.buildingId, noBeliefs: true });
  } else if (choice.startsWith('start:')) {
    startBusiness(sim, a, choice.slice(6) as BusinessKind);
  } else if (choice === 'leave') {
    emigrate(sim, a, 'to seek fortune beyond the valley');
  }
}

/** 0..1: how much the village lacks this kind of business */
function marketGap(sim: Sim, kind: BusinessKind): number {
  const s = sim.s;
  const pop = s.agents.filter((a) => a.alive).length;
  const count = s.businesses.filter((b) => b.open && b.kind === kind).length;
  const per: Record<BusinessKind, number> = { farm: 12, fishery: 25, lumber: 30, quarry: 40, mine: 45, bakery: 28, tavern: 40, smithy: 45, carpentry: 40, store: 45 };
  const need = pop / per[kind];
  let gap = clamp((need - count) / Math.max(1, need), 0, 1);
  if (kind === 'bakery' && foodPriceIndex(sim) > BASE_PRICE.bread * 1.4) gap += 0.3;
  if (kind === 'farm' && s.village.shortage) gap += 0.4;
  return gap;
}

function bestGap(sim: Sim): BusinessKind | null {
  let best: BusinessKind | null = null, bg = 0.25;
  for (const k of Object.keys(BUSINESS_DEFS) as BusinessKind[]) { const g = marketGap(sim, k); if (g > bg) { bg = g; best = k; } }
  return best;
}

export function startBusiness(sim: Sim, a: Agent, kind: BusinessKind, investor = false): boolean {
  const viaPlayer = investor;
  const s = sim.s;
  const def = BUSINESS_DEFS[kind];
  const hh = sim.household(a.householdId);
  if (!hh) return false;
  // reuse a vacant building of the right kind, or convert an empty shopfront
  let site = s.buildings.find((b) => b.kind === def.building && b.built && !b.removed && b.businessId < 0 && (kind !== 'farm' || b.householdId < 0 || b.householdId === hh.id));
  const indoorConvertible = ['bakery', 'tavern', 'smithy', 'carpentry', 'store'].includes(kind);
  if (!site && indoorConvertible) site = s.buildings.find((b) => b.kind === 'shop' && b.built && !b.removed && b.businessId < 0);
  const name = businessName(sim, kind, a);
  if (site) {
    let capital = Math.min(hh.purse * 0.7, def.startup);
    let loan = 0;
    const elder = sim.agent(s.village.elderId);
    if (capital < def.startup * 0.6 && elder && elder.id !== a.id && s.village.treasury > 350) {
      const yes = deliberate(sim, elder, `${a.first} asks for a loan to open a ${def.label.toLowerCase()}`, [
        { key: 'grant', label: 'Lend from the treasury', score: 0.45 + elder.traits.agreeableness * 0.3 + relScore(elder, a.id) / 80 + marketGap(sim, kind) * 0.5, factors: [`Treasury ${Math.round(s.village.treasury)}c`, `${a.first}'s ${def.skill} skill ${Math.round(a.skills[def.skill])}`] },
        { key: 'refuse', label: 'Refuse', score: 0.5 + elder.traits.conscientiousness * 0.3 - relScore(elder, a.id) / 120, factors: ['Risky'] },
      ]);
      if (yes !== 'grant') { sim.remember(a, `${elder.first} refused me a loan`, -0.4, 0.5, [elder.id]); getRel(a, elder.id).trust -= 6; return false; }
      loan = def.startup - capital;
      s.village.treasury -= loan;
    }
    hh.purse -= capital;
    capital += loan;
    if (site.kind === 'shop') { site.kind = def.building; s.world.rev++; }
    site.name = name; site.vacantSince = -1;
    const biz = newBusiness(sim, kind, a.id, site.id, name, capital);
    biz.debt = loan;
    if (viaPlayer) biz.employees = []; else joinJob(sim, a, biz);
    if (kind === 'farm') claimFields(sim, biz, site);
    const ev = sim.addEvent({ cat: 'economy', type: 'business_opened', importance: 3, text: `${fullName(a)} opened ${name}`, detail: loan ? `${a.first} borrowed ${Math.round(loan)} coins from the village to get started.` : `${a.first} put ${Math.round(capital)} coins into the venture.`, actors: [a.id], businessId: biz.id, buildingId: site.id });
    sim.remember(a, `Opened ${name}`, 0.9, 1, [], ev.id);
    if (a.decisions[0]) a.decisions[0].eventId = ev.id;
    a.reputation = clamp(a.reputation + 4, 0, 100);
    return true;
  }
  // commission a new building
  const target = resourceTarget(sim, kind);
  const lot = findLot(s.world, def.building, target[0], target[1], { radius: 16 });
  if (!lot || hh.purse < def.startup * 0.6) return false;
  const funds = Math.min(hh.purse * 0.75, def.startup * 1.3);
  hh.purse -= funds;
  const b = placeBuilding(s, sim.rng, def.building, lot, { name, built: false, sponsor: `household:${hh.id}`, purpose: `biz:${kind}:${a.id}`, funds });
  const ev = sim.addEvent({ cat: 'construction', type: 'commissioned', importance: 2, text: `${fullName(a)} broke ground on ${name}`, actors: [a.id], buildingId: b.id, data: viaPlayer ? { investor: 1 } : {} });
  if (a.decisions[0]) a.decisions[0].eventId = ev.id;
  return true;
}

function resourceTarget(sim: Sim, kind: BusinessKind): [number, number] {
  const s = sim.s;
  const w = s.world;
  const st = s.settlements[0];
  const find = (pred: (t: (typeof w.tiles)[number]) => boolean): [number, number] | null => {
    let best: [number, number] | null = null, bd = Infinity;
    for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
      if (!pred(w.tiles[y * w.w + x])) continue;
      const d = Math.hypot(x - st.cx, y - st.cy) + sim.rng.range(0, 6);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    return best;
  };
  switch (kind) {
    case 'lumber': return find((t) => t.tree > 0 && t.res > 20) ?? [st.cx, st.cy];
    case 'quarry': return find((t) => t.t === 'rock' && t.res > 0) ?? [st.cx, st.cy];
    case 'mine': return find((t) => t.t === 'ore' && t.res > 0) ?? [st.cx, st.cy];
    case 'farm': return find((t) => t.t === 'farmland' && t.owner < 0) ?? [st.cx - 10, st.cy + 10];
    default: return [st.cx + sim.rng.int(-5, 5), st.cy + sim.rng.int(-5, 5)];
  }
}

export function claimFields(sim: Sim, biz: Business, site: Building) {
  const w = sim.s.world;
  const want = 20;
  const cands: [number, number][] = [];
  for (let y = site.y - 9; y <= site.y + 9; y++) for (let x = site.x - 9; x <= site.x + 9; x++) {
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
    const t = w.tiles[y * w.w + x];
    if (t.b >= 0 || t.owner >= 0) continue;
    if (t.t === 'farmland' || ((t.t === 'grass' || t.t === 'meadow') && !t.tree)) cands.push([x, y]);
  }
  cands.sort((p, q) => {
    const tp = w.tiles[p[1] * w.w + p[0]], tq = w.tiles[q[1] * w.w + q[0]];
    return (tp.t === 'farmland' ? -6 : 0) + Math.hypot(p[0] - site.x, p[1] - site.y) - ((tq.t === 'farmland' ? -6 : 0) + Math.hypot(q[0] - site.x, q[1] - site.y));
  });
  for (const [x, y] of cands.slice(0, want)) {
    const t = w.tiles[y * w.w + x];
    t.t = 'farmland'; t.owner = biz.id; t.deco = 6; t.fert = Math.max(t.fert, 0.6);
    biz.fields.push(y * w.w + x);
  }
  w.rev++;
}

function businessName(sim: Sim, kind: BusinessKind, a: Agent): string {
  const n = a.last;
  switch (kind) {
    case 'farm': return `${n} Farm`;
    case 'fishery': return `${n} Fishery`;
    case 'lumber': return `${n} Timber`;
    case 'quarry': return `${n} Quarry`;
    case 'mine': return `${n} Ironworks`;
    case 'bakery': return `${n} Bakery`;
    case 'tavern': return sim.rng.pick(['The Gilded Goose', 'The Fiddler\'s Rest', 'The Mossy Stump', 'The Lantern & Oar', `${n}'s Alehouse`]);
    case 'smithy': return `${n} Forge`;
    case 'carpentry': return `${n} Joinery`;
    case 'store': return `${n} Mercantile`;
  }
}

function businessReviews(sim: Sim) {
  const s = sim.s;
  for (const biz of s.businesses) {
    if (!biz.open) continue;
    const owner = sim.agent(biz.ownerId);
    if (!owner || !owner.alive) { closeBusiness(sim, biz, 'It had no owner'); continue; }
    const def = BUSINESS_DEFS[biz.kind];
    const staff = biz.employees.filter((id) => id !== owner.id);
    const t = owner.traits;
    const seasonal = biz.kind === 'farm' || biz.kind === 'fishery';
    if (biz.daysLosing >= (seasonal ? 6 : 3) || biz.cash < 0 || biz.unpaidDays > 0) {
      if (sim.rng.chance(0.4)) continue;
      const opts: DecisionOption[] = [];
      const f = [`Losing money ${biz.daysLosing} days running`, `Cash ${Math.round(biz.cash)}c`];
      if (def.sellsRetail.length) opts.push({ key: 'cut_prices', label: 'Cut prices to win customers', score: 0.45 + owner.skills.trade / 150, factors: f });
      if (staff.length && biz.wage > def.wage * 0.85) opts.push({ key: 'cut_wages', label: 'Cut wages', score: t.conscientiousness * 0.5 + (1 - t.agreeableness) * 0.6, factors: [...f, `${staff.length} on the payroll`] });
      if (staff.length && biz.daysLosing >= 4) opts.push({ key: 'lay_off', label: 'Let a worker go', score: (1 - t.agreeableness) * 0.7 + biz.daysLosing * 0.05 + (biz.cash < 0 ? 0.3 : 0), factors: f });
      const elder = sim.agent(s.village.elderId);
      if (elder && s.village.treasury > 180 && elder.id !== owner.id && biz.debt <= 0) opts.push({ key: 'loan', label: `Ask ${elder.first} for a village loan`, score: 0.35 + (owner.rel[elder.id]?.trust ?? 0) / 100, factors: [`Treasury holds ${Math.round(s.village.treasury)}c`] });
      if (biz.daysLosing >= (seasonal ? 10 : 6) || biz.cash < -25) opts.push({ key: 'close', label: 'Close the business', score: t.neuroticism * 0.5 + biz.daysLosing * 0.05 + (biz.cash < -30 ? 0.6 : 0) - t.ambition * 0.4 - (owner.ambition === 'own_business' ? 0.3 : 0) - (seasonal ? 0.3 : 0), factors: f });
      opts.push({ key: 'persevere', label: 'Hold on — things will turn', score: t.ambition * 0.7 + 0.25 - biz.daysLosing * 0.03, factors: ['Optimism'] });
      const choice = deliberate(sim, owner, `${biz.name} is struggling`, opts);
      if (choice === 'cut_prices') for (const g of def.sellsRetail) biz.prices[g] = (biz.prices[g] ?? BASE_PRICE[g]) * 0.88;
      if (choice === 'cut_wages') {
        biz.wage = Math.max(def.wage * 0.6, biz.wage * 0.85);
        for (const id of staff) { const e = sim.agent(id); if (e) { getRel(e, owner.id).trust -= 6; sim.remember(e, `${owner.first} cut wages`, -0.4, 0.5, [owner.id]); } }
        sim.addEvent({ cat: 'economy', type: 'wage_cut', importance: 2, text: `${fullName(owner)} cut wages at ${biz.name} to ${biz.wage.toFixed(0)} coins a day`, actors: [owner.id, ...staff], businessId: biz.id, buildingId: biz.buildingId });
      }
      if (choice === 'lay_off') {
        // keep the people they like and who are skilled
        const victim = staff.map((id) => sim.agent(id)!).filter(Boolean).sort((x, y) => (relScore(owner, x.id) + x.skills[def.skill]) - (relScore(owner, y.id) + y.skills[def.skill]))[0];
        if (victim) {
          leaveJob(sim, victim);
          getRel(victim, owner.id).trust -= 15; getRel(victim, owner.id).rivalry += 10;
          const ev = sim.addEvent({ cat: 'economy', type: 'laid_off', importance: 2, text: `${fullName(owner)} let ${fullName(victim)} go from ${biz.name}`, actors: [owner.id, victim.id], businessId: biz.id, buildingId: biz.buildingId });
          sim.remember(victim, `Laid off by ${owner.first}`, -0.7, 0.8, [owner.id], ev.id);
        }
      }
      if (choice === 'loan') {
        const elder = sim.agent(s.village.elderId)!;
        const yes = deliberate(sim, elder, `${owner.first} asks for a loan for ${biz.name}`, [
          { key: 'grant', label: 'Grant a loan from the treasury', score: 0.4 + elder.traits.agreeableness * 0.5 + relScore(elder, owner.id) / 80, factors: [`Treasury ${Math.round(s.village.treasury)}c`] },
          { key: 'refuse', label: 'Refuse', score: 0.4 + elder.traits.conscientiousness * 0.4 - relScore(elder, owner.id) / 120, factors: ['Prudence'] },
        ]);
        if (yes === 'grant') {
          const amt = Math.min(80, s.village.treasury * 0.25);
          s.village.treasury -= amt; biz.cash += amt; biz.debt += amt; biz.daysLosing = Math.max(0, biz.daysLosing - 3);
          getRel(owner, elder.id).trust += 10;
          sim.addEvent({ cat: 'politics', type: 'loan', importance: 2, text: `${fullName(elder)} lent ${biz.name} ${Math.round(amt)} coins from the treasury`, actors: [elder.id, owner.id], businessId: biz.id, buildingId: biz.buildingId });
        } else {
          getRel(owner, elder.id).trust -= 8;
          sim.remember(owner, `${elder.first} refused a loan`, -0.4, 0.5, [elder.id]);
        }
      }
      if (choice === 'close') {
        const ev = closeBusiness(sim, biz, `${owner.first} could no longer keep it afloat after ${biz.daysLosing} losing days`);
        if (ev && owner.decisions[0]) owner.decisions[0].eventId = ev.id;
        sim.remember(owner, `Closed ${biz.name}`, -0.8, 1, [], ev?.id ?? -1);
      }
      continue;
    }
    // prospering: generous owners share gains (judged on the week's takings, since profits are drawn out daily)
    const week = biz.ledger.slice(-7).reduce((tt, l) => tt + l.income - l.expense, 0);
    if (week > biz.wage * staff.length * 2.5 + 40 && biz.wage < def.wage * 1.6 && staff.length && sim.rng.chance(0.15)) {
      const choice = deliberate(sim, owner, `${biz.name} is doing well`, [
        { key: 'raise', label: 'Raise wages', score: t.agreeableness * 0.8 + (owner.orgs.length ? 0.1 : 0) + Math.min(0.3, week / 1500), factors: [`${Math.round(week)}c profit this week`, `${staff.length} on the payroll`] },
        { key: 'keep', label: 'Keep the profits', score: t.ambition * 0.6 + (1 - t.agreeableness) * 0.4, factors: ['Saving for a rainy day'] },
      ]);
      if (choice === 'raise') {
        biz.wage = Math.min(def.wage * 1.6, biz.wage * 1.1);
        for (const id of staff) { const e = sim.agent(id); if (e) { getRel(e, owner.id).trust += 6; getRel(e, owner.id).affection += 4; } }
        sim.addEvent({ cat: 'economy', type: 'wage_raise', importance: 2, text: `${fullName(owner)} raised wages at ${biz.name}`, actors: [owner.id, ...staff], businessId: biz.id, buildingId: biz.buildingId });
      }
    }
  }
}

// ------------------------------------------------------------------ housing & migration

function housing(sim: Sim) {
  const s = sim.s;
  const vacant = vacantHomes(sim);
  for (const a of s.agents) {
    if (!a.alive || !vacant.length) continue;
    const ag = age(sim, a);
    if (ag < 20) continue;
    const hh = sim.household(a.householdId);
    if (!hh) continue;
    const parentsHere = a.parents.some((p) => hh.members.includes(p));
    const home = sim.building(hh.homeId);
    const crowded = home ? hh.members.length > home.capacity : true;
    if (!parentsHere && !crowded && home) continue;
    if (sim.rng.chance(0.8)) continue;
    const spouse = a.spouseId >= 0 ? sim.agent(a.spouseId) : undefined;
    const target = vacant[0];
    const moveScore = a.traits.openness * 0.4 + (crowded ? 0.6 : 0) + (ag > 24 ? 0.3 : 0) + (spouse ? 0.4 : 0) + (!home ? 1 : 0);
    const choice = deliberate(sim, a, 'Whether to move out', [
      { key: 'move', label: `Move into the empty ${BUILDING_LABEL[target.kind].toLowerCase()}`, score: moveScore, factors: [crowded ? 'Home is crowded' : 'Wants independence', `Age ${Math.floor(ag)}`] },
      { key: 'stay', label: 'Stay with family', score: 0.6 + a.traits.agreeableness * 0.2 - (hh.purse < 20 ? 0 : 0.1), factors: ['Comfort of family'] },
    ]);
    if (choice !== 'move') continue;
    vacant.shift();
    const nh = newHousehold(sim, a.last, target.id);
    const share = Math.min(hh.purse * 0.3, 50);
    hh.purse -= share; nh.purse += share;
    moveToHousehold(sim, a, nh.id);
    if (spouse && spouse.householdId === hh.id) moveToHousehold(sim, spouse, nh.id);
    for (const cid of a.children) { const c = sim.agent(cid); if (c && c.alive && age(sim, c) < 16 && c.householdId === hh.id) moveToHousehold(sim, c, nh.id); }
    const st = s.settlements.find((x) => x.id === target.settlementId);
    const away = st && st.id !== 0;
    sim.addEvent({ cat: away ? 'migration' : 'family', type: 'moved_out', importance: away ? 2 : 1, text: `${fullName(a)} moved into a home of ${possessive(a)} own${away ? ` in ${st!.name}` : ''}`, actors: [a.id], buildingId: target.id });
  }
}

function upgradeHomes(sim: Sim) {
  const s = sim.s;
  // wealthy, ambitious households invest in new ventures that employ others
  if (dayOfSeason(sim.day) === 4) for (const hh of s.households) {
    if (!hh.members.length || hh.purse < 520) continue;
    const head = hh.members.map((id) => sim.agent(id)!).filter((m) => m && age(sim, m) >= 25 && age(sim, m) < RETIRE_AGE).sort((x, y) => y.traits.ambition - x.traits.ambition)[0];
    if (!head) continue;
    const kind = bestGap(sim);
    if (!kind) continue;
    const def = BUSINESS_DEFS[kind];
    const choice = deliberate(sim, head, 'What to do with the family savings', [
      { key: 'invest', label: `Back a new ${def.label.toLowerCase()}`, score: head.traits.ambition * 0.8 + (head.ambition === 'wealth' || head.ambition === 'own_business' ? 0.4 : 0) + marketGap(sim, kind) * 0.5, factors: [`Savings ${Math.round(hh.purse)}c`, `Village needs a ${def.label.toLowerCase()}`] },
      { key: 'hold', label: 'Keep the money safe', score: 0.6 + head.traits.neuroticism * 0.3, factors: ['Caution'] },
    ]);
    if (choice === 'invest') startBusiness(sim, head, kind, true);
  }
  for (const hh of s.households) {
    if (!hh.members.length || hh.purse < 380 || !sim.rng.chance(0.08)) continue;
    const home = sim.building(hh.homeId);
    if (home && home.kind === 'house' && hh.members.length <= home.capacity) continue;
    const head = sim.agent(hh.members[0]);
    if (!head) continue;
    const choice = deliberate(sim, head, 'Whether to build a finer home', [
      { key: 'build', label: 'Commission a new house', score: 0.5 + hh.purse / 800 + head.traits.ambition * 0.3, factors: [`Savings ${Math.round(hh.purse)}c`, home ? `Lives in a ${BUILDING_LABEL[home.kind].toLowerCase()}` : 'No home'] },
      { key: 'save', label: 'Keep saving', score: 0.6 + head.traits.conscientiousness * 0.3, factors: ['Prudence'] },
    ]);
    if (choice === 'build') commissionHome(sim, hh, -1);
  }
}

/** Families and close friends help each other through hard times. */
function mutualAid(sim: Sim) {
  const s = sim.s;
  if (sim.day % 2) return;
  const needy = s.households.filter((h) => h.members.length && h.purse < 12 && pantryFood(h) < h.members.length);
  if (!needy.length) return;
  for (const giverHH of s.households) {
    if (!giverHH.members.length || giverHH.purse < 140) continue;
    for (const gid of giverHH.members) {
      const g = sim.agent(gid);
      if (!g || age(sim, g) < 18) continue;
      let best: Household | null = null, bestBond = 35;
      let target: Agent | null = null;
      for (const h of needy) {
        if (h === giverHH) continue;
        for (const mid of h.members) {
          const r = g.rel[mid];
          if (!r) continue;
          const bond = r.affection + (r.tag === 'family' ? 30 : 0) + r.trust * 0.3;
          if (bond > bestBond) { bestBond = bond; best = h; target = sim.agent(mid) ?? null; }
        }
      }
      if (!best || !target) continue;
      const recent = s.events.slice(-400).filter((e) => e.type === 'aid' && e.actors[0] === g.id);
      if (recent.some((e) => sim.day - e.day < 7)) continue;
      const repeat = recent.some((e) => e.actors[1] !== undefined && sim.agent(e.actors[1])?.householdId === best!.id);
      const amt = Math.round(Math.min(giverHH.purse * 0.15, 15 + best.members.length * 8));
      const choice = deliberate(sim, g, `Whether to help ${target.first}'s household`, [
        { key: 'give', label: `Give ${target.first}'s family ${amt} coins`, score: 0.3 + g.traits.agreeableness * 0.8 + bestBond / 120, factors: [`${target.first}'s family is going hungry`, `Bond ${Math.round(bestBond)}`] },
        { key: 'keep', label: 'Keep the money', score: 0.5 + (1 - g.traits.agreeableness) * 0.5 + g.traits.ambition * 0.2, factors: [`Own savings ${Math.round(giverHH.purse)}c`] },
      ]);
      if (choice !== 'give') continue;
      giverHH.purse -= amt; best.purse += amt;
      for (const mid of best.members) { const m = sim.agent(mid); if (m) { const r = getRel(m, g.id); r.affection = clamp(r.affection + 8, -100, 100); r.trust = clamp(r.trust + 6, -100, 100); } }
      g.reputation = clamp(g.reputation + 2, 0, 100);
      sim.addEvent({ cat: 'social', type: 'aid', importance: repeat ? 1 : 2, text: `${fullName(g)} gave ${amt} coins to help the struggling ${best.name} household`, actors: [g.id, target.id], x: Math.round(g.x), y: Math.round(g.y) });
      sim.remember(target, `${g.first} helped us when we were hungry`, 0.6, 0.8, [g.id]);
      needy.splice(needy.indexOf(best), 1);
      break;
    }
    if (!needy.length) break;
  }
}

/** Wages follow the labour market each week. */
function wageDrift(sim: Sim) {
  const s = sim.s;
  if (dayOfSeason(sim.day) !== 6) return;
  const ad = adults(sim).filter((a) => age(sim, a) < RETIRE_AGE && a.occupation !== 'retired');
  const unemp = ad.filter((a) => a.occupation === 'unemployed').length / Math.max(1, ad.length);
  for (const biz of s.businesses) {
    if (!biz.open) continue;
    const def = BUSINESS_DEFS[biz.kind];
    const week = biz.ledger.slice(-7).reduce((t, l) => t + l.income - l.expense, 0);
    if (unemp < 0.12 && week > 0) biz.wage = Math.min(def.wage * 1.7, biz.wage * 1.04);
    else if (unemp > 0.25) biz.wage = Math.max(def.wage * 0.7, biz.wage * 0.98);
  }
}

function migration(sim: Sim) {
  upgradeHomes(sim);
  mutualAid(sim);
  wageDrift(sim);
  const s = sim.s;
  const day = sim.day;
  // arrivals: prosperity and empty homes draw newcomers
  if (dayOfSeason(day) === 5) {
    const vacant = vacantHomes(sim);
    const happy = avgHappiness(sim);
    if (vacant.length && happy > 45 && !s.village.shortage && sim.rng.chance(0.35 + vacant.length * 0.08)) newcomers(sim, vacant[0].id, -1);
  }
}

export function newcomers(sim: Sim, homeId: number, causeId: number, size?: number) {
  const s = sim.s;
  const r = sim.rng;
  const last = r.pick(SURNAMES.filter((n) => !s.households.some((h) => h.name === n && h.members.length)));
  const hh = newHousehold(sim, last, homeId);
  hh.purse = r.range(40, 140);
  hh.pantry = { grain: 4, produce: 3 };
  const n = size ?? r.pick([1, 2, 2, 3, 4]);
  const home = sim.building(homeId)!;
  const members: Agent[] = [];
  const a1 = makeAgent(s, r, { last, ageYears: r.int(20, 45), householdId: hh.id, origin: 'newcomer' });
  members.push(a1);
  if (n >= 2) {
    const a2 = makeAgent(s, r, { last, ageYears: clamp(ageOf(a1.birthDay, sim.day) + r.int(-5, 5), 18, 60), householdId: hh.id, origin: 'newcomer', sex: a1.sex === 'f' ? 'm' : 'f' });
    a1.spouseId = a2.id; a2.spouseId = a1.id;
    members.push(a2);
    for (let i = 2; i < n; i++) {
      const kid = makeAgent(s, r, { last, ageYears: r.int(1, 13), householdId: hh.id, origin: 'newcomer', parents: [a1.id, a2.id], traits: blendTraits(r, a1.traits, a2.traits) });
      kid.occupation = 'child';
      a1.children.push(kid.id); a2.children.push(kid.id);
      members.push(kid);
    }
  }
  for (const m of members) {
    m.x = home.door.x; m.y = home.door.y;
    if (m.occupation !== 'child') {
      const amb = pickAmbition(r, m, sim.day); m.ambition = amb.kind; m.ambitionDetail = amb.detail;
      const sk = r.pick(['farming', 'fishing', 'woodcraft', 'masonry', 'smithing', 'cooking', 'trade', 'carpentry'] as const);
      m.skills[sk] = r.int(30, 65);
    }
    s.agents.push(m);
    hh.members.push(m.id);
  }
  for (const m of members) for (const o of members) if (m !== o) {
    const rr = getRel(m, o.id); rr.tag = m.spouseId === o.id ? 'spouse' : 'family'; rr.affection = r.range(45, 85); rr.trust = r.range(40, 80); rr.fam = 80;
  }
  const ev = sim.addEvent({ cat: 'migration', type: 'arrival', importance: 2, text: n === 1 ? `${fullName(a1)} arrived to make a new life in ${s.village.name}` : `The ${last} family (${n}) arrived to settle in ${s.village.name}`, actors: members.map((m) => m.id), buildingId: homeId, causes: causeId >= 0 ? [causeId] : [] });
  for (const m of members) sim.remember(m, `Arrived in ${s.village.name}`, 0.4, 0.7, [], ev.id);
  return members;
}

export function emigrate(sim: Sim, a: Agent, why: string) {
  const s = sim.s;
  const hh = sim.household(a.householdId);
  const leaving = [a];
  if (hh) {
    // dependants and spouse go too
    for (const id of hh.members) {
      const m = sim.agent(id);
      if (!m || m === a) continue;
      if (m.id === a.spouseId || (m.parents.includes(a.id) && age(sim, m) < 16)) leaving.push(m);
    }
  }
  const ev = sim.addEvent({ cat: 'migration', type: 'departure', importance: 2, text: leaving.length > 1 ? `${fullName(a)} left ${s.village.name} with ${leaving.length - 1} family member${leaving.length > 2 ? 's' : ''}, ${why}` : `${fullName(a)} left ${s.village.name} ${why}`, actors: leaving.map((m) => m.id), x: Math.round(a.x), y: Math.round(a.y) });
  for (const m of leaving) {
    const biz = s.businesses.find((b) => b.open && b.ownerId === m.id);
    if (biz) succession(sim, biz, m, 'left', ev.id);
    leaveJob(sim, m);
    for (const o of s.agents) if (o.alive && o.rel[m.id]?.affection > 40 && !leaving.includes(o)) sim.remember(o, `Said goodbye to ${m.first}`, -0.4, 0.5, [m.id], ev.id);
    if (o_partner(sim, m)) { const p = sim.agent(m.partnerId)!; p.partnerId = -1; getRel(p, m.id).tag = 'ex'; }
    m.alive = false; m.deathCause = 'moved away'; m.deathDay = sim.day; m.action = null; m.path = [];
    if (hh) hh.members = hh.members.filter((id) => id !== m.id);
  }
  if (hh && hh.members.length === 0) dissolveHousehold(sim, hh);
  else if (hh) orphanCheck(sim, hh);
  if (s.village.elderId === a.id) { s.village.elderId = -1; s.village.nextElection = sim.day + 4; }
}
const o_partner = (sim: Sim, m: Agent) => m.partnerId >= 0 && !!sim.agent(m.partnerId);

// ------------------------------------------------------------------ politics

export function avgHappiness(sim: Sim) {
  const ad = adults(sim);
  return ad.length ? ad.reduce((t, a) => t + a.happiness, 0) / ad.length : 50;
}

function politics(sim: Sim) {
  const s = sim.s;
  const v = s.village;
  const day = sim.day;
  const elder = sim.agent(v.elderId);
  // elder stipend
  if (elder?.alive && v.treasury > 10) { v.treasury -= 4; const hh = sim.household(elder.householdId); if (hh) hh.purse += 4; }
  // candidates declare three days ahead
  if (v.nextElection - day === 3) declareCandidates(sim);
  if (day >= v.nextElection) election(sim);
  // weekly policy review
  if (elder?.alive && dayOfSeason(day) === 1) elderPolicy(sim, elder);
  movements(sim);
}

function declareCandidates(sim: Sim) {
  const s = sim.s;
  const v = s.village;
  const ad = adults(sim).filter((a) => age(sim, a) < 80);
  const pool: { a: Agent; score: number }[] = [];
  for (const a of ad) {
    const lead = a.skills.leadership / 100;
    const want = (a.ambition === 'leadership' ? 0.7 : 0) + a.traits.ambition * 0.4 + a.traits.extraversion * 0.3 + lead * 0.6 + (a.id === v.elderId ? 0.5 : 0) + (a.orgs.some((o) => s.orgs[o]?.kind === 'movement' && s.orgs[o].leaderId === a.id) ? 0.8 : 0);
    if (want > 1.0) pool.push({ a, score: want + sim.rng.range(0, 0.3) });
  }
  pool.sort((x, y) => y.score - x.score);
  const chosen = pool.slice(0, 3).map((p) => p.a);
  const incumbent = sim.agent(v.elderId);
  if (incumbent?.alive && !chosen.includes(incumbent) && age(sim, incumbent) < 80) chosen.unshift(incumbent);
  if (chosen.length < 2) {
    const extra = ad.filter((a) => !chosen.includes(a)).sort((x, y) => y.skills.leadership + y.reputation - (x.skills.leadership + x.reputation))[0];
    if (extra) chosen.push(extra);
  }
  v.candidates = chosen.map((c) => c.id);
  for (const c of chosen) deliberate(sim, c, 'Whether to stand for elder', [{ key: 'run', label: 'Stand for elder', score: 1, factors: [`Leadership ${Math.round(c.skills.leadership)}`, `Reputation ${Math.round(c.reputation)}`] }]);
  const hall = s.buildings.find((b) => b.kind === 'hall');
  sim.addEvent({ cat: 'politics', type: 'candidates', importance: 2, text: `${chosen.map((c) => fullName(c)).join(', ')} will stand for elder in three days`, actors: chosen.map((c) => c.id), buildingId: hall?.id ?? -1 });
}

function election(sim: Sim) {
  const s = sim.s;
  const v = s.village;
  if (!v.candidates.length) declareCandidates(sim);
  const cands = v.candidates.map((id) => sim.agent(id)!).filter((c) => c && c.alive);
  if (!cands.length) { v.nextElection = sim.day + DAYS_PER_YEAR; return; }
  const votes = new Map<number, number>();
  const happy = avgHappiness(sim);
  const incumbentEffect = (happy - 50) * 0.6 - (v.shortage ? 12 : 0) - Math.max(0, v.taxRate - 0.1) * 120;
  for (const voter of adults(sim)) {
    let best = cands[0], bs = -Infinity;
    for (const c of cands) {
      let sc = c.id === voter.id ? 60 : relScore(voter, c.id);
      if (voter.parents.includes(c.id) || c.parents.includes(voter.id) || voter.spouseId === c.id) sc += 30;
      if (c.id === v.elderId) sc += incumbentEffect * (voter.happiness < 45 ? 1.4 : 1);
      sc -= suspicion(voter, sim, (ev) => ev.type === 'embezzlement' && (ev.actors.includes(c.id))) * 35;
      // rumors may pin blame on the wrong person
      for (const b of voter.beliefs) { const ev = s.events[b.eventId]; if (ev?.type === 'embezzlement' && b.distorted && b.claim.startsWith(`${c.first} ${c.last}`)) sc -= b.confidence * 30; }
      sc += (c.reputation - 50) * 0.3 + electionFavor(s, c.id) + sim.rng.normal(0, 8);
      if (sc > bs) { bs = sc; best = c; }
    }
    votes.set(best.id, (votes.get(best.id) ?? 0) + 1);
  }
  const ranked = cands.map((c) => ({ c, n: votes.get(c.id) ?? 0 })).sort((x, y) => y.n - x.n);
  const winner = ranked[0].c;
  const total = ranked.reduce((t, x) => t + x.n, 0);
  const prev = v.elderId;
  v.elderId = winner.id; v.lastElection = sim.day; v.nextElection = sim.day + DAYS_PER_YEAR; v.candidates = [];
  const hall = s.buildings.find((b) => b.kind === 'hall');
  const ev = sim.addEvent({
    cat: 'politics', type: 'elected', importance: prev === winner.id ? 3 : 4,
    text: prev === winner.id ? `${fullName(winner)} was re-elected elder with ${ranked[0].n} of ${total} votes` : `${fullName(winner)} was elected elder of ${s.village.name} with ${ranked[0].n} of ${total} votes`,
    detail: ranked.map((x) => `${x.c.first} ${x.c.last}: ${x.n}`).join(' · '), actors: ranked.map((x) => x.c.id), buildingId: hall?.id ?? -1,
    data: Object.fromEntries(ranked.map((x) => [x.c.id, x.n])),
  });
  winner.skills.leadership = clamp(winner.skills.leadership + 5, 0, 100);
  winner.reputation = clamp(winner.reputation + 6, 0, 100);
  sim.remember(winner, 'Won the election', 0.9, 1, [], ev.id);
  for (const x of ranked.slice(1)) sim.remember(x.c, 'Lost the election', -0.5, 0.7, [winner.id], ev.id);
  // movements dissolve once they get their vote
  for (const o of s.orgs) if (o.kind === 'movement' && o.dissolvedDay < 0) { o.dissolvedDay = sim.day; for (const id of o.members) { const m = sim.agent(id); if (m) m.orgs = m.orgs.filter((x) => x !== o.id); } }
}

function elderPolicy(sim: Sim, elder: Agent) {
  const s = sim.s;
  const v = s.village;
  const t = elder.traits;
  const happy = avgHappiness(sim);
  const hungry = s.households.filter((h) => h.members.length && pantryFood(h) < h.members.length * 0.5 && h.purse < 15).length;
  const homeless = s.households.filter((h) => h.members.length && (h.homeId < 0 || !sim.building(h.homeId)?.built)).length;
  const crowded = s.households.filter((h) => { const b = sim.building(h.homeId); return h.members.length && b && h.members.length > b.capacity; }).length;
  const opts: DecisionOption[] = [];
  const base = [`Treasury ${Math.round(v.treasury)}c`, `Mood of the village ${Math.round(happy)}`];
  if (hungry || v.shortage) opts.push({ key: 'relief', label: 'Hand out food from the village stores', score: 0.6 + t.agreeableness * 0.6 + hungry * 0.1, factors: [...base, `${hungry} hungry households`] });
  if (v.taxRate > 0.03) opts.push({ key: 'lower_tax', label: 'Lower taxes', score: (happy < 45 ? 0.5 : 0.1) + (v.treasury > 900 ? 0.6 : 0) + t.agreeableness * 0.2, factors: [...base, `Tax ${(v.taxRate * 100).toFixed(0)}%`] });
  if (v.taxRate < 0.22) opts.push({ key: 'raise_tax', label: 'Raise taxes', score: (v.treasury < 150 ? 0.7 : 0) + t.conscientiousness * 0.3 + (1 - t.agreeableness) * 0.3 - (happy < 40 ? 0.4 : 0), factors: [...base, `Tax ${(v.taxRate * 100).toFixed(0)}%`] });
  if ((homeless || crowded) && v.treasury > 260 && !s.buildings.some((b) => !b.built && !b.removed && b.construction?.sponsor === 'village')) opts.push({ key: 'build_house', label: 'Build a house for families in need', score: 0.5 + t.agreeableness * 0.4 + (homeless + crowded) * 0.15, factors: [...base, `${homeless} homeless, ${crowded} crowded`] });
  if (v.treasury > 650 && vacantHomes(sim).length === 0 && !s.buildings.some((b) => !b.built && !b.removed && b.construction?.sponsor === 'village')) opts.push({ key: 'grow', label: 'Build a cottage to welcome new families', score: 0.4 + t.openness * 0.4 + t.ambition * 0.2 + (v.treasury - 650) / 1500, factors: [...base, 'No empty homes'] });
  if (v.treasury > 220 && happy < 62 && v.festivalDay < sim.day) opts.push({ key: 'festival', label: 'Hold a festival on the rest day', score: t.extraversion * 0.6 + t.agreeableness * 0.3 + (62 - happy) / 50, factors: base });
  if (t.honesty < 0.38 && v.treasury > 220) opts.push({ key: 'embezzle', label: 'Quietly help themselves to the treasury', score: (1 - t.honesty) * 1.0 + t.ambition * 0.4 - t.conscientiousness * 0.3 - 0.2, factors: ['No one checks the books', `Treasury ${Math.round(v.treasury)}c`] });
  opts.push({ key: 'none', label: 'Leave things as they are', score: 0.45 + (1 - t.openness) * 0.2, factors: base });
  const choice = deliberate(sim, elder, 'Weekly council', opts);
  const hall = s.buildings.find((b) => b.kind === 'hall');
  const loc = { buildingId: hall?.id ?? -1 };
  let ev = null;
  switch (choice) {
    case 'relief': v.reliefDays = 3; ev = sim.addEvent({ cat: 'politics', type: 'policy', importance: 2, text: `${fullName(elder)} ordered food handed out to hungry families`, actors: [elder.id], ...loc }); elder.reputation += 3; break;
    case 'lower_tax': v.taxRate = Math.max(0.02, v.taxRate - 0.03); ev = sim.addEvent({ cat: 'politics', type: 'policy', importance: 2, text: `${fullName(elder)} lowered the market tax to ${(v.taxRate * 100).toFixed(0)}%`, actors: [elder.id], ...loc }); break;
    case 'raise_tax': v.taxRate = Math.min(0.25, v.taxRate + 0.03); ev = sim.addEvent({ cat: 'politics', type: 'policy', importance: 2, text: `${fullName(elder)} raised the market tax to ${(v.taxRate * 100).toFixed(0)}%`, actors: [elder.id], ...loc }); break;
    case 'build_house': {
      const needy = s.households.find((h) => h.members.length && (h.homeId < 0 || !sim.building(h.homeId)?.built)) ?? s.households.find((h) => { const b = sim.building(h.homeId); return h.members.length && b && h.members.length > b.capacity; });
      const st = s.settlements[0];
      const lot = findLot(s.world, 'house', st.cx + sim.rng.int(-6, 6), st.cy + sim.rng.int(-6, 6), { radius: 18 });
      if (lot && needy) {
        v.treasury -= 220;
        const b = placeBuilding(s, sim.rng, 'house', lot, { name: 'Village House', built: false, sponsor: 'village', purpose: 'home:public', funds: 220 });
        ev = sim.addEvent({ cat: 'politics', type: 'public_works', importance: 2, text: `${fullName(elder)} commissioned a new village house`, actors: [elder.id], buildingId: b.id });
      }
      break;
    }
    case 'grow': {
      const st = s.settlements[0];
      const lot = findLot(s.world, 'cottage', st.cx + sim.rng.int(-8, 8), st.cy + sim.rng.int(-8, 8), { radius: 18 });
      if (lot) {
        v.treasury -= 200;
        const b = placeBuilding(s, sim.rng, 'cottage', lot, { name: 'Village Cottage', built: false, sponsor: 'village', purpose: 'home:public', funds: 200 });
        ev = sim.addEvent({ cat: 'politics', type: 'public_works', importance: 2, text: `${fullName(elder)} commissioned a cottage to welcome new families`, actors: [elder.id], buildingId: b.id });
      }
      break;
    }
    case 'festival': {
      v.treasury -= 70;
      const restDay = sim.day + (7 - dayOfSeason(sim.day));
      v.festivalDay = restDay;
      ev = sim.addEvent({ cat: 'politics', type: 'festival', importance: 2, text: `${fullName(elder)} announced a festival for the coming rest day`, actors: [elder.id], ...loc });
      break;
    }
    case 'embezzle': {
      const amt = Math.round(v.treasury * sim.rng.range(0.1, 0.2));
      v.treasury -= amt;
      const hh = sim.household(elder.householdId); if (hh) hh.purse += amt;
      // perhaps someone saw the books
      const clerk = adults(sim).filter((a) => a.id !== elder.id && a.skills.trade > 40);
      const wit = clerk.length && sim.rng.chance(0.45) ? [sim.rng.pick(clerk).id] : [];
      ev = sim.addEvent({ cat: 'politics', type: 'embezzlement', importance: 3, text: `${fullName(elder)} took ${amt} coins from the treasury`, actors: [elder.id], ...loc, secret: true, witnesses: wit });
      sim.remember(elder, 'Took coins from the treasury', 0.1, 0.6, [], ev.id);
      for (const w of wit) { const wa = sim.agent(w); if (wa) { getRel(wa, elder.id).trust -= 25; sim.remember(wa, `Saw ${elder.first} pocket treasury coins`, -0.5, 0.8, [elder.id], ev.id); } }
      break;
    }
  }
  if (ev && elder.decisions[0]) elder.decisions[0].eventId = ev.id;
}

function movements(sim: Sim) {
  const s = sim.s;
  const v = s.village;
  const elder = sim.agent(v.elderId);
  const ad = adults(sim);
  const active = s.orgs.find((o) => o.kind === 'movement' && o.dissolvedDay < 0);
  if (active) {
    const leader = sim.agent(active.leaderId);
    if (!leader?.alive) { active.dissolvedDay = sim.day; return; }
    for (const a of ad) {
      if (active.members.includes(a.id) || a.id === v.elderId) continue;
      const scandal = elder ? suspicion(a, sim, (ev) => ev.type === 'embezzlement') : 0;
      const p = (a.happiness < 50 ? 0.12 : 0.03) + scandal * 0.25 + relScore(a, leader.id) / 400 - (elder ? relScore(a, elder.id) / 300 : 0);
      if (sim.rng.chance(clamp(p, 0, 0.5))) { active.members.push(a.id); a.orgs.push(active.id); }
    }
    const share = active.members.length / Math.max(1, ad.length);
    if (share >= 0.45 && v.nextElection - sim.day > 4) {
      v.nextElection = sim.day + 4;
      sim.addEvent({ cat: 'politics', type: 'early_election', importance: 3, text: `${active.name} gathered ${active.members.length} supporters and forced an early election`, actors: [leader.id], causes: [active.data.eventId ?? -1].filter((x) => x >= 0) as number[] });
    } else if (sim.day - active.foundedDay > 14 && share < 0.2) {
      active.dissolvedDay = sim.day;
      for (const id of active.members) { const m = sim.agent(id); if (m) m.orgs = m.orgs.filter((x) => x !== active.id); }
      sim.addEvent({ cat: 'politics', type: 'movement_fizzled', importance: 1, text: `${active.name} lost steam and disbanded`, actors: [leader.id] });
    }
    return;
  }
  if (!elder || ad.length < 6) return;
  const discontent = ad.filter((a) => a.happiness < 40).length / ad.length;
  const scandal = ad.filter((a) => suspicion(a, sim, (ev) => ev.type === 'embezzlement') > 0.4).length / ad.length;
  const crisis = (v.shortage || v.priceSpike) && avgHappiness(sim) < 52;
  if (discontent < 0.3 && scandal < 0.2 && !crisis) return;
  if (!sim.rng.chance(0.3)) return;
  const leader = ad.filter((a) => a.id !== elder.id).sort((x, y) => leaderScore(y, elder) - leaderScore(x, elder))[0];
  if (!leader) return;
  const cause = scandal >= 0.2 ? 'scandal' : crisis ? 'bread' : 'discontent';
  const choice = deliberate(sim, leader, 'Whether to organize against the elder', [
    { key: 'organize', label: 'Rally the village for change', score: leaderScore(leader, elder), factors: [cause === 'scandal' ? `Rumors that ${elder.first} stole from the treasury` : cause === 'bread' ? 'Food is scarce and dear' : `${Math.round(discontent * 100)}% of adults are unhappy`, `Trust in ${elder.first}: ${Math.round(leader.rel[elder.id]?.trust ?? 0)}`] },
    { key: 'stay_quiet', label: 'Keep their head down', score: 0.9 - leader.traits.extraversion * 0.3, factors: ['Fear of trouble'] },
  ]);
  if (choice !== 'organize') return;
  const name = cause === 'scandal' ? 'the Open Books petition' : cause === 'bread' ? 'the Bread for All movement' : 'the Westhaven Renewal petition';
  const org: Organization = { id: s.nextId.org++, kind: 'movement', name: name.replace(/^the /, 'The '), founderId: leader.id, leaderId: leader.id, members: [leader.id], foundedDay: sim.day, dissolvedDay: -1, purpose: cause === 'scandal' ? 'Demands an accounting of the treasury and a new elder' : cause === 'bread' ? 'Demands cheaper bread and food relief' : 'Demands new leadership', data: {} };
  s.orgs.push(org);
  leader.orgs.push(org.id);
  const causeEv = cause === 'scandal' ? [...s.events].reverse().find((e) => e.type === 'embezzlement') : [...s.events].reverse().find((e) => e.type === 'food_shortage' || e.type === 'price_spike');
  const ev = sim.addEvent({ cat: 'politics', type: 'movement', importance: 3, text: `${fullName(leader)} launched ${name} against elder ${fullName(elder)}`, detail: org.purpose, actors: [leader.id, elder.id], causes: causeEv ? [causeEv.id] : [], x: Math.round(leader.x), y: Math.round(leader.y) });
  org.data.eventId = ev.id;
  getRel(leader, elder.id).rivalry += 15; getRel(elder, leader.id).rivalry += 15;
}

const leaderScore = (a: Agent, elder: Agent) => a.skills.leadership / 100 + a.traits.extraversion * 0.5 + a.traits.ambition * 0.4 - (a.rel[elder.id]?.trust ?? 0) / 80 + (a.ambition === 'leadership' ? 0.4 : 0);

// ------------------------------------------------------------------ organizations

function organizations(sim: Sim) {
  const s = sim.s;
  if (dayOfSeason(sim.day) !== 2) return;
  for (const a of s.agents) {
    if (!a.alive || age(sim, a) < 16 || a.traits.extraversion < 0.66) continue;
    if (a.orgs.some((o) => s.orgs[o]?.kind === 'club' && s.orgs[o].dissolvedDay < 0)) continue;
    const friends = Object.entries(a.rel).filter(([id, r]) => r.affection > 30 && sim.agent(+id)?.alive && age(sim, sim.agent(+id)!) >= 16).map(([id]) => +id);
    if (friends.length < 3 || !sim.rng.chance(0.06)) continue;
    const used = new Set(s.orgs.map((o) => o.name));
    const name = CLUB_NAMES.find((n) => !used.has(n)) ?? `${a.last} Supper Club`;
    const members = [a.id, ...friends.filter((id) => sim.rng.chance(0.4 + sim.agent(id)!.traits.agreeableness * 0.4)).slice(0, 7)];
    if (members.length < 3) continue;
    const org: Organization = { id: s.nextId.org++, kind: 'club', name, founderId: a.id, leaderId: a.id, members, foundedDay: sim.day, dissolvedDay: -1, purpose: 'Friends who gather on rest days', data: {} };
    s.orgs.push(org);
    for (const id of members) sim.agent(id)!.orgs.push(org.id);
    sim.addEvent({ cat: 'social', type: 'club', importance: 2, text: `${fullName(a)} founded the ${name} with ${members.length - 1} friends`, actors: members });
  }
  // club bonds: members grow closer
  for (const o of s.orgs) {
    if (o.kind !== 'club' || o.dissolvedDay >= 0) continue;
    o.members = o.members.filter((id) => sim.agent(id)?.alive);
    if (o.members.length < 2) { o.dissolvedDay = sim.day; continue; }
    for (const i of o.members) for (const j of o.members) if (i !== j) { const r = getRel(sim.agent(i)!, j); r.affection = clamp(r.affection + 1.5, -100, 100); r.fam = clamp(r.fam + 2, 0, 100); retag(sim, sim.agent(i)!, j); }
  }
}

// ------------------------------------------------------------------ reputation & stats

function reputations(sim: Sim) {
  const s = sim.s;
  const sum = new Map<number, [number, number]>();
  for (const a of s.agents) {
    if (!a.alive) continue;
    for (const [id, r] of Object.entries(a.rel)) {
      const k = +id;
      const cur = sum.get(k) ?? [0, 0];
      cur[0] += r.respect + r.trust * 0.5; cur[1]++;
      sum.set(k, cur);
    }
  }
  for (const a of s.agents) {
    if (!a.alive) continue;
    const v = sum.get(a.id);
    const target = v ? clamp(50 + v[0] / v[1] / 2 + (s.village.elderId === a.id ? 8 : 0) + (s.businesses.some((b) => b.open && b.ownerId === a.id) ? 5 : 0), 0, 100) : 50;
    a.reputation += (target - a.reputation) * 0.08;
  }
}

function recordStats(sim: Sim) {
  const s = sim.s;
  const live = s.agents.filter((a) => a.alive);
  const wealth = s.households.filter((h) => h.members.length).map((h) => h.purse);
  const total = wealth.reduce((a, b) => a + b, 0) + s.businesses.filter((b) => b.open).reduce((t, b) => t + Math.max(0, b.cash), 0);
  s.village.stats.push({
    day: sim.day, pop: live.length, happiness: Math.round(avgHappiness(sim) * 10) / 10, wealth: Math.round(total),
    foodPrice: Math.round(foodPriceIndex(sim) * 100) / 100,
    employed: live.filter((a) => a.businessId >= 0 && a.occupation !== 'student').length,
    businesses: s.businesses.filter((b) => b.open).length, treasury: Math.round(s.village.treasury), gini: Math.round(gini(wealth) * 100) / 100,
  });
  if (s.village.stats.length > 400) s.village.stats.splice(0, s.village.stats.length - 400);
}

export function gini(xs: number[]): number {
  const v = xs.map((x) => Math.max(0, x)).sort((a, b) => a - b);
  const n = v.length;
  if (n < 2) return 0;
  const sum = v.reduce((a, b) => a + b, 0);
  if (sum <= 0) return 0;
  let acc = 0;
  for (let i = 0; i < n; i++) acc += (2 * (i + 1) - n - 1) * v[i];
  return acc / (n * sum);
}

// ------------------------------------------------------------------ construction completion

export function onBuilt(sim: Sim, buildingId: number, purpose: string, eventId: number, leftover: number, sponsor: string) {
  const s = sim.s;
  const b = sim.building(buildingId)!;
  const [kind, a1, a2] = purpose.split(':');
  const ownerAlive = kind === 'biz' && sim.agent(+a2)?.alive;
  if (!ownerAlive) {
    if (sponsor.startsWith('household:')) { const hh = sim.household(+sponsor.split(':')[1]); if (hh) hh.purse += leftover; }
    else s.village.treasury += leftover;
  }
  if (kind === 'home' && a1 !== 'public') {
    const hh = sim.household(+a1);
    if (hh && hh.members.length) {
      // a household moving out of a shared home becomes its own household
      const old = sim.building(hh.homeId);
      if (old && old.householdId === hh.id) { old.householdId = -1; old.vacantSince = sim.day; }
      hh.homeId = b.id; b.householdId = hh.id;
      sim.addEvent({ cat: 'family', type: 'new_home', importance: 2, text: `The ${hh.name} household moved into their new ${BUILDING_LABEL[b.kind].toLowerCase()}`, actors: hh.members.slice(0, 3), buildingId: b.id, causes: [eventId] });
    }
  } else if (kind === 'biz') {
    const owner = sim.agent(+a2);
    const bk = a1 as BusinessKind;
    if (owner?.alive) {
      const biz = newBusiness(sim, bk, owner.id, b.id, b.name, Math.max(0, leftover));
      const invested = sim.s.events[eventId]?.causes.some((c) => sim.s.events[c]?.data.investor) || owner.businessId >= 0 && sim.business(owner.businessId)?.ownerId === owner.id;
      if (invested) biz.employees = []; else joinJob(sim, owner, biz);
      if (bk === 'farm') claimFields(sim, biz, b);
      const ev = sim.addEvent({ cat: 'economy', type: 'business_opened', importance: 3, text: `${fullName(owner)} opened ${b.name}`, actors: [owner.id], businessId: biz.id, buildingId: b.id, causes: [eventId] });
      sim.remember(owner, `Opened ${b.name}`, 0.9, 1, [], ev.id);
    }
  }
}

export { MIN_PER_DAY, FIRST_F, FIRST_M, RNG };
