import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createWesthaven } from '../sim/genesis';
import { Sim } from '../sim/sim';
import type { SimEvent } from '../sim/types';
import { Renderer } from '../render/renderer';
import { BUILDING_FOOTPRINT, clockLabel, dateLabel, seasonOf, MIN_PER_DAY } from '../sim/constants';
import { lotFree } from '../sim/placement';
import { getSave, putWorld } from '../store/db';
import { awayGameMinutes, awayMode, awayStart, buildDigest, MIN_DIGEST_MINUTES, type AwayMode, type Digest } from '../sim/digest';
import { Ctx, safeLS, powerPrice, type AppCtx, type Tab, type Tool, type View, type ToastKind } from './common';
import { AwayDigest, CatchUpCard } from './away';
import { spiritStats } from '../sim/spirit';
import { CharacterPanel, BuildingPanel, EventPanel } from './panels';
import { PeopleTab, ChronicleTab, VillageTab, BuildTab, LabTab } from './tabs';
import { Icon, IconSheet, SEASON_GLYPH, WEATHER_GLYPH, spiralPath } from './icons';
import { Defs, SpiralMeter, SpiritTab, DayDial } from './spirit';
import { installMaterials } from './texture';
import { CAT_COLOR } from '../render/palette';

const SPEEDS = [0, 2, 6, 20, 60, 240];
const TABS: { key: Tab; icon: string; label: string }[] = [
  { key: 'observe', icon: 'people', label: 'People' },
  { key: 'chronicle', icon: 'chronicle', label: 'Chronicle' },
  { key: 'village', icon: 'village', label: 'Village' },
  { key: 'build', icon: 'build', label: 'Build' },
  { key: 'influence', icon: 'spirit', label: 'Spirit' },
  { key: 'lab', icon: 'lab', label: 'Lab' },
];
const TITLE_SPIRAL = spiralPath(50, 50, 40, 3.1, 0.2);
installMaterials();

const params = new URLSearchParams(location.search);

export function App() {
  if (params.get('icons')) return <IconSheet />;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<Sim | null>(null);
  const rRef = useRef<Renderer | null>(null);
  const speedRef = useRef(Number(params.get('speed') ?? 2));
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);
  const [speed, setSpeedState] = useState(speedRef.current);
  const [tab, setTab] = useState<Tab | null>(null);
  const [view, setViewState] = useState<View>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string; ev?: number; kind?: ToastKind; cat?: string; who?: string }[]>([]);
  const [forgotSeen, setForgotSeen] = useState(false);
  const [tool, setTool] = useState<Tool>({ kind: 'inspect' });
  const [welcome, setWelcome] = useState(!params.get('nowelcome') && !safeLS.get('su-welcomed'));
  const [expanded, setExpanded] = useState(false);
  const toolRef = useRef(tool); toolRef.current = tool;
  const [dialog, setDialog] = useState<{ text: string; ok: string; resolve: (v: boolean) => void } | null>(null);
  const ask = useCallback((text: string, ok = 'OK') => new Promise<boolean>((resolve) => setDialog({ text, ok, resolve })), []);
  const askRef = useRef(ask); askRef.current = ask;
  const toastId = useRef(1);
  // while-you-were-away: the catch-up in progress, the digest to show, and when the tab was hidden
  const busyRef = useRef(false);
  const hiddenRef = useRef<{ at: number; paused: boolean } | null>(null);
  const [catching, setCatching] = useState<{ done: number; total: number; minute: number } | null>(null);
  const [digest, setDigest] = useState<{ d: Digest; mode: AwayMode } | null>(null);
  const [chron, setChron] = useState({ key: 0, history: false });
  const digestOpen = useRef(false); digestOpen.current = !!digest; // the world waits behind the digest

  const setSpeed = (i: number) => { speedRef.current = i; setSpeedState(i); };
  const toast = useCallback((text: string, ev?: number, kind?: ToastKind, who?: string) => {
    const id = toastId.current++;
    const cat = ev !== undefined ? simRef.current?.s.events[ev]?.cat : undefined;
    setToasts((t) => [...t.slice(-2), { id, text, ev, kind, cat, who }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  const attach = useCallback((sim: Sim) => {
    sim.listeners.add((e: SimEvent) => {
      if (busyRef.current) return;
      if (e.type === 'prayer') { const p = sim.s.spirit?.prayers.find((x) => x.eventId === e.id); if (p) toast(p.text, undefined, 'prayer', sim.agent(p.agentId)?.first ?? 'Someone'); return; }
      if (e.type === 'miracle') rRef.current?.beam(e.x, e.y);
      if (e.importance >= 3 && e.cat !== 'history') toast(e.text, e.id);
    });
    simRef.current = sim;
    (window as unknown as Record<string, unknown>).__su = { sim, renderer: rRef.current };
    (window as unknown as Record<string, unknown>).__genesis ??= sim.snapshot();
  }, [toast]);

  const replaceSim = useCallback((sim: Sim) => {
    attach(sim);
    rRef.current?.disp.clear(); rRef.current?.bcache.clear();
    if (rRef.current) rRef.current.sel = { agent: -1, building: -1 };
    setViewState(null);
    setTick((t) => t + 1);
  }, [attach]);

  // ---------- boot
  useEffect(() => {
    const r = new Renderer(canvasRef.current!);
    rRef.current = r;
    r.resize(innerWidth, innerHeight);
    if (params.get('quality') === 'low') r.quality = 'low';
    const boot = async () => {
      let sim: Sim | null = null;
      let awayMs = 0, paused = false;
      if (!params.get('fresh') && !params.get('seed')) {
        const save = await getSave('autosave');
        if (save && save.state.version === 1) {
          try { sim = new Sim(save.state); awayMs = Date.now() - save.meta.createdAt; paused = !!save.meta.paused; } catch { sim = null; }
        }
      }
      if (!sim) {
        sim = createWesthaven(Number(params.get('seed') ?? 1847));
        const days = Number(params.get('days') ?? 0), hour = params.get('hour');
        if (days) sim.runDays(days);
        if (hour) sim.step(Math.max(0, Math.round((Number(hour) - 6) * 60)));
      }
      attach(sim);
      r.cam.zoom = Number(params.get('zoom') ?? (innerWidth < 700 ? 1.05 : 1.25));
      r.centerOnTile(Number(params.get('x') ?? 28), Number(params.get('y') ?? 28), false);
      setReady(true);
      if (params.get('free') && sim.s.spirit?.rules) sim.intervene('rules', { on: 0 });
      if (params.get('away')) { awayMs = Number(params.get('away')) * 60_000; paused = false; }
      if (awayMs > 0) await catchUp(sim, awayMs, paused);
    };
    /** Live through the time the player was away, in slices so the progress card stays responsive. */
    const catchUp = async (sim: Sim, awayMs: number, paused: boolean) => {
      const mode = awayMode(safeLS.get('su-away'));
      const minutes = awayGameMinutes(awayMs, mode, paused);
      if (minutes <= 0 || busyRef.current) return;
      busyRef.current = true;
      sim.intervene('sleep', { on: 1 }); // the spirit sleeps while you're away: no prayers, no penalties
      r.frame(sim, 0);
      const start = awayStart(sim.s);
      let done = 0;
      const show = minutes >= MIN_DIGEST_MINUTES;
      if (show) setCatching({ done, total: minutes, minute: sim.s.minute });
      while (done < minutes) {
        const t0 = performance.now();
        while (done < minutes && performance.now() - t0 < 24) { const n = Math.min(60, minutes - done); sim.step(n); done += n; }
        if (show) setCatching({ done, total: minutes, minute: sim.s.minute });
        await new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
      }
      sim.intervene('sleep', { on: 0 });
      busyRef.current = false;
      setCatching(null);
      if (show) setDigest({ d: buildDigest(sim.s, start, awayMs), mode });
      autosave(sim);
      setTick((t) => t + 1);
    };
    boot();
    let last = performance.now(), acc = 0, raf = 0, lastSave = Date.now(), lastDay = -1;
    const loop = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000); last = t;
      const sim = simRef.current;
      if (sim && !busyRef.current) {
        acc += digestOpen.current ? 0 : dt * SPEEDS[speedRef.current];
        let n = Math.floor(acc); acc -= n;
        if (n > 600) { n = 600; acc = 0; }
        if (n > 0) sim.step(n);
        r.frame(sim, dt);
        const day = Math.floor(sim.s.minute / MIN_PER_DAY);
        if (day !== lastDay && Date.now() - lastSave > 20000) { lastDay = day; lastSave = Date.now(); autosave(sim); }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const onResize = () => r.resize(innerWidth, innerHeight);
    addEventListener('resize', onResize);
    const onHide = () => {
      const sim = simRef.current;
      if (!sim) return;
      if (document.visibilityState === 'hidden') {
        if (!hiddenRef.current) hiddenRef.current = { at: Date.now(), paused: speedRef.current === 0 };
        if (!busyRef.current) autosave(sim);
      } else if (hiddenRef.current) {
        const { at, paused } = hiddenRef.current;
        hiddenRef.current = null;
        catchUp(sim, Date.now() - at, paused);
      }
    };
    document.addEventListener('visibilitychange', onHide);
    const iv = setInterval(() => setTick((x) => x + 1), 300);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', onResize); clearInterval(iv); document.removeEventListener('visibilitychange', onHide); };
  }, [attach]);

  const autosave = (sim: Sim) => {
    const st = sim.snapshot();
    putWorld({ id: 'autosave', name: `${st.timelineName} · ${dateLabel(st.minute)}`, timeline: st.timelineName, minute: st.minute, pop: st.agents.filter((a) => a.alive).length, createdAt: Date.now(), kind: 'autosave', seed: st.seed, paused: speedRef.current === 0 }, st);
  };

  const setView = useCallback((v: View) => {
    setViewState(v);
    const r = rRef.current!;
    if (!v) { r.sel = { agent: -1, building: -1 }; r.follow = false; return; }
    if (v.type === 'agent') { r.sel = { agent: v.id, building: -1 }; }
    else if (v.type === 'building') { r.sel = { agent: -1, building: v.id }; r.follow = false; const b = simRef.current?.building(v.id); if (b) r.centerOnTile(b.x + b.w / 2, b.y + b.h / 2); }
    else { r.follow = false; const e = simRef.current?.s.events[v.id]; if (e && e.x >= 0) r.centerOnTile(e.x, e.y); }
  }, []);
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0; }, [view, tab]);
  useEffect(() => { const su = (window as unknown as Record<string, Record<string, unknown>>).__su; if (su) su.setView = setView; }, [setView, ready]);

  const focusAgent = useCallback((id: number, follow = true) => {
    const r = rRef.current!;
    setViewState({ type: 'agent', id });
    r.sel = { agent: id, building: -1 };
    r.follow = follow;
    const a = simRef.current?.agent(id);
    if (a) { const b = a.inside >= 0 ? simRef.current!.building(a.inside) : undefined; r.centerOnTile(b ? b.door.x : a.x, b ? b.door.y : a.y); }
  }, []);
  const focusTile = useCallback((x: number, y: number) => { const r = rRef.current!; r.follow = false; r.centerOnTile(x, y); }, []);

  // ---------- map input
  useEffect(() => {
    const c = canvasRef.current!;
    const pts = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
    let pinch = 0, painted = new Set<string>();
    const r = () => rRef.current!;
    const apply = (x: number, y: number, final: boolean) => {
      const sim = simRef.current; if (!sim) return;
      const t = toolRef.current;
      if (t.kind === 'paint') {
        const [tx, ty] = r().toTile(x, y);
        const k = `${tx},${ty}`;
        if (painted.has(k)) return; painted.add(k);
        const pp = powerPrice(sim, 'paint');
        if (pp.blocked) { toast(pp.blocked); return; }
        sim.intervene('paint', { tile: t.tile, x: tx, y: ty, r: t.r });
        return;
      }
      if (!final) return;
      const p = r().pick(sim, x, y);
      if (t.kind === 'inspect') {
        if (p.agent >= 0) { focusAgent(p.agent, false); return; }
        if (p.building >= 0) { setView({ type: 'building', id: p.building }); return; }
        setView(null);
        return;
      }
      if (t.kind === 'place') {
        const pp = powerPrice(sim, 'place_building');
        if (pp.blocked) { toast(pp.blocked); return; }
        const ev = sim.intervene('place_building', { kind: t.building, x: p.tile[0], y: p.tile[1] });
        toast(ev ? ev.text : 'There is no room to build there.');
        return;
      }
      if (t.kind === 'demolish') {
        if (p.building >= 0 && powerPrice(sim, 'demolish').blocked) { toast(powerPrice(sim, 'demolish').blocked); return; }
        if (p.building >= 0) { const b = sim.building(p.building)!; askRef.current(`Demolish ${b.name}?`, 'Demolish').then((ok) => { if (ok) { sim.intervene('demolish', { buildingId: b.id }); toast(`${b.name} is gone`); } }); }
        return;
      }
      if (t.kind === 'fire') {
        if (p.building >= 0) { const pp = powerPrice(sim, 'fire'); if (pp.blocked) { toast(pp.blocked); return; } if (sim.intervene('fire', { buildingId: p.building })) toast('Lightning strikes!'); setTool({ kind: 'inspect' }); }
        return;
      }
      if (t.kind === 'settle') {
        const pp = powerPrice(sim, 'found_settlement');
        if (pp.blocked) { toast(pp.blocked); return; }
        const ev = sim.intervene('found_settlement', { x: p.tile[0], y: p.tile[1], name: t.name });
        if (ev) { toast(ev.text); setTool({ kind: 'inspect' }); }
      }
    };
    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
      painted = new Set();
      if (pts.size === 1 && toolRef.current.kind === 'paint') apply(e.clientX, e.clientY, false);
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      const t = toolRef.current;
      if (!p) {
        // hover previews
        const sim = simRef.current; if (!sim) return;
        const [tx, ty] = r().toTile(e.clientX, e.clientY);
        if (t.kind === 'place') { const [w, h] = BUILDING_FOOTPRINT[t.building as keyof typeof BUILDING_FOOTPRINT]; r().ghost = { kind: t.building, x: tx, y: ty, w, h, ok: lotFree(sim.s.world, tx, ty, w, h, { allowPlaza: t.building === 'well' || t.building === 'market', margin: 0 }) }; }
        else r().ghost = null;
        r().brush = t.kind === 'paint' ? { x: tx, y: ty, r: t.r } : null;
        return;
      }
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) r().zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
        pinch = d;
        r().pan(dx / 2, dy / 2);
        return;
      }
      if (t.kind === 'paint') { apply(e.clientX, e.clientY, false); const [tx, ty] = r().toTile(e.clientX, e.clientY); r().brush = { x: tx, y: ty, r: t.r }; return; }
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 6) r().pan(dx, dy);
    };
    const up = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      if (!p) return;
      const tap = Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 8 && performance.now() - p.t < 400;
      if (tap && toolRef.current.kind !== 'paint') apply(e.clientX, e.clientY, true);
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); r().zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', wheel, { passive: false });
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === ' ') { e.preventDefault(); setSpeed(speedRef.current ? 0 : 2); }
      if (/^[1-5]$/.test(e.key)) setSpeed(Number(e.key));
      if (e.key === 'Escape') { setView(null); setTool({ kind: 'inspect' }); }
    };
    addEventListener('keydown', key);
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('wheel', wheel); removeEventListener('keydown', key); };
  }, [focusAgent, setView, toast]);

  useEffect(() => { if (rRef.current && tool.kind !== 'place') rRef.current.ghost = null; if (rRef.current && tool.kind !== 'paint') rRef.current.brush = null; }, [tool]);

  const sim = simRef.current;
  const ctx: AppCtx | null = useMemo(() => (sim && rRef.current ? { sim, renderer: rRef.current, tick, view, setView, tab, setTab, toast, replaceSim, tool, setTool, focusAgent, focusTile, ask } : null), [sim, tick, view, setView, tab, toast, replaceSim, tool, focusAgent, focusTile, ask]);
  const sheetOpen = !!(view || tab);
  const following = rRef.current?.follow && view?.type === 'agent' ? sim?.agent(view.id) : undefined;

  return (
    <div className="app">
      <Defs />
      <canvas ref={canvasRef} className="world" data-testid="world" />
      <div className="vignette" />
      {ctx && sim && (
        <Ctx.Provider value={ctx}>
          <div className="hud">
            <div className="hud-card almanac" data-testid="clock">
              <DayDial minute={sim.s.minute} season={seasonOf(sim.day)} />
              <div className="alm-text">
                <div className="alm-date">{dateLabel(sim.s.minute).split(', ')[0]}</div>
                <div className="alm-sub">{dateLabel(sim.s.minute).split(', ')[1]}, {clockLabel(sim.s.minute)}{sim.s.timelineName !== 'Prime' ? <span className="tl"> {sim.s.timelineName}</span> : null}</div>
              </div>
              <div className="alm-weather" title={sim.s.world.weather}><Icon name={WEATHER_GLYPH[sim.s.world.weather] ?? 'clear'} />{Math.round(sim.s.world.temperature)}°</div>
              {sim.s.spirit?.rules && <button className={'spirit-row' + (sim.s.spirit.prayers.length ? ' praying' : '')} data-testid="favor" onClick={() => { setViewState(null); setTab('influence'); }} aria-label="Your favor and open prayers">
                {sim.s.spirit.forgotten ? <span className="lost">Forgotten</span> : <><SpiralMeter value={sim.s.spirit.favor} cap={spiritStats(sim.s).cap} size={22} mini /><span className="fv">{Math.floor(sim.s.spirit.favor)}<small>/{spiritStats(sim.s).cap}</small></span><span className="pr"><Icon name="candle" />{sim.s.spirit.prayers.length ? `${sim.s.spirit.prayers.length} praying` : 'none praying'}</span></>}
              </button>}
            </div>
            <div className="hud-card speeds" role="group" aria-label="Simulation speed">
              {[0, 1, 2, 3, 4, 5].map((i) => <button key={i} data-testid={`speed-${i}`} className={(speed === i ? 'on' : '') + (i === 0 ? ' paused' : '')} onClick={() => setSpeed(i)} aria-label={i ? `Speed ${i}` : 'Pause'} aria-pressed={speed === i}>{i ? i : <Icon name="pause" />}</button>)}
            </div>
          </div>
          {following && <div className="follow-chip"><Icon name="eye" />Following {following.first} <button onClick={() => { rRef.current!.follow = false; setTick((t) => t + 1); }} aria-label="Stop following"><Icon name="close" /></button></div>}
          {tool.kind !== 'inspect' && <div className="tool-chip">{tool.kind === 'place' ? `Tap the map to raise a ${tool.building}` : tool.kind === 'paint' ? `Drag to paint ${tool.tile} · two fingers to pan` : tool.kind === 'demolish' ? 'Tap a building to demolish it' : tool.kind === 'fire' ? 'Tap a building to strike it' : `Tap open land to found ${tool.kind === 'settle' && tool.name ? tool.name : 'a hamlet'}`} <button onClick={() => setTool({ kind: 'inspect' })}>Done</button></div>}
          <div className="toasts">{toasts.map((t) => <button key={t.id} className={'toast' + (t.kind ? ' spirit' : '')} style={t.cat && !t.kind ? ({ '--cat': CAT_COLOR[t.cat] } as React.CSSProperties) : undefined} onClick={() => { if (t.kind === 'prayer') { setViewState(null); setTab('influence'); } else if (t.ev !== undefined) setView({ type: 'event', id: t.ev }); }}>
            {t.kind === 'prayer' ? <><Icon name="candle" /><span><b>{t.who}</b> prays: <q>{t.text}</q></span></> : t.kind === 'miracle' ? <><Icon name="spirit" /><span>{t.text}</span></> : <span>{t.text}</span>}
          </button>)}</div>
          <aside className={'sheet' + (sheetOpen ? ' open' : '') + (expanded ? ' expanded' : '')} data-testid="sheet">
            <div className="sheet-bar">
              <button className="grip" onClick={() => setExpanded(!expanded)} aria-label="Resize panel"><i /></button>
              {view && tab && <button className="back" onClick={() => setView(null)}><Icon name="back" />Back</button>}
              <button className="close" onClick={() => { setView(null); setTab(null); }} aria-label="Close"><Icon name="close" /></button>
            </div>
            <div className="sheet-body" ref={bodyRef}>
              {view?.type === 'agent' && <CharacterPanel key={'a' + view.id} id={view.id} />}
              {view?.type === 'building' && <BuildingPanel key={'b' + view.id} id={view.id} />}
              {view?.type === 'event' && <EventPanel key={'e' + view.id} id={view.id} />}
              {!view && tab === 'observe' && <PeopleTab />}
              {!view && tab === 'chronicle' && <ChronicleTab key={chron.key} initial={chron.history ? 'history' : 'news'} />}
              {!view && tab === 'village' && <VillageTab />}
              {!view && tab === 'build' && <BuildTab />}
              {!view && tab === 'influence' && <SpiritTab />}
              {!view && tab === 'lab' && <LabTab />}
            </div>
          </aside>
          <nav className="dock" aria-label="Main">
            {TABS.map((t) => <button key={t.key} data-testid={`tab-${t.key}`} className={tab === t.key && !view ? 'on' : ''} onClick={() => { setViewState(null); if (rRef.current) { rRef.current.sel = { agent: -1, building: -1 }; rRef.current.follow = false; } setTab(tab === t.key && !view ? null : t.key); if (t.key !== 'build' && t.key !== 'influence') setTool({ kind: 'inspect' }); }}><span className="ic"><Icon name={t.icon} /></span><span className="lb">{t.label}</span>{t.key === 'influence' && sim.s.spirit?.rules && sim.s.spirit.prayers.length > 0 && <i className="badge" data-testid="prayer-badge">{sim.s.spirit.prayers.length}</i>}</button>)}
          </nav>
          {dialog && (
            <div className="welcome" role="dialog" aria-modal="true">
              <div className="card dialog">
                <p>{dialog.text}</p>
                <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                  <button className="btn" onClick={() => { dialog.resolve(false); setDialog(null); }}>Cancel</button>
                  <button className="btn primary" onClick={() => { dialog.resolve(true); setDialog(null); }}>{dialog.ok}</button>
                </div>
              </div>
            </div>
          )}
          {digest && <AwayDigest d={digest.d} mode={digest.mode} onClose={() => setDigest(null)} onChronicle={(history) => { setChron((c) => ({ key: c.key + 1, history })); setViewState(null); setTab('chronicle'); }} />}
          {sim.s.spirit?.forgotten && sim.s.spirit.rules && !forgotSeen && !digest && !catching && (
            <div className="welcome away" role="dialog" aria-modal="true" data-testid="forgotten">
              <div className="card away-card">
                <svg className="sigil faded" viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="48" fill="url(#stone)" opacity="0.55" /><path d={TITLE_SPIRAL} fill="none" stroke="rgba(12,10,6,0.45)" strokeWidth="5.5" strokeLinecap="round" /></svg>
                <div className="kicker">The end of a legend</div>
                <h1>{sim.s.village.name} has forgotten you</h1>
                <p>Nobody believes any more. Without faith, your power has faded: {sim.s.spirit.answered} {sim.s.spirit.answered === 1 ? 'prayer' : 'prayers'} answered, {sim.s.spirit.unanswered} left unheard.</p>
                <p>The village lives on without its spirit. You can keep watching with every power free to use, or begin again in a new valley.</p>
                <div className="row-actions away-actions">
                  <button className="btn" onClick={() => { const s2 = createWesthaven(Math.floor(Math.random() * 99999)); replaceSim(s2); setForgotSeen(false); }}>Begin again</button>
                  <button className="btn primary" onClick={() => { sim.intervene('rules', { on: 0 }); setForgotSeen(true); }}>Keep watching (free play)</button>
                </div>
              </div>
            </div>
          )}
          {welcome && !digest && !catching && (
            <div className="welcome" data-testid="welcome">
              <div className="card title-page">
                <svg className="sigil" viewBox="0 0 100 100" aria-hidden>
                  <circle cx="50" cy="50" r="48" fill="url(#stone)" stroke="rgba(30,24,15,0.6)" strokeWidth="1.2" />
                  <circle cx="50" cy="50" r="42" fill="url(#halo)" opacity="0.5" />
                  <path d={TITLE_SPIRAL} fill="none" stroke="rgba(12,10,6,0.45)" strokeWidth="5.5" strokeLinecap="round" />
                  <path className="lit" d={TITLE_SPIRAL} fill="none" stroke="url(#gild)" strokeWidth="4.4" strokeLinecap="round" pathLength={100} />
                </svg>
                <div className="kicker">You are the spirit of the valley</div>
                <h1>{sim.s.village.name}</h1>
                <p className="lede">{sim.living().length} souls by the river. They work, trade, gossip, court, quarrel and vote, whether or not you watch. A few believe in you.</p>
                <svg className="ornament" viewBox="0 0 140 12" aria-hidden><path d="M0 6h56M84 6h56" stroke="currentColor" strokeWidth="1" /><path d="M70 1l5 5-5 5-5-5z" fill="none" stroke="currentColor" /><circle cx="60" cy="6" r="1.4" fill="currentColor" /><circle cx="80" cy="6" r="1.4" fill="currentColor" /></svg>
                <dl>
                  <dt><Icon name="candle" /></dt><dd><b>When they're in trouble, they pray.</b> Grant a prayer and something truly happens; it costs favor, and helping one villager can cost another.</dd>
                  <dt><Icon name="chronicle" /></dt><dd><b>Miracles become rumours.</b> Everyone who hears of one believes a little more, and their faith gives you more favor.</dd>
                  <dt><Icon name="spirit" /></dt><dd><b>Let prayers pass and faith fades.</b> If no one believes, you are forgotten.</dd>
                </dl>
                <button className="btn primary wide" data-testid="enter" onClick={() => { setWelcome(false); safeLS.set('su-welcomed', '1'); }}>Watch over {sim.s.village.name}</button>
              </div>
            </div>
          )}
        </Ctx.Provider>
      )}
      {catching && <CatchUpCard name={simRef.current?.s.village.name ?? 'Westhaven'} {...catching} />}
      {!ready && <div className="loading">Growing a world…</div>}
    </div>
  );
}
