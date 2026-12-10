// The world view. Reads simulation state, never writes it. Visual time is independent of simulation time.
import type { Sim } from '../sim/sim';
import type { Agent, Building } from '../sim/types';
import { BUSINESS_DEFS, hourOf, seasonOf, ageOf, MIN_PER_DAY } from '../sim/constants';
import { hash01 } from '../sim/rng';
import { TW, TH, isoX, isoY, unIso, rgb, mix, hex, shade, SLAB, SLAB_TOP, WATER, type RGB } from './palette';
import { TerrainCache } from './terrain';
import { renderBuilding, buildingKey, renderTree, drawBuildingShadow, type BuildingArt, type TreeArt } from './sprites';
import { drawPersonFast, beginPeopleFrame, type Pose } from './people';

interface Disp { x: number; y: number; phase: number; moving: boolean }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; kind: 'smoke' | 'dark' | 'spark' | 'flame' | 'leaf' | 'fly' | 'petal'; c?: string }

export interface Selection { agent: number; building: number }

export class Renderer {
  ctx: CanvasRenderingContext2D;
  dpr = 1;
  vw = 0; vh = 0;
  cam = { x: 0, y: 0, zoom: 1.4 };
  camTarget: { x: number; y: number } | null = null;
  terrain: TerrainCache;
  bcache = new Map<number, BuildingArt>();
  tcache = new Map<string, TreeArt>();
  disp = new Map<number, Disp>();
  particles: Particle[] = [];
  sel: Selection = { agent: -1, building: -1 };
  follow = false;
  t = 0;
  millAngle = 0;
  flash = 0;
  rain: { x: number; y: number; s: number }[] = [];
  lamps: [number, number][] = [];
  lampRev = -1;
  hoverTile: [number, number] | null = null;
  ghost: { kind: string; x: number; y: number; w: number; h: number; ok: boolean } | null = null;
  brush: { x: number; y: number; r: number } | null = null;
  quality: 'high' | 'low' = 'high';
  lastFps = 60;
  prof: Record<string, number> | null = null;
  private skyKey = '';
  off = new Set<string>((typeof location !== 'undefined' ? new URLSearchParams(location.search).get('off') ?? '' : '').split(','));
  private mark(name: string, t0: number) { if (this.prof) this.prof[name] = (this.prof[name] ?? 0) * 0.9 + (performance.now() - t0) * 0.1; return performance.now(); }

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: true })!;
    this.terrain = new TerrainCache(1.25);
    for (let i = 0; i < 220; i++) this.rain.push({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 0.8 });
  }

  resize(w: number, h: number) {
    this.maxDpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 2 : 1.75);
    this.dpr = this.maxDpr;
    this.vw = w; this.vh = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
  }

  centerOnTile(x: number, y: number, smooth = true) {
    const t = { x: isoX(x, y), y: isoY(x, y) - 10 };
    if (smooth) this.camTarget = t; else { this.cam.x = t.x; this.cam.y = t.y; }
  }

  toWorld(px: number, py: number): [number, number] {
    return [(px - this.vw / 2) / this.cam.zoom + this.cam.x, (py - this.vh / 2) / this.cam.zoom + this.cam.y];
  }
  toTile(px: number, py: number): [number, number] {
    const [wx, wy] = this.toWorld(px, py);
    const [tx, ty] = unIso(wx, wy);
    return [Math.round(tx), Math.round(ty)];
  }
  toScreen(tx: number, ty: number, z = 0): [number, number] {
    return [(isoX(tx, ty) - this.cam.x) * this.cam.zoom + this.vw / 2, (isoY(tx, ty) - z - this.cam.y) * this.cam.zoom + this.vh / 2];
  }

  pan(dx: number, dy: number) { this.cam.x -= dx / this.cam.zoom; this.cam.y -= dy / this.cam.zoom; this.camTarget = null; this.follow = false; }
  zoomAt(px: number, py: number, factor: number) {
    const [wx, wy] = this.toWorld(px, py);
    this.cam.zoom = Math.max(0.45, Math.min(2.6, this.cam.zoom * factor));
    const [nx, ny] = this.toWorld(px, py);
    this.cam.x += wx - nx; this.cam.y += wy - ny;
  }

  /** Find what's under a screen point. */
  pick(sim: Sim, px: number, py: number): { agent: number; building: number; tile: [number, number] } {
    const [wx, wy] = this.toWorld(px, py);
    let best = -1, bd = 14 / Math.min(1.4, this.cam.zoom) + 6, bdepth = -Infinity;
    for (const a of sim.s.agents) {
      if (!a.alive || a.inside >= 0) continue;
      const d = this.disp.get(a.id);
      if (!d) continue;
      const ax = isoX(d.x, d.y), ay = isoY(d.x, d.y) - 11;
      const dist = Math.hypot(ax - wx, ay - wy);
      if (dist < bd || (dist < bd + 2 && d.x + d.y > bdepth)) { bd = dist; best = a.id; bdepth = d.x + d.y; }
    }
    const tile = this.toTile(px, py);
    let building = -1;
    const w = sim.s.world;
    for (let k = 0; k <= 5 && building < 0; k++) {
      const [tx, ty] = unIso(wx, wy + k * 11);
      const ix = Math.round(tx), iy = Math.round(ty);
      if (ix < 0 || iy < 0 || ix >= w.w || iy >= w.h) continue;
      const bid = w.tiles[iy * w.w + ix].b;
      if (bid >= 0) {
        const b = sim.building(bid);
        const hgt = b ? (b.kind === 'mill' ? 120 : b.kind === 'hall' ? 100 : b.style.floors === 2 ? 75 : 55) : 40;
        if (k * 11 <= hgt) building = bid;
      }
    }
    return { agent: best, building, tile };
  }

  // ------------------------------------------------------------------ frame

  private maxDpr = 2;
  private adaptT = 0;
  /** Lower the render resolution when frames are slow; raise it again when there is headroom. */
  private adapt(dt: number) {
    this.adaptT += dt;
    if (this.adaptT < 2) return;
    this.adaptT = 0;
    if (this.lastFps < 26 && this.dpr > 1.01) { this.dpr = Math.max(1, this.dpr - 0.25); this.applyDpr(); }
    else if (this.lastFps > 56 && this.dpr < this.maxDpr - 0.01) { this.dpr = Math.min(this.maxDpr, this.dpr + 0.25); this.applyDpr(); }
  }
  private applyDpr() {
    this.canvas.width = Math.round(this.vw * this.dpr);
    this.canvas.height = Math.round(this.vh * this.dpr);
  }

  frame(sim: Sim, dtReal: number) {
    this.t += dtReal;
    this.lastFps = this.lastFps * 0.95 + (1 / Math.max(dtReal, 1e-3)) * 0.05;
    this.adapt(dtReal);
    const s = sim.s;
    const ctx = this.ctx;
    const day = Math.floor(s.minute / MIN_PER_DAY);
    const season = seasonOf(day);
    const hour = hourOf(s.minute);
    const w = s.world;
    const ice = season === 3 && w.temperature < -3;
    this.terrain.update(w, season, ice);
    if (this.lampRev !== w.rev) this.computeLamps(sim);

    // camera easing / follow
    if (this.follow && this.sel.agent >= 0) {
      const d = this.disp.get(this.sel.agent);
      const a = sim.agent(this.sel.agent);
      if (d && a) {
        const b = a.inside >= 0 ? sim.building(a.inside) : undefined;
        const fx = b ? b.door.x : d.x, fy = b ? b.door.y : d.y;
        this.camTarget = { x: isoX(fx, fy), y: isoY(fx, fy) - 14 };
      }
    }
    if (this.camTarget) {
      const k = Math.min(1, dtReal * 4);
      this.cam.x += (this.camTarget.x - this.cam.x) * k; this.cam.y += (this.camTarget.y - this.cam.y) * k;
      if (!this.follow && Math.hypot(this.camTarget.x - this.cam.x, this.camTarget.y - this.cam.y) < 0.5) this.camTarget = null;
    }
    // keep the camera over the map
    const minX = isoX(0, w.h), maxX = isoX(w.w, 0), maxY = isoY(w.w, w.h);
    this.cam.x = Math.max(minX, Math.min(maxX, this.cam.x));
    this.cam.y = Math.max(-60, Math.min(maxY, this.cam.y));

    const light = this.lightAt(hour, w.weather);
    let T = performance.now();
    // sky: painted by CSS behind a transparent canvas (no per-frame fill cost)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const skyKey = `${rgb(light.skyTop)}|${rgb(light.skyBottom)}`;
    if (skyKey !== this.skyKey) { this.skyKey = skyKey; this.canvas.style.background = `linear-gradient(${rgb(light.skyTop)}, ${rgb(light.skyBottom)})`; }

    const z = this.cam.zoom * this.dpr;
    ctx.setTransform(z, 0, 0, z, (-this.cam.x * this.cam.zoom + this.vw / 2) * this.dpr, (-this.cam.y * this.cam.zoom + this.vh / 2) * this.dpr);
    const view = { x0: this.cam.x - this.vw / 2 / this.cam.zoom - 80, x1: this.cam.x + this.vw / 2 / this.cam.zoom + 80, y0: this.cam.y - this.vh / 2 / this.cam.zoom - 120, y1: this.cam.y + this.vh / 2 / this.cam.zoom + 140 };

    T = this.mark('clear', T);
    if (!this.off.has('slab')) this.drawSlab(sim);
    T = this.mark('slab', T);
    if (!this.off.has('terrain')) this.terrain.draw(ctx, view, this.cam.zoom);
    T = this.mark('terrain', T);
    if (!this.off.has('water')) this.drawWaterShimmer(sim, view, season, ice);
    T = this.mark('water', T);
    if (!this.off.has('clouds')) this.drawCloudShadows(sim, view);
    T = this.mark('clouds', T);
    if (this.brush) this.drawBrush();
    // ground shadows: one layer beneath every object, so nothing is shadowed from above
    const sunUp = 1 - light.dark / 0.68;
    const overcast = w.weather === 'rain' || w.weather === 'storm' || w.weather === 'fog' ? 0.3 : w.weather === 'cloudy' || w.weather === 'snow' ? 0.6 : 1;
    const shadowA = Math.max(0, sunUp) * overcast * 0.3;
    const sunLen = 0.85 + Math.min(1.1, Math.abs(hour - 12.5) / 5.5);
    if (shadowA > 0.01 && !this.off.has('shadows')) {
      for (const b of s.buildings) {
        if (b.removed) continue;
        const cx = isoX(b.x + b.w / 2, b.y + b.h / 2), cy = isoY(b.x + b.w / 2, b.y + b.h / 2);
        if (cx < view.x0 - 200 || cx > view.x1 + 200 || cy < view.y0 - 100 || cy > view.y1 + 200) continue;
        drawBuildingShadow(ctx, b, sunLen, shadowA);
      }
    }
    T = this.mark('shadows', T);

    // ---- depth-sorted objects
    type D = { k: number; f: () => void };
    const list: D[] = [];
    const tx0 = unIso(view.x0, view.y0), tx1 = unIso(view.x1, view.y1), tx2 = unIso(view.x0, view.y1), tx3 = unIso(view.x1, view.y0);
    const minTX = Math.max(0, Math.floor(Math.min(tx0[0], tx2[0])) - 1), maxTX = Math.min(w.w - 1, Math.ceil(Math.max(tx1[0], tx3[0])) + 1);
    const minTY = Math.max(0, Math.floor(Math.min(tx0[1], tx3[1])) - 1), maxTY = Math.min(w.h - 1, Math.ceil(Math.max(tx1[1], tx2[1])) + 2);
    const sway = 0.018 + w.wind * 0.035;
    const treeShadows: [number, number, number][] = [];
    for (let y = minTY; y <= maxTY; y++) for (let x = minTX; x <= maxTX; x++) {
      const t = w.tiles[y * w.w + x];
      if (!t.tree || t.b >= 0) continue;
      const sx = isoX(x, y), sy = isoY(x, y);
      if (sx < view.x0 || sx > view.x1 || sy < view.y0 || sy > view.y1) continue;
      const variant = Math.floor(hash01(x, y, 5) * 3);
      const size = 0.45 + 0.55 * Math.min(1, t.res / 60) * (0.85 + hash01(x, y, 8) * 0.3);
      const sizeB = Math.round(size * 4) / 4;
      const key = `${t.tree}|${season}|${variant}|${sizeB}`;
      let art = this.tcache.get(key);
      if (!art) { art = renderTree(t.tree, season, variant, sizeB, 1.5); this.tcache.set(key, art); }
      const jx = (hash01(x, y, 2) - 0.5) * 14, jy = (hash01(x, y, 3) - 0.5) * 6;
      const phase = hash01(x, y, 4) * 6.28;
      const a = art;
      void phase;
      if (this.cam.zoom < 0.7) { list.push({ k: x + y + 0.2, f: () => ctx.drawImage(a.canvas as CanvasImageSource, sx + jx - a.ax, sy + jy - a.ay, a.w, a.h) }); continue; }
      treeShadows.push([sx + jx - 8 * sizeB * sunLen, sy + jy + 4 * sizeB * sunLen, sizeB]);
      list.push({ k: x + y + 0.2, f: () => {
        ctx.save(); ctx.translate(sx + jx, sy + jy); ctx.rotate(Math.sin(this.t * 1.4 + phase) * sway * (season === 3 ? 0.4 : 1));
        ctx.drawImage(a.canvas as CanvasImageSource, -a.ax, -a.ay, a.w, a.h);
        ctx.restore();
      } });
    }
    const lit = this.litBuildings(sim, hour);
    for (const b of s.buildings) {
      if (b.removed) continue;
      const cx = isoX(b.x + b.w / 2, b.y + b.h / 2), cy = isoY(b.x + b.w / 2, b.y + b.h / 2);
      if (cx < view.x0 - 120 || cx > view.x1 + 120 || cy < view.y0 - 60 || cy > view.y1 + 200) continue;
      const key = buildingKey(b, season);
      let art = this.bcache.get(b.id);
      if (!art || art.key !== key) { art = renderBuilding(b, season, this.quality === 'high' ? 1.6 : 1.1); this.bcache.set(b.id, art); }
      const a = art;
      list.push({ k: b.x + b.w - 1 + b.y + b.h - 1 + 0.4, f: () => {
        ctx.drawImage(a.canvas as CanvasImageSource, a.ox, a.oy, a.w, a.h);
        if (b.kind === 'mill' && a.hub && b.built) this.drawSails(a.hub, w.wind);
        if (b.kind === 'dock') this.drawBoat(b);
        if (this.sel.building === b.id) this.outline(b);
        this.emitBuilding(sim, b, a, hour, lit.has(b.id));
      } });
    }
    for (const [lx, ly] of this.lamps) {
      const sx = isoX(lx, ly), sy = isoY(lx, ly);
      if (sx < view.x0 || sx > view.x1 || sy < view.y0 || sy > view.y1) continue;
      list.push({ k: lx + ly + 0.3, f: () => this.drawLamp(sx, sy, light.dark) });
    }
    const minuteNow = s.minute;
    beginPeopleFrame();
    for (const a of s.agents) {
      if (!a.alive) { this.disp.delete(a.id); continue; }
      let d = this.disp.get(a.id);
      if (!d) { d = { x: a.x, y: a.y, phase: 0, moving: false }; this.disp.set(a.id, d); }
      const dx = a.x - d.x, dy = a.y - d.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) { d.x = a.x; d.y = a.y; }
      else { const k = Math.min(1, dtReal * 9); d.x += dx * k; d.y += dy * k; d.phase += dist * 9 * k + (dist > 0.01 ? dtReal * 4 : 0); }
      d.moving = !!a.action && !a.action.arrived && a.path.length > 0;
      if (a.inside >= 0) continue;
      const sx = isoX(d.x, d.y), sy = isoY(d.x, d.y);
      if (sx < view.x0 || sx > view.x1 || sy < view.y0 || sy > view.y1) continue;
      const age = ageOf(a.birthDay, day);
      const pose = this.poseOf(sim, a, d);
      const dd = d;
      list.push({ k: d.x + d.y + 0.25, f: () => {
        let facing = a.facing;
        if (pose === 'talk' && a.talkingTo >= 0) { const o = this.disp.get(a.talkingTo); if (o) facing = Math.abs(o.x - dd.x) >= Math.abs(o.y - dd.y) ? (o.x > dd.x ? 0 : 2) : (o.y > dd.y ? 1 : 3); }
        if (pose === 'fish') facing = 0;
        drawPersonFast(ctx, a, sx, sy, age, pose, dd.phase, facing, this.t, this.sel.agent === a.id, this.cam.zoom * this.dpr);
      } });
    }
    if (treeShadows.length) {
      ctx.fillStyle = `rgba(25,40,18,${(0.18 + shadowA * 0.6).toFixed(3)})`;
      ctx.beginPath();
      for (const [tx, ty, sz] of treeShadows) { ctx.moveTo(tx + 16 * sz, ty); ctx.ellipse(tx, ty, 16 * sz, 6.5 * sz, -0.18, 0, Math.PI * 2); }
      ctx.fill();
    }
    T = this.mark('collect', T);
    list.sort((p, q) => p.k - q.k);
    if (!this.off.has('objects')) for (const d of list) d.f();
    T = this.mark('objects', T);
    if (this.ghost) this.drawGhost();

    this.updateParticles(sim, dtReal, season, hour, view);
    this.drawParticles(false);
    T = this.mark('particles', T);

    // ---- lighting
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (light.dark > 0.01 || light.tint[3] > 0) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = rgb(light.mul);
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      if (light.tint[3] > 0) { ctx.fillStyle = `rgba(${light.tint[0]},${light.tint[1]},${light.tint[2]},${light.tint[3]})`; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
    }
    ctx.setTransform(z, 0, 0, z, (-this.cam.x * this.cam.zoom + this.vw / 2) * this.dpr, (-this.cam.y * this.cam.zoom + this.vh / 2) * this.dpr);
    T = this.mark('light', T);
    if (light.dark > 0.05) this.drawGlows(sim, lit, light.dark, view);
    this.drawParticles(true);
    T = this.mark('glows', T);
    if (!this.off.has('weather')) this.drawWeather(sim, dtReal, season);
    T = this.mark('weather', T);
    this.drawBeams();
    this.drawBubbles(sim, minuteNow);
    this.mark('bubbles', T);
  }

  // ------------------------------------------------------------------ pieces

  private lightAt(hour: number, weather: string) {
    // darkness 0 (noon) .. 0.68 (deep night)
    let dark = 0;
    let tint: [number, number, number, number] = [0, 0, 0, 0];
    if (hour < 4.5 || hour >= 21.5) dark = 0.68;
    else if (hour < 7) { const k = (hour - 4.5) / 2.5; dark = 0.68 * (1 - k); tint = [255, 170, 150, 0.12 * Math.sin(k * Math.PI)]; }
    else if (hour >= 17.5) { const k = (hour - 17.5) / 4; dark = 0.68 * k; tint = [255, 140, 60, 0.16 * Math.sin(Math.min(1, k * 1.4) * Math.PI)]; }
    if (weather === 'rain' || weather === 'storm') dark = Math.min(0.75, dark + (weather === 'storm' ? 0.22 : 0.12));
    if (weather === 'cloudy' || weather === 'fog') dark = Math.min(0.75, dark + 0.05);
    const night: RGB = [62, 78, 140];
    const mul = mix([255, 255, 255], night, dark / 0.68);
    const dayTop: RGB = weather === 'rain' || weather === 'storm' ? hex('#aab6b8') : hex('#dce8e2');
    const dayBot: RGB = weather === 'rain' || weather === 'storm' ? hex('#7f8e90') : hex('#b5ccc7');
    const skyTop = mix(dayTop, hex('#121a2b'), dark / 0.68);
    const skyBottom = mix(dayBot, hex('#1c2639'), dark / 0.68);
    return { dark, mul, tint, skyTop, skyBottom };
  }

  private computeLamps(sim: Sim) {
    const w = sim.s.world;
    this.lampRev = w.rev;
    this.lamps = [];
    const well = sim.s.buildings.find((b) => b.kind === 'well');
    if (!well) return;
    for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
      const t = w.tiles[y * w.w + x];
      if (t.b >= 0 || t.tree || (t.t !== 'grass' && t.t !== 'meadow')) continue;
      if (Math.hypot(x - well.x, y - well.y) > 11) continue;
      let road: [number, number] | null = null;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const n = w.tiles[(y + dy) * w.w + x + dx]; if (n && (n.t === 'road' || n.t === 'plaza')) road = [dx, dy]; }
      // post sits at the tile's edge beside the road, not in the middle where villagers stand
      if (road && hash01(x, y, 21) < 0.22) this.lamps.push([x + road[0] * 0.42 + (road[1] ? 0.3 : 0), y + road[1] * 0.42 + (road[0] ? 0.3 : 0)]);
    }
  }

  private drawSlab(sim: Sim) {
    const ctx = this.ctx;
    const w = sim.s.world;
    const D = 56;
    // left-front face (along y = h-0.5)
    for (let x = 0; x < w.w; x++) {
      const t = w.tiles[(w.h - 1) * w.w + x];
      const a = [isoX(x - 0.5, w.h - 0.5), isoY(x - 0.5, w.h - 0.5)], b = [isoX(x + 0.5, w.h - 0.5), isoY(x + 0.5, w.h - 0.5)];
      this.slabSeg(a, b, D, t.t === 'water' || t.t === 'deep', 0.82, x);
    }
    for (let y = 0; y < w.h; y++) {
      const t = w.tiles[y * w.w + w.w - 1];
      const a = [isoX(w.w - 0.5, y - 0.5), isoY(w.w - 0.5, y - 0.5)], b = [isoX(w.w - 0.5, y + 0.5), isoY(w.w - 0.5, y + 0.5)];
      this.slabSeg(a, b, D, t.t === 'water' || t.t === 'deep', 1, y + 100);
    }
  }

  private slabSeg(a: number[], b: number[], D: number, water: boolean, k: number, seed: number) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, a[1], 0, a[1] + D);
    if (water) { g.addColorStop(0, rgb(shade(WATER, 0.9 * k))); g.addColorStop(0.35, rgb(shade(hex('#2f5d78'), k))); g.addColorStop(0.36, rgb(shade(SLAB_TOP, k))); }
    else { g.addColorStop(0, rgb(shade(hex('#6f8f48'), k))); g.addColorStop(0.08, rgb(shade(SLAB_TOP, k))); }
    g.addColorStop(1, rgb(shade(SLAB, k * 0.8)));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(b[0], b[1] + D); ctx.lineTo(a[0], a[1] + D); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(40,25,15,${0.18})`; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const off = D * (0.3 + i * 0.17) + (hash01(seed, i) - 0.5) * 4;
      ctx.beginPath(); ctx.moveTo(a[0], a[1] + off); ctx.lineTo(b[0], b[1] + off + (hash01(seed + 1, i) - 0.5) * 3); ctx.stroke();
    }
    if (hash01(seed, 9) < 0.25 && !water) { ctx.fillStyle = 'rgba(160,150,140,0.5)'; ctx.beginPath(); ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + D * 0.6, 5, 3, 0, 0, Math.PI * 2); ctx.fill(); }
  }

  private waterTiles: [number, number][] = [];
  private waterRev = -1;
  private drawWaterShimmer(sim: Sim, view: { x0: number; x1: number; y0: number; y1: number }, season: number, ice: boolean) {
    if (ice || this.cam.zoom < 0.6) return;
    const ctx = this.ctx;
    const w = sim.s.world;
    if (this.waterRev !== w.rev) {
      this.waterRev = w.rev;
      this.waterTiles = [];
      for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) { const t = w.tiles[y * w.w + x]; if (t.t === 'water' || t.t === 'deep') this.waterTiles.push([x, y]); }
    }
    ctx.strokeStyle = 'rgba(230,245,250,0.32)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const [x, y] of this.waterTiles) {
      const sx = isoX(x, y), sy = isoY(x, y);
      if (sx < view.x0 || sx > view.x1 || sy < view.y0 || sy > view.y1) continue;
      const ph = hash01(x, y, 1) * 6.28;
      const k = (Math.sin(this.t * 1.1 + ph) + 1) / 2;
      if (k < 0.45) continue;
      const ox = (hash01(x, y, 2) - 0.5) * 30 + Math.sin(this.t * 0.6 + ph) * 4, oy = (hash01(x, y, 3) - 0.5) * 12;
      const len = 4 + k * 6;
      ctx.moveTo(sx + ox - len, sy + oy); ctx.lineTo(sx + ox + len, sy + oy);
    }
    ctx.stroke();
    void season;
  }

  private drawCloudShadows(sim: Sim, view: { x0: number; x1: number; y0: number; y1: number }) {
    const w = sim.s.world;
    if (w.weather === 'rain' || w.weather === 'storm' || w.weather === 'fog') return;
    const ctx = this.ctx;
    const n = w.weather === 'cloudy' ? 7 : 3;
    const W = isoX(w.w, 0) - isoX(0, w.h);
    ctx.fillStyle = w.weather === 'cloudy' ? 'rgba(20,30,40,0.10)' : 'rgba(20,30,40,0.07)';
    for (let i = 0; i < n; i++) {
      const sp = 6 + hash01(i, 3) * 8;
      const x = isoX(0, w.h) + ((hash01(i, 1) * W + this.t * sp) % (W + 400)) - 200;
      const y = hash01(i, 2) * isoY(w.w, w.h);
      if (x < view.x0 - 300 || x > view.x1 + 300) continue;
      ctx.beginPath();
      ctx.ellipse(x, y, 160 + hash01(i, 4) * 120, 60 + hash01(i, 5) * 40, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 90, y + 20, 110, 50, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawSails(hub: [number, number], wind: number) {
    const ctx = this.ctx;
    this.millAngle += 0.016 * (0.4 + wind * 2.2);
    ctx.save();
    ctx.translate(hub[0], hub[1]);
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(this.millAngle + (i * Math.PI) / 2);
      ctx.strokeStyle = '#5e4430'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -44); ctx.stroke();
      ctx.fillStyle = 'rgba(240,232,214,0.92)';
      ctx.fillRect(1, -44, 9, 34);
      ctx.strokeStyle = 'rgba(94,68,48,0.6)'; ctx.lineWidth = 0.6;
      for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(1, -44 + k * 7); ctx.lineTo(10, -44 + k * 7); ctx.stroke(); }
      ctx.restore();
    }
    ctx.fillStyle = '#4a3528'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private drawBoat(b: Building) {
    const ctx = this.ctx;
    const ex = b.w > b.h ? b.x + b.w - 0.2 : b.x + 0.6, ey = b.w > b.h ? b.y + 0.6 : b.y + b.h - 0.2;
    const sx = isoX(ex, ey), sy = isoY(ex, ey) + Math.sin(this.t * 1.6 + b.id) * 1.2;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.sin(this.t * 1.1) * 0.04);
    ctx.fillStyle = '#6e4a2e';
    ctx.beginPath(); ctx.moveTo(-14, -3); ctx.quadraticCurveTo(0, 6, 14, -3); ctx.lineTo(11, -6); ctx.lineTo(-11, -6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9a6b43'; ctx.fillRect(-11, -7, 22, 2);
    ctx.restore();
  }

  private drawLamp(sx: number, sy: number, dark: number) {
    const ctx = this.ctx;
    ctx.strokeStyle = '#3d3530'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 26); ctx.stroke();
    ctx.fillStyle = dark > 0.2 ? '#ffe3a0' : '#e6d6b0';
    ctx.fillRect(sx - 2.5, sy - 31, 5, 6);
    ctx.fillStyle = '#3d3530'; ctx.fillRect(sx - 3.5, sy - 32.5, 7, 1.6);
  }

  private outline(b: Building) {
    const ctx = this.ctx;
    const X0 = b.x - 0.55, Y0 = b.y - 0.55, X1 = b.x + b.w - 0.45, Y1 = b.y + b.h - 0.45;
    ctx.strokeStyle = 'rgba(255,230,150,0.95)'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(isoX(X0, Y0), isoY(X0, Y0)); ctx.lineTo(isoX(X1, Y0), isoY(X1, Y0)); ctx.lineTo(isoX(X1, Y1), isoY(X1, Y1)); ctx.lineTo(isoX(X0, Y1), isoY(X0, Y1)); ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawGhost() {
    const g = this.ghost!;
    const ctx = this.ctx;
    const X0 = g.x - 0.5, Y0 = g.y - 0.5, X1 = g.x + g.w - 0.5, Y1 = g.y + g.h - 0.5;
    ctx.fillStyle = g.ok ? 'rgba(140,220,140,0.35)' : 'rgba(230,110,90,0.35)';
    ctx.strokeStyle = g.ok ? 'rgba(90,170,90,0.9)' : 'rgba(200,80,60,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(isoX(X0, Y0), isoY(X0, Y0)); ctx.lineTo(isoX(X1, Y0), isoY(X1, Y0)); ctx.lineTo(isoX(X1, Y1), isoY(X1, Y1)); ctx.lineTo(isoX(X0, Y1), isoY(X0, Y1)); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  private drawBrush() {
    const b = this.brush!;
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(255,240,200,0.9)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(isoX(b.x, b.y), isoY(b.x, b.y), (b.r + 0.5) * TW * 0.71, (b.r + 0.5) * TH * 0.71, 0, 0, Math.PI * 2); ctx.stroke();
  }

  private poseOf(sim: Sim, a: Agent, d: Disp): Pose {
    if (d.moving) return 'walk';
    const act = a.action;
    if (!act || !act.arrived) return 'idle';
    if (act.kind === 'work') {
      const biz = sim.business(act.data);
      if (!biz) return 'idle';
      if (act.targetBuilding < 0 && biz.kind === 'carpentry') return 'hammer';
      switch (biz.kind) {
        case 'farm': return 'hoe';
        case 'lumber': return 'chop';
        case 'quarry': case 'mine': return 'pick';
        case 'fishery': return 'fish';
      }
      return 'idle';
    }
    if (act.kind === 'build') return 'hammer';
    if (act.kind === 'play') return 'play';
    if (a.talkingTo >= 0 && (a.bubble || a.script)) return 'talk';
    void BUSINESS_DEFS;
    return 'idle';
  }

  private litBuildings(sim: Sim, hour: number): Set<number> {
    const lit = new Set<number>();
    const evening = hour >= 16.5 || hour < 7;
    if (!evening) return lit;
    for (const a of sim.s.agents) {
      if (!a.alive || a.inside < 0) continue;
      if (a.action?.kind === 'sleep' && a.action.arrived && (hour > 22.5 || hour < 5)) continue;
      lit.add(a.inside);
    }
    for (const b of sim.s.businesses) if (b.open && b.kind === 'tavern' && hour > 16 && hour < 23.5) lit.add(b.buildingId);
    const hall = sim.s.buildings.find((b) => b.kind === 'hall');
    if (hall && hour < 22) lit.add(hall.id);
    return lit;
  }

  private drawGlows(sim: Sim, lit: Set<number>, dark: number, view: { x0: number; x1: number; y0: number; y1: number }) {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    const k = dark / 0.68;
    for (const id of lit) {
      const art = this.bcache.get(id);
      if (!art) continue;
      for (const [wx, wy] of art.windows) {
        if (wx < view.x0 || wx > view.x1 || wy < view.y0 || wy > view.y1) continue;
        const g = ctx.createRadialGradient(wx, wy, 0, wx, wy, 16);
        g.addColorStop(0, `rgba(255,196,110,${0.55 * k})`); g.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = g; ctx.fillRect(wx - 16, wy - 16, 32, 32);
        ctx.fillStyle = `rgba(255,214,140,${0.85 * k})`; ctx.fillRect(wx - 1.6, wy - 2.6, 3.2, 4.4);
      }
    }
    for (const [lx, ly] of this.lamps) {
      const sx = isoX(lx, ly), sy = isoY(lx, ly) - 28;
      if (sx < view.x0 || sx > view.x1 || sy < view.y0 || sy > view.y1) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 46);
      g.addColorStop(0, `rgba(255,210,130,${0.5 * k})`); g.addColorStop(0.4, `rgba(255,170,80,${0.14 * k})`); g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g; ctx.fillRect(sx - 46, sy - 46, 92, 92);
      const gg = ctx.createRadialGradient(sx, sy + 28, 0, sx, sy + 28, 34);
      gg.addColorStop(0, `rgba(255,200,120,${0.22 * k})`); gg.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.ellipse(sx, sy + 28, 34, 17, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (const b of sim.s.buildings) {
      if (b.burning <= 0 || b.removed) continue;
      const sx = isoX(b.x + b.w / 2, b.y + b.h / 2), sy = isoY(b.x + b.w / 2, b.y + b.h / 2) - 30;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 90);
      g.addColorStop(0, `rgba(255,140,50,${0.6})`); g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = g; ctx.fillRect(sx - 90, sy - 90, 180, 180);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------------ particles & weather

  private emitBuilding(sim: Sim, b: Building, art: BuildingArt, hour: number, lit: boolean) {
    if (this.particles.length > (this.quality === 'high' ? 420 : 180)) return;
    const biz = sim.business(b.businessId);
    let rate = 0, kind: Particle['kind'] = 'smoke';
    if (art.chimney) {
      const season = seasonOf(Math.floor(sim.s.minute / MIN_PER_DAY));
      const meal = (hour > 6 && hour < 8) || (hour > 11.5 && hour < 13) || (hour > 17.5 && hour < 20);
      if (biz?.open && (biz.kind === 'bakery' || biz.kind === 'smithy')) { const [h0, h1] = BUSINESS_DEFS[biz.kind].hours; if (hour >= h0 && hour < h1) { rate = 5; kind = biz.kind === 'smithy' ? 'dark' : 'smoke'; } }
      if (biz?.open && biz.kind === 'tavern' && hour > 11) rate = 3;
      if (b.householdId >= 0 && (meal || season === 3) && sim.s.agents.some((a) => a.alive && a.inside === b.id)) rate = Math.max(rate, season === 3 ? 3 : 2);
      if (lit && rate === 0) rate = 0.6;
    }
    if (rate && Math.random() < rate * 0.016) {
      const [cx, cy] = art.chimney!;
      this.particles.push({ x: cx + (Math.random() - 0.5) * 2, y: cy, vx: 3 + sim.s.world.wind * 10, vy: -10 - Math.random() * 6, life: 0, max: 3 + Math.random() * 2, size: 3, kind });
      if (kind === 'dark' && Math.random() < 0.3) this.particles.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 20, vy: -25, life: 0, max: 0.8, size: 1, kind: 'spark' });
    }
    if (b.burning > 0 && Math.random() < 0.7) {
      const sx = isoX(b.x + b.w / 2, b.y + b.h / 2) + (Math.random() - 0.5) * 40, sy = isoY(b.x + b.w / 2, b.y + b.h / 2) - 20 - Math.random() * 20;
      this.particles.push({ x: sx, y: sy, vx: (Math.random() - 0.5) * 8, vy: -30 - Math.random() * 20, life: 0, max: 0.9, size: 5, kind: 'flame' });
      if (Math.random() < 0.4) this.particles.push({ x: sx, y: sy - 20, vx: 6, vy: -18, life: 0, max: 4, size: 6, kind: 'dark' });
    }
  }

  private updateParticles(sim: Sim, dt: number, season: number, hour: number, view: { x0: number; x1: number; y0: number; y1: number }) {
    const w = sim.s.world;
    // ambient: autumn leaves, summer fireflies, spring petals
    if (season === 2 && Math.random() < 0.25 && this.particles.length < 380) {
      const x = view.x0 + Math.random() * (view.x1 - view.x0), y = view.y0 + Math.random() * (view.y1 - view.y0) * 0.6;
      this.particles.push({ x, y, vx: 8 + w.wind * 25, vy: 10, life: 0, max: 5, size: 2.4, kind: 'leaf', c: ['#d0883a', '#b5652a', '#e6b04e'][Math.floor(Math.random() * 3)] });
    }
    if (season === 0 && Math.random() < 0.12 && this.particles.length < 380) {
      const x = view.x0 + Math.random() * (view.x1 - view.x0), y = view.y0 + Math.random() * (view.y1 - view.y0) * 0.6;
      this.particles.push({ x, y, vx: 6 + w.wind * 20, vy: 8, life: 0, max: 5, size: 1.8, kind: 'petal', c: '#f6d6e0' });
    }
    if (season === 1 && (hour > 20.5 || hour < 4) && w.weather === 'clear' && Math.random() < 0.3 && this.particles.length < 380) {
      const x = view.x0 + Math.random() * (view.x1 - view.x0), y = view.y0 + Math.random() * (view.y1 - view.y0);
      this.particles.push({ x, y, vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8, life: 0, max: 4, size: 1.3, kind: 'fly' });
    }
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'smoke' || p.kind === 'dark') { p.size += dt * 4; p.vy *= 0.995; }
      if (p.kind === 'leaf' || p.kind === 'petal') { p.vx += Math.sin(this.t * 3 + p.y) * 10 * dt; }
      if (p.kind === 'fly') { p.vx += (Math.random() - 0.5) * 30 * dt; p.vy += (Math.random() - 0.5) * 30 * dt; }
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
  }

  private drawParticles(additive: boolean) {
    const ctx = this.ctx;
    if (additive) ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const k = 1 - p.life / p.max;
      const isAdd = p.kind === 'spark' || p.kind === 'flame' || p.kind === 'fly';
      if (isAdd !== additive) continue;
      switch (p.kind) {
        case 'smoke': ctx.fillStyle = `rgba(235,232,228,${0.35 * k})`; break;
        case 'dark': ctx.fillStyle = `rgba(80,76,72,${0.38 * k})`; break;
        case 'spark': ctx.fillStyle = `rgba(255,190,90,${k})`; break;
        case 'flame': ctx.fillStyle = `rgba(255,${90 + 110 * k | 0},30,${0.85 * k})`; break;
        case 'fly': ctx.fillStyle = `rgba(220,255,140,${Math.max(0, Math.sin(p.life * 3)) * 0.9})`; break;
        default: ctx.fillStyle = p.c ?? '#fff';
      }
      if (p.kind === 'flame') {
        const r = p.size * (0.4 + k * 0.6);
        ctx.beginPath(); ctx.moveTo(p.x, p.y - r * 2.4); ctx.quadraticCurveTo(p.x + r, p.y - r * 0.6, p.x, p.y + r * 0.6); ctx.quadraticCurveTo(p.x - r, p.y - r * 0.6, p.x, p.y - r * 2.4); ctx.fill();
        ctx.fillStyle = `rgba(255,240,170,${0.7 * k})`; ctx.beginPath(); ctx.ellipse(p.x, p.y - r * 0.2, r * 0.35, r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
      } else { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); }
    }
    if (additive) ctx.globalCompositeOperation = 'source-over';
  }

  private drawWeather(sim: Sim, dt: number, season: number) {
    const ctx = this.ctx;
    const w = sim.s.world;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const W = this.canvas.width, H = this.canvas.height;
    if (w.weather === 'rain' || w.weather === 'storm') {
      const n = w.weather === 'storm' ? 220 : 140;
      ctx.strokeStyle = 'rgba(200,215,230,0.42)'; ctx.lineWidth = 1.1 * this.dpr;
      ctx.beginPath();
      const slant = 0.18 + w.wind * 0.35;
      for (let i = 0; i < n; i++) {
        const d = this.rain[i];
        d.y += dt * 1.6 * d.s; d.x += dt * slant * 0.5;
        if (d.y > 1) { d.y -= 1; d.x = Math.random(); }
        if (d.x > 1) d.x -= 1;
        const x = d.x * W, y = d.y * H;
        ctx.moveTo(x, y); ctx.lineTo(x - slant * 14 * this.dpr, y - 14 * this.dpr * d.s);
      }
      ctx.stroke();
      if (w.weather === 'storm') {
        if (Math.random() < 0.004) this.flash = 1;
        if (this.flash > 0) { ctx.fillStyle = `rgba(235,240,255,${this.flash * 0.55})`; ctx.fillRect(0, 0, W, H); this.flash -= dt * 3; }
      }
    } else if (w.weather === 'snow') {
      ctx.fillStyle = 'rgba(250,252,255,0.85)';
      for (let i = 0; i < 160; i++) {
        const d = this.rain[i];
        d.y += dt * 0.12 * d.s; d.x += dt * (0.02 + Math.sin(this.t + i) * 0.02 + w.wind * 0.03);
        if (d.y > 1) { d.y -= 1; d.x = Math.random(); }
        if (d.x > 1) d.x -= 1; if (d.x < 0) d.x += 1;
        ctx.beginPath(); ctx.arc(d.x * W, d.y * H, (1 + d.s) * this.dpr, 0, Math.PI * 2); ctx.fill();
      }
    } else if (w.weather === 'fog') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(225,230,232,0.5)'); g.addColorStop(1, 'rgba(225,230,232,0.25)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    void season;
  }

  private beams: { x: number; y: number; t0: number }[] = [];
  /** A miracle: a column of golden light on a tile, fading over a few seconds. */
  beam(x: number, y: number) {
    if (x < 0 || y < 0) return;
    this.beams.push({ x, y, t0: this.t });
    if (this.beams.length > 6) this.beams.shift();
  }
  private drawBeams() {
    if (!this.beams.length) return;
    const ctx = this.ctx;
    this.beams = this.beams.filter((b) => this.t - b.t0 < 3.6);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.beams) {
      const age = this.t - b.t0;
      const env = Math.min(1, age / 0.35) * Math.max(0, 1 - Math.max(0, age - 1.6) / 2);
      const sx = isoX(b.x, b.y), sy = isoY(b.x, b.y);
      const g = ctx.createLinearGradient(0, sy - 220, 0, sy);
      g.addColorStop(0, 'rgba(255,214,120,0)'); g.addColorStop(0.6, `rgba(255,214,120,${0.35 * env})`); g.addColorStop(1, `rgba(255,236,170,${0.75 * env})`);
      const wd = 14 + Math.sin(age * 5) * 1.5;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(sx - wd * 0.6, sy - 220); ctx.lineTo(sx + wd * 0.6, sy - 220); ctx.lineTo(sx + wd, sy); ctx.lineTo(sx - wd, sy); ctx.closePath(); ctx.fill();
      const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 34);
      rg.addColorStop(0, `rgba(255,226,150,${0.6 * env})`); rg.addColorStop(1, 'rgba(255,226,150,0)');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.ellipse(sx, sy, 34, 17, 0, 0, Math.PI * 2); ctx.fill();
      // motes drifting up
      for (let i = 0; i < 10; i++) {
        const k = (age * 0.45 + hash01(i, 7)) % 1;
        const mx = sx + (hash01(i, 8) - 0.5) * 26 + Math.sin(age * 2 + i) * 3, my = sy - k * 150;
        ctx.fillStyle = `rgba(255,240,190,${env * (1 - k) * 0.9})`;
        ctx.beginPath(); ctx.arc(mx, my, 1.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  /** A small pulsing star over someone who is praying. */
  /** A small votive flame floats over anyone praying: the same mark as the prayer slips' candles. */
  private prayerSpark(sx: number, sy: number) {
    const ctx = this.ctx;
    const k = 0.65 + 0.35 * Math.sin(this.t * 3), sway = Math.sin(this.t * 5.3) * 0.6;
    const cy = sy - 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(sx, cy, 0, sx, cy, 10);
    g.addColorStop(0, `rgba(255,206,110,${0.6 * k})`); g.addColorStop(1, 'rgba(255,206,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, cy, 10, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    const h = 6.5 + k * 1.2;
    const fl = ctx.createLinearGradient(sx, cy + 3, sx, cy - h);
    fl.addColorStop(0, '#d9722b'); fl.addColorStop(0.45, '#f2b34a'); fl.addColorStop(1, '#fff3c8');
    ctx.fillStyle = fl;
    ctx.beginPath(); ctx.moveTo(sx + sway, cy - h);
    ctx.bezierCurveTo(sx + 3.2, cy - h * 0.45, sx + 3, cy + 2.6, sx, cy + 3);
    ctx.bezierCurveTo(sx - 3, cy + 2.6, sx - 3.2, cy - h * 0.45, sx + sway, cy - h);
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,40,15,0.55)'; ctx.lineWidth = 0.6; ctx.stroke();
  }

  private puff(sx: number, sy: number) {
    const ctx = this.ctx;
    ctx.fillStyle = '#f4ecd6'; ctx.strokeStyle = 'rgba(47,36,24,0.5)'; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(sx + 5, sy + 2, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a4a37'; ctx.fillRect(sx + 3, sy + 1.5, 1, 1); ctx.fillRect(sx + 5, sy + 1.5, 1, 1); ctx.fillRect(sx + 7, sy + 1.5, 1, 1);
  }

  /** Split a line into at most two rows that fit maxW; the rest is cut with an ellipsis. */
  private wrap(text: string, maxW: number): string[] {
    const ctx = this.ctx;
    const words = text.split(' ');
    const rows: string[] = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      const next = cur ? cur + ' ' + words[i] : words[i];
      if (ctx.measureText(next).width <= maxW || !cur) { cur = next; continue; }
      rows.push(cur); cur = words[i];
      if (rows.length === 1) continue;
    }
    rows.push(cur);
    if (rows.length > 2) {
      let last = rows[1];
      const rest = rows.slice(2).join(' ');
      if (rest) last += ' ' + rest;
      while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      return [rows[0], last.trimEnd() + '…'];
    }
    return rows;
  }

  private drawBubbles(sim: Sim, minute: number) {
    const ctx = this.ctx;
    const zoomed = this.cam.zoom >= 1.15;
    ctx.font = '700 9.5px "Alegreya Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    type B = { sx: number; sy: number; rows: string[]; tw: number; h: number; by: number; bx: number; name?: string };
    const list: B[] = [];
    const tags: { sx: number; sy: number; name: string }[] = [];
    const praying = new Set(sim.s.spirit?.rules ? sim.s.spirit.prayers.map((p) => p.agentId) : []);
    for (const a of sim.s.agents) {
      if (!a.alive || a.inside >= 0) continue;
      const selected = this.sel.agent === a.id;
      const talking = !!a.bubble && minute <= a.bubbleUntil;
      if (praying.has(a.id) && !talking) { const d0 = this.disp.get(a.id); if (d0) this.prayerSpark(isoX(d0.x, d0.y), isoY(d0.x, d0.y) - (selected ? 46 : 32)); }
      if (!selected && !talking) continue;
      const d = this.disp.get(a.id);
      if (!d) continue;
      const sx = isoX(d.x, d.y), sy = isoY(d.x, d.y) - 30;
      if (talking && !zoomed && !selected) { this.puff(sx, sy); continue; } // far away: a "…" puff instead of words
      if (!talking) { tags.push({ sx, sy, name: a.first }); continue; }
      const rows = this.wrap(a.bubble!, 128);
      const tw = Math.max(...rows.map((r) => ctx.measureText(r).width)) + 12;
      const h = 14 + (rows.length - 1) * 10;
      list.push({ sx, sy, rows, tw, h, by: sy - 2 - h, bx: sx - tw / 2, name: selected ? a.first : undefined });
    }
    // Lay bubbles out front to back: the nearest speaker keeps the spot above their head,
    // anyone whose bubble would overlap is lifted above it and gets a short leader line.
    list.sort((p, q) => q.sy - p.sy);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const hits = (x: number, y: number, w: number, h: number) => placed.find(r => x < r.x + r.w + 3 && x + w + 3 > r.x && y < r.y + r.h + 2 && y + h + 2 > r.y);
    // keep bubbles on screen: slide them sideways inside the visible strip, the tail still points at the speaker
    const half = this.vw / 2 / this.cam.zoom, left = this.cam.x - half + 4, right = this.cam.x + half - 4;
    const kept: B[] = [];
    for (const b of list) {
      if (b.sx < left - 6 || b.sx > right + 6) continue; // speaker is off screen
      // in a crowd only the two nearest speakers get words; the rest show a quiet "…" puff
      if (!b.name && kept.filter(k => Math.abs(k.sx - b.sx) < 70 && Math.abs(k.sy - b.sy) < 50).length >= 2) { this.puff(b.sx, b.sy); continue; }
      const x = Math.max(left, Math.min(right - b.tw, b.sx - b.tw / 2));
      const tagH = b.name ? 16 : 0;
      let pushes = 0;
      for (; pushes < 8; pushes++) {
        const r = hits(x, b.by - tagH, b.tw, b.h + tagH);
        if (!r) break;
        b.by = r.y - 2 - b.h;
      }
      // a bubble that would have to climb over more than one other shows a quiet "…" puff instead
      if (pushes > 1 && !b.name) { this.puff(b.sx, b.sy); continue; }
      b.bx = x;
      placed.push({ x, y: b.by - tagH, w: b.tw, h: b.h + tagH });
      kept.push(b);
    }
    for (const b of kept) {
      if (b.sy - 2 - b.h - b.by > 3) {
        ctx.strokeStyle = 'rgba(244,236,214,0.9)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(b.sx, b.by + b.h); ctx.lineTo(b.sx, b.sy + 1); ctx.stroke();
      }
    }
    for (const b of kept.slice().reverse()) {
      const { bx, by, h } = b;
      // a scrap of paper in ink: square-ish corners, a hand-cut tail
      ctx.fillStyle = '#f4ecd6';
      ctx.strokeStyle = 'rgba(47,36,24,0.6)'; ctx.lineWidth = 0.8;
      const tx = Math.max(bx + 7, Math.min(bx + b.tw - 7, b.sx));
      ctx.beginPath(); ctx.moveTo(bx + 2.5, by); ctx.lineTo(bx + b.tw - 2.5, by); ctx.quadraticCurveTo(bx + b.tw, by, bx + b.tw, by + 2.5); ctx.lineTo(bx + b.tw, by + h - 2.5); ctx.quadraticCurveTo(bx + b.tw, by + h, bx + b.tw - 2.5, by + h);
      ctx.lineTo(tx + 3, by + h); ctx.lineTo(tx - 0.5, by + h + 4.5); ctx.lineTo(tx - 3, by + h); ctx.lineTo(bx + 2.5, by + h); ctx.quadraticCurveTo(bx, by + h, bx, by + h - 2.5); ctx.lineTo(bx, by + 2.5); ctx.quadraticCurveTo(bx, by, bx + 2.5, by); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2f2418'; ctx.textAlign = 'center';
      b.rows.forEach((row, i) => ctx.fillText(row, bx + b.tw / 2, by + 7.5 + i * 10));
      if (b.name) tags.push({ sx: bx + b.tw / 2, sy: by - 9, name: b.name });
    }
    for (const t of tags) {
      const tw = ctx.measureText(t.name).width + 10;
      ctx.fillStyle = 'rgba(31,52,39,0.94)';
      ctx.beginPath(); ctx.roundRect(t.sx - tw / 2, t.sy - 7, tw, 13, 2); ctx.fill();
      ctx.strokeStyle = 'rgba(227,198,123,0.5)'; ctx.lineWidth = 0.6; ctx.stroke();
      ctx.fillStyle = '#e9dfc3'; ctx.textAlign = 'center';
      ctx.fillText(t.name, t.sx, t.sy - 0.5);
    }
    ctx.textAlign = 'start';
  }
}

export { TW, TH };
