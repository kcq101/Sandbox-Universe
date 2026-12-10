// Main tabs: People (Observer), Chronicle, Village (World Intelligence), Build (Architect), Influence, Lab.
import { useMemo, useState } from 'react';
import type { Agent, Good } from '../sim/types';
import { GOODS } from '../sim/types';
import { BUSINESS_DEFS, BUILDING_LABEL, BUILDING_FOOTPRINT, GOOD_LABEL, OCC_LABEL, SEASON_NAMES, TECHNOLOGIES, dateLabel, MIN_PER_DAY, BASE_PRICE } from '../sim/constants';
import { INTERVENTIONS } from '../sim/interventions';
import { VARIATIONS, compareTimelines, verifyReplay, type Comparison } from '../sim/experiment';
import { createWesthaven } from '../sim/genesis';
import { Sim } from '../sim/sim';
import { useApp, Portrait, Spark, EventLine, AgentLink, Section, CatDot, moodWord, agentAge, safeLS, powerPrice } from './common';
import { Icon, GOOD_GLYPH } from './icons';
import { PortraitRow, Leaders, Stamp, Trend, WeatherGlass, temperWord, buildingIcon } from './ledger';
import type { ReactNode } from 'react';
import { AWAY_MODES, awayMode, type AwayMode } from '../sim/digest';
import { CAT_COLOR } from '../render/palette';
import { putWorld, listWorlds, getWorld, deleteWorld, downloadJSON, prepareDownloads, type SaveMeta } from '../store/db';
import { useEffect } from 'react';

// ------------------------------------------------------------------ People (Observer)

export function PeopleTab() {
  const { sim, focusAgent } = useApp();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'name' | 'mood' | 'wealth' | 'age'>('name');
  const live = sim.s.agents.filter((a) => a.alive);
  const gone = sim.s.agents.filter((a) => !a.alive).slice(-20).reverse();
  let list = live.filter((a) => (a.first + ' ' + a.last + ' ' + OCC_LABEL[a.occupation]).toLowerCase().includes(q.toLowerCase()));
  const purse = (a: Agent) => sim.household(a.householdId)?.purse ?? 0;
  list = list.sort((a, b) => sort === 'name' ? (a.last + a.first).localeCompare(b.last + b.first) : sort === 'mood' ? b.mood - a.mood : sort === 'wealth' ? purse(b) - purse(a) : a.birthDay - b.birthDay);
  return (
    <div className="panel">
      <header><h2>The People of {sim.s.village.name}</h2><div className="sub">{live.length} living souls. Tap anyone to follow them.</div></header>
      <div className="search-row">
        <input placeholder="Search names or trades…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="name">Name</option><option value="mood">Mood</option><option value="wealth">Wealth</option><option value="age">Age</option></select>
      </div>
      <div className="people">
        {list.map((a) => (
          <button key={a.id} className="person" onClick={() => focusAgent(a.id, true)}>
            <Portrait a={a} size={40} />
            <div className="p-main"><b>{a.first} {a.last}</b><span className="dim">{a.occupation === 'child' ? 'Child' : OCC_LABEL[a.occupation]}, {agentAge(sim, a)}{sim.s.village.elderId === a.id ? ', the elder' : ''}</span></div>
            <span className={'p-mood' + (a.mood > 62 ? ' good' : a.mood < 35 ? ' bad' : '')}>{moodWord(a.mood).toLowerCase()}</span>
          </button>
        ))}
      </div>
      {gone.length > 0 && <Section title="Departed">
        <div className="chips">{gone.map((a) => <AgentLink key={a.id} id={a.id} />)}</div>
      </Section>}
    </div>
  );
}

// ------------------------------------------------------------------ Chronicle

const CATS = ['all', 'economy', 'family', 'social', 'politics', 'conflict', 'environment', 'emergency', 'discovery', 'migration', 'construction', 'intervention'];

export function ChronicleTab({ initial = 'news' }: { initial?: 'news' | 'history' }) {
  const { sim, setView } = useApp();
  const [cat, setCat] = useState('all');
  const [minor, setMinor] = useState(false);
  const [mode, setMode] = useState<'news' | 'history'>(initial);
  const [limit, setLimit] = useState(80);
  const evs = sim.s.events.filter((e) => (e.cat !== 'history' || e.type === 'chronicle_begins') && !e.secret && (minor ? e.importance >= 1 : e.importance >= 2) && (cat === 'all' || e.cat === cat) && e.type !== 'season');
  const shown = evs.slice(-limit).reverse();
  const byDay = new Map<number, typeof shown>();
  for (const e of shown) { const arr = byDay.get(e.day) ?? []; arr.push(e); byDay.set(e.day, arr); }
  const lead = shown.find((e) => e.importance >= 3) ?? shown[0];
  return (
    <div className="panel chronicle">
      <header className="masthead">
        <div className="mast-small">Est. Year −42 · Price: one copper</div>
        <h1>The Westhaven Chronicle</h1>
        <div className="mast-small">{dateLabel(sim.s.minute)} · All the news fit to whisper</div>
      </header>
      <nav className="subtabs"><button className={mode === 'news' ? 'on' : ''} onClick={() => setMode('news')}>Latest news</button><button className={mode === 'history' ? 'on' : ''} onClick={() => setMode('history')}>Historian's record</button></nav>
      {mode === 'news' && <>
        <div className="chip-row">{CATS.map((c) => <button key={c} className={'fchip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c !== 'all' && <CatDot cat={c} />}{c}</button>)}</div>
        <label className="toggle"><input type="checkbox" checked={minor} onChange={(e) => setMinor(e.target.checked)} /> Include minor items</label>
        {lead && (
          <article className="lead" onClick={() => setView({ type: 'event', id: lead.id })}>
            <div className="ev-cat" style={{ color: CAT_COLOR[lead.cat] }}>{lead.cat}</div>
            <h3>{lead.text}</h3>
            {lead.detail && <p>{lead.detail}</p>}
            <div className="dim small">{dateLabel(lead.minute)}</div>
          </article>
        )}
        {[...byDay.entries()].map(([day, list]) => (
          <div key={day} className="news-day">
            <h5>{dateLabel(day * MIN_PER_DAY)}</h5>
            {list.filter((e) => e !== lead).map((e) => <EventLine key={e.id} e={e} compact />)}
          </div>
        ))}
        {evs.length > limit && <button className="btn wide" onClick={() => setLimit(limit + 80)}>Older news…</button>}
        {!shown.length && <p className="note dim">No news yet. Let time run — Westhaven will make its own headlines.</p>}
      </>}
      {mode === 'history' && <div className="history">
        <p className="note dim">At the end of every season the village historian writes up what happened — drawn only from the recorded events.</p>
        {[...sim.s.histories].reverse().map((h) => (
          <article key={h.id} className="hist">
            <h3>{h.title}</h3>
            {h.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
            {h.eventIds.length > 0 && <div className="hist-refs">{h.eventIds.slice(0, 8).map((id) => sim.s.events[id] && <button key={id} className="ref" onClick={() => setView({ type: 'event', id })}>#{id}</button>)}</div>}
          </article>
        ))}
        {!sim.s.histories.length && <p className="note">The first entry will be written at the end of {SEASON_NAMES[Math.floor((sim.day % 28) / 7)]}.</p>}
        <Section title="Before the Chronicle">
          {sim.s.events.filter((e) => e.cat === 'history' && e.importance >= 2).slice(-14).reverse().map((e) => <EventLine key={e.id} e={e} />)}
        </Section>
      </div>}
    </div>
  );
}

// ------------------------------------------------------------------ Village (World Intelligence)

const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const say = (n: number) => (n <= 10 ? NUM[n] : String(n));

/** A line in the village ledger: what it is, how it has run over the last weeks, where it stands, and which way it moved this week. */
function Figure({ label, sub, data, value, delta, invert }: { label: string; sub?: string; data: number[]; value: string; delta: number; invert?: boolean }) {
  const w = 100, h = 22;
  let d = '';
  if (data.length > 1) {
    const mn = Math.min(...data), mx = Math.max(...data), span = mx - mn || 1;
    d = data.map((v, i) => `${i ? 'L' : 'M'}${((i / (data.length - 1)) * (w - 4) + 2).toFixed(1)} ${(h - 3 - ((v - mn) / span) * (h - 6)).toFixed(1)}`).join('');
  }
  return (
    <div className="figure">
      <span className="fg-label">{label}{sub && <small>{sub}</small>}</span>
      <svg className="fg-line" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden><line x1="0" x2={w} y1={h - 0.5} y2={h - 0.5} />{d && <path d={d} vectorEffect="non-scaling-stroke" />}</svg>
      <b className="fg-value">{value}</b>
      <Trend d={Math.abs(delta) < 1e-9 ? 0 : delta} invert={invert} />
    </div>
  );
}

export function VillageTab() {
  const { sim, setView } = useApp();
  const s = sim.s;
  const st = s.village.stats.slice(-56);
  const last = st[st.length - 1];
  const wk = st[Math.max(0, st.length - 8)];
  const live = s.agents.filter((a) => a.alive);
  const adults = live.filter((a) => agentAge(sim, a) >= 16 && a.occupation !== 'retired');
  const unemployed = adults.filter((a) => a.occupation === 'unemployed').length;
  const elder = sim.agent(s.village.elderId);
  const hh = s.households.filter((h) => h.members.length).sort((a, b) => b.purse - a.purse);
  const allCoin = hh.reduce((t, h) => t + Math.max(0, h.purse), 0) || 1;
  const topShare = hh.length ? Math.round((Math.max(0, hh[0].purse) / allCoin) * 100) : 0;
  const movement = s.orgs.filter((o) => o.dissolvedDay < 0 && o.kind !== 'club');
  const m = s.market;
  const prev = m.history[m.history.length - 8];
  const temper = last ? last.happiness : 50;
  // what changed this week, said plainly
  const news: string[] = [];
  if (last && wk && last !== wk) {
    const dp = last.pop - wk.pop;
    if (dp) news.push(`${say(Math.abs(dp))} ${dp > 0 ? 'more' : 'fewer'} ${Math.abs(dp) === 1 ? 'soul' : 'souls'} than a week ago.`);
    const bp = (last.foodPrice - wk.foodPrice) / (wk.foodPrice || 1);
    if (Math.abs(bp) >= 0.05) news.push(`Bread is ${bp > 0 ? 'dearer' : 'cheaper'}: ${last.foodPrice.toFixed(1)}c a loaf, ${bp > 0 ? 'up' : 'down'} from ${wk.foodPrice.toFixed(1)}c.`);
    const de = last.employed - wk.employed;
    if (de) news.push(`${say(Math.abs(de))} ${de > 0 ? 'more' : 'fewer'} in work than a week ago.`);
    const dt = (last.treasury - wk.treasury) / (Math.abs(wk.treasury) || 1);
    if (Math.abs(dt) >= 0.2) news.push(dt > 0 ? `The treasury has grown to ${Math.round(last.treasury)}c.` : `The treasury is shrinking: ${Math.round(last.treasury)}c left.`);
  }
  const mood = wk && last && last !== wk ? (last.happiness - wk.happiness > 2 ? ', happier than a week ago' : last.happiness - wk.happiness < -2 ? ', less happy than a week ago' : '') : '';
  return (
    <div className="panel village">
      <header><h2>{s.village.name}</h2><div className="sub so-called">The state of the village, {dateLabel(s.minute)}</div></header>
      <div className="temper">
        <WeatherGlass v={temper} prev={wk && wk !== last ? wk.happiness : undefined} />
        <div className="temper-text">
          <p className="temper-line">{s.village.name} is {temperWord(temper)}{mood}.</p>
          <ul>{(news.length ? news.slice(0, 3) : ['A quiet week in the valley.']).map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>
      </div>
      <Section title="The village's figures">
        <div className="figures">
          <Figure label="Souls" data={st.map((x) => x.pop)} value={`${live.length}`} delta={last && wk ? last.pop - wk.pop : 0} />
          <Figure label="Contentment" sub="of 100" data={st.map((x) => x.happiness)} value={last ? `${Math.round(last.happiness)}` : '—'} delta={last && wk ? Math.round(last.happiness - wk.happiness) : 0} />
          <Figure label="A loaf of bread" data={st.map((x) => x.foodPrice)} value={last ? `${last.foodPrice.toFixed(1)}c` : '—'} delta={last && wk && Math.abs(last.foodPrice - wk.foodPrice) >= 0.05 ? last.foodPrice - wk.foodPrice : 0} invert />
          <Figure label="In work" sub={`of ${adults.length} adults`} data={st.map((x) => x.employed)} value={`${adults.length - unemployed}`} delta={last && wk ? last.employed - wk.employed : 0} />
          <Figure label="Treasury" data={st.map((x) => x.treasury)} value={`${Math.round(s.village.treasury)}c`} delta={last && wk ? Math.round(last.treasury - wk.treasury) : 0} />
          <Figure label="Inequality" sub={`richest family holds ${topShare}%`} data={st.map((x) => x.gini)} value={last ? last.gini.toFixed(2) : '—'} delta={last && wk && Math.abs(last.gini - wk.gini) >= 0.01 ? last.gini - wk.gini : 0} invert />
        </div>
        <p className="figures-note">Lines show the last {st.length} days. Arrows compare with a week ago, in green when that is good for the village.</p>
      </Section>
      <Section title="The hall">
        {elder ? <PortraitRow ids={[elder.id]} size={52} sub={() => 'Elder'} /> : <p className="note">No elder sits in the hall.</p>}
        <Leaders rows={[
          ['Market tax', `${(s.village.taxRate * 100).toFixed(0)}%`],
          ['Next election', dateLabel(s.village.nextElection * MIN_PER_DAY)],
        ]} />
        {s.village.candidates.length > 0 && <><h5 className="minor">Standing for elder</h5><PortraitRow ids={s.village.candidates} size={40} sub={() => undefined} /></>}
        {movement.map((o) => <div key={o.id} className="org"><b>{o.name}</b><span>{o.purpose}. Led by {sim.agent(o.leaderId)?.first}, {o.members.length} members.</span></div>)}
      </Section>
      <Section title="Market prices">
        <div className="price-board">
          <div className="pb-head"><span /><span>in stock</span><span>price</span><span>this week</span></div>
          {GOODS.filter((g) => !['tools', 'furniture', 'wares', 'bread'].includes(g)).map((g) => {
            const p = m.price[g], p0 = prev?.price[g] ?? p;
            const ch = Math.abs(p - p0) / (p0 || 1) >= 0.04 ? p - p0 : 0;
            return <div key={g} className="pb-row"><span><Icon name={GOOD_GLYPH[g]} />{GOOD_LABEL[g]}</span><span>{Math.round(m.stock[g])}</span><b>{p.toFixed(2)}c</b><span><Trend d={ch} invert /></span></div>;
          })}
        </div>
      </Section>
      <Section title="Trades of the village">
        {s.businesses.filter((b) => b.open).map((b) => {
          const wkp = b.ledger.slice(-7).reduce((t, l) => t + l.income - l.expense, 0);
          const owner = sim.agent(b.ownerId);
          const bld = sim.building(b.buildingId);
          return (
            <button key={b.id} className="trade" onClick={() => setView({ type: 'building', id: b.buildingId })}>
              <Icon name={buildingIcon(bld?.kind ?? 'shop')} />
              <span className="tr-name"><b>{b.name}</b><small>{BUSINESS_DEFS[b.kind].label}{owner ? ` kept by ${owner.first} ${owner.last}` : ''}, {b.employees.length} at work</small></span>
              <span className="tr-week">{b.daysLosing >= 3 ? <Stamp tone="madder">Struggling</Stamp> : b.hiring ? <Stamp tone="brass">Hiring</Stamp> : null}<span className={wkp >= 0 ? 'up' : 'down'}>{wkp >= 0 ? '+' : '−'}{Math.abs(Math.round(wkp))}c</span><small>this week</small></span>
            </button>
          );
        })}
        {s.businesses.some((b) => !b.open) && <p className="dim small">Closed: {s.businesses.filter((b) => !b.open).map((b) => b.name).join(', ')}</p>}
      </Section>
      <Section title="Purses">
        <p className="note">The {hh[0]?.name} family holds {topShare}% of all the coin in {s.village.name}.</p>
        <div className="purses">
          {[...hh.slice(0, 5), ...(hh.length > 8 ? [null] : []), ...hh.slice(Math.max(5, hh.length - 3))].map((h, i) => h === null
            ? <div key="gap" className="purse-gap">…</div>
            : <div key={h.id} className="purse"><span>{h.name} <small>{h.members.length}</small></span><i style={{ width: `${Math.max(1.5, (Math.max(0, h.purse) / Math.max(1, hh[0].purse)) * 100)}%` }} /><b>{Math.round(h.purse)}c</b></div>)}
        </div>
      </Section>
      {s.orgs.some((o) => o.kind === 'club' && o.dissolvedDay < 0) && <Section title="Clubs and societies">
        {s.orgs.filter((o) => o.kind === 'club' && o.dissolvedDay < 0).map((o) => <div key={o.id} className="org"><b>{o.name}</b><span>{o.members.length} members, founded by {sim.agent(o.founderId)?.first}.</span></div>)}
      </Section>}
      <Section title="Crafts known">
        {s.village.technologies.length ? s.village.technologies.map((t) => <div key={t} className="tech-row"><span><Icon name={t} /><span><b>{TECHNOLOGIES[t].label}</b><br /><span className="dim small">{TECHNOLOGIES[t].desc}</span></span></span></div>) : <p className="note dim">No great innovations yet. Skilled, curious villagers may invent something, or the spirit can teach them.</p>}
      </Section>
      <Section title="The land">
        <Leaders rows={[
          [<><Icon name="fish_bloom" />Fish in the lake</>, Math.round(s.world.fishStock)],
          [<><Icon name={s.world.drySpell >= 6 ? 'drought' : 'rain'} />The soil</>, s.world.drySpell >= 6 ? 'In drought' : s.world.drySpell >= 3 ? 'Drying out' : 'Moist'],
          ...s.settlements.map((st2) => [<><Icon name={st2.founder === 'player' ? 'hamlet' : 'village'} />{st2.name}</>, st2.founder === 'player' ? 'Founded by you' : 'Settlement'] as [ReactNode, ReactNode]),
        ]} />
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Build (Architect)

const PLACEABLE: [string, string][] = ['house', 'cottage', 'shop', 'farmhouse', 'tavern', 'bakery', 'smithy', 'carpentry', 'store', 'lumber', 'quarry', 'mine', 'well', 'market', 'mill'].map((k) => [k, k]);
const PAINTS: [string, string, string][] = [['grass', 'Grass', '#86b552'], ['meadow', 'Meadow', '#9fc46a'], ['forest', 'Forest', '#3f7a34'], ['water', 'Water', '#4f8fb0'], ['path', 'Path', '#b08b5c'], ['road', 'Road', '#c9b48e'], ['farmland', 'Field', '#8a6442'], ['rock', 'Stone', '#9a958c'], ['ore', 'Iron', '#a0583a'], ['sand', 'Sand', '#e3cf98']];

export function BuildTab() {
  const { sim, tool, setTool } = useApp();
  const brush = tool.kind === 'paint' ? tool.r : 1;
  return (
    <div className="panel build">
      <header><h2>Architect</h2><div className="sub">Shape the land. Villagers decide for themselves what to do with it.{sim.s.spirit?.rules ? ` Each building costs ${powerPrice(sim, 'place_building').label}, demolishing ${powerPrice(sim, 'demolish').label}, a hamlet ${powerPrice(sim, 'found_settlement').label}, and painting ${powerPrice(sim, 'paint').label} a stroke.` : ''}</div></header>
      <div className="tool-row">
        <button className={'tool' + (tool.kind === 'inspect' ? ' on' : '')} onClick={() => setTool({ kind: 'inspect' })}><Icon name="inspect" /><span>Inspect</span></button>
        <button className={'tool' + (tool.kind === 'demolish' ? ' on' : '')} onClick={() => setTool({ kind: 'demolish' })}><Icon name="demolish" /><span>Demolish</span></button>
        <button className={'tool' + (tool.kind === 'settle' ? ' on' : '')} onClick={() => setTool({ kind: 'settle', name: '' })}><Icon name="hamlet" /><span>New hamlet</span></button>
      </div>
      {tool.kind === 'settle' && <div className="exp-form"><input placeholder="Name your hamlet (optional)" value={tool.name} onChange={(e) => setTool({ kind: 'settle', name: e.target.value })} /></div>}
      <Section title="Raise a building">
        <div className="grid-tools">{PLACEABLE.map(([k, icon]) => <button key={k} className={'tool' + (tool.kind === 'place' && tool.building === k ? ' on' : '')} onClick={() => setTool({ kind: 'place', building: k })}><Icon name={icon} /><span>{BUILDING_LABEL[k as keyof typeof BUILDING_LABEL]}</span><small>{BUILDING_FOOTPRINT[k as keyof typeof BUILDING_FOOTPRINT].join('×')}</small></button>)}</div>
        <p className="note dim">New homes attract newcomers and young couples. An empty shop, smithy or bakery invites an ambitious villager to open one.</p>
      </Section>
      <Section title="Paint the land" right={tool.kind === 'paint' ? <label className="dim small">Brush {brush} <input type="range" min={0} max={3} value={brush} onChange={(e) => setTool({ kind: 'paint', tile: tool.tile, r: +e.target.value })} /></label> : undefined}>
        <div className="grid-tools paint">{PAINTS.map(([k, label, col]) => <button key={k} className={'tool' + (tool.kind === 'paint' && tool.tile === k ? ' on' : '')} onClick={() => setTool({ kind: 'paint', tile: k, r: brush })}><i className="swatch" style={{ background: col }} /><span>{label}</span></button>)}</div>
        <p className="note dim">Drag on the map to paint. Forests regrow, stone and iron deposits feed the quarry and mine, fields can be claimed by farmers.</p>
      </Section>
    </div>
  );
}

function RulesSetting() {
  const { sim, toast } = useApp();
  const on = !!sim.s.spirit?.rules;
  return (
    <Section title="Game rules">
      <div className="seg" role="radiogroup" aria-label="Game rules">
        <button role="radio" aria-checked={on} className={on ? 'on' : ''} data-testid="rules-on" onClick={() => { if (!on) { sim.intervene('rules', { on: 1 }); toast('The spirit\'s rules are back: powers cost favor.'); } }}>Spirit (the game)</button>
        <button role="radio" aria-checked={!on} className={!on ? 'on' : ''} data-testid="rules-off" onClick={() => { if (on) { sim.intervene('rules', { on: 0 }); toast('Free play: every power costs nothing.'); } }}>Free play</button>
      </div>
      <p className="note dim">{on ? 'Villagers pray to you; powers cost favor, which grows with their faith.' : 'Every power is free and nobody prays. Good for experiments.'}</p>
    </Section>
  );
}

// ------------------------------------------------------------------ Lab (Experimentation)

export function LabTab() {
  const app = useApp();
  const { sim, toast, replaceSim } = app;
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [busy, setBusy] = useState('');
  const [variation, setVariation] = useState(VARIATIONS[1].key);
  const [days, setDays] = useState(28);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Comparison | null>(null);
  const [seed, setSeed] = useState(String(Math.floor(Math.random() * 99999)));
  const [replay, setReplay] = useState<string>('');
  const refresh = () => listWorlds().then(setSaves);
  useEffect(() => { refresh(); prepareDownloads(); }, []);
  const snapshot = async (kind: 'save' | 'snapshot') => {
    const st = sim.snapshot();
    const id = `${kind}-${Date.now()}`;
    await putWorld({ id, name: `${st.timelineName} · ${dateLabel(st.minute)}`, timeline: st.timelineName, minute: st.minute, pop: st.agents.filter((a) => a.alive).length, createdAt: Date.now(), kind, seed: st.seed }, st);
    (window as unknown as { __lastSnap?: typeof st }).__lastSnap = st;
    toast(kind === 'save' ? 'World saved' : 'Snapshot taken');
    refresh();
  };
  const load = async (id: string) => { const st = await getWorld(id); if (st) { replaceSim(new Sim(st)); toast('World restored'); } };
  const branch = async (id: string) => {
    const st = await getWorld(id);
    if (!st) return;
    st.parentTimeline = st.timelineName; st.timelineName = `Branch of ${st.timelineName}`; st.branchMinute = st.minute;
    replaceSim(new Sim(st)); toast('Now exploring a new branch of history');
  };
  const run = async () => {
    const v = VARIATIONS.find((x) => x.key === variation)!;
    setBusy('Running both timelines…'); setResult(null); setProgress(0);
    const r = await compareTimelines(sim.snapshot(), v, days, setProgress);
    setResult(r); setBusy('');
  };
  const doReplay = () => {
    const snap = (window as unknown as { __lastSnap?: ReturnType<Sim['snapshot']>; __genesis?: ReturnType<Sim['snapshot']> }).__lastSnap ?? (window as unknown as { __genesis?: ReturnType<Sim['snapshot']> }).__genesis;
    if (!snap) { setReplay('Take a snapshot first.'); return; }
    if (snap.minute > sim.s.minute) { setReplay('The snapshot is ahead of the present timeline.'); return; }
    const r = verifyReplay(snap, sim);
    setReplay(r.ok ? `Replayed ${Math.round(r.minutes / 60)} hours from the snapshot (with ${sim.s.interventions.filter((i) => i.minute >= snap.minute).length} interventions) and arrived at the identical world (${r.got}).` : `Divergence: expected ${r.expected}, got ${r.got}.`);
  };
  const fileIn = (f: File) => f.text().then((t) => { try { replaceSim(new Sim(JSON.parse(t))); toast('World imported'); } catch { toast('That file is not a Sandbox Universe world'); } });
  return (
    <div className="panel lab">
      <header><h2>Laboratory</h2><div className="sub">Timeline <b>{sim.s.timelineName}</b>{sim.s.parentTimeline ? ` · branched from ${sim.s.parentTimeline} at ${dateLabel(sim.s.branchMinute)}` : ''} · seed {sim.s.seed}</div></header>
      <Section title="Save & restore">
        <div className="row-actions">
          <button className="btn" onClick={() => snapshot('save')}><Icon name="save" />Save world</button>
          <button className="btn" onClick={() => snapshot('snapshot')}><Icon name="snapshot" />Snapshot</button>
          <button className="btn" onClick={async () => { const r = await downloadJSON(`westhaven-${sim.s.timelineName}-${dateLabel(sim.s.minute)}`, sim.snapshot()); toast(r === 'saved' ? 'World exported' : r === 'declined' ? 'Export cancelled' : 'Saving files is not available here — use Copy instead'); }}><Icon name="export" />Export</button>
          <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(JSON.stringify(sim.snapshot())); toast('World copied — paste it into a .json file to keep it'); } catch { toast('Copying was blocked here; try Export instead'); } }}><Icon name="copy" />Copy</button>
          <label className="btn"><Icon name="import" />Import<input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && fileIn(e.target.files[0])} /></label>
        </div>
        <div className="saves">
          {saves.map((sv) => (
            <div key={sv.id} className="save">
              <div><b><Icon name={sv.kind === 'snapshot' ? 'snapshot' : 'save'} />{sv.kind === 'autosave' ? 'Autosave: ' : ''}{sv.name}</b><div className="dim small">{sv.pop} people · {new Date(sv.createdAt).toLocaleString()}</div></div>
              <div className="save-actions"><button className="btn small" onClick={() => load(sv.id)}>Load</button><button className="btn small" onClick={() => branch(sv.id)}>Branch</button><button className="btn small ghost" onClick={() => deleteWorld(sv.id).then(refresh)} aria-label="Delete"><Icon name="close" /></button></div>
            </div>
          ))}
          {!saves.length && <p className="note dim">No saved worlds yet. The world also autosaves every in-game day.</p>}
        </div>
      </Section>
      <RulesSetting />
      <AwaySetting />
      <Section title="Run an experiment">
        <p className="note dim">Copies the present world twice, changes one condition in the second copy, and runs both forward with the same dice. Any difference comes from your change.</p>
        <div className="exp-form">
          <select value={variation} onChange={(e) => setVariation(e.target.value)}>{VARIATIONS.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}</select>
          <select value={days} onChange={(e) => setDays(+e.target.value)}>{[7, 14, 28, 56, 112].map((d) => <option key={d} value={d}>{d === 28 ? '1 year' : d === 56 ? '2 years' : d === 112 ? '4 years' : `${d} days`}</option>)}</select>
          <button className="btn primary" disabled={!!busy} onClick={run}>▶ Run</button>
        </div>
        <div className="dim small">{VARIATIONS.find((v) => v.key === variation)?.desc}</div>
        {busy && <div className="progress"><div style={{ width: progress * 100 + '%' }} /><span>{busy} {Math.round(progress * 100)}%</span></div>}
        {result && <ComparisonView r={result} />}
      </Section>
      <Section title="Determinism">
        <p className="note dim">The world is fully reproducible from a seed, a snapshot and the list of interventions.</p>
        <button className="btn" onClick={doReplay}><Icon name="branch" />Verify replay from the last snapshot</button>
        {replay && <p className="note">{replay}</p>}
      </Section>
      <Section title="A new world">
        <div className="exp-form"><input value={seed} onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))} placeholder="seed" /><button className="btn" onClick={async () => { if (await app.ask('Start a new Westhaven with this seed? Unsaved progress will be lost.', 'Generate')) { replaceSim(createWesthaven(Number(seed) || 1)); toast(`A new Westhaven (seed ${seed})`); } }}><Icon name="spring" />Generate</button></div>
      </Section>
    </div>
  );
}

function AwaySetting() {
  const [mode, setMode] = useState<AwayMode>(() => awayMode(safeLS.get('su-away')));
  const choose = (m: AwayMode) => { setMode(m); safeLS.set('su-away', m); };
  return (
    <Section title="While you're away">
      <div className="seg" role="radiogroup" aria-label="While you're away">
        {AWAY_MODES.map((m) => <button key={m.key} role="radio" aria-checked={mode === m.key} className={mode === m.key ? 'on' : ''} data-testid={`away-${m.key}`} onClick={() => choose(m.key)}>{m.label}</button>)}
      </div>
      <p className="note dim">{AWAY_MODES.find((m) => m.key === mode)!.desc}{mode !== 'wait' ? ' If you leave it paused, it waits. When you come back you get a summary of what happened.' : ''}</p>
    </Section>
  );
}

function ComparisonView({ r }: { r: Comparison }) {
  const { setView } = useApp();
  const rows: [string, string, (v: number) => string][] = [
    ['pop', 'Population', (v) => `${v}`], ['happiness', 'Contentment', (v) => v.toFixed(0)], ['foodPrice', 'Bread price', (v) => v.toFixed(1) + 'c'],
    ['treasury', 'Treasury', (v) => Math.round(v) + 'c'], ['businesses', 'Businesses', (v) => `${v}`], ['gini', 'Inequality', (v) => v.toFixed(2)], ['births', 'Births', (v) => `${v}`], ['deaths', 'Deaths', (v) => `${v}`],
  ];
  const key = (m: string) => m as keyof typeof r.control.metrics;
  const notable = (list: typeof r.control.events, other: typeof r.control.events) => list.filter((e) => e.importance >= 3 && !other.some((o) => o.text === e.text)).slice(0, 6);
  return (
    <div className="comparison">
      <div className="cmp-table">
        <div className="cmp-h"><span /><span>Control</span><span>{r.variant.name}</span></div>
        {rows.map(([k, label, f]) => {
          const a = r.control.final[k], b = r.variant.final[k];
          const d = b - a;
          return <div key={k} className="cmp-r"><span>{label}</span><span>{f(a)}</span><span className={Math.abs(d) < 1e-6 ? '' : d > 0 ? 'up' : 'down'}>{f(b)}</span></div>;
        })}
      </div>
      {(['pop', 'happiness', 'foodPrice', 'treasury'] as const).map((m) => (
        <div key={m} className="cmp-spark">
          <div className="dim small">{{ pop: 'Population', happiness: 'Contentment', foodPrice: 'Bread price', treasury: 'Treasury' }[m]} — <span style={{ color: '#4a6688' }}>control</span> vs <span style={{ color: '#8c3a2b' }}>variant</span></div>
          <DualSpark a={r.control.metrics[key(m)] as number[]} b={r.variant.metrics[key(m)] as number[]} />
        </div>
      ))}
      <div className="cmp-cols">
        <div><h5>Only in the control</h5>{notable(r.control.events, r.variant.events).map((e) => <div key={'c' + e.id} className="small">• {e.text}</div>)}</div>
        <div><h5>Only with “{r.variant.name}”</h5>{notable(r.variant.events, r.control.events).map((e) => <div key={'v' + e.id} className="small">• {e.text}</div>)}</div>
      </div>
      <div className="dim small">Event mix (variant vs control): {Object.keys({ ...r.control.byCat, ...r.variant.byCat }).map((c) => `${c} ${r.variant.byCat[c] ?? 0}/${r.control.byCat[c] ?? 0}`).join(' · ')}</div>
      <div className="dim small">State fingerprints: {r.control.hash} vs {r.variant.hash}</div>
      {void setView}
    </div>
  );
}

function DualSpark({ a, b }: { a: number[]; b: number[] }) {
  const w = 300, h = 46;
  const all = [...a, ...b];
  if (all.length < 2) return null;
  const mn = Math.min(...all), mx = Math.max(...all), span = mx - mn || 1;
  const path = (d: number[]) => d.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, d.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - mn) / span) * (h - 6)).toFixed(1)}`).join('');
  return <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none"><path d={path(a)} fill="none" stroke="#4a6688" strokeWidth={1.8} vectorEffect="non-scaling-stroke" /><path d={path(b)} fill="none" stroke="#8c3a2b" strokeWidth={1.8} vectorEffect="non-scaling-stroke" /></svg>;
}

export { GOODS, BASE_PRICE, useMemo };
export type { Good };
