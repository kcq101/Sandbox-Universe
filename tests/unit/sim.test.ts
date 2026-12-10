import { describe, expect, it } from 'vitest';
import { createWesthaven } from '../../src/sim/genesis';
import { Sim } from '../../src/sim/sim';
import { MIN_PER_DAY, ageOf, BASE_PRICE } from '../../src/sim/constants';
import { walkable } from '../../src/sim/world';
import { compareTimelines, VARIATIONS, verifyReplay } from '../../src/sim/experiment';

describe('world generation', () => {
  const sim = createWesthaven(1847);
  const s = sim.s;
  it('creates 40–60 villagers with stable ids', () => {
    expect(s.agents.length).toBeGreaterThanOrEqual(40);
    expect(s.agents.length).toBeLessThanOrEqual(60);
    s.agents.forEach((a, i) => expect(a.id).toBe(i));
    s.buildings.forEach((b, i) => expect(b.id).toBe(i));
    s.households.forEach((h, i) => expect(h.id).toBe(i));
    s.businesses.forEach((b, i) => expect(b.id).toBe(i));
  });
  it('has the required geography', () => {
    const types = new Set(s.world.tiles.map((t) => t.t));
    for (const t of ['grass', 'forest', 'water', 'farmland', 'road', 'plaza', 'rock', 'ore', 'sand']) expect(types.has(t as never)).toBe(true);
    const kinds = new Set(s.buildings.map((b) => b.kind));
    for (const k of ['hall', 'market', 'tavern', 'bakery', 'farmhouse', 'house', 'well', 'dock', 'mine', 'quarry', 'lumber']) expect(kinds.has(k as never)).toBe(true);
  });
  it('gives every household a home and every business a building', () => {
    for (const h of s.households) if (h.members.length) expect(s.buildings[h.homeId]?.householdId).toBe(h.id);
    for (const b of s.businesses) expect(s.buildings[b.buildingId]?.businessId).toBe(b.id);
  });
  it('places doors on walkable tiles and marks footprints', () => {
    for (const b of s.buildings) {
      expect(walkable(s.world, b.door.x, b.door.y)).toBe(true);
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) expect(s.world.tiles[y * s.world.w + x].b).toBe(b.id);
    }
  });
  it('creates varied ages, families, occupations and a recorded past', () => {
    const ages = s.agents.map((a) => ageOf(a.birthDay, 0));
    expect(Math.min(...ages)).toBeLessThan(6);
    expect(Math.max(...ages)).toBeGreaterThan(65);
    expect(s.agents.filter((a) => a.spouseId >= 0).length).toBeGreaterThanOrEqual(16);
    expect(new Set(s.agents.map((a) => a.occupation)).size).toBeGreaterThanOrEqual(10);
    expect(s.events.filter((e) => e.cat === 'history').length).toBeGreaterThan(40);
    expect(s.village.elderId).toBeGreaterThanOrEqual(0);
  });
});

describe('determinism', () => {
  it('same seed → identical world after several days', () => {
    const a = createWesthaven(42), b = createWesthaven(42);
    a.runDays(4); b.runDays(4);
    expect(a.hash()).toBe(b.hash());
  });
  it('different seeds → different worlds', () => {
    expect(createWesthaven(1).hash()).not.toBe(createWesthaven(2).hash());
  });
  it('snapshot round-trips exactly and continues identically', () => {
    const a = createWesthaven(7);
    a.runDays(2);
    const b = Sim.fromState(a.snapshot());
    expect(b.hash()).toBe(a.hash());
    a.runDays(2); b.runDays(2);
    expect(b.hash()).toBe(a.hash());
  });
  it('replays recorded interventions to the same present', () => {
    const sim = createWesthaven(11);
    sim.runDays(1);
    const snap = sim.snapshot();
    sim.step(300); sim.intervene('rain');
    sim.step(500); sim.intervene('newcomers');
    sim.step(700); sim.intervene('gift_treasury', { amount: 123 });
    sim.runDays(1);
    const r = verifyReplay(snap, sim);
    expect(r.ok).toBe(true);
  });
});

describe('living simulation (multi-year health)', () => {
  for (const seed of [1847, 99]) {
    it(`seed ${seed}: stays alive and functioning for two years`, () => {
      const sim = createWesthaven(seed);
      sim.runDays(56);
      const s = sim.s;
      const live = s.agents.filter((a) => a.alive);
      expect(live.length).toBeGreaterThan(40);
      expect(s.businesses.filter((b) => b.open).length).toBeGreaterThanOrEqual(8);
      const hungry = live.filter((a) => a.needs.hunger < 15).length;
      expect(hungry / live.length).toBeLessThan(0.4);
      // no NaN anywhere in the economy
      for (const h of s.households) expect(Number.isFinite(h.purse)).toBe(true);
      for (const b of s.businesses) expect(Number.isFinite(b.cash)).toBe(true);
      for (const g of Object.values(s.market.price)) expect(Number.isFinite(g)).toBe(true);
      expect(Number.isFinite(s.village.treasury)).toBe(true);
      // emergent social and economic life happened
      const types = new Set(s.events.map((e) => e.type));
      expect(types.has('elected')).toBe(true);
      expect(types.has('caravan')).toBe(true);
      expect(['romance', 'wedding', 'birth', 'friendship'].some((t) => types.has(t))).toBe(true);
      expect(s.histories.length).toBeGreaterThanOrEqual(7);
      // balance: no runaway fortunes, no famine-priced winters, the store never empties
      const stats = s.village.stats.filter((x) => x.day >= 0);
      expect(stats[stats.length - 1].gini).toBeLessThan(0.75);
      const purses = s.households.filter((h) => h.members.length).map((h) => Math.max(0, h.purse));
      expect(Math.max(...purses) / purses.reduce((a, b) => a + b, 0)).toBeLessThan(0.45);
      for (const st of stats) expect(st.foodPrice).toBeLessThan(BASE_PRICE.bread * 1.9);
      for (const day of [27, 55]) expect(s.market.history.find((h) => h.day === day)!.stock.grain).toBeGreaterThan(10);
      for (const b of s.businesses) if (b.open && b.kind === 'tavern') expect(b.mealPrice).toBeLessThan(12);
    }, 60000);
  }

  it('moods rise and fall with what happens, then fade', () => {
    const sim = createWesthaven(7);
    sim.runDays(2);
    const before = sim.s.village.spirit ?? 0;
    sim.intervene('festival'); // tonight, at six
    sim.step(18 * 60 + 1);
    expect(sim.s.village.spirit ?? 0).toBeGreaterThan(before + 5);
    sim.runDays(10);
    expect(Math.abs(sim.s.village.spirit ?? 0)).toBeLessThan(6);
  });
});

describe('knowledge, beliefs and rumor', () => {
  it('news spreads by conversation and can be distorted', () => {
    const sim = createWesthaven(5);
    sim.runDays(21);
    const beliefs = sim.s.agents.flatMap((a) => a.beliefs);
    expect(beliefs.some((b) => b.source === 'heard')).toBe(true);
    expect(beliefs.some((b) => b.source === 'witnessed' || b.source === 'involved')).toBe(true);
    expect(beliefs.some((b) => b.hops >= 2)).toBe(true);
    // every belief points at a real event
    for (const b of beliefs) expect(sim.s.events[b.eventId]).toBeDefined();
  });
  it('a planted rumor is believed by some but recorded as fabricated', () => {
    const sim = createWesthaven(3);
    sim.intervene('scandal');
    const fake = sim.s.events.find((e) => e.type === 'embezzlement');
    expect(fake?.data.fabricated).toBe(1);
    expect(sim.s.agents.filter((a) => a.beliefs.some((b) => b.eventId === fake!.id)).length).toBeGreaterThan(0);
  });
});

describe('interventions', () => {
  it('place and demolish buildings', () => {
    const sim = createWesthaven(8);
    sim.intervene('rules', { on: 0 }); // free play: these tests are about what powers do, not what they cost
    const n = sim.s.buildings.length;
    const ev = sim.intervene('place_building', { kind: 'house', x: 12, y: 20 });
    expect(ev).not.toBeNull();
    expect(sim.s.buildings.length).toBe(n + 1);
    const b = sim.s.buildings[n];
    sim.intervene('demolish', { buildingId: b.id });
    expect(sim.building(b.id)!.removed).toBe(true);
  });
  it('environment, economy and social nudges take effect and are recorded', () => {
    const sim = createWesthaven(8);
    sim.intervene('rules', { on: 0 }); // free play: these tests are about what powers do, not what they cost
    sim.intervene('drought');
    expect(sim.s.world.drySpell).toBeGreaterThanOrEqual(6);
    sim.intervene('tech', { tech: 'iron_plough' });
    expect(sim.s.village.technologies).toContain('iron_plough');
    const [a, b] = sim.s.agents.filter((x) => ageOf(x.birthDay, 0) > 20);
    sim.intervene('discord', { a: a.id, b: b.id });
    expect(a.rel[b.id].rivalry).toBeGreaterThanOrEqual(45);
    expect(sim.s.interventions.length).toBe(4) // the rules switch is recorded too, so replays match;
  });
  it('paint terrain and found a settlement', () => {
    const sim = createWesthaven(8);
    sim.intervene('rules', { on: 0 }); // free play: these tests are about what powers do, not what they cost
    sim.intervene('paint', { tile: 'forest', x: 10, y: 10, r: 1 });
    expect(sim.s.world.tiles[10 * sim.s.world.w + 10].tree).toBeGreaterThan(0);
    sim.intervene('found_settlement', { x: 50, y: 40, name: 'Testholt' });
    expect(sim.s.settlements.some((s) => s.name === 'Testholt')).toBe(true);
  });
});

describe('pathfinding', () => {
  it('finds contiguous walkable paths between doors', () => {
    const sim = createWesthaven(1847);
    const s = sim.s;
    const a = s.buildings.find((b) => b.kind === 'hall')!, b = s.buildings.find((b) => b.kind === 'dock')!;
    const p = sim.pf.find(s.world, a.door.x, a.door.y, b.door.x, b.door.y)!;
    expect(p).not.toBeNull();
    let px = a.door.x, py = a.door.y;
    for (let i = 0; i < p.length; i += 2) {
      expect(Math.max(Math.abs(p[i] - px), Math.abs(p[i + 1] - py))).toBeLessThanOrEqual(1);
      px = p[i]; py = p[i + 1];
      if (i < p.length - 2) expect(walkable(s.world, px, py)).toBe(true);
    }
  });
});

describe('laboratory', () => {
  it('compares a control with a variation from the same starting point', async () => {
    const base = createWesthaven(21).snapshot();
    const r = await compareTimelines(base, VARIATIONS.find((v) => v.key === 'windfall')!, 3);
    expect(r.control.metrics.day.length).toBe(3);
    expect(r.variant.final.treasury).toBeGreaterThan(r.control.final.treasury);
    const same = await compareTimelines(base, { key: 'none', label: 'none', desc: '', apply: () => {} }, 2);
    // with no change, both timelines evolve identically
    expect(same.variant.metrics).toEqual(same.control.metrics);
  }, 30000);
});

describe('performance', () => {
  it('simulates a day of 50 villagers quickly', () => {
    const sim = createWesthaven(1847);
    const t0 = performance.now();
    sim.runDays(3);
    const perDay = (performance.now() - t0) / 3;
    expect(perDay).toBeLessThan(400);
    expect(sim.s.minute).toBeGreaterThan(3 * MIN_PER_DAY);
  });
});

describe('while you were away', () => {
  it('turns real absence into game time by mode, with caps and a paused world waiting', async () => {
    const { awayGameMinutes, MIN_AWAY_MS } = await import('../../src/sim/digest');
    const H = 3_600_000;
    expect(awayGameMinutes(MIN_AWAY_MS - 1, 'gentle', false)).toBe(0);
    expect(awayGameMinutes(3 * H, 'gentle', false)).toBe(3 * MIN_PER_DAY);
    expect(awayGameMinutes(100 * H, 'gentle', false)).toBe(7 * MIN_PER_DAY);
    expect(awayGameMinutes(1 * H, 'full', false)).toBe(7200);
    expect(awayGameMinutes(100 * H, 'full', false)).toBe(28 * MIN_PER_DAY);
    expect(awayGameMinutes(5 * H, 'wait', false)).toBe(0);
    expect(awayGameMinutes(5 * H, 'gentle', true)).toBe(0);
    expect(awayGameMinutes(Number.NaN, 'gentle', false)).toBe(0);
  });

  it('builds a digest only from public recorded events and statistics', async () => {
    const { awayStart, buildDigest } = await import('../../src/sim/digest');
    const sim = createWesthaven(7);
    sim.runDays(3);
    const start = awayStart(sim.s);
    sim.runDays(7);
    const d = buildDigest(sim.s, start, 7 * 3_600_000);
    expect(d.toMinute - d.fromMinute).toBe(7 * MIN_PER_DAY);
    expect(d.newsCount).toBeGreaterThan(0);
    expect(d.headlines.length).toBeGreaterThan(0);
    expect(d.headlines.length).toBeLessThanOrEqual(5);
    const all = [...d.headlines, ...d.lives, ...d.people.map((p) => p.eventId)];
    for (const id of all) {
      const e = sim.s.events[id];
      expect(e.id).toBe(id);
      expect(e.minute).toBeGreaterThan(start.minute);
      expect(e.secret).toBe(false);
      expect(e.importance).toBeGreaterThanOrEqual(2);
    }
    for (const p of d.people) expect(sim.s.agents[p.id].alive).toBe(true);
    // headlines are ordered most important first
    const imp = d.headlines.map((id) => sim.s.events[id].importance);
    expect([...imp].sort((a, b) => b - a)).toEqual(imp);
    expect(d.after?.pop).toBe(sim.living().length);
    expect(d.histories.length).toBe(1); // a season ended during the week
  });

  it('a catch-up run in small chunks equals one run straight through', () => {
    const a = createWesthaven(99), b = createWesthaven(99);
    a.step(3000);
    for (let i = 0; i < 50; i++) b.step(60);
    expect(a.hash()).toBe(b.hash());
  });
});

describe('conversations', () => {
  const logs = (sim: Sim) => {
    const seen = new Set<string>(); const out: { minute: number; a: number; b: number; lines: { by: number; text: string }[] }[] = [];
    for (const a of sim.s.agents) for (const t of a.talk) {
      if (!t.lines) continue;
      const key = `${t.minute}:${Math.min(a.id, t.withId)},${Math.max(a.id, t.withId)}`;
      if (!seen.has(key)) { seen.add(key); out.push({ minute: t.minute, a: a.id, b: t.withId, lines: t.lines }); }
    }
    return out;
  };

  it('are real exchanges between the two speakers', () => {
    const sim = createWesthaven(7);
    sim.runDays(4);
    const convos = logs(sim);
    expect(convos.length).toBeGreaterThan(80);
    let backAndForth = 0;
    for (const c of convos) {
      expect(c.lines.length).toBeGreaterThanOrEqual(2);
      expect(c.lines.length).toBeLessThanOrEqual(8);
      for (const l of c.lines) { expect([c.a, c.b]).toContain(l.by); expect(l.text.trim().length).toBeGreaterThan(0); }
      if (new Set(c.lines.map((l) => l.by)).size === 2) backAndForth++;
    }
    expect(backAndForth / convos.length).toBeGreaterThan(0.95);
  });

  it('never voice secrets or private memories', () => {
    const sim = createWesthaven(1847);
    sim.runDays(14);
    const secrets = sim.s.events.filter((e) => e.secret).map((e) => e.text);
    for (const c of logs(sim)) for (const l of c.lines) {
      expect(l.text).not.toMatch(/Took coins from the treasury|Fell for|pocket treasury/);
      for (const t of secrets) expect(l.text).not.toContain(t);
    }
  });

  it('wording a conversation is pure: it never changes the world', async () => {
    const { writeConversation } = await import('../../src/sim/dialogue');
    const sim = createWesthaven(99);
    sim.runDays(2);
    const [a, b] = sim.living().filter((x) => x.occupation !== 'child');
    const before = sim.hash();
    const one = writeConversation(sim, { teller: a, listener: b, mood: 'good', argued: false }, 1234);
    const two = writeConversation(sim, { teller: a, listener: b, mood: 'good', argued: false }, 1234);
    expect(one).toEqual(two);
    expect(sim.hash()).toBe(before);
  });

  it('people do not raise the same topic twice in a day', () => {
    const sim = createWesthaven(7);
    sim.runDays(3);
    for (const a of sim.living()) {
      // topics people raise (their work, prices, dreams), not greetings or answers to questions
      const topic = /price of bread|of my own|putting aside|firmer hand|quiet evening|Felled|Ovens|forge has|quarry\.|Planting|crops|Harvest|past the hills|sweetheart\?|struggling\.|worried for my job|losing money/;
      const said = a.talk.filter((t) => sim.s.minute - t.minute < 1440).flatMap((t) => (t.lines ?? []).filter((l) => l.by === a.id).flatMap((l) => l.text.split(/(?<=[.!?]) /)).filter((x) => topic.test(x)).map((x) => x.replace(/[\d.]+/g, '#')));
      expect(new Set(said).size).toBe(said.length);
    }
  });
});

describe('the spirit of the valley', () => {
  const firstPrayer = (sim: Sim, max = 10) => {
    for (let h = 0; h < max * 24 && !sim.s.spirit!.prayers.length; h++) sim.step(60);
    return sim.s.spirit!.prayers[0];
  };

  it('villagers start with faith, and prayers come from real troubles', () => {
    const sim = createWesthaven(1847);
    const living = sim.living();
    expect(living.every((a) => typeof a.faith === 'number')).toBe(true);
    const believers = living.filter((a) => a.faith! >= 50).length;
    expect(believers).toBeGreaterThan(3);
    expect(believers).toBeLessThan(25);
    const p = firstPrayer(sim);
    expect(p).toBeDefined();
    const a = sim.agent(p.agentId)!;
    expect(a.alive).toBe(true);
    expect(p.why.length).toBeGreaterThan(0);
    // the prayer is recorded as a private event of the one who prayed
    const ev = sim.s.events[p.eventId];
    expect(ev.type).toBe('prayer');
    expect(ev.secret).toBe(true);
    expect(ev.actors).toEqual([a.id]);
  });

  it('answering costs favor, works a miracle that people hear of, and raises faith', () => {
    const sim = createWesthaven(7);
    const p = firstPrayer(sim);
    const a = sim.agent(p.agentId)!;
    const favor = sim.s.spirit!.favor, faith = a.faith!;
    const ev = sim.intervene('answer', { prayer: p.id })!;
    expect(ev).not.toBeNull();
    expect(ev.type).toBe('miracle');
    expect(ev.causes).toContain(p.eventId);
    expect(sim.s.spirit!.favor).toBeCloseTo(favor - p.cost, 5);
    expect(a.faith!).toBeGreaterThan(faith);
    expect(sim.s.spirit!.prayers.some((x) => x.id === p.id)).toBe(false);
    // word spreads: some who were not involved come to believe it happened
    const before = sim.living().filter((x) => x.beliefs.some((b) => b.eventId === ev.id)).length;
    sim.runDays(3);
    expect(sim.living().filter((x) => x.beliefs.some((b) => b.eventId === ev.id)).length).toBeGreaterThan(before);
  });

  it('ignored prayers cost faith; powers cost favor; free play costs nothing', () => {
    const sim = createWesthaven(99);
    const p = firstPrayer(sim);
    const a = sim.agent(p.agentId)!, faith = a.faith!;
    sim.intervene('ignore', { prayer: p.id });
    expect(a.faith!).toBeLessThan(faith);
    const f0 = sim.s.spirit!.favor;
    expect(sim.intervene('festival')).not.toBeNull();
    expect(sim.s.spirit!.favor).toBeCloseTo(f0 - 15, 5);
    sim.s.spirit!.favor = 5;
    expect(sim.intervene('storm')).toBeNull(); // can't afford it
    sim.intervene('rules', { on: 0 });
    expect(sim.intervene('storm')).not.toBeNull();
    expect(sim.s.spirit!.favor).toBe(5);
  });

  it('a spirit that never answers is eventually forgotten', () => {
    const sim = createWesthaven(7);
    let day = 0;
    while (!sim.s.spirit!.forgotten && day < 84) { sim.runDays(1); day++; }
    expect(sim.s.spirit!.forgotten).toBe(true);
    expect(day).toBeGreaterThan(14);
    expect(sim.intervene('festival')).toBeNull();
  }, 60000);

  it('answers are replayed exactly', () => {
    const sim = createWesthaven(3);
    const base = sim.snapshot();
    const p = firstPrayer(sim);
    sim.intervene('answer', { prayer: p.id });
    sim.runDays(1);
    const replayed = Sim.replay(base, sim.s.interventions, sim.s.minute);
    expect(replayed.hash()).toBe(sim.hash());
  });
});
