// "While you were away": how much of Westhaven's life passes while the player is gone, and a
// digest of that stretch built only from recorded events and the daily statistics. No DOM access.
import type { SimEvent, SimState } from './types';
import { MIN_PER_DAY, TICK } from './constants';

export type AwayMode = 'wait' | 'gentle' | 'full';

/** perHour: game minutes that pass per real hour away; max: the most that can pass in one absence. */
export const AWAY_MODES: { key: AwayMode; label: string; desc: string; perHour: number; max: number; cap: string }[] = [
  { key: 'wait', label: 'Waits for you', desc: 'Time stops whenever you leave.', perHour: 0, max: 0, cap: '' },
  { key: 'gentle', label: 'Lives on gently', desc: 'One day passes for every hour you are away, up to a season (7 days).', perHour: MIN_PER_DAY, max: 7 * MIN_PER_DAY, cap: 'a season' },
  { key: 'full', label: 'Lives on at 1×', desc: 'Time runs as if you had left it at 1× (about 5 days an hour), up to a year (28 days).', perHour: 7200, max: 28 * MIN_PER_DAY, cap: 'a year' },
];
export const DEFAULT_AWAY: AwayMode = 'gentle';
/** Absences shorter than this (a quick app switch) never trigger a catch-up. */
export const MIN_AWAY_MS = 10 * 60_000;
/** Catch-ups shorter than this are run silently, without a digest. */
export const MIN_DIGEST_MINUTES = 120;

export function awayMode(key: string | null | undefined): AwayMode {
  return AWAY_MODES.some((m) => m.key === key) ? (key as AwayMode) : DEFAULT_AWAY;
}

/** Game minutes to simulate for a real absence. Leaving the world paused means it waits. */
export function awayGameMinutes(awayMs: number, mode: AwayMode, paused: boolean): number {
  const m = AWAY_MODES.find((x) => x.key === mode) ?? AWAY_MODES[1];
  if (paused || m.perHour === 0 || !(awayMs >= MIN_AWAY_MS)) return 0;
  const raw = Math.min(m.max, (awayMs / 3_600_000) * m.perHour);
  return Math.floor(raw / TICK) * TICK;
}

type Stats = SimState['village']['stats'][number];

/** Taken just before the catch-up runs, so the digest can compare before and after. */
export interface AwayStart { minute: number; eventCount: number; historyCount: number; pop: number; stats: Stats | null }

export function awayStart(s: SimState): AwayStart {
  return {
    minute: s.minute, eventCount: s.events.length, historyCount: s.histories.length,
    pop: s.agents.filter((a) => a.alive).length, stats: s.village.stats[s.village.stats.length - 1] ?? null,
  };
}

export interface Digest {
  awayMs: number;
  fromMinute: number;
  toMinute: number;
  /** the stories to lead with: most important first */
  headlines: number[];
  /** births, deaths, weddings, arrivals and departures, in order */
  lives: number[];
  /** villagers most involved in what happened, with the event that involved them most */
  people: { id: number; score: number; eventId: number }[];
  before: { pop: number; happiness: number; foodPrice: number; treasury: number; businesses: number } | null;
  after: { pop: number; happiness: number; foodPrice: number; treasury: number; businesses: number } | null;
  /** historian's summaries written during the absence */
  histories: number[];
  /** how many events made the Chronicle (importance ≥ 2, not secret) */
  newsCount: number;
}

const LIFE = new Set(['birth', 'death', 'wedding', 'arrival', 'departure']);
const SKIP = new Set(['season', 'chronicle_begins']);

/** Events the public Chronicle would print: what the player is allowed to be told. */
const isNews = (e: SimEvent) => !e.secret && e.cat !== 'history' && !SKIP.has(e.type) && e.importance >= 2;

export function buildDigest(s: SimState, start: AwayStart, awayMs: number): Digest {
  const news = s.events.slice(start.eventCount).filter(isNews);
  const byImportance = (a: SimEvent, b: SimEvent) => b.importance - a.importance || b.minute - a.minute;
  const headlines = news.filter((e) => !LIFE.has(e.type) || e.importance >= 4).sort(byImportance).slice(0, 5).map((e) => e.id);
  const lives = news.filter((e) => LIFE.has(e.type) && !headlines.includes(e.id)).map((e) => e.id);

  const score = new Map<number, { score: number; best: SimEvent }>();
  for (const e of news) for (const id of e.actors) {
    const a = s.agents[id];
    if (!a || !a.alive) continue;
    const cur = score.get(id);
    if (!cur) score.set(id, { score: e.importance, best: e });
    else { cur.score += e.importance; if (byImportance(e, cur.best) < 0) cur.best = e; }
  }
  const people = [...score.entries()].filter(([, v]) => v.score >= 3).sort((a, b) => b[1].score - a[1].score || a[0] - b[0]).slice(0, 3)
    .map(([id, v]) => ({ id, score: v.score, eventId: v.best.id }));

  const last = s.village.stats[s.village.stats.length - 1] ?? null;
  const pick = (st: Stats | null, pop: number) => (st ? { pop, happiness: st.happiness, foodPrice: st.foodPrice, treasury: st.treasury, businesses: st.businesses } : null);
  return {
    awayMs, fromMinute: start.minute, toMinute: s.minute, headlines, lives, people,
    before: pick(start.stats, start.pop), after: pick(last, s.agents.filter((a) => a.alive).length),
    histories: s.histories.slice(start.historyCount).map((h) => h.id), newsCount: news.length,
  };
}

/** "4 hours", "1 day", "6 days" — how much game time passed. */
export function gameSpan(minutes: number): string {
  if (minutes >= MIN_PER_DAY) { const d = Math.round(minutes / MIN_PER_DAY); return `${d} day${d === 1 ? '' : 's'}`; }
  const h = Math.max(1, Math.round(minutes / 60));
  return `${h} hour${h === 1 ? '' : 's'}`;
}

/** "40 minutes", "9 hours", "3 days" — how long the player was gone. */
export function realSpan(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'}`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`;
  const d = Math.round(h / 24);
  return `${d} days`;
}
