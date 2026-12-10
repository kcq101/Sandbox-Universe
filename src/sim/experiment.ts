// AI Experimentation Laboratory: branch a world, change one condition, run both timelines and compare.
import type { SimEvent, SimState } from './types';
import { Sim } from './sim';
import { RNG } from './rng';
import { MIN_PER_DAY } from './constants';

export interface Variation { key: string; label: string; desc: string; apply: (sim: Sim) => void }

export const VARIATIONS: Variation[] = [
  { key: 'luck', label: 'Different luck', desc: 'Same world, a different roll of the dice from here on', apply: (sim) => { sim.rng = new RNG(sim.rng.state()[0] ^ 0x5bd1e995); } },
  { key: 'drought', label: 'A long drought', desc: 'The summer rains fail', apply: (sim) => { sim.intervene('drought'); } },
  { key: 'blight', label: 'Crop blight', desc: 'Every field and grain store is struck', apply: (sim) => { sim.intervene('blight'); } },
  { key: 'windfall', label: 'Rich treasury', desc: '+1500 coins for the village', apply: (sim) => { sim.intervene('gift_treasury', { amount: 1500 }); } },
  { key: 'no_tax', label: 'Abolish taxes', desc: 'Market tax set to 0%', apply: (sim) => { sim.intervene('set_tax', { rate: 0 }); } },
  { key: 'high_tax', label: 'Heavy taxes', desc: 'Market tax set to 30%', apply: (sim) => { sim.intervene('set_tax', { rate: 0.3 }); } },
  { key: 'immigration', label: 'Wave of settlers', desc: 'Three new families arrive at once', apply: (sim) => { sim.intervene('newcomers'); sim.intervene('newcomers'); sim.intervene('newcomers'); } },
  { key: 'tech', label: 'Age of invention', desc: 'Every technology arrives today', apply: (sim) => { for (const t of ['iron_plough', 'crop_rotation', 'fishing_nets', 'water_mill', 'bellows', 'bookkeeping', 'notice_board', 'herbal_medicine']) sim.intervene('tech', { tech: t }); } },
  { key: 'scandal', label: 'Political scandal', desc: 'A rumor that the elder steals spreads', apply: (sim) => { sim.intervene('scandal'); } },
  { key: 'famine', label: 'Empty granaries', desc: 'Rats spoil the stores twice over', apply: (sim) => { sim.intervene('remove_food'); sim.intervene('remove_food'); } },
];

export interface Metrics { day: number[]; pop: number[]; happiness: number[]; foodPrice: number[]; treasury: number[]; businesses: number[]; gini: number[]; wealth: number[] }
export interface TimelineResult { name: string; metrics: Metrics; events: SimEvent[]; byCat: Record<string, number>; final: Record<string, number>; hash: string }
export interface Comparison { days: number; variation: Variation; control: TimelineResult; variant: TimelineResult; startMinute: number }

function emptyMetrics(): Metrics { return { day: [], pop: [], happiness: [], foodPrice: [], treasury: [], businesses: [], gini: [], wealth: [] }; }

function record(sim: Sim, m: Metrics) {
  const st = sim.s.village.stats[sim.s.village.stats.length - 1];
  if (!st) return;
  m.day.push(st.day); m.pop.push(st.pop); m.happiness.push(st.happiness); m.foodPrice.push(st.foodPrice);
  m.treasury.push(st.treasury); m.businesses.push(st.businesses); m.gini.push(st.gini); m.wealth.push(st.wealth);
}

function summarize(name: string, sim: Sim, m: Metrics, fromEvent: number): TimelineResult {
  const events = sim.s.events.slice(fromEvent).filter((e) => e.importance >= 2);
  const byCat: Record<string, number> = {};
  for (const e of events) byCat[e.cat] = (byCat[e.cat] ?? 0) + 1;
  const n = m.pop.length - 1;
  const deaths = events.filter((e) => e.type === 'death').length, births = events.filter((e) => e.type === 'birth').length;
  return {
    name, metrics: m, events, byCat, hash: sim.hash(),
    final: { pop: m.pop[n] ?? 0, happiness: m.happiness[n] ?? 0, foodPrice: m.foodPrice[n] ?? 0, treasury: m.treasury[n] ?? 0, businesses: m.businesses[n] ?? 0, gini: m.gini[n] ?? 0, births, deaths, wealth: m.wealth[n] ?? 0 },
  };
}

/** Runs both timelines in small slices so the UI stays responsive. */
export async function compareTimelines(base: SimState, variation: Variation, days: number, onProgress?: (f: number) => void): Promise<Comparison> {
  const control = Sim.fromState(base);
  const variant = Sim.fromState(base);
  control.s.timelineName = 'Control'; variant.s.timelineName = variation.label;
  variant.s.parentTimeline = base.timelineName; variant.s.branchMinute = base.minute;
  variation.apply(variant);
  const e0 = base.events.length;
  const mc = emptyMetrics(), mv = emptyMetrics();
  const end = base.minute + days * MIN_PER_DAY;
  while (control.s.minute < end) {
    const step = Math.min(MIN_PER_DAY, end - control.s.minute);
    control.step(step); variant.step(step);
    record(control, mc); record(variant, mv);
    onProgress?.(1 - (end - control.s.minute) / (days * MIN_PER_DAY));
    await new Promise((r) => setTimeout(r, 0));
  }
  return { days, variation, startMinute: base.minute, control: summarize('Control', control, mc, e0), variant: summarize(variation.label, variant, mv, e0) };
}

/** Verify determinism: replaying recorded interventions from a snapshot reproduces the present exactly. */
export function verifyReplay(snapshot: SimState, current: Sim): { ok: boolean; expected: string; got: string; minutes: number } {
  const replayed = Sim.replay(snapshot, current.s.interventions, current.s.minute);
  const expected = current.hash(), got = replayed.hash();
  return { ok: expected === got, expected, got, minutes: current.s.minute - snapshot.minute };
}
