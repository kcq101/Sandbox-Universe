/**
 * The village's record-keeping, drawn as it would be kept: portrait rows, ledger lines with dotted
 * leaders, ink charts on ruled paper, a hall stamp, roof shingles for condition, and the weather-glass
 * that shows the village's temper.
 */
import type { ReactNode } from 'react';
import { useApp, Portrait, agentAge } from './common';
import { ICONS } from './icons';
import { OCC_LABEL } from '../sim/constants';

/** Medallion portraits in a row, each with a name under it: a household, a staff, a crowd inside. */
export function PortraitRow({ ids, size = 46, sub }: { ids: number[]; size?: number; sub?: (id: number) => string | undefined }) {
  const { sim, setView } = useApp();
  return (
    <div className="portrait-row">
      {ids.map((id) => {
        const a = sim.agent(id);
        if (!a) return null;
        const line = sub ? sub(id) : (a.occupation === 'child' ? `Child, ${agentAge(sim, a)}` : `${OCC_LABEL[a.occupation]}, ${agentAge(sim, a)}`);
        return (
          <button key={id} className={'pr-cell' + (a.alive ? '' : ' gone')} onClick={() => setView({ type: 'agent', id })} style={{ width: size + 26 }}>
            <Portrait a={a} size={size} />
            <b>{a.first}</b>
            {line && <small>{line}</small>}
          </button>
        );
      })}
    </div>
  );
}

/** Ledger lines: a label, a dotted leader, a figure. */
export function Leaders({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return <dl className="leaders">{rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

/** An ink chart on ruled ledger paper: a line for running totals, or bars about a baseline for gains and losses. */
export function InkChart({ data, kind = 'line', label, value, color = 'var(--ink)', h = 54, unit = '' }: { data: number[]; kind?: 'line' | 'bars'; label: string; value?: string; color?: string; h?: number; unit?: string }) {
  if (data.length < 2) return <div className="ink-chart"><div className="ic-head"><span>{label}</span></div><p className="spark-empty">Not enough days recorded yet.</p></div>;
  const w = 300, pad = 3;
  let mn = Math.min(...data), mx = Math.max(...data);
  if (kind === 'bars') { mn = Math.min(0, mn); mx = Math.max(0, mx); }
  const span = mx - mn || 1;
  const y = (v: number) => pad + (1 - (v - mn) / span) * (h - pad * 2);
  const x = (i: number) => (i / (data.length - 1)) * (w - 8) + 4;
  const fmt = (v: number) => `${Math.round(v)}${unit}`;
  return (
    <div className="ink-chart">
      <div className="ic-head"><span>{label}</span>{value && <b>{value}</b>}</div>
      <div className="ic-body">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" height={h} aria-hidden>
          {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={w} y1={pad + f * (h - pad * 2)} y2={pad + f * (h - pad * 2)} className="rule" />)}
          <line x1="0" x2={w} y1={h - 0.5} y2={h - 0.5} className="base" />
          {kind === 'bars' ? (
            <>
              <line x1="0" x2={w} y1={y(0)} y2={y(0)} className="zero" />
              {data.map((v, i) => { const bw = Math.max(2, (w - 8) / data.length - 2); const top = Math.min(y(v), y(0)); return <rect key={i} x={x(i) - bw / 2} y={top} width={bw} height={Math.max(0.8, Math.abs(y(v) - y(0)))} className={v >= 0 ? 'gain' : 'loss'} />; })}
            </>
          ) : (
            <>
              <path d={data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </>
          )}
        </svg>
        {kind === 'line' && <i className="ic-dot" style={{ top: y(data[data.length - 1]) - 3.5, background: color }} />}
        <span className="ic-max">{fmt(mx)}</span><span className="ic-min">{fmt(mn)}</span>
      </div>
    </div>
  );
}

/** A stamp in the margin, as the hall's clerk would mark a page. */
export function Stamp({ children, tone = 'ink' }: { children: ReactNode; tone?: 'ink' | 'weld' | 'madder' | 'brass' }) {
  return <span className={'stamp ' + tone}>{children}</span>;
}

export const conditionWord = (c: number) => c >= 0.85 ? 'Sound' : c >= 0.65 ? 'Weathered' : c >= 0.45 ? 'In poor repair' : c >= 0.25 ? 'Crumbling' : 'Near ruin';

/** Five roof shingles: whole while the building is sound, cracked and missing as it decays. */
export function Shingles({ v }: { v: number }) {
  const whole = Math.round(v * 5 * 2) / 2;
  return (
    <span className="shingles" role="img" aria-label={`Condition ${Math.round(v * 100)} of 100`}>
      <svg viewBox="0 0 70 14" width="70" height="14">
        {[0, 1, 2, 3, 4].map((i) => {
          const s = whole - i >= 1 ? 'whole' : whole - i >= 0.5 ? 'cracked' : 'gone';
          return <g key={i} transform={`translate(${i * 14 + 1} 1)`} className={s}><path d="M0 2.5 6 0l6 2.5v9.5H0z" /><path d="M3 4.5h6M3 7.5h6" className="course" />{s === 'cracked' && <path d="M7 0.5 5 6l2 2-1.5 4" className="crack" />}</g>;
        })}
      </svg>
    </span>
  );
}

/** Reputation as five lozenges, filled by halves. */
export function Lozenges({ v }: { v: number }) {
  const n = Math.round((v / 100) * 5 * 2) / 2;
  return (
    <span className="lozenges" role="img" aria-label={`${Math.round(v)} of 100`}>
      {[0, 1, 2, 3, 4].map((i) => <i key={i} className={n - i >= 1 ? 'full' : n - i >= 0.5 ? 'half' : ''} />)}
    </span>
  );
}

/** A hand-inked trend mark: rising, falling or level. */
export function Trend({ d, invert = false }: { d: number; invert?: boolean }) {
  const dir = d > 0 ? 1 : d < 0 ? -1 : 0;
  const good = invert ? dir < 0 : dir > 0;
  return (
    <svg className={'trend ' + (dir === 0 ? 'level' : good ? 'good' : 'bad')} viewBox="0 0 12 12" width="12" height="12" aria-label={dir > 0 ? 'rising' : dir < 0 ? 'falling' : 'level'}>
      {dir === 0 ? <path d="M1.5 6h9" /> : dir > 0 ? <path d="M2 9.5 9.5 2.5M4.5 2.5h5v5" /> : <path d="M2 2.5 9.5 9.5M9.5 4.5v5h-5" />}
    </svg>
  );
}

export const temperWord = (h: number) => h < 30 ? 'in unrest' : h < 45 ? 'uneasy' : h < 58 ? 'settled' : h < 72 ? 'content' : 'joyful';

const ang = (v: number) => (225 - (Math.max(0, Math.min(100, v)) / 100) * 270) * Math.PI / 180;
const pt = (v: number, r: number) => [60 + Math.cos(ang(v)) * r, 60 - Math.sin(ang(v)) * r];
function arc(v0: number, v1: number, r: number) {
  const [x0, y0] = pt(v0, r), [x1, y1] = pt(v1, r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${(v1 - v0) * 2.7 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
const ZONES: [number, number, string][] = [[0, 30, '#8c3a2b'], [30, 45, '#b07a2a'], [45, 58, '#a69a6a'], [58, 72, '#687f42'], [72, 100, '#a98238']];

/** The village's weather-glass: a brass barometer whose needle is the village's contentment and whose brass set-hand marks last week. */
export function WeatherGlass({ v, prev, size = 132 }: { v: number; prev?: number; size?: number }) {
  const needle = (val: number, len: number, back: number) => { const [x1, y1] = pt(val, len); const a = ang(val); return { x1, y1, bx: 60 - Math.cos(a) * back, by: 60 + Math.sin(a) * back, a }; };
  const n = needle(v, 41, 11);
  const p = prev !== undefined ? needle(prev, 44, 0) : null;
  const px = Math.cos(n.a + Math.PI / 2) * 2.2, py = -Math.sin(n.a + Math.PI / 2) * 2.2;
  return (
    <svg className="weather-glass" viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={`The village is ${temperWord(v)} (${Math.round(v)} of 100)`}>
      <defs><radialGradient id="glassFace" cx="0.42" cy="0.36" r="0.75"><stop offset="0" stopColor="#fbf5e6" /><stop offset="1" stopColor="#e6d9b8" /></radialGradient></defs>
      <circle cx="60" cy="60" r="58.6" fill="none" stroke="rgba(47,36,24,0.6)" strokeWidth="1" />
      <circle cx="60" cy="60" r="55.5" fill="url(#glassFace)" stroke="url(#brassG)" strokeWidth="5" />
      <circle cx="60" cy="60" r="52.6" fill="none" stroke="rgba(47,36,24,0.35)" strokeWidth="0.6" />
      {ZONES.map(([a, b, c]) => <path key={a} d={arc(a + 0.6, b - 0.6, 37)} fill="none" stroke={c} strokeWidth="3.2" opacity="0.8" />)}
      {Array.from({ length: 21 }, (_, i) => i * 5).map((t) => { const [x0, y0] = pt(t, t % 25 === 0 ? 40.5 : 43); const [x1, y1] = pt(t, 48); return <line key={t} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#2f2418" strokeWidth={t % 25 === 0 ? 1.3 : 0.7} />; })}
      <text x="31" y="86" className="wg-word" textAnchor="middle">Unrest</text>
      <text x="60" y="30.5" className="wg-word" textAnchor="middle">Settled</text>
      <text x="89" y="86" className="wg-word" textAnchor="middle">Joyful</text>
      <text x="60" y="97" className="wg-small" textAnchor="middle">the village's temper</text>
      {p && <g className="wg-set"><line x1="60" y1="60" x2={p.x1} y2={p.y1} /><circle cx={p.x1} cy={p.y1} r="2.2" /></g>}
      <path className="wg-needle" d={`M${n.bx + px} ${n.by + py}L${n.x1} ${n.y1}L${n.bx - px} ${n.by - py}Z`} />
      <circle cx={n.bx} cy={n.by} r="3.4" className="wg-weight" />
      <circle cx="60" cy="60" r="4.6" fill="url(#brassG)" stroke="rgba(47,36,24,0.6)" strokeWidth="0.6" />
    </svg>
  );
}

/** Which icon stands for a building or a trade. */
export function buildingIcon(kind: string): string {
  const map: Record<string, string> = { hall: 'village', dock: 'fish_bloom', farm: 'farmhouse', inn: 'tavern', warehouse: 'store' };
  const k = map[kind] ?? kind;
  return ICONS[k] ? k : 'house';
}
