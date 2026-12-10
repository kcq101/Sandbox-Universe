// Character generation: identities, looks, traits, skills, ambitions.
import type { Agent, AmbitionKind, Look, Rel, Skill, SimState, Traits } from './types';
import { SKILLS } from './types';
import { RNG, clamp } from './rng';
import { FIRST_F, FIRST_M } from './names';
import { DAYS_PER_YEAR, ageOf, dayOf, MIN_PER_DAY } from './constants';

export const SKIN_TONES = 8, HAIR_COLORS = 9, HAIR_STYLES = 7, CLOTH_COLORS = 14;

export function randomTraits(rng: RNG): Traits {
  const t = () => clamp(rng.normal(0.5, 0.2), 0.02, 0.98);
  return { openness: t(), conscientiousness: t(), extraversion: t(), agreeableness: t(), neuroticism: t(), ambition: t(), honesty: clamp(rng.normal(0.66, 0.2), 0.05, 0.99) };
}

export function blendTraits(rng: RNG, a: Traits, b: Traits): Traits {
  const out = {} as Traits;
  for (const k of Object.keys(a) as (keyof Traits)[]) {
    out[k] = clamp((a[k] + b[k]) / 2 + rng.normal(0, 0.16), 0.02, 0.98);
  }
  return out;
}

export function randomLook(rng: RNG, sex: 'f' | 'm', family?: Look): Look {
  const skin = family ? clamp(family.skin + rng.int(-1, 1), 0, SKIN_TONES - 1) : rng.int(0, SKIN_TONES - 1);
  const hair = family && rng.chance(0.6) ? family.hair : rng.int(0, HAIR_COLORS - 1);
  return {
    skin, hair,
    hairStyle: sex === 'f' ? rng.pick([0, 1, 2, 5, 6]) : rng.pick([3, 4, 2, 6]),
    shirt: rng.int(0, CLOTH_COLORS - 1),
    pants: rng.int(0, CLOTH_COLORS - 1),
    height: clamp(rng.normal(sex === 'm' ? 1.04 : 0.97, 0.04), 0.88, 1.12),
    beard: sex === 'm' && rng.chance(0.35) ? rng.int(1, 2) : 0,
    hat: rng.chance(0.25) ? rng.int(1, 3) : 0,
    apron: 0,
  };
}

export function blankSkills(rng: RNG): Record<Skill, number> {
  const s = {} as Record<Skill, number>;
  for (const k of SKILLS) s[k] = Math.round(rng.range(2, 18));
  return s;
}

export function pickAmbition(rng: RNG, a: Agent, day: number): { kind: AmbitionKind; detail: string } {
  const t = a.traits;
  const age = ageOf(a.birthDay, day);
  const w: [AmbitionKind, number][] = [
    ['own_business', t.ambition * 1.4 + a.skills.trade / 100],
    ['wealth', t.ambition * 0.9 + (1 - t.agreeableness) * 0.4],
    ['family', t.agreeableness * 0.6 + (a.spouseId >= 0 ? 0.5 : 0.1) + (age < 40 ? 0.3 : -0.3)],
    ['leadership', t.extraversion * 0.6 + t.ambition * 0.6 + a.skills.leadership / 80],
    ['mastery', t.conscientiousness * 0.9 + t.openness * 0.3],
    ['community', t.agreeableness * 0.7 + t.extraversion * 0.6],
    ['romance', a.spouseId < 0 && age < 40 && age >= 16 ? 0.4 + t.extraversion * 0.4 : 0],
    ['wanderlust', t.openness * 0.8 - t.neuroticism * 0.2 - (a.spouseId >= 0 ? 0.5 : 0)],
    ['comfort', (1 - t.ambition) * 0.9 + t.neuroticism * 0.2],
  ];
  const kind = rng.weighted(w.map((x) => x[0]), w.map((x) => Math.max(0.01, x[1]) ** 2));
  let detail = '';
  if (kind === 'own_business') {
    const opts = ['bakery', 'tavern', 'smithy', 'carpentry', 'store', 'farm', 'fishery'];
    detail = rng.pick(opts);
  }
  return { kind, detail };
}

export function newRel(): Rel {
  return { trust: 0, affection: 0, respect: 0, rivalry: 0, fam: 0, tag: '', since: 0 };
}

export function makeAgent(s: SimState, rng: RNG, opts: {
  sex?: 'f' | 'm'; last: string; ageYears: number; householdId: number; origin: string; traits?: Traits; look?: Look;
  parents?: number[]; first?: string;
}): Agent {
  const sex = opts.sex ?? (rng.chance(0.5) ? 'f' : 'm');
  const day = dayOf(s.minute);
  const usedFirst = new Set(s.agents.filter((a) => a.alive && a.last === opts.last).map((a) => a.first));
  let first = opts.first ?? rng.pick(sex === 'f' ? FIRST_F : FIRST_M);
  for (let i = 0; i < 6 && usedFirst.has(first); i++) first = rng.pick(sex === 'f' ? FIRST_F : FIRST_M);
  const birthDay = day - Math.round(opts.ageYears * DAYS_PER_YEAR + rng.range(0, DAYS_PER_YEAR - 1));
  const a: Agent = {
    id: s.nextId.agent++,
    first, last: opts.last, sex, birthDay, alive: true, deathDay: -1, deathCause: '',
    look: opts.look ?? randomLook(rng, sex),
    traits: opts.traits ?? randomTraits(rng),
    skills: blankSkills(rng),
    occupation: 'unemployed', businessId: -1, householdId: opts.householdId,
    needs: { hunger: rng.range(60, 95), energy: rng.range(60, 95), social: rng.range(40, 90), fun: rng.range(40, 90) },
    mood: 65, happiness: 62,
    ambition: 'comfort', ambitionDetail: '', shortGoal: '',
    rel: {}, memories: [], beliefs: [], decisions: [], life: [],
    reputation: 50, spouseId: -1, partnerId: -1, parents: opts.parents ?? [], children: [],
    hungryDays: 0, workedToday: 0, lastConversation: -9999, orgs: [], origin: opts.origin, settlementId: 0,
    x: 0, y: 0, path: [], pathIdx: 0, action: null, facing: 0, inside: -1, talkingTo: -1, bubble: '', bubbleUntil: 0,
    nextThink: s.minute + rng.int(0, 30), talk: [], helpedFire: 0,
  };
  // childhood skill growth: everyone picks up a little with age
  const age = opts.ageYears;
  for (const k of SKILLS) a.skills[k] = Math.round(clamp(a.skills[k] * Math.min(1, age / 18 + 0.15), 0, 100));
  return a;
}

export const fullName = (a: Agent) => `${a.first} ${a.last}`;
export const pronoun = (a: Agent) => (a.sex === 'f' ? 'she' : 'he');
export const possessive = (a: Agent) => (a.sex === 'f' ? 'her' : 'his');
export const objPronoun = (a: Agent) => (a.sex === 'f' ? 'her' : 'him');

export function getRel(a: Agent, otherId: number): Rel {
  let r = a.rel[otherId];
  if (!r) { r = newRel(); a.rel[otherId] = r; }
  return r;
}

export function relScore(a: Agent, otherId: number): number {
  const r = a.rel[otherId];
  if (!r) return 0;
  return (r.affection + r.trust * 0.6 + r.respect * 0.4) / 2 - r.rivalry * 0.5;
}

export const isAdult = (a: Agent, day: number) => ageOf(a.birthDay, day) >= 16;
export const ageYears = (a: Agent, minute: number) => Math.floor(ageOf(a.birthDay, Math.floor(minute / MIN_PER_DAY)));
