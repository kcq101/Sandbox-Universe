/**
 * The spirit's page: its earned name, the spiral that holds its favor, the vigil of the village's faith,
 * the prayer slips with their burning candles, its legend, and its powers.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Agent, Prayer, SimState } from '../sim/types';
import { BELIEVER, DOUBTER, faithOf, spiritStats } from '../sim/spirit';
import { INTERVENTIONS } from '../sim/interventions';
import { OCC_LABEL, TECHNOLOGIES, MIN_PER_DAY } from '../sim/constants';
import { useApp, powerPrice, Portrait, Section, agentAge } from './common';
import { Icon, spiralPath, POWER_ICON } from './icons';

// ------------------------------------------------------------------ shared drawing

/** Gradients and the engraving hatch, defined once for every SVG on the page. */
export function Defs() {
  return (
    <svg className="defs" aria-hidden>
      <defs>
        <pattern id="hatch" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="2.2" stroke="rgba(47,36,24,0.5)" strokeWidth="0.75" /></pattern>
        <linearGradient id="gild" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbeab0" /><stop offset="0.55" stopColor="#e9c46a" /><stop offset="1" stopColor="#c8923a" /></linearGradient>
        <radialGradient id="stone" cx="0.38" cy="0.32" r="0.8"><stop offset="0" stopColor="#6b7468" /><stop offset="0.7" stopColor="#465045" /><stop offset="1" stopColor="#323a32" /></radialGradient>
        <radialGradient id="halo"><stop offset="0" stopColor="rgba(250,214,120,0.85)" /><stop offset="1" stopColor="rgba(250,214,120,0)" /></radialGradient>
        <linearGradient id="flame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#d9722b" /><stop offset="0.35" stopColor="#f2b34a" /><stop offset="0.8" stopColor="#fff1c2" /><stop offset="1" stopColor="#fffbe8" /></linearGradient>
        <linearGradient id="wax" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#e9dcc0" /><stop offset="0.45" stopColor="#fbf4e2" /><stop offset="1" stopColor="#d6c6a2" /></linearGradient>
        <linearGradient id="brassG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e3c67b" /><stop offset="1" stopColor="#8a6a2c" /></linearGradient>
      </defs>
    </svg>
  );
}

const BIG_SPIRAL = spiralPath(50, 50, 40, 3.1, 0.2);
const SMALL_SPIRAL = spiralPath(50, 50, 40, 2.2, 0.2);

/** The spirit's sigil, carved in slate and gilded from the centre outwards as far as its favor reaches. */
export function SpiralMeter({ value, cap, size = 108, mini = false }: { value: number; cap: number; size?: number; mini?: boolean }) {
  const f = Math.max(0, Math.min(1, cap > 0 ? value / cap : 0));
  const d = mini ? SMALL_SPIRAL : BIG_SPIRAL;
  return (
    <svg className="meter" viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`Favor ${Math.floor(value)} of ${cap}`}>
      <circle cx="50" cy="50" r="48" fill="url(#stone)" stroke="rgba(30,24,15,0.6)" strokeWidth={mini ? 3 : 1.2} />
      {!mini && <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="0.8" />}
      <circle cx="50" cy="50" r="42" fill="url(#halo)" opacity={0.15 + f * 0.55} />
      <path d={d} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={mini ? 9 : 5.5} strokeLinecap="round" transform="translate(0.7 1)" />
      <path className="groove" d={d} fill="none" strokeWidth={mini ? 9 : 5.5} strokeLinecap="round" style={{ stroke: 'rgba(12,10,6,0.45)' }} />
      <path className="lit" d={d} fill="none" stroke="url(#gild)" strokeWidth={mini ? 8 : 4.4} strokeLinecap="round" pathLength={100} strokeDasharray={`${(f * 100).toFixed(2)} 100`} />
    </svg>
  );
}

/** A small, fully gilded spiral: the mark of a price in favor. */
export function Cost({ n }: { n: number }) {
  return <em className="cost"><svg className="mini-spiral" viewBox="0 0 100 100"><path d={SMALL_SPIRAL} fill="none" stroke="currentColor" strokeWidth="11" strokeLinecap="round" /></svg>{n}</em>;
}

/** One candle of faith: lit for a believer, guttering for the unsure, cold for a doubter. */
export function FaithMark({ faith }: { faith: number }) {
  return (
    <svg viewBox="0 0 8 16" aria-hidden>
      <rect x="2.2" y="8.5" width="3.6" height="7.5" rx="0.6" fill="url(#wax)" stroke="rgba(47,36,24,0.45)" strokeWidth="0.5" />
      {faith >= DOUBTER ? <path d={faith >= BELIEVER ? 'M4 1.2C5.9 3.4 6 5.6 4 7.6 2 5.6 2.1 3.4 4 1.2z' : 'M4 4C5.1 5.2 5.2 6.4 4 7.6 2.8 6.4 2.9 5.2 4 4z'} fill="url(#flame)" opacity={faith >= BELIEVER ? 1 : 0.4} />
        : <path d="M4 8.2c-.8-1.1.6-1.8-.1-3" fill="none" stroke="rgba(47,36,24,0.35)" strokeWidth="0.5" />}
    </svg>
  );
}

const hash01 = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** The vigil: a candle for every villager, in order of faith. */
function Vigil({ s }: { s: SimState }) {
  const living = s.agents.filter((a) => a.alive).sort((a, b) => faithOf(b) - faithOf(a));
  const st = spiritStats(s);
  const step = 8, w = living.length * step + 4;
  return (
    <div className="vigil" aria-label={`${st.believers} believe, ${st.unsure} waver, ${st.doubters} doubt`}>
      <svg viewBox={`0 0 ${w} 34`} preserveAspectRatio="xMidYMax meet" aria-hidden>
        <line x1="0" y1="33" x2={w} y2="33" stroke="rgba(47,36,24,0.45)" strokeWidth="1" />
        {living.map((a, i) => {
          const f = faithOf(a), x = 2 + i * step + step / 2, h = 9 + hash01(a.id) * 6, top = 33 - h;
          const lit = f >= BELIEVER, warm = f >= DOUBTER;
          const fh = lit ? 8 + (f - BELIEVER) / 50 * 5 : 3.2;
          return (
            <g key={a.id}>
              {lit && <circle cx={x} cy={top - fh * 0.55} r={5 + (f - BELIEVER) / 12} fill="url(#halo)" opacity="0.75" />}
              <rect x={x - 2.1} y={top} width="4.2" height={h} rx="0.6" fill="url(#wax)" stroke="rgba(47,36,24,0.4)" strokeWidth="0.5" />
              <line x1={x} y1={top} x2={x} y2={top - 1.4} stroke="#3a2c1c" strokeWidth="0.6" />
              {warm ? <path d={`M${x} ${top - 1 - fh}C${x + 2.2} ${top - 1 - fh * 0.55} ${x + 2} ${top - 2} ${x} ${top - 0.8}C${x - 2} ${top - 2} ${x - 2.2} ${top - 1 - fh * 0.55} ${x} ${top - 1 - fh}z`} fill="url(#flame)" opacity={lit ? 1 : 0.32} />
                : <path d={`M${x} ${top - 1.5}c-1.2-1.5 1-2.6 0-4.4`} fill="none" stroke="rgba(47,36,24,0.28)" strokeWidth="0.6" />}
            </g>
          );
        })}
      </svg>
      <div className="vigil-key">
        <span><FaithMark faith={80} /><b>{st.believers}</b> believe</span>
        <span><FaithMark faith={35} /><b>{st.unsure}</b> waver</span>
        <span><FaithMark faith={0} /><b>{st.doubters || 'none'}</b> doubt</span>
      </div>
    </div>
  );
}

/** The prayer's own candle, burning down as its time runs out. */
function Candle({ frac }: { frac: number }) {
  const h = 6 + 34 * Math.max(0, Math.min(1, frac)), top = 51 - h;
  const fs = frac < 0.15 ? 0.7 : 1;
  return (
    <svg className="candle" viewBox="0 0 18 58" aria-hidden>
      <circle cx="9" cy={top - 7} r="9" fill="url(#halo)" opacity={0.55 * fs} />
      <rect x="5" y={top} width="8" height={h} rx="1" fill="url(#wax)" stroke="rgba(47,36,24,0.45)" strokeWidth="0.6" />
      <path d={`M6.2 ${top}c0 2.2-.9 3.1-.9 4.6 0 .9.9.9.9 0`} fill="#f3e9d1" stroke="rgba(47,36,24,0.3)" strokeWidth="0.4" />
      <line x1="9" y1={top} x2="9" y2={top - 2.2} stroke="#2f2418" strokeWidth="0.8" />
      <path className="flame" d={`M9 ${top - 2 - 11 * fs}C${9 + 4 * fs} ${top - 2 - 6 * fs} ${9 + 3.6 * fs} ${top - 2} 9 ${top - 1.4}C${9 - 3.6 * fs} ${top - 2} ${9 - 4 * fs} ${top - 2 - 6 * fs} 9 ${top - 2 - 11 * fs}z`} fill="url(#flame)" />
      <ellipse cx="9" cy="52.5" rx="8" ry="2.6" fill="url(#brassG)" stroke="rgba(47,36,24,0.5)" strokeWidth="0.5" />
      <path d="M2 52.5c0 2.2 3.2 3.5 7 3.5s7-1.3 7-3.5" fill="none" stroke="rgba(47,36,24,0.5)" strokeWidth="0.5" />
    </svg>
  );
}

/** Tally marks in fives, as a villager would scratch them. */
function Tally({ n, className }: { n: number; className?: string }) {
  const shown = Math.min(n, 30);
  const groups = Math.ceil(shown / 5);
  const marks: React.ReactNode[] = [];
  for (let g = 0; g < groups; g++) {
    const inG = Math.min(5, shown - g * 5), x0 = g * 17 + 1;
    for (let i = 0; i < Math.min(4, inG); i++) {
      const j = hash01(g * 7 + i) - 0.5;
      marks.push(<line key={`${g}-${i}`} x1={x0 + i * 3 + j * 0.6} y1={3 + j} x2={x0 + i * 3 - j * 0.6} y2={17 - j * 0.8} />);
    }
    if (inG === 5) marks.push(<line key={`${g}-x`} x1={x0 - 1.5} y1={14} x2={x0 + 11} y2={5} />);
  }
  const w = Math.max(4, groups * 17);
  return <svg className={'tally ' + (className ?? '')} viewBox={`0 0 ${w} 20`} width={w} height={20} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden>{marks}</svg>;
}

// ------------------------------------------------------------------ the spirit's name

const KIND_EPITHET: Record<string, string> = { rain: 'the Rainbringer', food: 'the Breadgiver', customers: 'the Friend of Trade', work: 'the Giver of Work', love: 'the Matchmaker', comfort: 'the Consoler', victory: 'the Kingmaker', vengeance: 'the Stern One', home: 'the Hearthkeeper' };

/** What the village calls its spirit, earned from what the spirit has done. */
export function epithet(s: SimState): { so: string; name: string } {
  const sp = s.spirit!;
  const v = s.village.name;
  if (!sp.rules) return { so: 'Free play', name: 'The Unbound Spirit' };
  if (sp.forgotten) return { so: `${v} once called you`, name: 'the Forgotten' };
  if (!sp.answered) return sp.unanswered ? { so: `${v} calls you`, name: 'the Silent One' } : { so: `${v} has no name for you yet`, name: 'the Unknown Spirit' };
  const kinds: Record<string, number> = {};
  for (const e of s.events) if (e.type === 'miracle' && e.data?.kind) kinds[e.data.kind as string] = (kinds[e.data.kind as string] ?? 0) + 1;
  const [top, c] = Object.entries(kinds).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  const total = sp.answered;
  if ((kinds.vengeance ?? 0) >= 2 && (kinds.vengeance ?? 0) / total >= 0.25) return { so: `${v} calls you`, name: 'the Stern One' };
  if (c >= 3 && c / total >= 0.34) return { so: `${v} calls you`, name: KIND_EPITHET[top] ?? 'the Listening One' };
  if (sp.unanswered > total * 1.5) return { so: `${v} calls you`, name: 'the Fickle One' };
  return { so: `${v} calls you`, name: 'the Listening One' };
}

// ------------------------------------------------------------------ favor, with feedback when it moves

function FavorLine({ favor, cap, income }: { favor: number; cap: number; income: number }) {
  const n = Math.floor(favor);
  const prev = useRef(n);
  const [deltas, setDeltas] = useState<{ id: number; d: number }[]>([]);
  const idRef = useRef(1);
  useEffect(() => {
    const d = n - prev.current;
    prev.current = n;
    if (d <= -1 || d >= 5) {
      const id = idRef.current++;
      setDeltas((x) => [...x.slice(-2), { id, d }]);
      setTimeout(() => setDeltas((x) => x.filter((y) => y.id !== id)), 1300);
    }
  }, [n]);
  return (
    <div className="favor-line">
      <span className="n" data-testid="favor-n">{n}</span><span className="of">favor</span>
      <span className="inc">The stone holds up to {cap}. {income > 0 ? `Faith adds about ${Math.round(income)} a day.` : 'Without faith, nothing is added.'}</span>
      {deltas.map((x) => <span key={x.id} className={'delta ' + (x.d < 0 ? 'spend' : 'gain')}>{x.d > 0 ? '+' : '−'}{Math.abs(x.d)}</span>)}
    </div>
  );
}

// ------------------------------------------------------------------ prayers

const FAITH_ADJ = (f: number) => f >= 75 ? 'devout' : f >= BELIEVER ? 'believes' : f >= DOUBTER ? 'wavering' : 'doubts you';

function candlePhrase(a: Agent, p: Prayer, now: number) {
  const pron = a.sex === 'f' ? 'Her' : 'His';
  const left = p.expires - now;
  if (left < 120) return `${pron} candle is almost out.`;
  const endDay = Math.floor(p.expires / MIN_PER_DAY), today = Math.floor(now / MIN_PER_DAY);
  const h = (p.expires % MIN_PER_DAY) / 60;
  const part = h < 5 ? 'night' : h < 11 ? 'morning' : h < 14 ? 'midday' : h < 18 ? 'afternoon' : h < 22 ? 'evening' : 'night';
  let when: string;
  if (endDay === today) when = part === 'midday' ? 'midday' : part === 'night' ? 'tonight' : `this ${part}`;
  else if (endDay === today + 1) when = h < 5 ? 'late tonight' : part === 'midday' ? 'midday tomorrow' : `tomorrow ${part}`;
  else when = 'the day after tomorrow';
  return `${pron} candle burns until ${when}.`;
}

type Gone = { p: Prayer; how: 'granted' | 'passed'; at: number };

function Slip({ p, gone, onGone }: { p: Prayer; gone?: 'granted' | 'passed'; onGone?: (p: Prayer, how: 'granted' | 'passed') => void }) {
  const { sim, toast, focusAgent } = useApp();
  const a = sim.agent(p.agentId);
  if (!a) return null;
  const sp = sim.s.spirit!;
  const short = sp.rules && sp.favor < p.cost;
  const now = sim.s.minute;
  const frac = gone ? 0.5 : (p.expires - now) / Math.max(60, p.expires - p.minute);
  const urgent = !gone && p.expires - now < 6 * 60;
  const occ = a.occupation === 'child' ? 'Child' : OCC_LABEL[a.occupation];
  const grant = () => {
    const ev = sim.intervene('answer', { prayer: p.id });
    if (ev) { onGone?.(p, 'granted'); toast(ev.text, ev.id, 'miracle'); }
    else toast('That prayer can no longer be answered.');
  };
  const pass = () => { sim.intervene('ignore', { prayer: p.id }); onGone?.(p, 'passed'); toast(`${a.first}'s prayer goes unanswered.`); };
  return (
    <div className={'slip-wrap' + (gone ? ' leaving ' + gone : '')}>
      <article className={'slip' + (p.kind === 'vengeance' ? ' dark' : '') + (urgent ? ' urgent' : '')} data-testid={gone ? undefined : 'prayer'}>
        <button className="slip-who" onClick={() => focusAgent(a.id, true)} aria-label={`Show ${a.first} on the map`}><Portrait a={a} size={52} /></button>
        <div className="slip-main">
          <div className="slip-name">{a.first} {a.last} <Icon name={p.kind} title={p.kind} /></div>
          <div className="slip-meta">{occ}, {agentAge(sim, a)}<FaithMark faith={faithOf(a)} />{FAITH_ADJ(faithOf(a))}</div>
          <blockquote className="slip-text">{p.text}</blockquote>
          <ul className="slip-why">{p.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
          {p.ripple && <p className="slip-ripple"><Icon name="scales" />{p.ripple}</p>}
          <div className="slip-foot">
            <button className="grant" data-testid={gone ? undefined : 'answer'} disabled={!!gone || short || sp.forgotten} onClick={grant}>Grant{sp.rules && <Cost n={p.cost} />}</button>
            <button className="pass" disabled={!!gone} onClick={pass}>Let it pass</button>
            {short && !gone ? <span className="slip-short">You need {p.cost} favor to grant this; you hold {Math.floor(sp.favor)}.</span>
              : <span className="slip-time">{gone === 'granted' ? 'Granted.' : gone === 'passed' ? 'The candle gutters out.' : candlePhrase(a, p, now)}</span>}
          </div>
        </div>
        <Candle frac={frac} />
      </article>
    </div>
  );
}

// ------------------------------------------------------------------ the page

export function SpiritTab() {
  const { sim, toast, setTool, tool } = useApp();
  const [tax, setTax] = useState(Math.round(sim.s.village.taxRate * 100));
  const [gone, setGone] = useState<Gone[]>([]);
  const sp = sim.s.spirit!;
  const st = spiritStats(sim.s);
  const name = useMemo(() => epithet(sim.s), [sim.s, sp.answered, sp.unanswered, sp.rules, sp.forgotten]); // eslint-disable-line react-hooks/exhaustive-deps
  const use = (kind: string, params: Record<string, number | string> = {}) => {
    const pp = powerPrice(sim, kind);
    if (pp.blocked) { toast(pp.blocked); return null; }
    const ev = sim.intervene(kind, params);
    toast(ev ? ev.text : 'Nothing came of it.', ev?.id);
    return ev;
  };
  const onGone = (p: Prayer, how: Gone['how']) => {
    const at = sorted.findIndex((x) => x.id === p.id);
    setGone((g) => [...g, { p, how, at }]);
    setTimeout(() => setGone((g) => g.filter((x) => x.p.id !== p.id)), 1250);
  };
  const sorted = sp.prayers.slice().sort((x, y) => x.expires - y.expires);
  const shown: { p: Prayer; how?: Gone['how'] }[] = sorted.map((p) => ({ p }));
  for (const g of gone) if (!sorted.some((p) => p.id === g.p.id)) shown.splice(Math.min(g.at, shown.length), 0, { p: g.p, how: g.how });
  const groups: [string, string][] = [['nature', 'Weather and land'], ['economy', 'Trade and coin'], ['society', 'The village folk']];
  const lightning = powerPrice(sim, 'fire');
  const shrine = sp.shrineId >= 0 ? sim.building(sp.shrineId) : undefined;
  return (
    <div className="panel spirit-page">
      <header className="spirit-head">
        <SpiralMeter value={sp.rules ? sp.favor : 1} cap={sp.rules ? st.cap : 1} />
        <div className="spirit-title">
          <div className="so-called">{name.so}</div>
          <h2 className="epithet">{name.name}</h2>
          {sp.rules ? <FavorLine favor={sp.favor} cap={st.cap} income={st.income} /> : <div className="sub">Every power costs nothing. Turn the spirit's rules back on in the Lab.</div>}
        </div>
      </header>
      {sp.rules && <div data-testid="favor-card">
        <Vigil s={sim.s} />
        {sp.forgotten ? <p className="vigil-warn">Nobody remembers you. Your power has faded.</p>
          : st.believers === 0 ? <p className="vigil-warn">Not one candle is lit for you. If doubt spreads much further, you will be forgotten.</p> : null}
      </div>}

      {sp.rules && (
        <Section title="Prayers at the stone">
          <div className="slips">
            {shown.length ? shown.map(({ p, how }) => <Slip key={p.id} p={p} gone={how} onGone={onGone} />)
              : <p className="slips-empty">{sp.asleep ? 'You slept, and nobody prayed.' : 'No one is praying now.'} Prayers come from real trouble: hunger, drought, failing shops, lost work, love, grief, elections and grudges.</p>}
          </div>
        </Section>
      )}

      {sp.rules && (
        <Section title="What the valley says of you">
          <div className="legend">
            <span>Answered</span><Tally n={sp.answered} /><b>{sp.answered}</b>
            <span>Left unheard</span><Tally n={sp.unanswered} className="unheard" /><b>{sp.unanswered}</b>
          </div>
          <div className="shrine-line"><Icon name="shrine" />
            <span>{shrine ? (shrine.built ? <><b>A shrine stands in your honour.</b> It draws more favor each day and lets the stone hold more.</> : <><b>Your believers are raising a shrine.</b></>)
              : <>Believers will raise you a shrine once <b>15 believe</b> ({st.believers} now) and you have <b>answered 5 prayers</b> ({sp.answered} so far).</>}</span>
          </div>
        </Section>
      )}

      {groups.map(([g, label]) => (
        <Section key={g} title={label}>
          <div className="grid-tools">{INTERVENTIONS.filter((i) => i.group === g).map((i) => { const pp = powerPrice(sim, i.kind); return <button key={i.kind} className={'tool' + (pp.blocked ? ' dim-tool' : '')} onClick={() => use(i.kind)}><Icon name={POWER_ICON[i.kind] ?? 'spirit'} /><span>{i.label}</span><small>{i.desc}</small>{pp.cost > 0 && <Cost n={pp.cost} />}</button>; })}</div>
        </Section>
      ))}
      <Section title="Strike with lightning">
        <button className={'btn' + (tool.kind === 'fire' ? ' on' : '')} onClick={() => { if (lightning.blocked) { toast(lightning.blocked); return; } setTool(tool.kind === 'fire' ? { kind: 'inspect' } : { kind: 'fire' }); }}><Icon name="lightning" />{tool.kind === 'fire' ? 'Tap a building, or cancel' : 'Choose a building'}{lightning.cost > 0 && <Cost n={lightning.cost} />}</button>
      </Section>
      <Section title="Teach a new craft">
        {Object.entries(TECHNOLOGIES).map(([k, t]) => {
          const has = sim.s.village.technologies.includes(k);
          const pp = powerPrice(sim, 'tech');
          return <div key={k} className="tech-row"><span><Icon name={k} /><span><b>{t.label}</b><br /><span className="dim small">{t.desc}</span></span></span><button className="btn small" disabled={has} onClick={() => use('tech', { tech: k })}>{has ? 'Known' : 'Teach'}{!has && pp.cost > 0 && <Cost n={pp.cost} />}</button></div>;
        })}
      </Section>
      <Section title="Decree a market tax">
        <div className="tax"><input type="range" min={0} max={40} value={tax} onChange={(e) => setTax(+e.target.value)} aria-label="Tax rate" /><b>{tax}%</b><button className="btn small" onClick={() => { if (use('set_tax', { rate: tax / 100 })) toast(`Market tax decreed at ${tax}%`); }}>Decree{powerPrice(sim, 'set_tax').cost > 0 && <Cost n={powerPrice(sim, 'set_tax').cost} />}</button></div>
      </Section>
      <p className="power-note">To meddle in a friendship or a feud, open a villager, choose Bonds, then choose someone{powerPrice(sim, 'alliance').cost ? ` (${powerPrice(sim, 'alliance').cost} favor)` : ''}.</p>
    </div>
  );
}

// ------------------------------------------------------------------ the HUD's day dial

const SKY: [number, string][] = [[0, '#243049'], [4.5, '#2b3656'], [6, '#d7a487'], [7.5, '#c5d6cd'], [12, '#b7d0cf'], [16.5, '#c6d2bf'], [18.5, '#dc9963'], [20, '#4b4560'], [21.5, '#243049'], [24, '#243049']];
const GROUND = ['#5f7a3e', '#6d7f3a', '#8a6a33', '#d9dccf'];
function lerpHex(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function skyAt(h: number) {
  for (let i = 1; i < SKY.length; i++) if (h <= SKY[i][0]) { const [h0, c0] = SKY[i - 1], [h1, c1] = SKY[i]; return lerpHex(c0, c1, (h - h0) / (h1 - h0)); }
  return SKY[0][1];
}

/** A brass-rimmed dial: the sky at this hour, the sun or moon on its arc, and the season's ground. */
export function DayDial({ minute, season }: { minute: number; season: number }) {
  const h = (minute % MIN_PER_DAY) / 60;
  const day = h >= 6 && h < 18;
  const t = day ? (h - 6) / 12 : ((h + 6) % 24) / 12;
  const ang = Math.PI * (1 - t);
  const x = 20 + Math.cos(ang) * 12.5, y = 22 - Math.sin(ang) * 12.5;
  const night = h < 5.5 || h > 19.5;
  return (
    <svg className="dial" viewBox="0 0 40 40" aria-hidden>
      <clipPath id="dialclip"><circle cx="20" cy="20" r="17" /></clipPath>
      <g clipPath="url(#dialclip)">
        <rect x="0" y="0" width="40" height="40" fill={skyAt(h)} />
        {night && <g fill="#f4ecd0">{[[9, 10], [27, 8], [31, 15], [14, 6], [22, 13]].map(([sx, sy], i) => <circle key={i} cx={sx} cy={sy} r={0.55} />)}</g>}
        {day ? <><circle cx={x} cy={y} r="6" fill="url(#halo)" /><circle cx={x} cy={y} r="3.2" fill="#f7d36b" stroke="#c8923a" strokeWidth="0.6" /></>
          : <><circle cx={x} cy={y} r="3" fill="#f1ead2" /><circle cx={x + 1.4} cy={y - 0.8} r="2.6" fill={skyAt(h)} /></>}
        <path d="M2 27c5-3.5 9-4 14-1.5 4 2 8 1.8 12-.6 4-2.3 7-2.2 10 .1V40H2z" fill={GROUND[season]} />
        <path d="M2 31c6-2 12-1.6 18 0s12 1.4 18-.4V40H2z" fill="rgba(0,0,0,0.12)" />
      </g>
      <circle cx="20" cy="20" r="17" fill="none" stroke="url(#brassG)" strokeWidth="2.4" />
      <circle cx="20" cy="20" r="18.6" fill="none" stroke="rgba(47,36,24,0.55)" strokeWidth="0.8" />
    </svg>
  );
}
