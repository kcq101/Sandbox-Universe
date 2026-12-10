// Tier 3 narrative intelligence: grounded templates for conversation, rumor and history.
// Every sentence produced here is built from recorded simulation data. Nothing is invented.
//
// NarrativeProvider is the seam for an optional language model. The default TemplateNarrator
// needs no network; an LLM-backed provider could rewrite the same grounded facts in richer prose.
import type { Agent, SimEvent, SimState, HistorySummary } from './types';
import { RNG, hash01 } from './rng';
import { SEASON_NAMES, BASE_PRICE, DAYS_PER_SEASON } from './constants';

export interface NarrativeFacts {
  kind: 'conversation' | 'history' | 'biography';
  speaker?: string; listener?: string;
  facts: string[];
}

export interface NarrativeProvider {
  id: string;
  /** Synchronous, deterministic: used inside the simulation loop. */
  line(facts: NarrativeFacts, seed: number): string;
  /** Optional async enhancement used only by the UI (never affects simulation state). */
  enhance?(text: string, facts: NarrativeFacts): Promise<string>;
}

export const TemplateNarrator: NarrativeProvider = {
  id: 'template',
  line(f, seed) {
    if (!f.facts.length) return '';
    return f.facts[Math.floor(hash01(seed, 7) * f.facts.length)];
  },
};

/** Stub showing how a model-backed narrator would plug in. Disabled unless configured by the user. */
export function createLLMNarrator(endpoint: string, apiKey: string): NarrativeProvider {
  return {
    id: 'llm',
    line: TemplateNarrator.line,
    async enhance(text, facts) {
      if (!endpoint || !apiKey) return text;
      try {
        const res = await fetch(endpoint, {
          method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ instruction: 'Rewrite these grounded facts as one short in-world sentence. Do not add facts.', facts: facts.facts, draft: text }),
        });
        const j = await res.json();
        return typeof j.text === 'string' ? j.text : text;
      } catch { return text; }
    },
  };
}

export let narrator: NarrativeProvider = TemplateNarrator;
export function setNarrator(n: NarrativeProvider) { narrator = n; }

const pick = <T,>(arr: T[], seed: number) => arr[Math.floor(hash01(seed, 13) * arr.length) % arr.length];

export function smallTalk(a: Agent, b: Agent, s: SimState, seed: number): string {
  const w = s.world.weather;
  const lines: string[] = [];
  if (w === 'rain') lines.push('Wet enough for you?', 'This rain won\'t quit.', 'Good for the fields, at least.');
  if (w === 'clear') lines.push('Fine day, isn\'t it?', 'Sun\'s out — finally.');
  if (w === 'snow') lines.push('Cold as a smith\'s anvil out here.', 'Snow\'s settling in.');
  if (w === 'storm') lines.push('Batten everything down tonight.', 'Did you hear that thunder?');
  if (a.occupation === b.occupation && a.occupation !== 'child') lines.push('Long shift today.', 'Work never ends, does it?');
  if (a.occupation === 'child') lines.push('Wanna race to the well?', 'Tag! You\'re it!', 'I found a frog!');
  lines.push('How\'s the family?', 'Morning to you.', 'Seen the river lately?', 'Busy week ahead.');
  return narrator.line({ kind: 'conversation', speaker: a.first, listener: b.first, facts: lines }, seed);
}

/** Lower-case a sentence's first word for use mid-sentence, unless it is a name. */
const lcFirst = (t: string) => (/^(A|An|The|Builders|Villagers|Word)\b/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** Produce a distorted retelling of an event (rumor) */
export function distortClaim(ev: SimEvent, s: SimState, rng: RNG, scapegoat: Agent | null): string {
  const t = ev.text;
  switch (ev.cat) {
    case 'conflict':
      return rng.chance(0.5) ? t.replace(/argued|quarrelled|had words/, 'came to blows') : t + ' — and it was not the first time';
    case 'economy':
      if (ev.type === 'business_closed') return t.replace('closed', 'collapsed under debts');
      if (ev.type === 'business_opened') return t + ', backed by money nobody can account for';
      return 'Word is ' + lcFirst(t) + ', and it will only get worse';
    case 'family':
      if (ev.type === 'romance') return t.replace('began courting', 'are secretly engaged');
      return t;
    case 'politics':
      if (ev.type === 'embezzlement' && scapegoat) return `${scapegoat.first} ${scapegoat.last} has been skimming coins from the treasury`;
      if (ev.type === 'elected' || ev.type === 'early_election') return t + ' — though some say the count was rigged';
      return t + ' — and not for the reasons they give';
    default:
      return 'Apparently ' + lcFirst(t) + ', or so the story goes';
  }
}

export function gossipLine(claim: string, seed: number): string {
  return pick([`Did you hear? ${claim}.`, `Between us… ${claim}.`, `They're saying ${claim.charAt(0).toLowerCase() + claim.slice(1)}.`, `You won't believe it — ${claim.charAt(0).toLowerCase() + claim.slice(1)}.`], seed);
}

// ---------------- World Historian ----------------

const CAT_THEME: Record<string, string> = {
  economy: 'a season of ledgers and bargaining', family: 'a season of weddings, births and goodbyes',
  politics: 'a season of politics', conflict: 'a quarrelsome season', environment: 'a season shaped by the weather',
  emergency: 'a season of emergencies', migration: 'a season of comings and goings', construction: 'a season of building',
  social: 'a sociable season', discovery: 'a season of discovery', intervention: 'a season of strange interventions',
};

export function writeHistory(s: SimState, year: number, season: number, fromDay: number, toDay: number): HistorySummary {
  const evs = s.events.filter((e) => e.day >= fromDay && e.day <= toDay && e.importance >= 2 && e.cat !== 'history');
  const byCat: Record<string, number> = {};
  for (const e of evs) byCat[e.cat] = (byCat[e.cat] ?? 0) + e.importance;
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const statsFrom = s.village.stats.find((x) => x.day >= fromDay) ?? s.village.stats[0];
  const statsTo = [...s.village.stats].reverse().find((x) => x.day <= toDay) ?? statsFrom;
  const title = `${SEASON_NAMES[season]} of Year ${year}`;
  const paras: string[] = [];
  const ids: number[] = [];
  const name = s.village.name;

  if (!evs.length) {
    paras.push(`The ${title.toLowerCase()} passed quietly in ${name}. No events of lasting note were recorded.`);
  } else {
    const theme = top.length ? CAT_THEME[top[0][0]] ?? 'an eventful season' : 'an eventful season';
    paras.push(`For ${name}, the ${title.toLowerCase()} was ${theme}. The record holds ${evs.length} notable event${evs.length === 1 ? '' : 's'}.`);
  }

  const sentence = (list: SimEvent[], lead: string) => {
    if (!list.length) return;
    const chosen = [...list].sort((a, b) => b.importance - a.importance || a.minute - b.minute).slice(0, 4);
    chosen.forEach((e) => ids.push(e.id));
    paras.push(lead + ' ' + chosen.map((e) => e.text.replace(/\.$/, '')).join('; ') + '.');
  };
  sentence(evs.filter((e) => e.cat === 'economy' || e.cat === 'construction' || e.cat === 'discovery'), 'In trade and work:');
  sentence(evs.filter((e) => e.cat === 'family' || e.cat === 'migration'), 'Among the families:');
  sentence(evs.filter((e) => e.cat === 'politics' || e.cat === 'conflict'), 'In public life:');
  sentence(evs.filter((e) => e.cat === 'environment' || e.cat === 'emergency' || e.cat === 'intervention'), 'Beyond human hands:');

  if (statsFrom && statsTo) {
    const dp = statsTo.pop - statsFrom.pop;
    const fp = statsTo.foodPrice, fp0 = statsFrom.foodPrice;
    const priceWord = fp > fp0 * 1.15 ? 'rose' : fp < fp0 * 0.87 ? 'fell' : 'held steady';
    paras.push(`By season's end the village counted ${statsTo.pop} residents (${dp >= 0 ? '+' : ''}${dp}). The price of a loaf ${priceWord} at ${fp.toFixed(1)} coins, and the treasury stood at ${Math.round(statsTo.treasury)} coins. Average contentment was ${Math.round(statsTo.happiness)} out of 100.`);
  }
  return {
    id: s.nextId.history++, year, season, fromDay, toDay, title, paragraphs: paras, eventIds: ids,
    stats: { pop: statsTo?.pop ?? 0, happiness: statsTo?.happiness ?? 0, foodPrice: statsTo?.foodPrice ?? BASE_PRICE.bread, events: evs.length, days: DAYS_PER_SEASON },
  };
}

export function biography(a: Agent, s: SimState): string {
  const evs = a.life.map((id) => s.events.find((e) => e.id === id)).filter(Boolean) as SimEvent[];
  if (!evs.length) return `${a.first} has lived a quiet life so far.`;
  return evs.slice(0, 8).map((e) => e.text).join(' ');
}
