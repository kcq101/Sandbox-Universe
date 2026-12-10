/**
 * A painted plate of one building, as in a parish survey: the game's own sprite of it, set on a washed
 * sky and a patch of the season's ground, with a soft shadow. Cached per building look and size.
 */
import type { Building } from '../sim/types';
import { renderBuilding, buildingKey, renderTree } from '../render/sprites';

const cache = new Map<string, string>();

/** The bounding box of the non-transparent pixels in a canvas. */
function inkBounds(c: HTMLCanvasElement) {
  const w = c.width, h = c.height;
  const d = c.getContext('2d')!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 > x0 ? { x0, y0, x1: Math.min(w, x1 + 2), y1: Math.min(h, y1 + 2) } : { x0: 0, y0: 0, x1: w, y1: h };
}
const SKY = ['#dfe6d8', '#e4e7d6', '#eadfc8', '#e3e5e2'];
const GROUND = [['#8fa45a', '#6f8a43'], ['#97a656', '#7a8c3e'], ['#a99559', '#8a7440'], ['#e4e4dc', '#c7cbc4']];

export function buildingPlate(b: Building, season: number, cssW: number, cssH: number, dpr = Math.min(3, window.devicePixelRatio || 1)): string {
  const key = `${buildingKey(b, season)}|${b.removed ? 1 : 0}|${b.burning > 0 ? 1 : 0}|${cssW}x${cssH}@${dpr}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const W = Math.round(cssW * dpr), H = Math.round(cssH * dpr);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  let seed = b.id * 7919 + 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // a washed sky, lighter toward the horizon, with loose brush strokes
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, SKY[season]); sky.addColorStop(1, '#f1e8d0');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = rnd() < 0.5 ? 'rgba(255,252,238,0.35)' : 'rgba(120,140,140,0.08)';
    g.lineWidth = (6 + rnd() * 10) * dpr;
    const x = rnd() * W, y = rnd() * H * 0.55;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (40 + rnd() * 60) * dpr, y + (rnd() - 0.5) * 6 * dpr); g.stroke();
  }
  // the season's ground: a broad painted mound
  const [g0, g1] = GROUND[season];
  const gy = H * 0.72;
  const gr = g.createLinearGradient(0, gy - H * 0.1, 0, H);
  gr.addColorStop(0, g0); gr.addColorStop(1, g1);
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(0, gy + 6 * dpr);
  g.bezierCurveTo(W * 0.25, gy - 10 * dpr, W * 0.7, gy - 14 * dpr, W, gy + 2 * dpr);
  g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
  for (let i = 0; i < 40; i++) { // grass flecks
    g.strokeStyle = rnd() < 0.5 ? 'rgba(255,250,220,0.18)' : 'rgba(40,50,20,0.12)';
    g.lineWidth = 1.1 * dpr;
    const x = rnd() * W, y = gy + rnd() * (H - gy);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1.5 * dpr, y - 3.5 * dpr); g.stroke();
  }
  // the building itself, from the same renderer as the map
  try {
    const art = renderBuilding(b, season, 3);
    const src = art.canvas as HTMLCanvasElement;
    // crop to the drawn pixels so the building, not its empty margin, fills the plate
    let { x0, y0, x1, y1 } = inkBounds(src);
    const hub = b.kind === 'mill' && b.built && art.hub ? [(art.hub[0] - art.ox) * 3, (art.hub[1] - art.oy) * 3] : null;
    if (hub) { const L = 46 * 3; x0 = Math.min(x0, hub[0] - L); x1 = Math.max(x1, hub[0] + L); y0 = Math.min(y0, hub[1] - L); }
    const sw = x1 - x0, sh = y1 - y0;
    const scale = Math.min((W * 0.7) / sw, (H * 0.8) / sh);
    const dw = sw * scale, dh = sh * scale;
    const base = H * 0.9, dx = (W - dw) / 2, dy = base - dh;
    const sh0 = g.createRadialGradient(W / 2, base - 2 * dpr, 2, W / 2, base - 2 * dpr, dw * 0.55);
    sh0.addColorStop(0, 'rgba(30,25,10,0.32)'); sh0.addColorStop(1, 'rgba(30,25,10,0)');
    g.fillStyle = sh0; g.save(); g.translate(W / 2, base - 2 * dpr); g.scale(1, 0.22); g.translate(-W / 2, -(base - 2 * dpr));
    g.beginPath(); g.arc(W / 2, base - 2 * dpr, dw * 0.55, 0, Math.PI * 2); g.fill(); g.restore();
    // a tree or two of the valley behind it, at the building's own scale
    const k = 3 * scale; // world units to plate pixels
    const trees = [[-1, rnd()], [1, rnd()]].filter(([, r]) => r < 0.8);
    for (const [side, r] of trees) {
      const species = r < 0.15 ? 2 : r < 0.3 ? 3 : Math.floor(r * 10) % 2;
      const t = renderTree(species, season, Math.floor(r * 97), 0.85 + r * 0.2, 3);
      const tx = side < 0 ? dx - dw * 0.12 - 4 * dpr : dx + dw * 1.12 + 4 * dpr, ty = base - dh * 0.24;
      if (tx < W * 0.07 || tx > W * 0.93) continue;
      g.drawImage(t.canvas as CanvasImageSource, tx - t.ax * k, ty - t.ay * k, t.w * k, t.h * k);
    }
    if (b.removed) g.filter = 'grayscale(1) sepia(0.4) opacity(0.45)';
    g.drawImage(src, x0, y0, sw, sh, dx, dy, dw, dh);
    if (hub) { // the mill's sails, which the map turns separately
      g.save(); g.translate(dx + (hub[0] - x0) * scale, dy + (hub[1] - y0) * scale); g.scale(k, k);
      for (let i = 0; i < 4; i++) {
        g.save(); g.rotate(0.38 + (i * Math.PI) / 2);
        g.strokeStyle = '#5e4430'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -44); g.stroke();
        g.fillStyle = 'rgba(240,232,214,0.95)'; g.fillRect(1, -44, 9, 34);
        g.strokeStyle = 'rgba(94,68,48,0.6)'; g.lineWidth = 0.6;
        for (let j = 0; j < 5; j++) { g.beginPath(); g.moveTo(1, -44 + j * 7); g.lineTo(10, -44 + j * 7); g.stroke(); }
        g.restore();
      }
      g.fillStyle = '#4a3528'; g.beginPath(); g.arc(0, 0, 3, 0, Math.PI * 2); g.fill(); g.restore();
    }
    g.filter = 'none';
    if (b.burning > 0) {
      const f = g.createRadialGradient(W / 2, dy + dh * 0.35, 4, W / 2, dy + dh * 0.35, dw * 0.6);
      f.addColorStop(0, 'rgba(255,150,40,0.55)'); f.addColorStop(1, 'rgba(255,120,30,0)');
      g.fillStyle = f; g.fillRect(0, 0, W, H);
    }
  } catch { /* no art: the plate stays a landscape */ }
  // age the plate: warm the whole thing toward vellum and darken the rim
  g.fillStyle = 'rgba(236,225,196,0.16)'; g.fillRect(0, 0, W, H);
  const v = g.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
  v.addColorStop(0, 'rgba(60,40,15,0)'); v.addColorStop(1, 'rgba(60,40,15,0.28)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  const url = c.toDataURL('image/png');
  if (cache.size > 60) cache.clear();
  cache.set(key, url);
  return url;
}
