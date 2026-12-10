import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createWesthaven } from '../sim/genesis';
import { Sim } from '../sim/sim';
import type { SimEvent } from '../sim/types';
import { Renderer } from '../render/renderer';
import { BUILDING_FOOTPRINT, clockLabel, dateLabel, seasonOf, MIN_PER_DAY } from '../sim/constants';
import { lotFree } from '../sim/placement';
import { getSave, putWorld } from '../store/db';
import { awayGameMinutes, awayMode, awayStart, buildDigest, MIN_DIGEST_MINUTES, type AwayMode, type Digest } from '../sim/digest';
import { Ctx, safeLS, type AppCtx, type Tab, type Tool, type View, WEATHER_ICON, SEASON_ICON } from './common';
import { AwayDigest, CatchUpCard } from './away';
import { CharacterPanel, BuildingPanel, EventPanel } from './panels';
import { PeopleTab, ChronicleTab, VillageTab, BuildTab, InfluenceTab, LabTab } from './tabs';

const SPEEDS = [0, 2, 6, 20, 60, 240];
const SPEED_LABEL = ['❚❚', '1×', '2×', '3×', '4×', '5×'];
const TABS: { key: Tab; icon: string; label: string }[] = [
  { key: 'observe', icon: '👥', label: 'People' },
  { key: 'chronicle', icon: '📜', label: 'Chronicle' },
  { key: 'village', icon: '📊', label: 'Village' },
  { key: 'build', icon: '🔨', label: 'Build' },
  { key: 'influence', icon: '✨', label: 'Influence' },
  { key: 'lab', icon: '🧪', label: 'Lab' },
];

const params = new URLSearchParams(location.search);

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<Sim | null>(null);
  const rRef = useRef<Renderer | null>(null);
  const speedRef = useRef(Number(params.get('speed') ?? 2));
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);
  const [speed, setSpeedState] = useState(speedRef.current);
  const [tab, setTab] = useState<Tab | null>(null);
  const [view, setViewState] = useState<View>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string; ev?: number }[]>([]);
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
  const toast = useCallback((text: string, ev?: number) => {
    const id = toastId.current++;
    setToasts((t) => [...t.slice(-2), { id, text, ev }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  const attach = useCallback((sim: Sim) => {
    sim.listeners.add((e: SimEvent) => { if (!busyRef.current && e.importance >= 3 && e.cat !== 'history') toast(e.text, e.id); });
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
      if (params.get('away')) { awayMs = Number(params.get('away')) * 60_000; paused = false; }
      if (awayMs > 0) await catchUp(sim, awayMs, paused);
    };
    /** Live through the time the player was away, in slices so the progress card stays responsive. */
    const catchUp = async (sim: Sim, awayMs: number, paused: boolean) => {
      const mode = awayMode(safeLS.get('su-away'));
      const minutes = awayGameMinutes(awayMs, mode, paused);
      if (minutes <= 0 || busyRef.current) return;
      busyRef.current = true;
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
        const ev = sim.intervene('place_building', { kind: t.building, x: p.tile[0], y: p.tile[1] });
        toast(ev ? ev.text : 'There is no room to build there.');
        return;
      }
      if (t.kind === 'demolish') {
        if (p.building >= 0) { const b = sim.building(p.building)!; askRef.current(`Demolish ${b.name}?`, 'Demolish').then((ok) => { if (ok) { sim.intervene('demolish', { buildingId: b.id }); toast(`${b.name} is gone`); } }); }
        return;
      }
      if (t.kind === 'fire') {
        if (p.building >= 0) { sim.intervene('fire', { buildingId: p.building }); toast('Lightning strikes!'); setTool({ kind: 'inspect' }); }
        return;
      }
      if (t.kind === 'settle') {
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
      <canvas ref={canvasRef} className="world" data-testid="world" />
      <div className="vignette" />
      {ctx && sim && (
        <Ctx.Provider value={ctx}>
          <div className="hud">
            <div className="hud-card date" data-testid="clock">
              <div className="place">{SEASON_ICON[seasonOf(sim.day)]} <span className="vname">{sim.s.village.name}</span> <span className="clock">{clockLabel(sim.s.minute)}</span>{sim.s.timelineName !== 'Prime' ? <span className="timeline"> · {sim.s.timelineName}</span> : null}</div>
              <div className="when"><b>{dateLabel(sim.s.minute)}</b> <span title={sim.s.world.weather}>{WEATHER_ICON[sim.s.world.weather]} {Math.round(sim.s.world.temperature)}°</span></div>
            </div>
            <div className="hud-card speeds" role="group" aria-label="Simulation speed">
              {SPEED_LABEL.map((l, i) => <button key={i} data-testid={`speed-${i}`} className={speed === i ? 'on' : ''} onClick={() => setSpeed(i)} aria-label={i ? `Speed ${i}` : 'Pause'}>{l}</button>)}
            </div>
          </div>
          {following && <div className="follow-chip">👁 Following {following.first} <button onClick={() => { rRef.current!.follow = false; setTick((t) => t + 1); }}>✕</button></div>}
          {tool.kind !== 'inspect' && <div className="tool-chip">{tool.kind === 'place' ? `Tap the map to raise a ${tool.building}` : tool.kind === 'paint' ? `Drag to paint ${tool.tile} · two fingers to pan` : tool.kind === 'demolish' ? 'Tap a building to demolish it' : tool.kind === 'fire' ? 'Tap a building to strike it' : `Tap open land to found ${tool.kind === 'settle' && tool.name ? tool.name : 'a hamlet'}`} <button onClick={() => setTool({ kind: 'inspect' })}>Done</button></div>}
          <div className="toasts">{toasts.map((t) => <button key={t.id} className="toast" onClick={() => t.ev !== undefined && setView({ type: 'event', id: t.ev })}>{t.text}</button>)}</div>
          <aside className={'sheet' + (sheetOpen ? ' open' : '') + (expanded ? ' expanded' : '')} data-testid="sheet">
            <div className="sheet-bar">
              <button className="grip" onClick={() => setExpanded(!expanded)} aria-label="Resize panel"><i /></button>
              {view && tab && <button className="back" onClick={() => setView(null)}>‹ Back</button>}
              <button className="close" onClick={() => { setView(null); setTab(null); }} aria-label="Close">✕</button>
            </div>
            <div className="sheet-body">
              {view?.type === 'agent' && <CharacterPanel key={'a' + view.id} id={view.id} />}
              {view?.type === 'building' && <BuildingPanel key={'b' + view.id} id={view.id} />}
              {view?.type === 'event' && <EventPanel key={'e' + view.id} id={view.id} />}
              {!view && tab === 'observe' && <PeopleTab />}
              {!view && tab === 'chronicle' && <ChronicleTab key={chron.key} initial={chron.history ? 'history' : 'news'} />}
              {!view && tab === 'village' && <VillageTab />}
              {!view && tab === 'build' && <BuildTab />}
              {!view && tab === 'influence' && <InfluenceTab />}
              {!view && tab === 'lab' && <LabTab />}
            </div>
          </aside>
          <nav className="dock" aria-label="Main">
            {TABS.map((t) => <button key={t.key} data-testid={`tab-${t.key}`} className={tab === t.key && !view ? 'on' : ''} onClick={() => { setViewState(null); if (rRef.current) { rRef.current.sel = { agent: -1, building: -1 }; rRef.current.follow = false; } setTab(tab === t.key && !view ? null : t.key); if (t.key !== 'build' && t.key !== 'influence') setTool({ kind: 'inspect' }); }}><span className="ic">{t.icon}</span><span className="lb">{t.label}</span></button>)}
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
          {welcome && !digest && !catching && (
            <div className="welcome" data-testid="welcome">
              <div className="card">
                <div className="kicker">Sandbox Universe</div>
                <h1>Welcome to Westhaven</h1>
                <p>{sim.living().length} villagers live here, each with their own family, trade, temperament, memories and dreams. They work, trade, gossip, fall in love, quarrel, build and vote — whether or not you are watching.</p>
                <ul>
                  <li><b>Tap anyone</b> to follow them and read their mind.</li>
                  <li><b>📜 Chronicle</b> reports what really happened. Rumours don't always agree.</li>
                  <li><b>🔨 Build</b> and <b>✨ Influence</b> let you meddle. <b>🧪 Lab</b> lets you test what-ifs.</li>
                </ul>
                <button className="btn primary wide" data-testid="enter" onClick={() => { setWelcome(false); safeLS.set('su-welcomed', '1'); }}>Enter Westhaven</button>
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
