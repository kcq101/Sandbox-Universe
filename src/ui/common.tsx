import { powerCost } from '../sim/spirit';
import { createContext, useContext } from 'react';
import type { Sim } from '../sim/sim';
import type { Agent, SimEvent } from '../sim/types';
import type { Renderer } from '../render/renderer';
import { ageOf, dateLabel, clockLabel, MIN_PER_DAY } from '../sim/constants';
import { portrait } from '../render/people';
import { CAT_COLOR } from '../render/palette';

export type View = { type: 'agent' | 'building' | 'event'; id: number } | null;
export type Tab = 'observe' | 'chronicle' | 'village' | 'build' | 'influence' | 'lab';

export interface AppCtx {
  sim: Sim;
  renderer: Renderer;
  tick: number;
  view: View;
  setView: (v: View) => void;
  tab: Tab | null;
  setTab: (t: Tab | null) => void;
  toast: (msg: string, eventId?: number) => void;
  replaceSim: (s: Sim) => void;
  tool: Tool;
  setTool: (t: Tool) => void;
  focusAgent: (id: number, follow?: boolean) => void;
  focusTile: (x: number, y: number) => void;
  ask: (text: string, ok?: string) => Promise<boolean>;
}
export type Tool = { kind: 'inspect' } | { kind: 'place'; building: string } | { kind: 'paint'; tile: string; r: number } | { kind: 'demolish' } | { kind: 'settle'; name: string } | { kind: 'fire' };

export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

/** What a power costs right now ('' in free play), and why it can't be used, if it can't. */
export function powerPrice(sim: Sim, kind: string): { cost: number; label: string; blocked: string } {
  const sp = sim.s.spirit;
  const cost = sp?.rules ? powerCost(kind) : 0;
  const blocked = !sp?.rules || !cost ? '' : sp.forgotten ? 'You have been forgotten. Your powers are gone.' : sp.favor < cost ? `Not enough favor: needs ✨${cost}, you have ✨${Math.floor(sp.favor)}.` : '';
  return { cost, label: cost ? `✨${cost}` : '', blocked };
}

/** localStorage that never throws (it can be unavailable inside sandboxed viewers). */
export const safeLS = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

export const agentAge = (sim: Sim, a: Agent) => Math.floor(ageOf(a.birthDay, a.alive ? Math.floor(sim.s.minute / MIN_PER_DAY) : a.deathDay));

export function Portrait({ a, size = 48 }: { a: Agent; size?: number }) {
  const { sim } = useApp();
  return <img className="portrait" src={portrait(a, agentAge(sim, a), 96)} width={size} height={size} alt="" />;
}

export function Bar({ v, max = 100, color = 'var(--moss)', label, right }: { v: number; max?: number; color?: string; label?: string; right?: string }) {
  const pct = Math.max(0, Math.min(1, v / max)) * 100;
  return (
    <div className="bar-row">
      {label && <span className="bar-label">{label}</span>}
      <div className="bar"><div style={{ width: pct + '%', background: color }} /></div>
      {right !== undefined && <span className="bar-right">{right}</span>}
    </div>
  );
}

/** Two-sided bar for -100..100 values */
export function Bipolar({ v, label }: { v: number; label: string }) {
  const pct = Math.min(50, Math.abs(v) / 2);
  return (
    <div className="bar-row">
      <span className="bar-label">{label}</span>
      <div className="bar bipolar">
        <div className="mid" />
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: v >= 0 ? '50%' : 50 - pct + '%', width: pct + '%', background: v >= 0 ? 'var(--moss)' : 'var(--rose)' }} />
      </div>
      <span className="bar-right">{Math.round(v)}</span>
    </div>
  );
}

export function Spark({ data, color = '#6b8f47', h = 34, w = 140, fill = true, label, value }: { data: number[]; color?: string; h?: number; w?: number; fill?: boolean; label?: string; value?: string }) {
  if (data.length < 2) return <div className="spark-empty">{label} — gathering data…</div>;
  const mn = Math.min(...data), mx = Math.max(...data);
  const span = mx - mn || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 3 - ((v - mn) / span) * (h - 6)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  return (
    <div className="spark">
      {label && <div className="spark-head"><span>{label}</span><b>{value}</b></div>}
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none">
        {fill && <path d={`${d}L${w},${h}L0,${h}Z`} fill={color} opacity={0.14} />}
        <path d={d} fill="none" stroke={color} strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

export function CatDot({ cat }: { cat: string }) {
  return <span className="cat-dot" style={{ background: CAT_COLOR[cat] ?? '#888' }} />;
}

export function EventLine({ e, compact }: { e: SimEvent; compact?: boolean }) {
  const { setView } = useApp();
  return (
    <button className="event-line" onClick={() => setView({ type: 'event', id: e.id })}>
      <CatDot cat={e.cat} />
      <span className="ev-text">{e.text}</span>
      {!compact && <span className="ev-when">{dateLabel(e.minute)}</span>}
    </button>
  );
}

export function AgentLink({ id }: { id: number }) {
  const { sim, setView } = useApp();
  const a = sim.agent(id);
  if (!a) return null;
  return <button className="agent-chip" onClick={() => setView({ type: 'agent', id })}><Portrait a={a} size={22} /><span>{a.first} {a.last}</span></button>;
}

export const when = (minute: number) => `${dateLabel(minute)} · ${clockLabel(minute)}`;

export function moodWord(m: number) {
  return m > 78 ? 'Joyful' : m > 62 ? 'Content' : m > 48 ? 'Steady' : m > 34 ? 'Troubled' : 'Miserable';
}

export const WEATHER_ICON: Record<string, string> = { clear: '☀️', cloudy: '⛅', rain: '🌧️', storm: '⛈️', snow: '❄️', fog: '🌫️' };
export const SEASON_ICON = ['🌱', '☀️', '🍂', '❄️'];

export function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="sec">
      <div className="sec-head"><h4>{title}</h4>{right}</div>
      {children}
    </section>
  );
}
