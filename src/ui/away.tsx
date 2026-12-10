// The catch-up progress card and the "While you were away" digest.
import { Icon } from './icons';
import { useApp, Portrait, CatDot } from './common';
import { AWAY_MODES, gameSpan, realSpan, type AwayMode, type Digest } from '../sim/digest';
import { clockLabel, dateLabel } from '../sim/constants';
import type { SimEvent } from '../sim/types';

export function CatchUpCard({ name, done, total, minute }: { name: string; done: number; total: number; minute: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="welcome away" data-testid="catching-up">
      <div className="card away-card">
        <div className="kicker">While you were away</div>
        <h2 className="away-h">{name} lives on…</h2>
        <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: pct + '%' }} /><span>{dateLabel(minute)} · {clockLabel(minute)}</span></div>
      </div>
    </div>
  );
}

function Stat({ label, from, to, fmt, goodWhenUp = true }: { label: string; from?: number; to: number; fmt: (v: number) => string; goodWhenUp?: boolean }) {
  const d = from === undefined ? 0 : to - from;
  const shown = fmt(Math.abs(d));
  const moved = from !== undefined && shown !== fmt(0);
  const cls = !moved ? '' : (d > 0) === goodWhenUp ? 'up' : 'down';
  return (
    <div className="away-stat">
      <div className="v">{fmt(to)}</div>
      <div className="l">{label}</div>
      <div className={'d ' + cls}>{moved ? `${d > 0 ? '▲' : '▼'} ${shown}` : 'steady'}</div>
    </div>
  );
}

export function AwayDigest({ d, mode, onClose, onChronicle }: { d: Digest; mode: AwayMode; onClose: () => void; onChronicle: (history: boolean) => void }) {
  const { sim, setView, focusAgent } = useApp();
  const ev = (id: number): SimEvent | undefined => sim.s.events[id];
  const open = (id: number) => { onClose(); setView({ type: 'event', id }); };
  const modeInfo = AWAY_MODES.find((m) => m.key === mode)!;
  const capped = d.toMinute - d.fromMinute >= modeInfo.max && modeInfo.max > 0;
  const quiet = d.newsCount === 0;
  const w = sim.s.world;
  const ago = (day: number) => { const n = sim.day - day; return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
  return (
    <div className="welcome away" role="dialog" aria-modal="true" aria-labelledby="away-title" data-testid="away-digest">
      <div className="card away-card">
        <div className="kicker">While you were away</div>
        <h1 id="away-title">{sim.s.village.name} lived on for {gameSpan(d.toMinute - d.fromMinute)}</h1>
        <p className="away-sub">You were gone {realSpan(d.awayMs)}. It's now {clockLabel(d.toMinute)}, {dateLabel(d.toMinute)} · {w.weather}, {Math.round(w.temperature)}°.</p>

        {d.after && (
          <div className="away-stats">
            <Stat label="people" from={d.before?.pop} to={d.after.pop} fmt={(v) => `${Math.round(v)}`} />
            <Stat label="mood" from={d.before?.happiness} to={d.after.happiness} fmt={(v) => `${Math.round(v)}`} />
            <Stat label="bread" from={d.before?.foodPrice} to={d.after.foodPrice} fmt={(v) => `${v.toFixed(1)}c`} goodWhenUp={false} />
            <Stat label="treasury" from={d.before?.treasury} to={d.after.treasury} fmt={(v) => `${Math.round(v)}c`} />
          </div>
        )}

        {quiet && <p className="away-quiet">A quiet stretch: nothing made the Chronicle. The villagers went about their days.</p>}

        {d.headlines.length > 0 && (
          <section className="away-sec">
            <h5>Headlines</h5>
            {d.headlines.map((id) => { const e = ev(id); return e && (
              <button key={id} className="event-line" onClick={() => open(id)}><CatDot cat={e.cat} /><span className="ev-text">{e.text}</span><span className="ev-when">{ago(e.day)}</span></button>
            ); })}
          </section>
        )}

        {d.lives.length > 0 && (
          <section className="away-sec">
            <h5>Births, deaths and comings and goings</h5>
            {d.lives.slice(0, 6).map((id) => { const e = ev(id); return e && (
              <button key={id} className="event-line" onClick={() => open(id)}><CatDot cat={e.cat} /><span className="ev-text">{e.text}</span><span className="ev-when">{ago(e.day)}</span></button>
            ); })}
            {d.lives.length > 6 && <div className="dim small">…and {d.lives.length - 6} more in the Chronicle.</div>}
          </section>
        )}

        {d.people.length > 0 && (
          <section className="away-sec">
            <h5>Worth looking in on</h5>
            <div className="away-people">
              {d.people.map((p) => { const a = sim.agent(p.id); const e = ev(p.eventId); return a && (
                <button key={p.id} className="away-person" onClick={() => { onClose(); focusAgent(p.id); }}>
                  <Portrait a={a} size={40} />
                  <span><b>{a.first} {a.last}</b><span className="dim small">{e?.text}</span></span>
                </button>
              ); })}
            </div>
          </section>
        )}

        <p className="away-foot">{sim.s.village.name} {modeInfo.label.toLowerCase()} while you're away{capped ? `, for up to ${modeInfo.cap} at a time` : ''}. Leave it paused and it waits for you. Change this in the Lab.</p>
        <div className="row-actions away-actions">
          {d.histories.length > 0
            ? <button className="btn" onClick={() => { onClose(); onChronicle(true); }}><Icon name="chronicle" />The historian wrote up {sim.s.histories.find((h) => h.id === d.histories[d.histories.length - 1])?.title}</button>
            : !quiet && <button className="btn" onClick={() => { onClose(); onChronicle(false); }}><Icon name="chronicle" />All {d.newsCount} stories in the Chronicle</button>}
          <button className="btn primary" data-testid="away-close" onClick={onClose}>Back to {sim.s.village.name}</button>
        </div>
      </div>
    </div>
  );
}
