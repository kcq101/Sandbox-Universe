// Cached terrain: the ground is painted once into chunk canvases and repainted only when tiles change.
import type { Tile, WorldState } from '../sim/types';
import { hash01 } from '../sim/rng';
import { TW, TH, isoX, isoY, rgb, mix, shade, hex, GRASS, GRASS2, MEADOW, FOREST_FLOOR, SNOW, SAND, WATER, WATER_DEEP, WATER_ICE, DIRT, ROAD, COBBLE, PLAZA, ROCK, SOIL, type RGB } from './palette';

const CS = 10;            // chunk size in tiles
const PAD_TOP = 18;       // room for boulders/reeds that rise above the tile

interface Chunk { canvas: HTMLCanvasElement | OffscreenCanvas; ox: number; oy: number; w: number; h: number; hash: number; cx: number; cy: number }

function smooth(x: number, y: number, scale: number): number {
  const fx = x / scale, fy = y / scale;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fx - ix, ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash01(ix, iy, 41), b = hash01(ix + 1, iy, 41), c = hash01(ix, iy + 1, 41), d = hash01(ix + 1, iy + 1, 41);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

/** A low-poly rock: a ring of side facets lit from the upper right, a lit crown, and a soft outline. */
function boulder(ctx: CanvasRenderingContext2D, px: number, py: number, sz: number, seed: number, base: RGB, ore: boolean, snow: boolean) {
  const k = 7;
  const h = sz * (0.55 + hash01(seed, 1) * 0.3);
  const ang: number[] = [], bp: [number, number][] = [], cp: [number, number][] = [];
  const ox = (hash01(seed, 3) - 0.6) * sz * 0.25;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2 + (hash01(seed, i + 2) - 0.5) * 0.6;
    const rr = sz * (0.82 + hash01(seed, i + 20) * 0.3);
    ang.push(a);
    bp.push([px + Math.cos(a) * rr, py + Math.sin(a) * rr * 0.55]);
    const cr = rr * (0.5 + hash01(seed, i + 30) * 0.18);
    cp.push([px + ox + Math.cos(a) * cr, py - h + Math.sin(a) * cr * 0.55 - hash01(seed, i + 60) * h * 0.18]);
  }
  // contact shadow
  ctx.fillStyle = 'rgba(25,30,20,0.22)';
  ctx.beginPath(); ctx.ellipse(px - sz * 0.15, py + 1, sz * 1.15, sz * 0.62, 0, 0, Math.PI * 2); ctx.fill();
  // silhouette outline first, slightly fat, so facets sit inside it
  const sil = hull2([...bp, ...cp]);
  ctx.beginPath(); sil.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  ctx.strokeStyle = 'rgba(42,38,34,0.7)'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = rgb(shade(base, 0.7)); ctx.fill();
  // front-facing side facets, back to front
  const faces: [number, number][] = [];
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k;
    let mid = (ang[i] + ang[j] + (j === 0 ? Math.PI * 2 : 0)) / 2;
    if (Math.sin(mid) > -0.15) faces.push([i, mid]);
  }
  faces.sort((a, b) => Math.sin(a[1]) - Math.sin(b[1]));
  for (const [i, mid] of faces) {
    const j = (i + 1) % k;
    const lit = Math.max(0, Math.cos(mid + 0.5));
    ctx.fillStyle = rgb(shade(base, 0.64 + lit * 0.34 + hash01(seed, i + 90) * 0.05));
    ctx.beginPath(); ctx.moveTo(...bp[i]); ctx.lineTo(...bp[j]); ctx.lineTo(...cp[j]); ctx.lineTo(...cp[i]); ctx.closePath(); ctx.fill();
  }
  // crown
  ctx.beginPath(); cp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  ctx.fillStyle = rgb(snow ? mix(base, SNOW, 0.85) : shade(base, 1.12)); ctx.fill();
  // sunlit rim along the crown's upper-right edges
  ctx.strokeStyle = rgb(snow ? SNOW : shade(base, 1.3), 0.8); ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = 0; i < k; i++) { const j = (i + 1) % k; const m = (ang[i] + ang[j] + (j === 0 ? Math.PI * 2 : 0)) / 2; if (Math.sin(m) < 0 && Math.cos(m) > -0.3) { ctx.moveTo(...cp[i]); ctx.lineTo(...cp[j]); } }
  ctx.stroke();
  if (ore) {
    ctx.strokeStyle = '#b4622f'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px - sz * 0.6, py - h * 0.15); ctx.lineTo(px - sz * 0.1, py - h * 0.5); ctx.lineTo(px + sz * 0.35, py - h * 0.25); ctx.stroke();
    ctx.fillStyle = '#f0a85a';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(px + (hash01(seed, i + 40) - 0.5) * sz * 1.1, py - h * (0.15 + hash01(seed, i + 50) * 0.55), 1.1, 0, Math.PI * 2); ctx.fill(); }
  }
}

function hull2(p: [number, number][]): [number, number][] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of s) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of s.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

const isWater = (t?: Tile) => !!t && (t.t === 'water' || t.t === 'deep');
const isWay = (t?: Tile) => !!t && (t.t === 'road' || t.t === 'path' || t.t === 'plaza' || t.t === 'bridge');

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

export class TerrainCache {
  chunks: Chunk[] = [];
  rev = -1;
  season = -1;
  winterIce = false;
  constructor(public rs: number) {}

  private tile(w: WorldState, x: number, y: number) { return x >= 0 && y >= 0 && x < w.w && y < w.h ? w.tiles[y * w.w + x] : undefined; }

  private chunkHash(w: WorldState, cx: number, cy: number): number {
    let h = 17;
    for (let y = cy * CS - 1; y < cy * CS + CS + 1; y++) for (let x = cx * CS - 1; x < cx * CS + CS + 1; x++) {
      const t = this.tile(w, x, y);
      if (!t) continue;
      h = (Math.imul(h, 31) + t.t.charCodeAt(0) * 7 + t.t.length + t.deco * 13 + (t.b >= 0 ? 101 : 0) + (t.owner >= 0 ? 3 : 0) + Math.round(t.fert * 3) * 5) | 0;
    }
    return h;
  }

  update(w: WorldState, season: number, ice: boolean) {
    const all = season !== this.season || ice !== this.winterIce;
    if (!all && w.rev === this.rev) return;
    this.season = season; this.winterIce = ice;
    this.rev = w.rev;
    const ncx = Math.ceil(w.w / CS), ncy = Math.ceil(w.h / CS);
    if (this.chunks.length !== ncx * ncy) {
      this.chunks = [];
      for (let cy = 0; cy < ncy; cy++) for (let cx = 0; cx < ncx; cx++) {
        const x0 = cx * CS - 1, y0 = cy * CS - 1, x1 = cx * CS + CS, y1 = cy * CS + CS;
        const minX = isoX(x0, y1) - TW / 2, maxX = isoX(x1, y0) + TW / 2;
        const minY = isoY(x0, y0) - TH / 2 - PAD_TOP, maxY = isoY(x1, y1) + TH / 2;
        const W = Math.ceil((maxX - minX) * this.rs), H = Math.ceil((maxY - minY) * this.rs);
        this.chunks.push({ canvas: makeCanvas(W, H), ox: minX, oy: minY, w: maxX - minX, h: maxY - minY, hash: 0, cx, cy });
      }
    }
    let changed = false;
    for (const c of this.chunks) {
      const h = this.chunkHash(w, c.cx, c.cy);
      if (!all && h === c.hash) continue;
      c.hash = h;
      this.paint(w, c);
      changed = true;
    }
    if (changed) this.stamp = `${this.rev}|${this.season}|${this.winterIce}|${Math.random()}`;
  }

  // a single pre-scaled image of the whole map for zoomed-out views
  private mip: { canvas: HTMLCanvasElement | OffscreenCanvas; ox: number; oy: number; w: number; h: number; stamp: string } | null = null;
  private stamp = '';

  private buildMip() {
    if (!this.chunks.length) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of this.chunks) { minX = Math.min(minX, c.ox); minY = Math.min(minY, c.oy); maxX = Math.max(maxX, c.ox + c.w); maxY = Math.max(maxY, c.oy + c.h); }
    const k = 0.5;
    const canvas = makeCanvas(Math.ceil((maxX - minX) * k), Math.ceil((maxY - minY) * k));
    const ctx = (canvas as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D;
    ctx.setTransform(k, 0, 0, k, -minX * k, -minY * k);
    for (const c of this.chunks) ctx.drawImage(c.canvas as CanvasImageSource, c.ox, c.oy, c.w, c.h);
    this.mip = { canvas, ox: minX, oy: minY, w: maxX - minX, h: maxY - minY, stamp: this.stamp };
  }

  draw(ctx: CanvasRenderingContext2D, view: { x0: number; y0: number; x1: number; y1: number }, zoom = 1) {
    if (zoom < 0.72) {
      if (!this.mip || this.mip.stamp !== this.stamp) this.buildMip();
      if (this.mip) { ctx.drawImage(this.mip.canvas as CanvasImageSource, this.mip.ox, this.mip.oy, this.mip.w, this.mip.h); return; }
    }
    for (const c of this.chunks) {
      if (c.ox > view.x1 || c.ox + c.w < view.x0 || c.oy > view.y1 || c.oy + c.h < view.y0) continue;
      ctx.drawImage(c.canvas as CanvasImageSource, c.ox, c.oy, c.w, c.h);
    }
  }

  // ------------------------------------------------------------------ painting

  private paint(w: WorldState, c: Chunk) {
    const ctx = (c.canvas as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, (c.canvas as HTMLCanvasElement).width, (c.canvas as HTMLCanvasElement).height);
    ctx.setTransform(this.rs, 0, 0, this.rs, -c.ox * this.rs, -c.oy * this.rs);
    const tiles: [number, number, Tile][] = [];
    for (let y = c.cy * CS - 1; y < c.cy * CS + CS + 1; y++) for (let x = c.cx * CS - 1; x < c.cx * CS + CS + 1; x++) {
      const t = this.tile(w, x, y);
      if (t) tiles.push([x, y, t]);
    }
    tiles.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
    const S = this.season;
    const nearWater = (x: number, y: number) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => isWater(this.tile(w, x + dx, y + dy)));
    // A: continuous grass base with smooth large-scale variation (no per-tile grid)
    for (const [x, y] of tiles) {
      const n = smooth(x, y, 5.5), n2 = smooth(x + 40, y - 17, 2.3);
      const c = shade(mix(GRASS[S], GRASS2[S], n * 0.7), 0.97 + n2 * 0.06);
      this.diamond(ctx, isoX(x, y), isoY(x, y), 1.04);
      ctx.fillStyle = rgb(c); ctx.fill();
    }
    // B: meadows, forest floor and stony ground as soft overlapping blobs
    for (const [x, y, t] of tiles) {
      if (t.t === 'meadow') this.ellipse(ctx, x, y, 1.3, rgb(MEADOW[S], 0.65));
      else if (t.t === 'forest') this.ellipse(ctx, x, y, 1.3, rgb(FOREST_FLOOR[S], 0.7));
      else if (t.t === 'rock' || t.t === 'ore') { this.ellipse(ctx, x, y, 1.5, rgb(mix(GRASS[S], ROCK, 0.45), 0.55)); this.ellipse(ctx, x, y, 1.12, rgb(mix(shade(ROCK, 0.97 + smooth(x, y, 3) * 0.08), DIRT, 0.22))); }
      else if ((t.t === 'grass') && hash01(x, y, 31) < 0.1) {
        const g = ctx.createRadialGradient(isoX(x, y), isoY(x, y), 0, isoX(x, y), isoY(x, y), 60);
        const dark = hash01(x, y, 32) < 0.5;
        g.addColorStop(0, rgb(dark ? shade(GRASS[S], 0.88) : shade(GRASS2[S], 1.06), 0.35)); g.addColorStop(1, rgb(GRASS[S], 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(isoX(x, y), isoY(x, y), 60, 30, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    // C: fields keep crisp edges
    for (const [x, y, t] of tiles) if (t.t === 'farmland') { this.diamond(ctx, isoX(x, y), isoY(x, y), 1.0); ctx.fillStyle = rgb(this.groundColor(t, x, y, S)); ctx.fill(); }
    // D: sand, a foam line, then water and deep water as overlapping ellipses for a smooth shoreline
    for (const [x, y, t] of tiles) if (t.t === 'sand') this.ellipse(ctx, x, y, 1.55, rgb(shade(SAND, 0.98 + smooth(x, y, 3) * 0.04)));
    let wcol = WATER, dcol = WATER_DEEP;
    if (S === 3) { wcol = mix(WATER, WATER_ICE, this.winterIce ? 0.75 : 0.25); dcol = mix(WATER_DEEP, WATER_ICE, this.winterIce ? 0.7 : 0.2); }
    for (const [x, y, t] of tiles) if ((isWater(t) || t.t === 'bridge') && this.landNear(w, x, y)) this.ellipse(ctx, x, y, 1.66, rgb(mix(SAND, hex('#f4f1e4'), 0.6)));
    for (const [x, y, t] of tiles) if (isWater(t) || t.t === 'bridge') this.ellipse(ctx, x, y, 1.52, rgb(mix(wcol, hex('#9cc8cf'), this.landNear(w, x, y) ? 0.28 : 0)));
    for (const [x, y, t] of tiles) if ((isWater(t) || t.t === 'bridge') && !this.landNear(w, x, y)) this.ellipse(ctx, x, y, 1.5, rgb(wcol));
    for (const [x, y, t] of tiles) if (t.t === 'deep') this.ellipse(ctx, x, y, 1.6, rgb(mix(wcol, dcol, 0.5)));
    for (const [x, y, t] of tiles) if (t.t === 'deep') this.ellipse(ctx, x, y, 1.25, rgb(dcol));
    void nearWater;
    // E: textures
    for (const [x, y, t] of tiles) this.texture(ctx, w, x, y, t, S);
    // F: ways
    for (const [x, y, t] of tiles) if (isWay(t)) this.way(ctx, w, x, y, t, S);
    // G: raised details (rocks, reeds)
    for (const [x, y, t] of tiles) this.details(ctx, w, x, y, t, S);
  }

  private landNear(w: WorldState, x: number, y: number) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = this.tile(w, x + dx, y + dy); if (n && !isWater(n) && n.t !== 'bridge') return true; }
    return false;
  }

  private ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, fill: string) {
    ctx.beginPath();
    ctx.ellipse(isoX(x, y), isoY(x, y), (TW / 2) * s, (TH / 2) * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
  }

  private groundColor(t: Tile, x: number, y: number, S: number): RGB {
    const n = hash01(x, y, 3);
    let c: RGB;
    switch (t.t) {
      case 'meadow': c = MEADOW[S]; break;
      case 'forest': c = FOREST_FLOOR[S]; break;
      case 'farmland': c = shade(SOIL, 0.92 + t.fert * 0.15); break;
      case 'rock': case 'ore': c = ROCK; break;
      case 'road': case 'path': case 'plaza': c = GRASS[S]; break;
      default: c = mix(GRASS[S], GRASS2[S], n * 0.8);
    }
    return shade(c, 0.95 + n * 0.08);
  }

  private diamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, jitter = 0, seed = 0) {
    const j = (k: number) => (hash01(seed, k) - 0.5) * jitter;
    ctx.beginPath();
    ctx.moveTo(cx + j(1) * 6, cy - (TH / 2) * s + j(2) * 3);
    ctx.quadraticCurveTo(cx + (TW / 4) * s + j(3) * 4, cy - (TH / 4) * s - 1 + j(4) * 2, cx + (TW / 2) * s + j(5) * 4, cy + j(6) * 2);
    ctx.quadraticCurveTo(cx + (TW / 4) * s + j(7) * 4, cy + (TH / 4) * s + 1 + j(8) * 2, cx + j(9) * 6, cy + (TH / 2) * s + j(10) * 3);
    ctx.quadraticCurveTo(cx - (TW / 4) * s + j(11) * 4, cy + (TH / 4) * s + 1 + j(12) * 2, cx - (TW / 2) * s + j(13) * 4, cy + j(14) * 2);
    ctx.quadraticCurveTo(cx - (TW / 4) * s + j(15) * 4, cy - (TH / 4) * s - 1 + j(16) * 2, cx + j(1) * 6, cy - (TH / 2) * s + j(2) * 3);
    ctx.closePath();
  }

  private blob(ctx: CanvasRenderingContext2D, x: number, y: number, _t: Tile, col: RGB, s: number) {
    const cx = isoX(x, y), cy = isoY(x, y);
    this.diamond(ctx, cx, cy, s, 1, x * 977 + y);
    ctx.fillStyle = rgb(col);
    ctx.fill();
  }

  private water(ctx: CanvasRenderingContext2D, w: WorldState, x: number, y: number, t: Tile) {
    const cx = isoX(x, y), cy = isoY(x, y);
    const deep = t.t === 'deep';
    let col = deep ? WATER_DEEP : WATER;
    if (this.season === 3) col = mix(col, WATER_ICE, this.winterIce ? 0.75 : 0.25);
    this.diamond(ctx, cx, cy, 1.04);
    ctx.fillStyle = rgb(shade(col, 0.97 + hash01(x, y) * 0.05));
    ctx.fill();
    // soft lighter rim where water meets land
    const edges: [number, number, number, number, number, number][] = [
      [1, 0, TW / 2, 0, 0, TH / 2], [0, 1, 0, TH / 2, -TW / 2, 0], [-1, 0, -TW / 2, 0, 0, -TH / 2], [0, -1, 0, -TH / 2, TW / 2, 0],
    ];
    for (const [dx, dy, ax, ay, bx, by] of edges) {
      const n = this.tile(w, x + dx, y + dy);
      if (!n || isWater(n) || n.t === 'bridge') continue;
      ctx.strokeStyle = 'rgba(235,245,240,0.55)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx + ax * 0.82, cy + ay * 0.82);
      ctx.lineTo(cx + bx * 0.82, cy + by * 0.82);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(40,80,100,0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + ax * 0.6, cy + ay * 0.6);
      ctx.lineTo(cx + bx * 0.6, cy + by * 0.6);
      ctx.stroke();
    }
  }

  private texture(ctx: CanvasRenderingContext2D, w: WorldState, x: number, y: number, t: Tile, S: number) {
    const cx = isoX(x, y), cy = isoY(x, y);
    const r = (k: number) => hash01(x * 131 + k, y * 71 + k * 3, 9);
    ctx.save();
    this.diamond(ctx, cx, cy, 0.98);
    ctx.clip();
    if (t.t === 'grass' || t.t === 'meadow' || t.t === 'forest') {
      const winter = S === 3;
      const dark = winter ? 'rgba(128,112,80,0.75)' : rgb(shade(t.t === 'forest' ? FOREST_FLOOR[S] : GRASS[S], 0.8), 0.4);
      const light = winter ? 'rgba(160,140,96,0.6)' : rgb(shade(GRASS2[S], 1.1), 0.45);
      ctx.lineWidth = 1.1;
      if (winter) {
        // snow: soft blue-grey drift shadows, and the odd dry grass stalk poking through
        ctx.fillStyle = 'rgba(150,170,190,0.16)';
        ctx.beginPath(); ctx.ellipse(cx + (r(80) - 0.5) * TW * 0.5, cy + (r(90) - 0.5) * TH * 0.5, 12 + r(100) * 10, 4 + r(110) * 3, 0, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < (winter ? 3 : 9); i++) {
        const px = cx + (r(i) - 0.5) * TW * 0.8, py = cy + (r(i + 20) - 0.5) * TH * 0.8;
        ctx.strokeStyle = i % 3 ? dark : light;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + (r(i + 40) - 0.5) * 2, py - 3 - r(i + 60) * 2); ctx.stroke();
      }

    } else if (t.t === 'farmland') {
      // furrows run along x; crops vary with the season and soil
      const rows = 5;
      for (let i = 0; i < rows; i++) {
        const k = (i + 0.5) / rows - 0.5;
        const ax = cx + k * (TW / 2) - TW / 4 - 6, ay = cy + k * (TH / 2) - TH / 4 + 3;
        const bx = ax + TW / 2 + 12, by = ay + TH / 2 + 6;
        ctx.strokeStyle = rgb(shade(SOIL, 0.72), 0.8);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        const owned = t.owner >= 0;
        const growth = !owned ? 0.15 : [0.35, 0.95, 0.75, 0][S] * (0.6 + t.fert * 0.5);
        if (growth > 0.05) {
          const crop: RGB = S === 0 ? hex('#7fb54a') : S === 1 ? mix(hex('#8bb04a'), hex('#d8b04a'), 0.55) : hex('#d9a944');
          ctx.strokeStyle = rgb(crop);
          ctx.lineWidth = 2.2;
          for (let j = 0; j < 7; j++) {
            const f = (j + 0.5) / 7;
            const px = ax + (bx - ax) * f, py = ay + (by - ay) * f;
            if (px < cx - TW / 2 || px > cx + TW / 2) continue;
            const hgt = 2 + growth * 7 * (0.7 + r(i * 7 + j) * 0.5);
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 0.5, py - hgt); ctx.stroke();
            if (S === 1 || S === 2) { ctx.fillStyle = rgb(shade(crop, 1.12)); ctx.fillRect(px - 1, py - hgt - 1.5, 2.2, 2.5); }
          }
        }
      }
      if (S === 3) { ctx.fillStyle = rgb(SNOW, 0.55); ctx.fillRect(cx - TW / 2, cy - TH / 2, TW, TH); }
    } else if (t.t === 'rock' || t.t === 'ore') {
      for (let i = 0; i < 14; i++) {
        const px = cx + (r(i) - 0.5) * TW * 0.85, py = cy + (r(i + 9) - 0.5) * TH * 0.85;
        ctx.fillStyle = rgb(shade(ROCK, 0.7 + r(i + 30) * 0.5), 0.7);
        ctx.beginPath(); ctx.ellipse(px, py, 1.4 + r(i + 40) * 1.4, 0.9 + r(i + 50) * 0.7, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (S !== 3) {
        ctx.strokeStyle = rgb(shade(GRASS[S], 0.85), 0.7); ctx.lineWidth = 1.1;
        for (let i = 0; i < 4; i++) { const px = cx + (r(i + 70) - 0.5) * TW * 0.8, py = cy + (r(i + 80) - 0.5) * TH * 0.8; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 1, py - 4); ctx.moveTo(px + 1, py); ctx.lineTo(px + 2, py - 3.5); ctx.stroke(); }
      }
      if (S === 3) { ctx.fillStyle = rgb(SNOW, 0.5); ctx.fillRect(cx - TW / 2, cy - TH / 2, TW, TH / 2); }
    } else if (t.t === 'sand') {
      ctx.fillStyle = rgb(shade(SAND, 0.88), 0.5);
      for (let i = 0; i < 8; i++) ctx.fillRect(cx + (r(i) - 0.5) * TW * 0.8, cy + (r(i + 30) - 0.5) * TH * 0.8, 1.4, 1.4);
    }
    ctx.restore();
  }

  private way(ctx: CanvasRenderingContext2D, w: WorldState, x: number, y: number, t: Tile, S: number) {
    const cx = isoX(x, y), cy = isoY(x, y);
    if (t.t === 'bridge') {
      // planks across the water
      const alongX = isWay(this.tile(w, x - 1, y)) || isWay(this.tile(w, x + 1, y));
      const half = 0.36;
      const pts = alongX
        ? [[-0.5, -half], [0.5, -half], [0.5, half], [-0.5, half]]
        : [[-half, -0.5], [half, -0.5], [half, 0.5], [-half, 0.5]];
      ctx.beginPath();
      pts.forEach(([dx, dy], i) => { const px = isoX(x + dx, y + dy), py = isoY(x + dx, y + dy); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
      ctx.closePath();
      ctx.fillStyle = rgb(hex('#9a7550')); ctx.fill();
      ctx.strokeStyle = rgb(hex('#5e4430'), 0.7); ctx.lineWidth = 1;
      for (let i = 1; i < 6; i++) {
        const f = -0.5 + i / 6;
        const [a, b] = alongX ? [[f, -half], [f, half]] : [[-half, f], [half, f]];
        ctx.beginPath(); ctx.moveTo(isoX(x + a[0], y + a[1]), isoY(x + a[0], y + a[1])); ctx.lineTo(isoX(x + b[0], y + b[1]), isoY(x + b[0], y + b[1])); ctx.stroke();
      }
      return;
    }
    const col: RGB = t.t === 'road' ? ROAD : t.t === 'plaza' ? PLAZA : DIRT;
    const s = t.t === 'plaza' ? 1.04 : t.t === 'road' ? 0.7 : 0.52;
    // winter: packed snow mixed into the base colour (one tone, so overlapping road pieces never show seams)
    ctx.fillStyle = rgb(mix(shade(col, 0.97 + smooth(x, y, 4) * 0.04), SNOW, S === 3 && t.t !== 'plaza' ? 0.3 : 0));
    this.diamond(ctx, cx, cy, s, 0.6, x * 31 + y * 7);
    ctx.fill();
    if (t.t !== 'plaza') {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = this.tile(w, x + dx, y + dy);
        if (!isWay(n) && !(n && n.b >= 0 && t.t === 'path')) continue;
        const mx = isoX(x + dx * 0.5, y + dy * 0.5), my = isoY(x + dx * 0.5, y + dy * 0.5);
        this.diamond(ctx, mx, my, s, 0.4, x * 13 + y * 17 + dx * 5 + dy);
        ctx.fill();
      }
    }
    // cobbles / pebbles
    ctx.save();
    this.diamond(ctx, cx, cy, t.t === 'plaza' ? 1 : 0.95); ctx.clip();
    const r = (k: number) => hash01(x * 53 + k, y * 29 + k, 11);
    if (t.t === 'road' || t.t === 'plaza') {
      const stone = t.t === 'plaza' ? shade(COBBLE, 1.04) : COBBLE;
      for (let i = 0; i < (t.t === 'plaza' ? 16 : 9); i++) {
        const px = cx + (r(i) - 0.5) * TW * 0.9, py = cy + (r(i + 50) - 0.5) * TH * 0.9;
        ctx.fillStyle = rgb(shade(stone, 0.9 + r(i + 90) * 0.18), 0.8);
        ctx.beginPath(); ctx.ellipse(px, py, 3.2, 1.8, 0, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = rgb(shade(DIRT, 0.75), 0.6);
      for (let i = 0; i < 5; i++) ctx.fillRect(cx + (r(i) - 0.5) * TW * 0.5, cy + (r(i + 40) - 0.5) * TH * 0.5, 1.6, 1.2);
    }
    ctx.restore();
  }

  private details(ctx: CanvasRenderingContext2D, w: WorldState, x: number, y: number, t: Tile, S: number) {
    const cx = isoX(x, y), cy = isoY(x, y);
    const r = (k: number) => hash01(x * 17 + k, y * 23 + k, 13);
    if (t.b >= 0) return;
    if (t.deco === 1 && S !== 3) {
      const cols = S === 2 ? ['#d99a3a', '#c45d3a', '#e8d27a'] : ['#f4f1e6', '#f2cf4a', '#e98fb0', '#8fa6e8', '#f4f1e6'];
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = cols[Math.floor(r(i) * cols.length)];
        const px = cx + (r(i + 10) - 0.5) * TW * 0.6, py = cy + (r(i + 20) - 0.5) * TH * 0.6;
        ctx.beginPath(); ctx.arc(px, py - 2, 1.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (t.deco === 2 || t.t === 'rock' || t.t === 'ore') {
      const big = t.t === 'rock' || t.t === 'ore';
      const n = big ? (t.res > 30 && r(77) > 0.35 ? 2 : 1) : 1;
      for (let i = 0; i < n; i++) {
        const px = cx + (r(i + 30) - 0.5) * TW * (i ? 0.6 : 0.3), py = cy + (r(i + 40) - 0.5) * TH * 0.3 + (i ? 5 : 0);
        const sz = big ? (i ? 4 + r(i + 50) * 2.5 : 8 + r(i + 50) * 5 * Math.min(1, t.res / 60 + 0.4)) : 2.6 + r(i) * 2;
        const ore = t.t === 'ore' && i === 0;
        boulder(ctx, px, py, sz, x * 31 + y * 17 + i, ore ? mix(ROCK, hex('#9a5a3c'), 0.3) : shade(ROCK, 0.95 + r(i + 60) * 0.12), ore, S === 3);
      }
    }
    if (t.deco === 4) {
      ctx.strokeStyle = S === 3 ? '#a79c7c' : S === 2 ? '#a99a4c' : '#5f8a3a';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 6; i++) {
        const px = cx + (r(i) - 0.5) * TW * 0.5, py = cy + (r(i + 5) - 0.5) * TH * 0.5;
        const h = 6 + r(i + 9) * 6;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + 1, py - h * 0.6, px + (r(i + 2) - 0.5) * 4, py - h); ctx.stroke();
        if (i % 2 === 0 && S !== 3) { ctx.fillStyle = '#6b4a2a'; ctx.fillRect(px - 1, py - h * 0.8, 2, 4); }
      }
    }
    if (t.deco === 3) {
      const px = cx + (r(1) - 0.5) * 14, py = cy + (r(2) - 0.5) * 6;
      const g = S === 3 ? hex('#8a8f7c') : S === 2 ? hex('#a8873e') : hex('#5c8a3a');
      ctx.fillStyle = rgb(shade(g, 0.7)); ctx.beginPath(); ctx.ellipse(px, py, 9, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgb(g); ctx.beginPath(); ctx.arc(px - 3, py - 4, 5, 0, Math.PI * 2); ctx.arc(px + 3, py - 4, 5, 0, Math.PI * 2); ctx.arc(px, py - 7, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgb(shade(g, 1.2), 0.6); ctx.beginPath(); ctx.arc(px - 2, py - 8, 2.5, 0, Math.PI * 2); ctx.fill();
      if (S === 3) { ctx.fillStyle = rgb(SNOW); ctx.beginPath(); ctx.ellipse(px, py - 9, 6, 2.5, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    if (t.deco === 5 && S !== 3) {
      for (let i = 0; i < 3; i++) {
        const px = cx + (r(i) - 0.5) * 20, py = cy + (r(i + 3) - 0.5) * 8;
        ctx.fillStyle = '#efe6d4'; ctx.fillRect(px - 0.6, py - 3, 1.4, 3);
        ctx.fillStyle = '#c0412f'; ctx.beginPath(); ctx.ellipse(px, py - 3, 2.6, 1.6, 0, Math.PI, Math.PI * 2); ctx.fill();
      }
    }
    if (t.deco === 7) {
      const px = cx + (r(1) - 0.5) * 8, py = cy;
      ctx.fillStyle = '#6e4a2e'; ctx.beginPath(); ctx.ellipse(px, py, 5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(px - 5, py - 3, 10, 3);
      ctx.fillStyle = '#c9a57a'; ctx.beginPath(); ctx.ellipse(px, py - 3, 5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#9a7650'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.ellipse(px, py - 3, 2.5, 1.2, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }
}
