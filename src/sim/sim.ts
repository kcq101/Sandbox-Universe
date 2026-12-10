// The Simulation: owns state, advances time, records events. No DOM access — runs in Node or a browser.
import type { Agent, Belief, Building, Business, EventCat, Household, Memory, SimEvent, SimState } from './types';
import { RNG, hashStr, clamp } from './rng';
import { PathFinder } from './world';
import { MIN_PER_DAY, TICK, dayOf, hourOf } from './constants';
import { agentMinute, agentTick, conversations } from './agents';
import { endOfDayEconomy, hourlyEconomy } from './economy';
import { dailySociety, hourlySociety, liftSpirits } from './society';
import { answerPrayer, dailySpirit, dismissPrayer, ensureSpirit, heardOf, hourlySpirit, powerCost } from './spirit';
import { dailyEnvironment, hourlyEnvironment } from './environment';
import { applyIntervention } from './interventions';
import { distortClaim } from './narrative';

export interface EventInput {
  cat: EventCat; type: string; importance: number; text: string; detail?: string;
  actors?: number[]; x?: number; y?: number; buildingId?: number; businessId?: number;
  causes?: number[]; secret?: boolean; witnesses?: number[]; data?: Record<string, number | string>;
  life?: boolean; noBeliefs?: boolean;
}

export class Sim {
  s: SimState;
  rng: RNG;
  pf = new PathFinder();
  listeners = new Set<(e: SimEvent) => void>();
  /** transient caches (not serialized) */
  scenic: [number, number][] = [];
  version = 0;   // bumps every step; UI uses it to know when to refresh

  constructor(state: SimState) {
    this.s = state;
    this.rng = new RNG(state.rng);
    ensureSpirit(state);
    this.rebuildCaches();
  }

  rebuildCaches() {
    const w = this.s.world;
    this.scenic = [];
    for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
      const t = w.tiles[y * w.w + x];
      if (t.b >= 0) continue;
      if ((t.t === 'sand' || (t.t === 'meadow' && t.deco === 1) || t.t === 'plaza') && (x + y) % 2 === 0) this.scenic.push([x, y]);
    }
  }

  // ---------- lookups (ids are array indices) ----------
  agent(id: number): Agent | undefined { return this.s.agents[id]; }
  building(id: number): Building | undefined { return this.s.buildings[id]; }
  household(id: number): Household | undefined { return this.s.households[id]; }
  business(id: number): Business | undefined { return this.s.businesses[id]; }
  get day() { return dayOf(this.s.minute); }
  get hour() { return hourOf(this.s.minute); }
  living(): Agent[] { return this.s.agents.filter((a) => a.alive); }

  // ---------- time ----------
  /** Advance the simulation by n game minutes. */
  step(n: number) {
    for (let i = 0; i < n; i++) this.stepMinute();
    this.s.rng = this.rng.state();
    this.version++;
  }

  private stepMinute() {
    const s = this.s;
    // apply any interventions scheduled at this minute (used by deterministic replay)
    s.minute++;
    const m = s.minute;
    for (const a of s.agents) if (a.alive) agentMinute(this, a);
    if (m % TICK === 0) {
      for (const a of s.agents) if (a.alive) agentTick(this, a);
      conversations(this);
    }
    if (m % 60 === 0) {
      hourlyEconomy(this);
      hourlySociety(this);
      hourlyEnvironment(this);
      hourlySpirit(this);
    }
    if (m % MIN_PER_DAY === 0) {
      endOfDayEconomy(this);
      dailySociety(this);
      dailyEnvironment(this);
      dailySpirit(this);
    }
  }

  /** Run whole days quickly (headless / experiments). */
  runDays(days: number) { this.step(days * MIN_PER_DAY); }

  // ---------- events ----------
  addEvent(inp: EventInput): SimEvent {
    const s = this.s;
    const ev: SimEvent = {
      id: s.nextId.event++, minute: s.minute, day: dayOf(s.minute), cat: inp.cat, type: inp.type,
      importance: inp.importance, actors: inp.actors ?? [], x: inp.x ?? -1, y: inp.y ?? -1,
      buildingId: inp.buildingId ?? -1, businessId: inp.businessId ?? -1, text: inp.text, detail: inp.detail ?? '',
      causes: inp.causes ?? [], consequences: [], witnesses: [], secret: !!inp.secret, data: inp.data ?? {},
    };
    if (ev.x < 0 && ev.buildingId >= 0) {
      const b = this.building(ev.buildingId);
      if (b) { ev.x = b.door.x; ev.y = b.door.y; }
    }
    // causal links
    for (const c of ev.causes) { const ce = s.events[c]; if (ce && !ce.consequences.includes(ev.id)) ce.consequences.push(ev.id); }
    // witnesses
    if (inp.witnesses) ev.witnesses = inp.witnesses.filter((id) => !ev.actors.includes(id));
    else if (!ev.secret && ev.x >= 0) {
      for (const a of s.agents) {
        if (!a.alive || ev.actors.includes(a.id)) continue;
        if (a.action?.kind === 'sleep' && a.action.arrived) continue;
        const near = Math.hypot(a.x - ev.x, a.y - ev.y) < 6.5 && (a.inside < 0 || a.inside === ev.buildingId);
        if (near) ev.witnesses.push(a.id);
      }
    }
    s.events.push(ev);
    liftSpirits(this, ev);
    if (inp.life !== false && ev.importance >= 2) for (const id of ev.actors) this.agent(id)?.life.push(ev.id);
    if (!inp.noBeliefs && (ev.importance >= 2 || ev.cat === 'conflict')) {
      for (const id of ev.actors) this.giveBelief(this.agent(id), ev, 'involved', -1, 1, ev.text, false);
      for (const id of ev.witnesses) this.giveBelief(this.agent(id), ev, 'witnessed', -1, 0.95, ev.text, false);
    }
    for (const l of this.listeners) l(ev);
    return ev;
  }

  giveBelief(a: Agent | undefined, ev: SimEvent, source: Belief['source'], fromId: number, conf: number, claim: string, distorted: boolean, hops = 0) {
    if (!a || !a.alive) return;
    const existing = a.beliefs.find((b) => b.eventId === ev.id);
    if (existing) {
      // corroboration raises confidence; a firsthand account overrides hearsay
      if (source !== 'heard') { existing.claim = claim; existing.distorted = distorted; existing.source = source; existing.confidence = Math.max(existing.confidence, conf); }
      else if (existing.claim === claim) existing.confidence = clamp(existing.confidence + conf * 0.25, 0, 1);
      return;
    }
    a.beliefs.push({ eventId: ev.id, claim, distorted, confidence: clamp(conf, 0.05, 1), source, fromId, day: dayOf(this.s.minute), hops });
    heardOf(this, a, ev, conf);
    if (a.beliefs.length > 40) {
      a.beliefs.sort((x, y) => this.beliefSalience(y) - this.beliefSalience(x));
      a.beliefs.length = 36;
    }
  }

  beliefSalience(b: Belief): number {
    const ev = this.s.events[b.eventId];
    if (!ev) return 0;
    const age = dayOf(this.s.minute) - b.day;
    return (ev.importance / 5) * Math.exp(-age / 12) * (0.4 + b.confidence);
  }

  /** Make a distorted version of an event as a rumor, choosing a scapegoat the teller dislikes. */
  rumorOf(teller: Agent, ev: SimEvent): string {
    let scapegoat: Agent | null = null;
    let worst = 999;
    for (const [id, r] of Object.entries(teller.rel)) {
      const o = this.agent(+id);
      if (!o || !o.alive || ev.actors.includes(o.id)) continue;
      const sc = r.affection - r.rivalry;
      if (sc < worst) { worst = sc; scapegoat = o; }
    }
    return distortClaim(ev, this.s, this.rng, scapegoat);
  }

  remember(a: Agent | undefined, text: string, valence: number, weight: number, about: number[] = [], eventId = -1) {
    if (!a) return;
    const m: Memory = { day: this.day, text, valence, weight, about, eventId };
    a.memories.unshift(m);
    if (a.memories.length > 24) {
      a.memories.sort((x, y) => y.weight - x.weight);
      a.memories.length = 20;
      a.memories.sort((x, y) => y.day - x.day);
    }
  }

  // ---------- interventions ----------
  intervene(kind: string, params: Record<string, number | string> = {}): SimEvent | null {
    const sp = ensureSpirit(this.s);
    let ev: SimEvent | null = null;
    if (kind === 'answer') ev = answerPrayer(this, Number(params.prayer));
    else if (kind === 'ignore') dismissPrayer(this, Number(params.prayer));
    else if (kind === 'sleep') sp.asleep = !!Number(params.on);
    else if (kind === 'rules') sp.rules = !!Number(params.on);
    else {
      // the spirit's powers cost favor, and a forgotten spirit has none
      const cost = sp.rules ? powerCost(kind) : 0;
      if (cost > 0 && (sp.forgotten || sp.favor < cost)) return null;
      ev = applyIntervention(this, kind, params);
      if (cost > 0 && (ev || kind === 'paint')) sp.favor -= cost;
    }
    this.s.interventions.push({ minute: this.s.minute, kind, params, eventId: ev ? ev.id : -1 });
    this.s.rng = this.rng.state();
    this.version++;
    return ev;
  }

  // ---------- persistence ----------
  snapshot(): SimState {
    this.s.rng = this.rng.state();
    return JSON.parse(JSON.stringify(this.s));
  }
  hash(): string {
    this.s.rng = this.rng.state();
    return hashStr(JSON.stringify(this.s)).toString(16);
  }
  static fromState(state: SimState): Sim { return new Sim(JSON.parse(JSON.stringify(state))); }

  /** Replay recorded interventions from a snapshot up to a target minute. Used to verify determinism. */
  static replay(base: SimState, interventions: SimState['interventions'], untilMinute: number): Sim {
    const sim = Sim.fromState(base);
    const queue = interventions.filter((i) => i.minute >= base.minute).sort((a, b) => a.minute - b.minute);
    let qi = 0;
    while (sim.s.minute < untilMinute) {
      while (qi < queue.length && queue[qi].minute === sim.s.minute) { sim.intervene(queue[qi].kind, queue[qi].params); qi++; }
      sim.step(1);
    }
    while (qi < queue.length && queue[qi].minute === sim.s.minute) { sim.intervene(queue[qi].kind, queue[qi].params); qi++; }
    return sim;
  }
}
