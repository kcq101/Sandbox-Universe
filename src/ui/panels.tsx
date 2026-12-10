// Investigator views: character dossier, building inspector, event inquiry.
import { useState } from 'react';
import type { Agent, Belief, SimEvent } from '../sim/types';
import { AMBITION_LABEL, BUILDING_LABEL, BUSINESS_DEFS, GOOD_LABEL, OCC_LABEL, SEASON_NAMES, dateLabel, clockLabel, MIN_PER_DAY, yearOf, BUILD_COST } from '../sim/constants';
import { SKILLS } from '../sim/types';
import { useApp, Portrait, Bar, Bipolar, Spark, EventLine, AgentLink, moodWord, when, Section, CatDot, agentAge, powerPrice } from './common';
import { faithWord } from '../sim/spirit';
import { Icon, GOOD_GLYPH } from './icons';
import { Cost, FaithMark } from './spirit';
import { CAT_COLOR } from '../render/palette';
import { LINE_MINUTES } from '../sim/dialogue';

// ------------------------------------------------------------------ character

function activity(a: Agent, sim: ReturnType<typeof useApp>['sim']): string {
  if (!a.alive) return a.deathCause === 'moved away' ? 'Has left the valley' : `Died of ${a.deathCause}`;
  const act = a.action;
  const bname = (id: number) => sim.building(id)?.name ?? 'somewhere';
  if (!act) return 'Thinking about what to do next';
  const going = !act.arrived;
  const partner = a.talkingTo >= 0 && a.bubble ? sim.agent(a.talkingTo) : undefined;
  const talk = partner ? ` — chatting with ${partner.first}` : '';
  switch (act.kind) {
    case 'sleep': return going ? 'Heading home to sleep' : 'Asleep at home';
    case 'eat': return going ? 'Going home for a meal' : 'Eating at home' + talk;
    case 'work': { const b = sim.business(act.data); return (going ? 'On the way to work at ' : 'Working at ') + (b?.name ?? 'work') + (act.targetBuilding < 0 && b?.kind === 'carpentry' ? ' (on a building site)' : '') + talk; }
    case 'build': return going ? 'Walking to a building site' : 'Labouring on a building site' + talk;
    case 'shop': return going ? `Going shopping${act.targetBuilding >= 0 ? ' at ' + bname(act.targetBuilding) : ' at the market'}` : 'Buying supplies';
    case 'eat_out': return going ? `Heading to ${bname(act.targetBuilding)} for a meal` : `Dining at ${bname(act.targetBuilding)}` + talk;
    case 'socialize': return (going ? 'Going out to see people' : 'Out socialising') + talk;
    case 'visit': { const f = sim.agent(act.data); return going ? `Walking over to visit ${f?.first ?? 'a friend'}` : `Visiting ${f?.first ?? 'a friend'}` + talk; }
    case 'leisure': return going ? 'Taking a stroll' : 'Enjoying the scenery' + talk;
    case 'play': return 'Playing' + talk;
    case 'study': return going ? 'Off to lessons at the hall' : 'At lessons in the hall';
    case 'forage': return going ? 'Heading into the woods to forage' : 'Foraging for food';
    case 'campaign': return 'Campaigning in the plaza' + talk;
    default: return going ? 'Wandering' : 'Idling' + talk;
  }
}

const TAG_LABEL: Record<string, string> = { spouse: 'Spouse', partner: 'Sweetheart', family: 'Family', close: 'Close friend', friend: 'Friend', rival: 'Rival', enemy: 'Enemy', ex: 'Former flame', '': 'Acquaintance' };
const TAG_COLOR: Record<string, string> = { spouse: '#a34f5e', partner: '#b86a7d', family: '#7a5a8a', close: '#4d8277', friend: '#687f42', rival: '#b07a2a', enemy: '#8c3a2b', ex: '#77767e', '': '#9a9488' };

export function CharacterPanel({ id }: { id: number }) {
  const app = useApp();
  const { sim, setView, focusAgent } = app;
  const a = sim.agent(id);
  const [sub, setSub] = useState<'overview' | 'bonds' | 'mind' | 'life'>('overview');
  if (!a) return null;
  const age = agentAge(sim, a);
  const hh = sim.household(a.householdId);
  const biz = sim.business(a.businessId);
  const home = hh ? sim.building(hh.homeId) : undefined;
  const occ = a.occupation === 'child' ? (age < 6 ? 'Little one' : 'Child') : OCC_LABEL[a.occupation];
  const work = biz ? `${biz.ownerId === a.id ? ' who owns' : ' at'} ${biz.name}` : '';
  return (
    <div className="panel character">
      <header className="char-head">
        <Portrait a={a} size={72} />
        <div className="char-title">
          <h2>{a.first} {a.last}</h2>
          <div className="sub">{a.alive ? `${occ}${work}, ${age}` : `${a.deathCause === 'moved away' ? 'Moved away' : 'Died'} ${dateLabel(a.deathDay * MIN_PER_DAY)}, aged ${age}`}</div>
          <div className="sub dim">{a.alive ? activity(a, sim) : ''}</div>
          {a.alive && sim.s.spirit?.rules && <div className="sub faith-line" data-testid="faith"><FaithMark faith={a.faith ?? 0} />{faithWord(a.faith ?? 0)}, faith {Math.round(a.faith ?? 0)}{sim.s.spirit.prayers.some((p) => p.agentId === a.id) && <b className="praying-now"><Icon name="candle" />praying</b>}</div>}
        </div>
      </header>
      {a.alive && (
        <div className="row-actions">
          <button className="btn" onClick={() => focusAgent(a.id, true)}><Icon name="eye" />Follow</button>
          <button className="btn" onClick={() => { const pp = powerPrice(sim, 'gift_person'); if (pp.blocked) { app.toast(pp.blocked); return; } const ev = sim.intervene('gift_person', { a: a.id, amount: 100 }); if (ev) app.toast(`${a.first}'s family received 100 coins`); }}><Icon name="gift" />Gift 100 coins{powerPrice(sim, 'gift_person').cost > 0 && <Cost n={powerPrice(sim, 'gift_person').cost} />}</button>
          {sim.s.village.elderId === a.id && <span className="badge gold">Elder</span>}
        </div>
      )}
      <nav className="subtabs">
        {(['overview', 'bonds', 'mind', 'life'] as const).map((k) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{{ overview: 'Overview', bonds: 'Bonds', mind: 'Mind', life: 'Life' }[k]}</button>)}
      </nav>
      {sub === 'overview' && (
        <div>
          <Section title="Outlook">
            <Bar label={moodWord(a.mood)} v={a.mood} color="var(--amber)" right={`${Math.round(a.mood)}`} />
            <Bar label="Happiness" v={a.happiness} color="var(--moss)" right={`${Math.round(a.happiness)}`} />
            <Bar label="Reputation" v={a.reputation} color="var(--sky)" right={`${Math.round(a.reputation)}`} />
            <p className="note"><b>Dream:</b> {AMBITION_LABEL[a.ambition]}{a.ambitionDetail ? ` (a ${a.ambitionDetail})` : ''}<br /><b>Right now:</b> {a.shortGoal || '—'}</p>
          </Section>
          {a.alive && <Section title="Needs">
            <Bar label="Fed" v={a.needs.hunger} color={a.needs.hunger < 25 ? 'var(--rose)' : 'var(--moss)'} />
            <Bar label="Rested" v={a.needs.energy} />
            <Bar label="Company" v={a.needs.social} />
            <Bar label="Fun" v={a.needs.fun} />
          </Section>}
          <Section title="Personality">
            {([['Curious', 'openness'], ['Diligent', 'conscientiousness'], ['Outgoing', 'extraversion'], ['Kind', 'agreeableness'], ['Anxious', 'neuroticism'], ['Ambitious', 'ambition'], ['Honest', 'honesty']] as const).map(([l, k]) => <Bar key={k} label={l} v={a.traits[k] * 100} color="var(--ink-soft)" />)}
          </Section>
          <Section title="Skills">
            {[...SKILLS].sort((x, y) => a.skills[y] - a.skills[x]).slice(0, 4).map((k) => <Bar key={k} label={k[0].toUpperCase() + k.slice(1)} v={a.skills[k]} color="var(--sky)" right={`${Math.round(a.skills[k])}`} />)}
          </Section>
          {hh && <Section title="Household" right={home ? <button className="link" onClick={() => setView({ type: 'building', id: home.id })}>{home.name}</button> : <span className="dim">Homeless</span>}>
            <p className="note">The {hh.name} household · {hh.members.length} people · purse <b>{Math.round(hh.purse)}c</b> · pantry {Math.round(Object.values(hh.pantry).reduce((t, v) => t + (v ?? 0), 0))} meals</p>
            <div className="chips">{hh.members.filter((m) => m !== a.id).map((m) => <AgentLink key={m} id={m} />)}</div>
          </Section>}
          {a.talk.length > 0 && <Section title="Overheard">
            {a.talk.slice(0, 3).map((t, i) => {
              const other = sim.agent(t.withId);
              // only what has been said so far: a conversation unfolds a line every few minutes
              const said = (t.lines ?? [{ by: a.id, text: t.line }]).filter((l, j) => l.text === '❤' || t.minute + j * LINE_MINUTES <= sim.s.minute);
              return (
                <div key={i} className="convo">
                  <div className="convo-h dim small">with {other ? <AgentLink id={other.id} /> : 'someone'} · {clockLabel(t.minute)}{sim.day !== Math.floor(t.minute / MIN_PER_DAY) ? `, ${dateLabel(t.minute)}` : ''}</div>
                  {said.map((l, j) => <div key={j} className={'convo-l' + (l.by === a.id ? ' me' : '')}><b>{sim.agent(l.by)?.first}</b> {l.text}</div>)}
                </div>
              );
            })}
          </Section>}
        </div>
      )}
      {sub === 'bonds' && <Bonds a={a} />}
      {sub === 'mind' && <Mind a={a} />}
      {sub === 'life' && (
        <div>
          <p className="note">{a.origin === 'newcomer' ? `${a.first} came to Westhaven from elsewhere.` : `${a.first} was born in Westhaven.`} {a.parents.length ? <>Child of {a.parents.map((p, i) => <span key={p}>{i ? ' and ' : ''}<AgentLink id={p} /></span>)}.</> : null}</p>
          {a.children.length > 0 && <div className="chips">Children: {a.children.map((c) => <AgentLink key={c} id={c} />)}</div>}
          <div className="timeline">
            {[...a.life].reverse().map((eid) => { const e = sim.s.events[eid]; return e ? <EventLine key={eid} e={e} /> : null; })}
          </div>
        </div>
      )}
    </div>
  );
}

function Bonds({ a }: { a: Agent }) {
  const { sim, toast } = useApp();
  const rows = Object.entries(a.rel)
    .map(([id, r]) => ({ o: sim.agent(+id)!, r }))
    .filter((x) => x.o && (x.r.fam > 8 || x.r.tag))
    .sort((x, y) => (y.r.tag === 'spouse' ? 999 : 0) + Math.abs(y.r.affection) + y.r.fam * 0.3 + y.r.rivalry - ((x.r.tag === 'spouse' ? 999 : 0) + Math.abs(x.r.affection) + x.r.fam * 0.3 + x.r.rivalry))
    .slice(0, 24);
  const [open, setOpen] = useState<number>(-1);
  return (
    <div className="bonds">
      <p className="note dim">Relationships change with every conversation, favour, quarrel and rumour. Tap a person for detail; from there you can kindle kinship or sow discord.</p>
      {rows.map(({ o, r }) => (
        <div key={o.id} className={'bond' + (o.alive ? '' : ' gone')}>
          <div className="bond-main" onClick={() => setOpen(open === o.id ? -1 : o.id)}>
            <Portrait a={o} size={34} />
            <div className="bond-name"><b>{o.first} {o.last}</b><span className="tag" style={{ background: TAG_COLOR[r.tag] }}>{TAG_LABEL[r.tag]}</span>{!o.alive && <span className="dim"> · {o.deathCause === 'moved away' ? 'away' : 'late'}</span>}</div>
            <div className="bond-mini"><i style={{ width: Math.max(0, r.affection) / 2 + '%', background: 'var(--moss)' }} /><i style={{ width: Math.max(0, -r.affection) / 2 + '%', background: 'var(--rose)' }} /></div>
          </div>
          {open === o.id && (
            <div className="bond-detail">
              <Bipolar label="Affection" v={r.affection} />
              <Bipolar label="Trust" v={r.trust} />
              <Bipolar label="Respect" v={r.respect} />
              <Bar label="Rivalry" v={r.rivalry} color="var(--rose)" right={`${Math.round(r.rivalry)}`} />
              <Bar label="Familiarity" v={r.fam} color="var(--sky)" right={`${Math.round(r.fam)}`} />
              {a.alive && o.alive && <div className="row-actions">
                <button className="btn" onClick={() => { meddle(sim, 'alliance', a, o, toast); }}><Icon name="ally" />Kindle kinship</button>
                <button className="btn" onClick={() => { meddle(sim, 'discord', a, o, toast); }}><Icon name="discord" />Sow discord</button>
              </div>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function meddle(sim: ReturnType<typeof useApp>['sim'], kind: 'alliance' | 'discord', a: Agent, o: Agent, toast: (s: string) => void) {
  const pp = powerPrice(sim, kind);
  if (pp.blocked) { toast(pp.blocked); return; }
  const ev = sim.intervene(kind, { a: a.id, b: o.id });
  if (ev) toast(kind === 'alliance' ? `${a.first} and ${o.first} feel a sudden kinship` : `Bad blood rises between ${a.first} and ${o.first}`);
}

function beliefBucket(b: Belief) {
  if (b.source !== 'heard' && b.confidence >= 0.8) return 'Knows';
  if (b.confidence >= 0.5) return 'Believes';
  return 'Suspects';
}

function Mind({ a }: { a: Agent }) {
  const { sim, setView } = useApp();
  const [dec, setDec] = useState(-1);
  const groups: Record<string, Belief[]> = { Knows: [], Believes: [], Suspects: [] };
  for (const b of [...a.beliefs].sort((x, y) => y.day - x.day)) groups[beliefBucket(b)].push(b);
  return (
    <div>
      <Section title="Memories">
        {a.memories.length === 0 && <p className="dim note">Nothing weighs on their mind yet.</p>}
        {a.memories.slice(0, 10).map((m, i) => (
          <div key={i} className="memory" onClick={() => m.eventId >= 0 && setView({ type: 'event', id: m.eventId })}>
            <span className="mem-dot" style={{ background: m.valence > 0.2 ? 'var(--moss)' : m.valence < -0.2 ? 'var(--rose)' : '#a49c8c', opacity: 0.4 + m.weight * 0.6 }} />
            <span>{m.text}</span><span className="dim">{SEASON_NAMES[Math.floor(((m.day % 28) + 28) % 28 / 7)]} Y{yearOf(m.day)}</span>
          </div>
        ))}
      </Section>
      <Section title="What they know">
        <p className="note dim">Villagers only know what they saw, did, or heard. Hearsay can be wrong — you can see the truth, they can't.</p>
        {(['Knows', 'Believes', 'Suspects'] as const).map((g) => groups[g].length > 0 && (
          <div key={g} className="belief-group">
            <h5>{g}</h5>
            {groups[g].slice(0, 8).map((b) => {
              const ev = sim.s.events[b.eventId];
              const from = b.fromId >= 0 ? sim.agent(b.fromId) : undefined;
              return (
                <div key={b.eventId} className={'belief' + (b.distorted ? ' wrong' : '')} onClick={() => setView({ type: 'event', id: b.eventId })}>
                  <div>{b.claim}</div>
                  <div className="dim small">{b.source === 'involved' ? 'Was there' : b.source === 'witnessed' ? 'Saw it happen' : `Heard from ${from?.first ?? 'someone'}${b.hops > 1 ? ` (${b.hops} retellings)` : ''}`} · {Math.round(b.confidence * 100)}% sure{b.distorted ? ', not what happened' : ''}{ev?.secret && b.source !== 'heard' ? ' · a secret' : ''}</div>
                </div>
              );
            })}
          </div>
        ))}
        {!a.beliefs.length && <p className="dim note">No news has reached them yet.</p>}
      </Section>
      <Section title="Decisions">
        <p className="note dim">Important choices are weighed against personality, memories, relationships and what they believe.</p>
        {a.decisions.length === 0 && <p className="dim note">No big decisions yet.</p>}
        {a.decisions.map((d, i) => (
          <div key={i} className="decision" onClick={() => setDec(dec === i ? -1 : i)}>
            <div><b>{d.situation}</b> → {d.summary}</div>
            <div className="dim small">{dateLabel(d.minute)}</div>
            {dec === i && (
              <div className="options">
                {d.options.map((o) => (
                  <div key={o.key} className={'opt' + (o.key === d.chosen ? ' chosen' : '')}>
                    <div className="opt-head"><span>{o.label}</span><span className="score">{o.score.toFixed(2)}</span></div>
                    <div className="dim small">{o.factors.join(' · ')}</div>
                  </div>
                ))}
                {d.eventId >= 0 && <button className="link" onClick={(e) => { e.stopPropagation(); setView({ type: 'event', id: d.eventId }); }}>See what happened →</button>}
              </div>
            )}
          </div>
        ))}
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ building

export function BuildingPanel({ id }: { id: number }) {
  const app = useApp();
  const { sim } = app;
  const b = sim.building(id);
  if (!b) return null;
  const hh = sim.household(b.householdId);
  const biz = sim.business(b.businessId);
  const inside = sim.s.agents.filter((x) => x.alive && x.inside === b.id);
  const events = sim.s.events.filter((e) => e.buildingId === b.id && e.importance >= 2).slice(-8).reverse();
  const st = sim.s.settlements.find((x) => x.id === b.settlementId);
  const cost = BUILD_COST[b.kind];
  return (
    <div className="panel building">
      <header><h2>{b.name}</h2><div className="sub">{BUILDING_LABEL[b.kind]}{st ? ` · ${st.name}` : ''}{b.foundedDay < 0 ? ` · built ${Math.ceil(-b.foundedDay / 28)} years ago` : ''}</div></header>
      {b.removed && <p className="note warn">This building no longer stands.</p>}
      {!b.built && b.construction && cost && (
        <Section title="Under construction">
          <Bar label="Labour" v={cost.work - b.construction.workLeft} max={cost.work} color="var(--amber)" right={`${Math.round((1 - b.construction.workLeft / cost.work) * 100)}%`} />
          <p className="note">Still needs {Math.ceil(b.construction.wood)} timber and {Math.ceil(b.construction.stone)} stone · {Math.round(b.construction.funds)}c in escrow · {b.construction.purpose.startsWith('home') ? 'a home' : b.construction.purpose.startsWith('biz') ? 'a new business' : 'for the village'}</p>
        </Section>
      )}
      {b.built && !b.removed && <Bar label="Condition" v={b.condition * 100} color={b.condition < 0.5 ? 'var(--rose)' : 'var(--moss)'} right={`${Math.round(b.condition * 100)}%`} />}
      {b.burning > 0 && <p className="note warn">On fire! Neighbours are fighting the flames.</p>}
      {hh && hh.members.length > 0 && (
        <Section title={`Home of the ${hh.name} household`}>
          <div className="chips">{hh.members.map((m) => <AgentLink key={m} id={m} />)}</div>
          <p className="note">Purse <b>{Math.round(hh.purse)}c</b> · pantry {Math.round(Object.values(hh.pantry).reduce((t, v) => t + (v ?? 0), 0))} meals · furniture {hh.furniture.toFixed(1)}</p>
          {hh.wealthHistory.length > 2 && <Spark data={hh.wealthHistory} label="Savings" value={`${Math.round(hh.purse)}c`} color="#b07a2a" />}
        </Section>
      )}
      {b.householdId < 0 && b.businessId < 0 && (b.kind === 'house' || b.kind === 'cottage' || b.kind === 'farmhouse' || b.kind === 'shop') && b.built && <p className="note">Standing empty{b.vacantSince >= 0 ? ` since ${dateLabel(b.vacantSince * MIN_PER_DAY)}` : ''}. Villagers or newcomers may claim it.</p>}
      {biz && (
        <Section title={biz.name} right={<span className={'badge ' + (biz.open ? (biz.daysLosing >= 3 ? 'warn' : 'ok') : '')}>{biz.open ? (biz.daysLosing >= 3 ? 'Struggling' : biz.hiring ? 'Hiring' : 'Open') : 'Closed'}</span>}>
          <p className="note">{BUSINESS_DEFS[biz.kind].label} · owner <AgentLink id={biz.ownerId} /></p>
          <div className="chips">{biz.employees.filter((x) => x !== biz.ownerId).map((m) => <AgentLink key={m} id={m} />)}</div>
          <div className="kv">
            <span>Cash</span><b>{Math.round(biz.cash)}c</b>
            <span>Wage</span><b>{biz.wage.toFixed(1)}c/day</b>
            {biz.debt > 0 && <><span>Owes village</span><b>{Math.round(biz.debt)}c</b></>}
            {biz.kind === 'tavern' && <><span>Meal</span><b>{biz.mealPrice.toFixed(1)}c</b></>}
            {Object.entries(biz.prices).map(([g, p]) => <><span key={g + 'l'}>{GOOD_LABEL[g as keyof typeof GOOD_LABEL]} price</span><b key={g}>{(p ?? 0).toFixed(1)}c</b></>)}
            <span>Reputation</span><b>{Math.round(biz.reputation)}</b>
          </div>
          <div className="inv">{Object.entries(biz.inventory).filter(([, v]) => (v ?? 0) >= 0.5).map(([g, v]) => <span key={g} className="inv-item"><Icon name={GOOD_GLYPH[g]} />{Math.round(v ?? 0)}</span>)}</div>
          {biz.ledger.length > 2 && <Spark data={biz.ledger.map((l) => l.cash)} label="Cash over time" value={`${Math.round(biz.cash)}c`} color="#4a6688" />}
          {biz.ledger.length > 2 && <Spark data={biz.ledger.map((l) => l.income - l.expense)} label="Daily profit" value={`${(biz.ledger[biz.ledger.length - 1].income - biz.ledger[biz.ledger.length - 1].expense).toFixed(0)}c`} color="#687f42" />}
        </Section>
      )}
      {inside.length > 0 && <Section title="Inside right now"><div className="chips">{inside.map((x) => <AgentLink key={x.id} id={x.id} />)}</div></Section>}
      {!b.removed && b.built && (
        <div className="row-actions">
          <button className="btn" onClick={() => { const pp = powerPrice(sim, 'fire'); if (pp.blocked) { app.toast(pp.blocked); return; } const ev = sim.intervene('fire', { buildingId: b.id }); if (ev) app.toast('Lightning strikes!'); }}><Icon name="lightning" />Lightning{powerPrice(sim, 'fire').cost > 0 && <Cost n={powerPrice(sim, 'fire').cost} />}</button>
          {b.kind !== 'well' && <button className="btn danger" onClick={async () => { if (powerPrice(sim, 'demolish').blocked) { app.toast(powerPrice(sim, 'demolish').blocked); return; } if (await app.ask(`Demolish ${b.name}? Anyone living or working here loses it.`, 'Demolish')) { sim.intervene('demolish', { buildingId: b.id }); app.setView(null); } }}><Icon name="demolish" />Demolish</button>}
        </div>
      )}
      {events.length > 0 && <Section title="History here">{events.map((e) => <EventLine key={e.id} e={e} />)}</Section>}
    </div>
  );
}

// ------------------------------------------------------------------ event inquiry

export function EventPanel({ id }: { id: number }) {
  const { sim, setView, focusTile } = useApp();
  const e = sim.s.events[id];
  if (!e) return null;
  const accounts = sim.s.agents.filter((a) => a.alive).map((a) => ({ a, b: a.beliefs.find((x) => x.eventId === id) })).filter((x) => x.b) as { a: Agent; b: Belief }[];
  const adults = sim.s.agents.filter((a) => a.alive && agentAge(sim, a) >= 13).length;
  const wrong = accounts.filter((x) => x.b.distorted);
  const versions = new Map<string, Agent[]>();
  for (const x of accounts) { const arr = versions.get(x.b.claim) ?? []; arr.push(x.a); versions.set(x.b.claim, arr); }
  const player = e.data.player === 1 || e.cat === 'intervention';
  return (
    <div className="panel event">
      <header>
        <div className="ev-cat" style={{ color: CAT_COLOR[e.cat] }}><CatDot cat={e.cat} /> {e.cat}{'★'.repeat(Math.max(0, e.importance - 1)) && <span className="stars">{' ★'.repeat(e.importance - 1)}</span>}</div>
        <h2 className="headline">{e.text}</h2>
        <div className="sub">{when(e.minute)}</div>
      </header>
      {e.detail && <p className="note">{e.detail}</p>}
      {player && <p className="note gold">This was set in motion by your hand.</p>}
      {e.data.fabricated === 1 && <p className="note warn">This never actually happened — it is a rumor you planted. Villagers who believe it are mistaken.</p>}
      {e.secret && !e.data.fabricated && <p className="note warn">This happened in secret. Only the people involved{e.witnesses.length ? ' and a witness' : ''} truly know.</p>}
      {e.actors.length > 0 && <Section title="Involved"><div className="chips">{e.actors.map((a) => <AgentLink key={a} id={a} />)}</div></Section>}
      {e.x >= 0 && <button className="btn" onClick={() => focusTile(e.x, e.y)}><Icon name="eye" />Show where</button>}
      {e.buildingId >= 0 && sim.building(e.buildingId) && <button className="btn" onClick={() => setView({ type: 'building', id: e.buildingId })}><Icon name="house" />{sim.building(e.buildingId)!.name}</button>}
      {e.causes.length > 0 && <Section title="What led to this">{e.causes.map((c) => sim.s.events[c] && <EventLine key={c} e={sim.s.events[c]} />)}</Section>}
      {e.consequences.length > 0 && <Section title="What it led to">{e.consequences.map((c) => sim.s.events[c] && <EventLine key={c} e={sim.s.events[c]} />)}</Section>}
      <Section title="Competing accounts" right={<span className="dim small">{accounts.length} of {adults} know of it</span>}>
        {accounts.length === 0 && <p className="note dim">No living villager knows about this{e.cat === 'history' ? ' — it is part of the old record' : ' yet'}.</p>}
        {[...versions.entries()].sort((x, y) => y[1].length - x[1].length).map(([claim, who]) => {
          const isTrue = claim === e.text;
          return (
            <div key={claim} className={'account' + (isTrue ? '' : ' wrong')}>
              <div className="acc-head">{isTrue ? <span className="badge ok">Accurate</span> : <span className="badge warn">Distorted</span>} <span>“{claim}”</span></div>
              <div className="chips">{who.slice(0, 12).map((a) => {
                const b = accounts.find((x) => x.a === a)!.b;
                return <button key={a.id} className="agent-chip" title={`${Math.round(b.confidence * 100)}% sure`} onClick={() => setView({ type: 'agent', id: a.id })}><Portrait a={a} size={20} /><span>{a.first}</span><span className="conf">{b.source === 'heard' ? (b.confidence < 0.5 ? 'suspects' : 'believes') : 'knows'}</span></button>;
              })}{who.length > 12 && <span className="dim">+{who.length - 12}</span>}</div>
            </div>
          );
        })}
        {wrong.length > 0 && <p className="note dim">{wrong.length} villager{wrong.length > 1 ? 's hold' : ' holds'} a distorted version, passed along through retellings.</p>}
      </Section>
      {accounts.length > 0 && <Section title="How word spread">
        <div className="spread">{accounts.filter((x) => x.b.source === 'heard').sort((x, y) => x.b.hops - y.b.hops).slice(0, 10).map((x) => (
          <div key={x.a.id} className="dim small">{sim.agent(x.b.fromId)?.first ?? '?'} → {x.a.first} <span>({x.b.hops} hop{x.b.hops > 1 ? 's' : ''})</span></div>
        ))}</div>
      </Section>}
      <div className="dim small" style={{ marginTop: 10 }}>Event #{e.id} · {e.type.replace(/_/g, ' ')}</div>
    </div>
  );
}
