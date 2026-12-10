// Main tabs: People (Observer), Chronicle, Village (World Intelligence), Build (Architect), Influence, Lab.
import { useMemo, useState } from 'react';
import type { Agent, Good } from '../sim/types';
import { GOODS } from '../sim/types';
import { BUSINESS_DEFS, BUILDING_LABEL, BUILDING_FOOTPRINT, GOOD_ICON, GOOD_LABEL, OCC_LABEL, SEASON_NAMES, TECHNOLOGIES, dateLabel, MIN_PER_DAY, BASE_PRICE } from '../sim/constants';
import { INTERVENTIONS } from '../sim/interventions';
import { VARIATIONS, compareTimelines, verifyReplay, type Comparison } from '../sim/experiment';
import { createWesthaven } from '../sim/genesis';
import { Sim } from '../sim/sim';
import { useApp, Portrait, Spark, EventLine, AgentLink, Section, CatDot, moodWord, agentAge, safeLS, powerPrice } from './common';
import { PRAYER_ICON, faithWord, spiritStats } from '../sim/spirit';
import type { Prayer } from '../sim/types';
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
      <header><h2>The People of {sim.s.village.name}</h2><div className="sub">{live.length} living souls · tap anyone to follow them</div></header>
      <div className="search-row">
        <input placeholder="Search names or trades…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="name">Name</option><option value="mood">Mood</option><option value="wealth">Wealth</option><option value="age">Age</option></select>
      </div>
      <div className="people">
        {list.map((a) => (
          <button key={a.id} className="person" onClick={() => focusAgent(a.id, true)}>
            <Portrait a={a} size={40} />
            <div className="p-main"><b>{a.first} {a.last}</b><span className="dim">{agentAge(sim, a)} · {a.occupation === 'child' ? 'Child' : OCC_LABEL[a.occupation]}{sim.s.village.elderId === a.id ? ' · Elder' : ''}</span></div>
            <span className="p-mood" title={moodWord(a.mood)}>{a.mood > 70 ? '😊' : a.mood > 50 ? '🙂' : a.mood > 35 ? '😐' : '😟'}</span>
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

export function VillageTab() {
  const { sim, setView } = useApp();
  const s = sim.s;
  const st = s.village.stats.slice(-56);
  const last = st[st.length - 1];
  const live = s.agents.filter((a) => a.alive);
  const adults = live.filter((a) => agentAge(sim, a) >= 16 && a.occupation !== 'retired');
  const unemployed = adults.filter((a) => a.occupation === 'unemployed').length;
  const elder = sim.agent(s.village.elderId);
  const hh = s.households.filter((h) => h.members.length).sort((a, b) => b.purse - a.purse);
  const movement = s.orgs.filter((o) => o.dissolvedDay < 0);
  const m = s.market;
  const prev = m.history[m.history.length - 8];
  return (
    <div className="panel village">
      <header><h2>{s.village.name} at a glance</h2><div className="sub">{dateLabel(s.minute)} · {s.settlements.length > 1 ? `${s.settlements.length} settlements` : 'one village'}</div></header>
      <div className="kpis">
        <div className="kpi"><span>People</span><b>{live.length}</b></div>
        <div className="kpi"><span>Contentment</span><b>{last ? Math.round(last.happiness) : '—'}</b></div>
        <div className="kpi"><span>Loaf of bread</span><b>{last ? last.foodPrice.toFixed(1) + 'c' : '—'}</b></div>
        <div className="kpi"><span>Treasury</span><b>{Math.round(s.village.treasury)}c</b></div>
        <div className="kpi"><span>Out of work</span><b>{unemployed}/{adults.length}</b></div>
        <div className="kpi"><span>Inequality</span><b>{last ? last.gini.toFixed(2) : '—'}</b></div>
      </div>
      <div className="sparks">
        <Spark data={st.map((x) => x.pop)} label="Population" value={`${live.length}`} color="#5d86a8" />
        <Spark data={st.map((x) => x.happiness)} label="Contentment" value={last ? `${Math.round(last.happiness)}` : ''} color="#6b8f47" />
        <Spark data={st.map((x) => x.foodPrice)} label="Bread price" value={last ? `${last.foodPrice.toFixed(1)}c` : ''} color="#c98a2c" />
        <Spark data={st.map((x) => x.treasury)} label="Treasury" value={`${Math.round(s.village.treasury)}c`} color="#8f6bb0" />
      </div>
      <Section title="Leadership">
        <p className="note">{elder ? <>Elder <AgentLink id={elder.id} /></> : 'No elder sits in the hall.'} · market tax {(s.village.taxRate * 100).toFixed(0)}% · next election {dateLabel(s.village.nextElection * MIN_PER_DAY)}</p>
        {s.village.candidates.length > 0 && <div className="chips">Standing: {s.village.candidates.map((c) => <AgentLink key={c} id={c} />)}</div>}
        {movement.map((o) => <div key={o.id} className="org"><b>{o.name}</b> <span className="dim">({o.kind}, {o.members.length} members)</span><div className="dim small">{o.purpose} — led by {sim.agent(o.leaderId)?.first}</div></div>)}
      </Section>
      <Section title="Market stalls" right={<span className="dim small">stock · price · week</span>}>
        <div className="market">
          {GOODS.filter((g) => !['tools', 'furniture', 'wares', 'bread'].includes(g)).map((g) => {
            const p = m.price[g], p0 = prev?.price[g] ?? p;
            const up = p > p0 * 1.04, down = p < p0 * 0.96;
            return <div key={g} className="mrow"><span>{GOOD_ICON[g]} {GOOD_LABEL[g]}</span><span>{Math.round(m.stock[g])}</span><span>{p.toFixed(2)}c</span><span className={up ? 'up' : down ? 'down' : 'flat'}>{up ? '▲' : down ? '▼' : '–'}</span></div>;
          })}
        </div>
      </Section>
      <Section title="Businesses">
        {s.businesses.filter((b) => b.open).map((b) => {
          const wk = b.ledger.slice(-7).reduce((t, l) => t + l.income - l.expense, 0);
          return (
            <button key={b.id} className="biz-row" onClick={() => setView({ type: 'building', id: b.buildingId })}>
              <span className="biz-name"><b>{b.name}</b><span className="dim small">{BUSINESS_DEFS[b.kind].label} · {b.employees.length} staff</span></span>
              <span className={wk >= 0 ? 'up' : 'down'}>{wk >= 0 ? '+' : ''}{Math.round(wk)}c/wk</span>
            </button>
          );
        })}
        {s.businesses.some((b) => !b.open) && <p className="dim small">Closed: {s.businesses.filter((b) => !b.open).map((b) => b.name).join(', ')}</p>}
      </Section>
      <Section title="Wealth">
        {hh.slice(0, 5).map((h) => <div key={h.id} className="mrow"><span>{h.name} ({h.members.length})</span><span /><span><b>{Math.round(h.purse)}c</b></span><span /></div>)}
        <div className="dim small">…poorest: {hh.slice(-4).map((h) => `${h.name} ${Math.round(h.purse)}c`).join(' · ')}</div>
      </Section>
      {s.orgs.some((o) => o.kind === 'club' && o.dissolvedDay < 0) && <Section title="Clubs & societies">
        {s.orgs.filter((o) => o.kind === 'club' && o.dissolvedDay < 0).map((o) => <div key={o.id} className="org"><b>{o.name}</b> <span className="dim">— {o.members.length} members, founded by {sim.agent(o.founderId)?.first}</span></div>)}
      </Section>}
      <Section title="Knowledge">
        {s.village.technologies.length ? s.village.technologies.map((t) => <div key={t} className="tech">{TECHNOLOGIES[t].icon} <b>{TECHNOLOGIES[t].label}</b> <span className="dim">— {TECHNOLOGIES[t].desc}</span></div>) : <p className="note dim">No great innovations yet. Skilled, curious villagers may invent something.</p>}
      </Section>
      <Section title="Land">
        <p className="note">Lake fish: {Math.round(s.world.fishStock)} · weather {s.world.weather}, {Math.round(s.world.temperature)}° · {s.world.drySpell >= 6 ? 'in drought' : 'soil moist'}</p>
        {s.settlements.map((st2) => <div key={st2.id} className="dim small">⌂ {st2.name}{st2.founder === 'player' ? ' (founded by you)' : ''}</div>)}
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Build (Architect)

const PLACEABLE: [string, string][] = [['house', '🏠'], ['cottage', '🛖'], ['shop', '🏪'], ['farmhouse', '🌾'], ['tavern', '🍺'], ['bakery', '🍞'], ['smithy', '⚒️'], ['carpentry', '🪚'], ['store', '🧵'], ['lumber', '🪓'], ['quarry', '🪨'], ['mine', '⛏️'], ['well', '⛲'], ['market', '🥕'], ['mill', '🌬️']];
const PAINTS: [string, string, string][] = [['grass', 'Grass', '#86b552'], ['meadow', 'Meadow', '#9fc46a'], ['forest', 'Forest', '#3f7a34'], ['water', 'Water', '#4f8fb0'], ['path', 'Path', '#b08b5c'], ['road', 'Road', '#c9b48e'], ['farmland', 'Field', '#8a6442'], ['rock', 'Stone', '#9a958c'], ['ore', 'Iron', '#a0583a'], ['sand', 'Sand', '#e3cf98']];

export function BuildTab() {
  const { sim, tool, setTool } = useApp();
  const brush = tool.kind === 'paint' ? tool.r : 1;
  return (
    <div className="panel build">
      <header><h2>Architect</h2><div className="sub">Shape the land. Villagers decide for themselves what to do with it.{sim.s.spirit?.rules ? ` Each building costs ${powerPrice(sim, 'place_building').label}, demolishing ${powerPrice(sim, 'demolish').label}, a hamlet ${powerPrice(sim, 'found_settlement').label}, and painting ${powerPrice(sim, 'paint').label} a stroke.` : ''}</div></header>
      <div className="tool-row">
        <button className={'tool' + (tool.kind === 'inspect' ? ' on' : '')} onClick={() => setTool({ kind: 'inspect' })}>🔍<span>Inspect</span></button>
        <button className={'tool' + (tool.kind === 'demolish' ? ' on' : '')} onClick={() => setTool({ kind: 'demolish' })}>🧨<span>Demolish</span></button>
        <button className={'tool' + (tool.kind === 'settle' ? ' on' : '')} onClick={() => setTool({ kind: 'settle', name: '' })}>🚩<span>New hamlet</span></button>
      </div>
      {tool.kind === 'settle' && <div className="exp-form"><input placeholder="Name your hamlet (optional)" value={tool.name} onChange={(e) => setTool({ kind: 'settle', name: e.target.value })} /></div>}
      <Section title="Raise a building">
        <div className="grid-tools">{PLACEABLE.map(([k, icon]) => <button key={k} className={'tool' + (tool.kind === 'place' && tool.building === k ? ' on' : '')} onClick={() => setTool({ kind: 'place', building: k })}>{icon}<span>{BUILDING_LABEL[k as keyof typeof BUILDING_LABEL]}</span><small>{BUILDING_FOOTPRINT[k as keyof typeof BUILDING_FOOTPRINT].join('×')}</small></button>)}</div>
        <p className="note dim">New homes attract newcomers and young couples. An empty shop, smithy or bakery invites an ambitious villager to open one.</p>
      </Section>
      <Section title="Paint the land" right={tool.kind === 'paint' ? <label className="dim small">Brush {brush} <input type="range" min={0} max={3} value={brush} onChange={(e) => setTool({ kind: 'paint', tile: tool.tile, r: +e.target.value })} /></label> : undefined}>
        <div className="grid-tools paint">{PAINTS.map(([k, label, col]) => <button key={k} className={'tool' + (tool.kind === 'paint' && tool.tile === k ? ' on' : '')} onClick={() => setTool({ kind: 'paint', tile: k, r: brush })}><i className="swatch" style={{ background: col }} /><span>{label}</span></button>)}</div>
        <p className="note dim">Drag on the map to paint. Forests regrow, stone and iron deposits feed the quarry and mine, fields can be claimed by farmers.</p>
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Spirit (the player's role)

function PrayerCard({ p }: { p: Prayer }) {
  const { sim, toast, focusAgent } = useApp();
  const a = sim.agent(p.agentId);
  if (!a) return null;
  const sp = sim.s.spirit!;
  const short = sp.rules && sp.favor < p.cost;
  const left = Math.max(0, p.expires - sim.s.minute);
  const answer = () => {
    const ev = sim.intervene('answer', { prayer: p.id });
    toast(ev ? `✨ ${ev.text}` : 'The prayer could not be answered now.', ev?.id);
  };
  return (
    <div className={'prayer' + (p.kind === 'vengeance' ? ' dark' : '')} data-testid="prayer">
      <button className="prayer-who" onClick={() => focusAgent(a.id, true)} aria-label={`Show ${a.first} on the map`}><Portrait a={a} size={40} /></button>
      <div className="prayer-body">
        <div className="prayer-h"><b>{a.first} {a.last}</b> <span className="dim small">{PRAYER_ICON[p.kind]} · {faithWord(a.faith ?? 0).toLowerCase()} · fades in {left >= 60 ? `${Math.round(left / 60)}h` : `${left}m`}</span></div>
        <div className="prayer-text">“{p.text}”</div>
        <ul className="prayer-why">{p.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
        {p.ripple && <div className="prayer-ripple">⚖ {p.ripple}</div>}
        <div className="prayer-actions">
          <button className="btn primary small" data-testid="answer" disabled={short || sp.forgotten} onClick={answer}>{sp.rules ? `Answer ✨${p.cost}` : 'Answer'}</button>
          <button className="btn small" onClick={() => { sim.intervene('ignore', { prayer: p.id }); toast(`${a.first}'s prayer goes unanswered.`); }}>Let it go</button>
        </div>
      </div>
    </div>
  );
}

export function InfluenceTab() {
  const { sim, toast, setTool, tool } = useApp();
  const [tax, setTax] = useState(Math.round(sim.s.village.taxRate * 100));
  const sp = sim.s.spirit!;
  const st = spiritStats(sim.s);
  const use = (kind: string, params: Record<string, number | string> = {}) => {
    const pp = powerPrice(sim, kind);
    if (pp.blocked) { toast(pp.blocked); return null; }
    const ev = sim.intervene(kind, params);
    toast(ev ? ev.text : 'Nothing happened.');
    return ev;
  };
  const groups: [string, string][] = [['nature', 'Nature'], ['economy', 'Economy'], ['society', 'Society']];
  const lightning = powerPrice(sim, 'fire');
  const living = st.believers + st.unsure + st.doubters;
  return (
    <div className="panel influence">
      <header><h2>The Spirit of the Valley</h2><div className="sub">{sp.rules ? 'Villagers pray to you when they are in trouble. Answering costs favor; their faith gives it back.' : 'Free play: every power is yours to use at no cost. Turn the spirit\'s rules back on in 🧪 Lab.'}</div></header>
      {sp.rules && (
        <div className="favor-card" data-testid="favor-card">
          <div className="favor-top"><span className="fv">✨ <b>{Math.floor(sp.favor)}</b><span className="dim"> / {st.cap} favor</span></span><span className="dim small">+{st.income.toFixed(0)} a day</span></div>
          <div className="favor-bar"><i style={{ width: `${Math.min(100, (sp.favor / st.cap) * 100)}%` }} /></div>
          <div className="faith-split" aria-label="Faith in the village">
            <i className="b" style={{ flex: st.believers }} /><i className="u" style={{ flex: st.unsure }} /><i className="d" style={{ flex: st.doubters }} />
          </div>
          <div className="faith-legend small"><span><i className="b" /> {st.believers} believe</span><span><i className="u" /> {st.unsure} unsure</span><span><i className="d" /> {st.doubters} doubt</span></div>
          {sp.forgotten && <p className="note">You have been forgotten. Without believers your power has faded.</p>}
          {!sp.forgotten && st.believers === 0 && <p className="note warn">Nobody believes in you any more. If doubt spreads much further, you will be forgotten.</p>}
        </div>
      )}
      {sp.rules && (
        <Section title={`Prayers${sp.prayers.length ? ` (${sp.prayers.length})` : ''}`}>
          {sp.prayers.length ? sp.prayers.slice().sort((x, y) => x.expires - y.expires).map((p) => <PrayerCard key={p.id} p={p} />)
            : <p className="note dim">{sp.asleep ? 'You were asleep.' : 'Nobody is praying right now.'} Prayers come from real troubles: drought, hunger, failing shops, lost work, love, grief, elections, and grudges.</p>}
        </Section>
      )}
      {sp.rules && (
        <Section title="Your legend">
          <div className="legend-row small">
            <span><b>{sp.answered}</b> prayers answered</span><span><b>{sp.unanswered}</b> unheard</span>
            <span>{sp.shrineId >= 0 ? (sim.building(sp.shrineId)?.built ? '⛩ A shrine stands in your honour' : '⛩ A shrine is being raised') : `⛩ A shrine once ${Math.max(0, 15 - st.believers)} more believe and you've answered ${Math.max(0, 5 - sp.answered)} more`}</span>
          </div>
          <p className="note dim">{Math.round((st.believers / Math.max(1, living)) * 100)}% of the village believes in you.</p>
        </Section>
      )}
      {groups.map(([g, label]) => (
        <Section key={g} title={label}>
          <div className="grid-tools">{INTERVENTIONS.filter((i) => i.group === g).map((i) => { const pp = powerPrice(sim, i.kind); return <button key={i.kind} className={'tool' + (pp.blocked ? ' dim-tool' : '')} onClick={() => use(i.kind)}>{i.icon}<span>{i.label}</span><small>{i.desc}</small>{pp.label && <em className="cost">{pp.label}</em>}</button>; })}</div>
        </Section>
      ))}
      <Section title="Strike with lightning">
        <button className={'btn' + (tool.kind === 'fire' ? ' on' : '')} onClick={() => { if (lightning.blocked) { toast(lightning.blocked); return; } setTool(tool.kind === 'fire' ? { kind: 'inspect' } : { kind: 'fire' }); }}>⚡ {tool.kind === 'fire' ? 'Tap a building… (cancel)' : 'Choose a building'}{lightning.label && <em className="cost"> {lightning.label}</em>}</button>
      </Section>
      <Section title="Introduce a technology">
        {Object.entries(TECHNOLOGIES).map(([k, t]) => {
          const has = sim.s.village.technologies.includes(k);
          const pp = powerPrice(sim, 'tech');
          return <div key={k} className="tech-row"><span>{t.icon} <b>{t.label}</b><span className="dim small"> — {t.desc}</span></span><button className="btn small" disabled={has} onClick={() => use('tech', { tech: k })}>{has ? 'Known' : `Introduce${pp.label ? ' ' + pp.label : ''}`}</button></div>;
        })}
      </Section>
      <Section title="Decree a tax rate">
        <div className="tax"><input type="range" min={0} max={40} value={tax} onChange={(e) => setTax(+e.target.value)} /><b>{tax}%</b><button className="btn small" onClick={() => { if (use('set_tax', { rate: tax / 100 })) toast(`Market tax decreed at ${tax}%`); }}>Decree{powerPrice(sim, 'set_tax').label ? ' ' + powerPrice(sim, 'set_tax').label : ''}</button></div>
      </Section>
      <p className="note dim">To meddle in a relationship, open a villager → Bonds → choose someone → 🤝 or ⚔ ({powerPrice(sim, 'alliance').label || 'free'}).</p>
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
    setReplay(r.ok ? `✓ Replayed ${Math.round(r.minutes / 60)} hours from the snapshot (with ${sim.s.interventions.filter((i) => i.minute >= snap.minute).length} interventions) and arrived at the identical world (${r.got}).` : `✗ Divergence: expected ${r.expected}, got ${r.got}.`);
  };
  const fileIn = (f: File) => f.text().then((t) => { try { replaceSim(new Sim(JSON.parse(t))); toast('World imported'); } catch { toast('That file is not a Sandbox Universe world'); } });
  return (
    <div className="panel lab">
      <header><h2>Laboratory</h2><div className="sub">Timeline <b>{sim.s.timelineName}</b>{sim.s.parentTimeline ? ` · branched from ${sim.s.parentTimeline} at ${dateLabel(sim.s.branchMinute)}` : ''} · seed {sim.s.seed}</div></header>
      <Section title="Save & restore">
        <div className="row-actions">
          <button className="btn" onClick={() => snapshot('save')}>💾 Save world</button>
          <button className="btn" onClick={() => snapshot('snapshot')}>📸 Snapshot</button>
          <button className="btn" onClick={async () => { const r = await downloadJSON(`westhaven-${sim.s.timelineName}-${dateLabel(sim.s.minute)}`, sim.snapshot()); toast(r === 'saved' ? 'World exported' : r === 'declined' ? 'Export cancelled' : 'Saving files is not available here — use Copy instead'); }}>⬇ Export</button>
          <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(JSON.stringify(sim.snapshot())); toast('World copied — paste it into a .json file to keep it'); } catch { toast('Copying was blocked here; try Export instead'); } }}>📋 Copy</button>
          <label className="btn">⬆ Import<input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && fileIn(e.target.files[0])} /></label>
        </div>
        <div className="saves">
          {saves.map((sv) => (
            <div key={sv.id} className="save">
              <div><b>{sv.kind === 'autosave' ? '⟳ Autosave' : sv.kind === 'snapshot' ? '📸' : '💾'} {sv.name}</b><div className="dim small">{sv.pop} people · {new Date(sv.createdAt).toLocaleString()}</div></div>
              <div className="save-actions"><button className="btn small" onClick={() => load(sv.id)}>Load</button><button className="btn small" onClick={() => branch(sv.id)}>Branch</button><button className="btn small ghost" onClick={() => deleteWorld(sv.id).then(refresh)}>✕</button></div>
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
        <button className="btn" onClick={doReplay}>🔁 Verify replay from last snapshot</button>
        {replay && <p className="note">{replay}</p>}
      </Section>
      <Section title="A new world">
        <div className="exp-form"><input value={seed} onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))} placeholder="seed" /><button className="btn" onClick={async () => { if (await app.ask('Start a new Westhaven with this seed? Unsaved progress will be lost.', 'Generate')) { replaceSim(createWesthaven(Number(seed) || 1)); toast(`A new Westhaven (seed ${seed})`); } }}>🌱 Generate</button></div>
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
          <div className="dim small">{{ pop: 'Population', happiness: 'Contentment', foodPrice: 'Bread price', treasury: 'Treasury' }[m]} — <span style={{ color: '#5d86a8' }}>control</span> vs <span style={{ color: '#c0563c' }}>variant</span></div>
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
  return <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none"><path d={path(a)} fill="none" stroke="#5d86a8" strokeWidth={1.8} vectorEffect="non-scaling-stroke" /><path d={path(b)} fill="none" stroke="#c0563c" strokeWidth={1.8} vectorEffect="non-scaling-stroke" /></svg>;
}

export { GOODS, BASE_PRICE, useMemo };
export type { Good };
