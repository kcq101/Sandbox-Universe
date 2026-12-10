// Procedural sprites: buildings (iso boxes with timber, windows, roofs and per-trade details) and trees.
import type { Building } from '../sim/types';
import { BUILD_COST } from '../sim/constants';
import { hash01 } from '../sim/rng';
import { TW, TH, isoX, isoY, rgb, shade, mix, hex, WALLS, ROOFS, THATCH, TIMBER, STONE_WALL, WOOD, WOOD_DARK, SNOW, CLOTH, type RGB } from './palette';

type Ctx = CanvasRenderingContext2D;
export type V3 = [number, number, number];
const P = (x: number, y: number, z: number): [number, number] => [isoX(x, y), isoY(x, y) - z];

function poly(ctx: Ctx, pts: V3[], fill: string, stroke?: string, lw = 1) {
  ctx.beginPath();
  pts.forEach((p, i) => { const [sx, sy] = P(p[0], p[1], p[2]); if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); });
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function line(ctx: Ctx, a: V3, b: V3, col: string, lw: number) {
  const [ax, ay] = P(...a), [bx, by] = P(...b);
  ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
}
function box(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, col: RGB, edge = true) {
  poly(ctx, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], rgb(shade(col, 0.82)));
  poly(ctx, [[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]], rgb(col));
  poly(ctx, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], rgb(shade(col, 1.12)), edge ? rgb(shade(col, 0.6), 0.35) : undefined, 0.6);
}
function cylinder(ctx: Ctx, x: number, y: number, r: number, z0: number, z1: number, col: RGB) {
  const [cx, cy0] = P(x, y, z0), [, cy1] = P(x, y, z1);
  const rx = r * TW * 0.5 * 1.41, ry = r * TH * 0.5 * 1.41;
  const g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  g.addColorStop(0, rgb(shade(col, 0.72))); g.addColorStop(0.6, rgb(col)); g.addColorStop(1, rgb(shade(col, 0.9)));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(cx, cy0, rx, ry, 0, 0, Math.PI); ctx.lineTo(cx - rx, cy1); ctx.ellipse(cx, cy1, rx, ry, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
  ctx.fillStyle = rgb(shade(col, 1.1)); ctx.beginPath(); ctx.ellipse(cx, cy1, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}

/** A soft light-to-dark gradient over a roof plane: brighter at the ridge, deeper at the eave. */
function sheen(ctx: Ctx, e0: V3, e1: V3, r1: V3, r0: V3) {
  const [ax, ay] = P((e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2, e0[2]);
  const [bx, by] = P((r0[0] + r1[0]) / 2, (r0[1] + r1[1]) / 2, r0[2]);
  const g = ctx.createLinearGradient(ax, ay, bx, by);
  g.addColorStop(0, 'rgba(30,15,5,0.16)'); g.addColorStop(0.55, 'rgba(255,240,220,0)'); g.addColorStop(1, 'rgba(255,240,220,0.14)');
  ctx.beginPath();
  [e0, e1, r1, r0].forEach((p, i) => { const [sx, sy] = P(p[0], p[1], p[2]); if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); });
  ctx.closePath(); ctx.fillStyle = g; ctx.fill();
}

function hull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

/** Ground shadow cast by a building, drawn in a layer beneath all objects. Sun from the upper right; `k` stretches it at dawn and dusk. */
export function drawBuildingShadow(ctx: Ctx, b: Building, k: number, alpha: number) {
  if (b.removed || alpha <= 0.01) return;
  let x0 = b.x - 0.44, y0 = b.y - 0.44, x1 = b.x + b.w - 0.56, y1 = b.y + b.h - 0.56;
  let hgt = b.kind === 'hall' ? 95 : b.kind === 'tavern' || b.style.floors === 2 ? 72 : 50;
  switch (b.kind) {
    case 'well': x0 += 0.12; x1 -= 0.12; y0 += 0.12; y1 -= 0.12; hgt = 40; break;
    case 'shrine': x0 += 0.2; x1 -= 0.2; y0 += 0.2; y1 -= 0.2; hgt = 44; break;
    case 'market': hgt = 28; break;
    case 'dock': return;
    case 'mill': x0 += 0.45; x1 -= 0.45; y0 += 0.45; y1 -= 0.45; hgt = 130; break;
    case 'mine': hgt = 26; break;
    case 'lumber': case 'quarry': x1 = x0 + (x1 - x0) * 0.6; y1 = y0 + (y1 - y0) * 0.65; hgt = 40; break;
  }
  if (!b.built) hgt *= Math.max(0.2, constructionProgress(b));
  const L = (hgt / 34) * k;
  const shift = [-0.16 * L, L];
  const corners: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pts: [number, number][] = [];
  for (const [x, y] of corners) { pts.push(P(x, y, 0)); pts.push(P(x + shift[0], y + shift[1], 0)); }
  const h = hull(pts);
  const cx = h.reduce((t, p) => t + p[0], 0) / h.length, cy = h.reduce((t, p) => t + p[1], 0) / h.length;
  for (const [grow, a] of [[1.05, 0.45], [1, 0.6]] as const) {
    ctx.beginPath();
    h.forEach(([x, y], i) => { const px = cx + (x - cx) * grow, py = cy + (y - cy) * grow; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.closePath();
    ctx.fillStyle = `rgba(28,36,22,${(alpha * a).toFixed(3)})`;
    ctx.fill();
  }
}

export interface BuildingArt {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ox: number; oy: number; w: number; h: number;
  windows: [number, number][];      // world-screen positions for night glow
  chimney: [number, number] | null; // smoke emitter
  hub: [number, number] | null;     // windmill hub
  key: string;
}

function makeCanvas(w: number, h: number) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c;
}

const wallHeight = (b: Building) => (b.kind === 'hall' ? 52 : b.kind === 'mill' ? 64 : b.style.floors === 2 ? 44 : b.kind === 'market' || b.kind === 'well' || b.kind === 'dock' ? 0 : 27);

export function buildingKey(b: Building, season: number): string {
  const prog = b.built ? 1 : constructionProgress(b);
  return `${b.kind}|${b.x},${b.y},${b.w},${b.h}|${b.door.x},${b.door.y}|${b.style.wall},${b.style.roof},${b.style.roofType},${b.style.floors}|${season}|${Math.round(b.condition * 4)}|${b.built ? 1 : 0}|${Math.round(prog * 6)}|${b.businessId < 0 && b.householdId < 0 ? 1 : 0}`;
}

export function constructionProgress(b: Building): number {
  if (b.built || !b.construction) return 1;
  const cost = BUILD_COST[b.kind] ?? { work: 2000, wood: 20, stone: 10 };
  return Math.max(0, Math.min(1, 1 - b.construction.workLeft / cost.work));
}

export function renderBuilding(b: Building, season: number, rs: number): BuildingArt {
  const X0 = b.x - 0.5 + 0.06, Y0 = b.y - 0.5 + 0.06, X1 = b.x + b.w - 0.5 - 0.06, Y1 = b.y + b.h - 0.5 - 0.06;
  const H = wallHeight(b);
  const extraTop = 70 + (b.kind === 'mill' ? 70 : 0) + (b.kind === 'hall' ? 40 : 0);
  const minX = isoX(X0 - 0.6, Y1 + 0.6) - 6, maxX = isoX(X1 + 0.6, Y0 - 0.6) + 6;
  const minY = isoY(X0, Y0) - H - extraTop, maxY = isoY(X1 + 0.6, Y1 + 0.6) + 8;
  const W = Math.ceil((maxX - minX) * rs), Hh = Math.ceil((maxY - minY) * rs);
  const canvas = makeCanvas(W, Hh);
  const ctx = (canvas as HTMLCanvasElement).getContext('2d') as Ctx;
  ctx.setTransform(rs, 0, 0, rs, -minX * rs, -minY * rs);
  const art: BuildingArt = { canvas, ox: minX, oy: minY, w: maxX - minX, h: maxY - minY, windows: [], chimney: null, hub: null, key: buildingKey(b, season) };
  drawBuilding(ctx, b, season, art, { X0, Y0, X1, Y1, H });
  return art;
}

interface Box { X0: number; Y0: number; X1: number; Y1: number; H: number }

function drawBuilding(ctx: Ctx, b: Building, season: number, art: BuildingArt, bx: Box) {
  const r = (k: number) => hash01(b.style.seed, k, 3);
  const { X0, Y0, X1, Y1 } = bx;
  if (!b.built) return drawConstruction(ctx, b, bx);
  switch (b.kind) {
    case 'well': return drawWell(ctx, b, season);
    case 'shrine': return drawShrine(ctx, b, season);
    case 'market': return drawStall(ctx, b, season);
    case 'dock': return drawDock(ctx, b);
    case 'mill': return drawMill(ctx, b, season, art, bx);
    case 'lumber': drawLumberYard(ctx, b, bx, season); break;
    case 'quarry': drawQuarry(ctx, b, bx); break;
    case 'mine': return drawMine(ctx, b, bx, season);
  }
  const stone = b.kind === 'smithy' || b.kind === 'quarry' || b.kind === 'hall';
  const wallCol: RGB = stone && b.kind !== 'hall' ? STONE_WALL : WALLS[b.style.wall % WALLS.length];
  const dmg = b.condition < 0.55;
  const wall = dmg ? shade(wallCol, 0.8) : wallCol;
  const H = bx.H;
  // shrink yards' main buildings
  let x0 = X0, y0 = Y0, x1 = X1, y1 = Y1;
  if (b.kind === 'lumber' || b.kind === 'quarry') { x1 = X0 + (X1 - X0) * 0.55; y1 = Y0 + (Y1 - Y0) * 0.6; }
  if (b.kind === 'farmhouse') { x1 = X0 + (X1 - X0) * 0.72; }
  // foundation
  box(ctx, x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, 0, 4, shade(STONE_WALL, 0.85), false);
  // walls
  poly(ctx, [[x0, y1, 3], [x1, y1, 3], [x1, y1, H], [x0, y1, H]], rgb(shade(wall, 0.84)));
  poly(ctx, [[x1, y1, 3], [x1, y0, 3], [x1, y0, H], [x1, y1, H]], rgb(wall));
  // wall texture
  if (stone) {
    for (let z = 7; z < H; z += 6) {
      line(ctx, [x0, y1, z], [x1, y1, z], rgb(shade(wall, 0.65), 0.35), 0.7);
      line(ctx, [x1, y1, z], [x1, y0, z], rgb(shade(wall, 0.7), 0.35), 0.7);
      for (let k = 0; k < 6; k++) {
        const f = ((k + (z / 6) % 2 * 0.5) / 6);
        line(ctx, [x0 + (x1 - x0) * f, y1, z], [x0 + (x1 - x0) * f, y1, z + 6], rgb(shade(wall, 0.65), 0.25), 0.6);
        line(ctx, [x1, y1 - (y1 - y0) * f, z], [x1, y1 - (y1 - y0) * f, z + 6], rgb(shade(wall, 0.7), 0.25), 0.6);
      }
    }
  } else if (b.kind === 'farmhouse' || b.kind === 'cottage' || r(1) < 0.5) {
    // half-timbering
    const tc = rgb(dmg ? shade(TIMBER, 0.8) : TIMBER);
    const floorsZ = b.style.floors === 2 || b.kind === 'hall' ? [3, H / 2, H] : [3, H];
    for (const z of floorsZ) { line(ctx, [x0, y1, z], [x1, y1, z], tc, 2); line(ctx, [x1, y1, z], [x1, y0, z], tc, 2); }
    const nL = Math.max(2, Math.round((x1 - x0) * 2.4)), nR = Math.max(2, Math.round((y1 - y0) * 2.4));
    for (let i = 0; i <= nL; i++) { const x = x0 + (x1 - x0) * (i / nL); line(ctx, [x, y1, 3], [x, y1, H], tc, i === 0 || i === nL ? 2.2 : 1.5); }
    for (let i = 0; i <= nR; i++) { const y = y1 - (y1 - y0) * (i / nR); line(ctx, [x1, y, 3], [x1, y, H], tc, i === 0 || i === nR ? 2.2 : 1.5); }
    if (r(2) < 0.6) for (let i = 0; i < nL; i += 2) { const xa = x0 + (x1 - x0) * (i / nL), xb = x0 + (x1 - x0) * ((i + 1) / nL); line(ctx, [xa, y1, 3], [xb, y1, floorsZ[1]], tc, 1.3); }
  } else {
    // clapboard
    for (let z = 7; z < H; z += 4) {
      line(ctx, [x0, y1, z], [x1, y1, z], rgb(shade(wall, 0.72), 0.45), 0.8);
      line(ctx, [x1, y1, z], [x1, y0, z], rgb(shade(wall, 0.78), 0.45), 0.8);
    }
  }
  // light & shade: soft shadow under the eaves, ambient occlusion at the foot, a sunlit corner
  for (const [a, h] of [[0.09, 10], [0.1, 4.5]] as const) {
    poly(ctx, [[x0, y1, H - h], [x1, y1, H - h], [x1, y1, H], [x0, y1, H]], `rgba(40,25,10,${a})`);
    poly(ctx, [[x1, y1, H - h], [x1, y0, H - h], [x1, y0, H], [x1, y1, H]], `rgba(40,25,10,${a * 0.8})`);
  }
  poly(ctx, [[x0, y1, 3], [x1, y1, 3], [x1, y1, 7.5], [x0, y1, 7.5]], 'rgba(40,25,10,0.1)');
  poly(ctx, [[x1, y1, 3], [x1, y0, 3], [x1, y0, 7.5], [x1, y1, 7.5]], 'rgba(40,25,10,0.07)');
  line(ctx, [x1, y1, 3.5], [x1, y1, H - 1], 'rgba(255,248,230,0.5)', 1.1);
  // window dressing varies from house to house
  const ws: WinStyle = {
    frame: stone ? rgb(TIMBER) : '#f3ead6',
    shutter: !stone && r(12) < 0.55 ? rgb(shade(CLOTH[Math.floor(r(14) * CLOTH.length)], 0.78)) : null,
    flowers: !stone && r(13) < 0.5 ? ['#e05a6a', '#f2cf4a', '#f4f1e6', '#9b6bd0'][Math.floor(r(15) * 4)] : null,
  };
  // windows and door
  const doorLeft = b.door.y === b.y + b.h, doorRight = b.door.x === b.x + b.w;
  const floors = b.style.floors === 2 || b.kind === 'hall' ? 2 : 1;
  const fh = (H - 3) / floors;
  const vacant = b.kind === 'shop' || (b.businessId < 0 && b.householdId < 0 && b.kind !== 'hall');
  const winL = Math.max(1, Math.round((x1 - x0) * 1.3)), winR = Math.max(1, Math.round((y1 - y0) * 1.3));
  for (let f = 0; f < floors; f++) {
    const zb = 3 + f * fh + fh * 0.38, zt = zb + Math.min(10, fh * 0.42);
    for (let i = 0; i < winL; i++) {
      const cx = x0 + (x1 - x0) * ((i + 0.5) / winL);
      if (f === 0 && doorLeft && Math.abs(cx - b.door.x) < 0.35) continue;
      window_(ctx, [cx - 0.11, y1, zb], [cx + 0.11, y1, zb], zt - zb, 'L', vacant, art, { ...ws, flowers: f === 0 ? ws.flowers : null });
    }
    for (let i = 0; i < winR; i++) {
      const cy = y0 + (y1 - y0) * ((i + 0.5) / winR);
      if (f === 0 && doorRight && Math.abs(cy - b.door.y) < 0.35) continue;
      window_(ctx, [x1, cy + 0.11, zb], [x1, cy - 0.11, zb], zt - zb, 'R', vacant, art, { ...ws, flowers: f === 0 ? ws.flowers : null });
    }
  }
  if (doorLeft) door(ctx, [b.door.x - 0.13, y1, 3], [b.door.x + 0.13, y1, 3], Math.min(20, H - 5), b, 'L');
  if (doorRight) door(ctx, [x1, b.door.y + 0.13, 3], [x1, b.door.y - 0.13, 3], Math.min(20, H - 5), b, 'R');
  // trade details on the facade
  if (b.kind === 'store') awning(ctx, x0, y1, x1, H * 0.62, r);
  if (b.kind === 'tavern' || b.kind === 'bakery' || b.kind === 'smithy' || b.kind === 'carpentry' || b.kind === 'store') sign(ctx, b, x1, y1, H);
  if (b.kind === 'smithy') { forgeGlow(ctx, x1, y0, y1); }
  // roof
  const roofCol = b.style.roofType === 'thatch' ? THATCH : ROOFS[b.style.roof % ROOFS.length];
  roof(ctx, b, { X0: x0, Y0: y0, X1: x1, Y1: y1, H }, dmg ? shade(roofCol, 0.82) : roofCol, season, art, r);
  if (dmg) {
    ctx.fillStyle = 'rgba(35,25,20,0.55)';
    const [hx, hy] = P(x0 + (x1 - x0) * 0.6, y0 + (y1 - y0) * 0.5, H + 8);
    ctx.beginPath(); ctx.ellipse(hx, hy, 7, 3.5, 0.3, 0, Math.PI * 2); ctx.fill();
  }
  if (b.kind === 'hall') cupola(ctx, x0, y0, x1, y1, H, season);
  if (b.kind === 'tavern') tavernYard(ctx, b, x0, y1, x1);
  if (b.kind === 'farmhouse') farmYard(ctx, b, bx, x1, season);
  if (b.kind === 'shop' || vacant) boardSign(ctx, b, x1, y1, H);
}

interface WinStyle { frame: string; shutter: string | null; flowers: string | null }

function window_(ctx: Ctx, a: V3, b: V3, h: number, side: 'L' | 'R', boarded: boolean, art: BuildingArt, st?: WinStyle) {
  const frame = st?.frame ?? rgb(TIMBER);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (st?.shutter && !boarded) {
    const k = 0.62;
    poly(ctx, [[a[0] - dx * k, a[1] - dy * k, a[2] - 0.5], [a[0], a[1], a[2] - 0.5], [a[0], a[1], a[2] + h + 0.5], [a[0] - dx * k, a[1] - dy * k, a[2] + h + 0.5]], st.shutter, rgb(TIMBER, 0.8), 0.6);
    poly(ctx, [[b[0], b[1], b[2] - 0.5], [b[0] + dx * k, b[1] + dy * k, b[2] - 0.5], [b[0] + dx * k, b[1] + dy * k, b[2] + h + 0.5], [b[0], b[1], b[2] + h + 0.5]], st.shutter, rgb(TIMBER, 0.8), 0.6);
  }
  poly(ctx, [a, b, [b[0], b[1], b[2] + h], [a[0], a[1], a[2] + h]], boarded ? rgb(hex('#7d6448')) : side === 'L' ? '#34465a' : '#40566d', frame, 1.8);
  if (boarded) { line(ctx, a, [b[0], b[1], b[2] + h], rgb(hex('#5e4430')), 1.2); line(ctx, [a[0], a[1], a[2] + h * 0.6], [b[0], b[1], b[2] + h * 0.2], rgb(hex('#5e4430')), 1.2); return; }
  // sky reflection and pane bars
  poly(ctx, [[a[0] + dx * 0.15, a[1] + dy * 0.15, a[2] + h * 0.55], [a[0] + dx * 0.55, a[1] + dy * 0.55, a[2] + h], [a[0] + dx * 0.8, a[1] + dy * 0.8, a[2] + h], [a[0] + dx * 0.25, a[1] + dy * 0.25, a[2] + h * 0.3]], 'rgba(200,225,240,0.32)');
  const m: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]];
  line(ctx, m, [m[0], m[1], m[2] + h], frame, 0.9);
  line(ctx, [a[0], a[1], a[2] + h / 2], [b[0], b[1], b[2] + h / 2], frame, 0.9);
  // sill, and sometimes a flower box
  line(ctx, [a[0] - dx * 0.1, a[1] - dy * 0.1, a[2] - 1], [b[0] + dx * 0.1, b[1] + dy * 0.1, b[2] - 1], '#efe4cc', 1.8);
  if (st?.flowers) {
    const out = side === 'L' ? [0, 0.08] : [0.08, 0];
    const p0: V3 = [a[0] + out[0], a[1] + out[1], a[2] - 4.5], p1: V3 = [b[0] + out[0], b[1] + out[1], b[2] - 4.5];
    poly(ctx, [p0, p1, [p1[0], p1[1], p1[2] + 3], [p0[0], p0[1], p0[2] + 3]], '#7a5232');
    for (let i = 0; i < 4; i++) {
      const f = (i + 0.5) / 4;
      const [fx, fy] = P(p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f, p0[2] + 4);
      ctx.fillStyle = i % 2 ? '#5f8a3a' : st.flowers; ctx.beginPath(); ctx.arc(fx, fy, 1.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  const c = P((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] + h / 2);
  art.windows.push(c);
}

function door(ctx: Ctx, a: V3, b: V3, h: number, bd: Building, side: 'L' | 'R') {
  const col = mix(hex('#6e4a2e'), CLOTH[bd.style.seed % CLOTH.length], 0.3);
  poly(ctx, [a, b, [b[0], b[1], b[2] + h], [a[0], a[1], a[2] + h]], rgb(side === 'L' ? shade(col, 0.85) : col), rgb(TIMBER), 1.4);
  // arch & knob
  const [kx, ky] = P(a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75, a[2] + h * 0.45);
  ctx.fillStyle = '#d9b44a'; ctx.beginPath(); ctx.arc(kx, ky, 1, 0, Math.PI * 2); ctx.fill();
  // step
  const s0: V3 = [a[0], a[1], 0], s1: V3 = [b[0], b[1], 0];
  const off = side === 'L' ? [0, 0.12] : [0.12, 0];
  poly(ctx, [[s0[0], s0[1], 3], [s1[0], s1[1], 3], [s1[0] + off[0], s1[1] + off[1], 3], [s0[0] + off[0], s0[1] + off[1], 3]], rgb(hex('#bdb2a0')));
}

function roof(ctx: Ctx, b: Building, bx: Box, col: RGB, season: number, art: BuildingArt, r: (k: number) => number) {
  const { X0, Y0, X1, Y1, H } = bx;
  const o = b.style.roofType === 'thatch' ? 0.22 : 0.16;
  const along = X1 - X0 >= Y1 - Y0; // ridge parallel to x
  const span = along ? Y1 - Y0 : X1 - X0;
  const R = 12 + span * 15 + (b.style.roofType === 'thatch' ? 4 : 0);
  const thatch = b.style.roofType === 'thatch';
  const hip = b.style.roofType === 'hip';
  const lines = (pts: V3[], base: RGB) => {
    // shingle rows parallel to the eave
    const n = thatch ? 7 : 6;
    for (let i = 1; i < n; i++) {
      const f = i / n;
      const a: V3 = [pts[0][0] + (pts[3][0] - pts[0][0]) * f, pts[0][1] + (pts[3][1] - pts[0][1]) * f, pts[0][2] + (pts[3][2] - pts[0][2]) * f];
      const c: V3 = [pts[1][0] + (pts[2][0] - pts[1][0]) * f, pts[1][1] + (pts[2][1] - pts[1][1]) * f, pts[1][2] + (pts[2][2] - pts[1][2]) * f];
      line(ctx, a, c, rgb(shade(base, thatch ? 0.78 : 0.72), 0.55), thatch ? 1.4 : 0.9);
    }
  };
  const snowy = season === 3;
  const S = (c: RGB, k: number) => rgb(snowy ? mix(shade(c, k), SNOW, 0.72) : shade(c, k));
  if (along) {
    const Ym = (Y0 + Y1) / 2;
    const d = hip ? Math.min((Y1 - Y0) / 2, (X1 - X0) / 3) : 0;
    const back: V3[] = [[X0 - o, Y0 - o, H], [X1 + o, Y0 - o, H], [X1 + o - d, Ym, H + R], [X0 - o + d, Ym, H + R]];
    const front: V3[] = [[X0 - o, Y1 + o, H], [X1 + o, Y1 + o, H], [X1 + o - d, Ym, H + R], [X0 - o + d, Ym, H + R]];
    poly(ctx, back, S(col, 0.72));
    if (hip) {
      poly(ctx, [[X1 + o, Y0 - o, H], [X1 + o, Y1 + o, H], [X1 + o - d, Ym, H + R]], S(col, 1.06));
    } else {
      poly(ctx, [[X1, Y0, H], [X1, Y1, H], [X1, Ym, H + R - 2]], rgb(shade(WALLS[b.style.wall % WALLS.length], 0.95)), rgb(TIMBER), 1.5);
      const [wx, wy] = P(X1, Ym, H + R * 0.35);
      ctx.fillStyle = '#3d4c5c'; ctx.fillRect(wx - 1.5, wy - 3, 3, 5);
      art.windows.push([wx, wy]);
    }
    poly(ctx, front.map((p) => [p[0], p[1], p[2]] as V3), S(col, 0.92), rgb(shade(col, 0.55), 0.5), 1);
    lines([front[0], front[1], front[2], front[3]], col);
    sheen(ctx, front[0], front[1], front[2], front[3]);
    const fasc = rgb(shade(col, 0.48));
    poly(ctx, [[X0 - o, Y1 + o, H], [X1 + o, Y1 + o, H], [X1 + o, Y1 + o, H - 2.6], [X0 - o, Y1 + o, H - 2.6]], fasc);
    if (hip) poly(ctx, [[X1 + o, Y1 + o, H], [X1 + o, Y0 - o, H], [X1 + o, Y0 - o, H - 2.6], [X1 + o, Y1 + o, H - 2.6]], rgb(shade(col, 0.58)));
    else {
      poly(ctx, [[X1 + o, Y1 + o, H], [X1 + o, Ym, H + R], [X1 + o, Ym, H + R - 2.6], [X1 + o, Y1 + o, H - 2.6]], rgb(shade(col, 0.58)));
      poly(ctx, [[X1 + o, Y0 - o, H], [X1 + o, Ym, H + R], [X1 + o, Ym, H + R - 2.6], [X1 + o, Y0 - o, H - 2.6]], rgb(shade(col, 0.58)));
    }
    line(ctx, [X0 - o + d, Ym, H + R], [X1 + o - d, Ym, H + R], rgb(shade(col, 0.6)), thatch ? 3 : 2);
    if (!hip) { line(ctx, [X1 + o, Y1 + o, H], [X1 + o, Ym, H + R], rgb(shade(col, 0.6)), 1.6); line(ctx, [X1 + o, Y0 - o, H], [X1 + o, Ym, H + R], rgb(shade(col, 0.6)), 1.2); }
    if (snowy) poly(ctx, [[X0 - o + d, Ym - 0.05, H + R + 1], [X1 + o - d, Ym - 0.05, H + R + 1], [X1 + o - d * 0.8, Ym + 0.25, H + R - 4], [X0 - o + d * 0.8, Ym + 0.25, H + R - 4]], rgb(SNOW));
  } else {
    const Xm = (X0 + X1) / 2;
    const d = hip ? Math.min((X1 - X0) / 2, (Y1 - Y0) / 3) : 0;
    const back: V3[] = [[X0 - o, Y0 - o, H], [X0 - o, Y1 + o, H], [Xm, Y1 + o - d, H + R], [Xm, Y0 - o + d, H + R]];
    const right: V3[] = [[X1 + o, Y1 + o, H], [X1 + o, Y0 - o, H], [Xm, Y0 - o + d, H + R], [Xm, Y1 + o - d, H + R]];
    poly(ctx, back, S(col, 0.72));
    if (hip) poly(ctx, [[X0 - o, Y1 + o, H], [X1 + o, Y1 + o, H], [Xm, Y1 + o - d, H + R]], S(col, 0.88));
    else {
      poly(ctx, [[X0, Y1, H], [X1, Y1, H], [Xm, Y1, H + R - 2]], rgb(shade(WALLS[b.style.wall % WALLS.length], 0.84)), rgb(TIMBER), 1.5);
      const [wx, wy] = P(Xm, Y1, H + R * 0.35);
      ctx.fillStyle = '#3d4c5c'; ctx.fillRect(wx - 1.5, wy - 3, 3, 5);
      art.windows.push([wx, wy]);
    }
    poly(ctx, right, S(col, 1.04), rgb(shade(col, 0.55), 0.5), 1);
    lines([right[0], right[1], right[2], right[3]], col);
    sheen(ctx, right[0], right[1], right[2], right[3]);
    poly(ctx, [[X1 + o, Y1 + o, H], [X1 + o, Y0 - o, H], [X1 + o, Y0 - o, H - 2.6], [X1 + o, Y1 + o, H - 2.6]], rgb(shade(col, 0.58)));
    if (hip) poly(ctx, [[X0 - o, Y1 + o, H], [X1 + o, Y1 + o, H], [X1 + o, Y1 + o, H - 2.6], [X0 - o, Y1 + o, H - 2.6]], rgb(shade(col, 0.48)));
    else {
      poly(ctx, [[X0 - o, Y1 + o, H], [Xm, Y1 + o, H + R], [Xm, Y1 + o, H + R - 2.6], [X0 - o, Y1 + o, H - 2.6]], rgb(shade(col, 0.48)));
      poly(ctx, [[Xm, Y1 + o, H + R], [X1 + o, Y1 + o, H], [X1 + o, Y1 + o, H - 2.6], [Xm, Y1 + o, H + R - 2.6]], rgb(shade(col, 0.48)));
    }
    line(ctx, [Xm, Y0 - o + d, H + R], [Xm, Y1 + o - d, H + R], rgb(shade(col, 0.6)), thatch ? 3 : 2);
    if (!hip) line(ctx, [X0 - o, Y1 + o, H], [Xm, Y1 + o, H + R], rgb(shade(col, 0.6)), 1.6);
    if (snowy) poly(ctx, [[Xm - 0.05, Y0 - o + d, H + R + 1], [Xm - 0.05, Y1 + o - d, H + R + 1], [Xm + 0.25, Y1 + o - d * 0.8, H + R - 4], [Xm + 0.25, Y0 - o + d * 0.8, H + R - 4]], rgb(SNOW));
  }
  // chimney
  const wantsChimney = b.kind === 'bakery' || b.kind === 'smithy' || b.kind === 'tavern' || b.kind === 'hall' || ((b.kind === 'house' || b.kind === 'cottage' || b.kind === 'farmhouse') && r(7) < 0.75);
  if (wantsChimney) {
    const cx = along ? X0 + (X1 - X0) * (0.2 + r(8) * 0.15) : (X0 + X1) / 2 - 0.15;
    const cy = along ? (Y0 + Y1) / 2 - 0.15 : Y0 + (Y1 - Y0) * (0.2 + r(8) * 0.15);
    const top = H + R + 7;
    box(ctx, cx - 0.1, cy - 0.1, cx + 0.1, cy + 0.1, H + R * 0.4, top, b.kind === 'smithy' ? shade(STONE_WALL, 0.7) : hex('#8f5b45'));
    art.chimney = P(cx, cy, top + 2);
  }
}

function sign(ctx: Ctx, b: Building, x1: number, y1: number, H: number) {
  const [sx, sy] = P(x1 + 0.05, y1 - 0.12, Math.min(H - 6, 20));
  ctx.strokeStyle = rgb(WOOD_DARK); ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 8, sy + 4); ctx.stroke();
  ctx.fillStyle = '#efe2c6'; ctx.strokeStyle = rgb(WOOD_DARK);
  ctx.beginPath(); ctx.roundRect(sx + 3, sy + 4, 9, 7, 1.5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = b.kind === 'bakery' ? '#b97a3a' : b.kind === 'tavern' ? '#a8443a' : b.kind === 'smithy' ? '#4b4f57' : b.kind === 'carpentry' ? '#7a5a3a' : '#3d6f99';
  ctx.beginPath(); ctx.ellipse(sx + 7.5, sy + 7.5, 2.6, 1.8, 0, 0, Math.PI * 2); ctx.fill();
}

function awning(ctx: Ctx, x0: number, y1: number, x1: number, z: number, r: (k: number) => number) {
  const n = 6;
  const c1 = rgb(CLOTH[Math.floor(r(11) * CLOTH.length)]), c2 = '#f2ead8';
  for (let i = 0; i < n; i++) {
    const a = x0 + (x1 - x0) * (i / n), b = x0 + (x1 - x0) * ((i + 1) / n);
    poly(ctx, [[a, y1, z], [b, y1, z], [b, y1 + 0.32, z - 7], [a, y1 + 0.32, z - 7]], i % 2 ? c1 : c2);
  }
}

function forgeGlow(ctx: Ctx, x1: number, y0: number, y1: number) {
  const ym = (y0 + y1) / 2;
  poly(ctx, [[x1, ym - 0.2, 4], [x1, ym + 0.2, 4], [x1, ym + 0.2, 13], [x1, ym - 0.2, 13]], '#2a1a12');
  const [gx, gy] = P(x1, ym, 8);
  const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, 7);
  g.addColorStop(0, 'rgba(255,170,70,0.95)'); g.addColorStop(1, 'rgba(255,90,30,0)');
  ctx.fillStyle = g; ctx.fillRect(gx - 8, gy - 8, 16, 16);
  // anvil
  box(ctx, x1 + 0.25, ym + 0.2, x1 + 0.45, ym + 0.42, 0, 6, hex('#4b4f57'));
}

function cupola(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, H: number, season: number) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const span = Math.min(x1 - x0, y1 - y0);
  const top = H + 12 + span * 15;
  box(ctx, cx - 0.22, cy - 0.22, cx + 0.22, cy + 0.22, top - 6, top + 12, hex('#efe2c6'));
  poly(ctx, [[cx - 0.08, cy + 0.22, top + 2], [cx + 0.08, cy + 0.22, top + 2], [cx + 0.08, cy + 0.22, top + 9], [cx - 0.08, cy + 0.22, top + 9]], '#3a2a22');
  poly(ctx, [[cx - 0.3, cy - 0.3, top + 12], [cx + 0.3, cy - 0.3, top + 12], [cx, cy, top + 26]], season === 3 ? '#e8eef2' : '#5d6f86');
  poly(ctx, [[cx + 0.3, cy - 0.3, top + 12], [cx + 0.3, cy + 0.3, top + 12], [cx, cy, top + 26]], season === 3 ? '#f4f7f9' : '#6f839c');
  poly(ctx, [[cx - 0.3, cy + 0.3, top + 12], [cx + 0.3, cy + 0.3, top + 12], [cx, cy, top + 26]], season === 3 ? '#dde4ea' : '#53647a');
  // flag
  line(ctx, [cx, cy, top + 26], [cx, cy, top + 40], '#4a3a2a', 1.2);
  const [fx, fy] = P(cx, cy, top + 40);
  ctx.fillStyle = '#b4573d'; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + 11, fy + 3); ctx.lineTo(fx, fy + 6); ctx.fill();
}

function tavernYard(ctx: Ctx, b: Building, x0: number, y1: number, x1: number) {
  // barrels and a table by the door
  for (let i = 0; i < 2; i++) cylinder(ctx, x0 + 0.25 + i * 0.28, y1 + 0.3, 0.1, 0, 9, hex('#8a5a3a'));
  box(ctx, x1 - 0.7, y1 + 0.35, x1 - 0.25, y1 + 0.6, 6, 8, hex('#a07850'));
  line(ctx, [x1 - 0.48, y1 + 0.47, 0], [x1 - 0.48, y1 + 0.47, 6], '#6e4a2e', 1.5);
  // lanterns
  const [lx, ly] = P(x1, y1 - 0.05, 20);
  ctx.fillStyle = '#f3c862'; ctx.fillRect(lx - 1.5, ly, 3, 4);
  void b;
}

function farmYard(ctx: Ctx, b: Building, bx: Box, xh: number, season: number) {
  // hay bales and a short fence beside the farmhouse
  const { X1, Y0, Y1 } = bx;
  const ym = (Y0 + Y1) / 2;
  if (season !== 3) for (let i = 0; i < 2; i++) cylinder(ctx, xh + 0.35, ym - 0.2 + i * 0.4, 0.13, 0, 8, hex('#d9b25a'));
  for (let i = 0; i <= 4; i++) {
    const y = Y0 + (Y1 - Y0) * (i / 4);
    line(ctx, [X1 + 0.05, y, 0], [X1 + 0.05, y, 8], rgb(WOOD_DARK), 1.4);
  }
  line(ctx, [X1 + 0.05, Y0, 6], [X1 + 0.05, Y1, 6], rgb(WOOD), 1.2);
  line(ctx, [X1 + 0.05, Y0, 3], [X1 + 0.05, Y1, 3], rgb(WOOD), 1.2);
  void b;
}

function boardSign(ctx: Ctx, b: Building, x1: number, y1: number, H: number) {
  if (b.kind !== 'shop') return;
  const [sx, sy] = P(x1 + 0.02, y1 - 0.4, H * 0.55);
  ctx.fillStyle = '#efe2c6'; ctx.strokeStyle = '#5e4430'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(sx - 7, sy - 4, 14, 7, 1); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5e4430'; ctx.font = 'bold 4px sans-serif'; ctx.fillText('TO LET', sx - 6.2, sy + 1.5);
}

function drawConstruction(ctx: Ctx, b: Building, bx: Box) {
  const p = constructionProgress(b);
  const { X0, Y0, X1, Y1 } = bx;
  const H = Math.max(18, bx.H || 26);
  // footing
  box(ctx, X0, Y0, X1, Y1, 0, 3, shade(STONE_WALL, 0.85), false);
  // partial walls
  if (p > 0.05) {
    const z = 3 + (H - 3) * Math.min(1, p * 1.2);
    poly(ctx, [[X0, Y1, 3], [X1, Y1, 3], [X1, Y1, z], [X0, Y1, z]], rgb(shade(hex('#c9a77a'), 0.84)));
    poly(ctx, [[X1, Y1, 3], [X1, Y0, 3], [X1, Y0, z], [X1, Y1, z]], rgb(hex('#c9a77a')));
    for (let z2 = 6; z2 < z; z2 += 5) { line(ctx, [X0, Y1, z2], [X1, Y1, z2], 'rgba(90,60,40,0.35)', 0.8); line(ctx, [X1, Y1, z2], [X1, Y0, z2], 'rgba(90,60,40,0.35)', 0.8); }
  }
  // scaffolding
  const sc = rgb(hex('#8b6a45'));
  for (const [x, y] of [[X0 - 0.1, Y1 + 0.1], [X1 + 0.1, Y1 + 0.1], [X1 + 0.1, Y0 - 0.1], [(X0 + X1) / 2, Y1 + 0.1], [X1 + 0.1, (Y0 + Y1) / 2]] as [number, number][]) line(ctx, [x, y, 0], [x, y, H + 10], sc, 1.6);
  for (const z of [H * 0.45, H + 4]) { line(ctx, [X0 - 0.1, Y1 + 0.1, z], [X1 + 0.1, Y1 + 0.1, z], sc, 1.6); line(ctx, [X1 + 0.1, Y1 + 0.1, z], [X1 + 0.1, Y0 - 0.1, z], sc, 1.6); }
  line(ctx, [X0 - 0.1, Y1 + 0.1, 0], [(X0 + X1) / 2, Y1 + 0.1, H * 0.45], sc, 1.2);
  // materials
  for (let i = 0; i < 3; i++) box(ctx, X1 + 0.3, Y1 - 0.2 - i * 0.12, X1 + 0.75, Y1 - 0.1 - i * 0.12, i * 2.5, i * 2.5 + 2.5, hex('#a5784a'));
  box(ctx, X0 + 0.1, Y1 + 0.25, X0 + 0.45, Y1 + 0.55, 0, 5, STONE_WALL);
}

function drawWell(ctx: Ctx, b: Building, season: number) {
  const x = b.x, y = b.y;
  cylinder(ctx, x, y, 0.32, 0, 11, STONE_WALL);
  const [cx, cy] = P(x, y, 11);
  ctx.fillStyle = '#2b3d4a'; ctx.beginPath(); ctx.ellipse(cx, cy, 13, 6.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(120,170,200,0.6)'; ctx.beginPath(); ctx.ellipse(cx, cy + 1, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
  line(ctx, [x - 0.28, y, 10], [x - 0.28, y, 34], rgb(WOOD_DARK), 2.4);
  line(ctx, [x + 0.28, y, 10], [x + 0.28, y, 34], rgb(WOOD_DARK), 2.4);
  line(ctx, [x - 0.28, y, 30], [x + 0.28, y, 30], rgb(WOOD), 1.6);
  poly(ctx, [[x - 0.45, y - 0.4, 33], [x + 0.45, y - 0.4, 33], [x + 0.45, y, 42], [x - 0.45, y, 42]], season === 3 ? '#e8eef2' : rgb(shade(hex('#9c4a35'), 0.8)));
  poly(ctx, [[x - 0.45, y + 0.4, 33], [x + 0.45, y + 0.4, 33], [x + 0.45, y, 42], [x - 0.45, y, 42]], season === 3 ? '#f4f7f9' : rgb(hex('#b4573d')));
  const [bx2, by2] = P(x, y, 20);
  ctx.fillStyle = '#7a5a3a'; ctx.fillRect(bx2 - 2.5, by2, 5, 5);
  ctx.strokeStyle = '#4a3a2a'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(bx2, by2); ctx.lineTo(bx2, by2 - 10); ctx.stroke();
}

/** A standing stone on a stepped plinth, carved with a gilded spiral, with candles and offerings. */
function drawShrine(ctx: Ctx, b: Building, season: number) {
  const x = b.x, y = b.y;
  box(ctx, x - 0.44, y - 0.44, x + 0.44, y + 0.44, 0, 4, shade(STONE_WALL, 0.9));
  box(ctx, x - 0.3, y - 0.3, x + 0.3, y + 0.3, 4, 9, STONE_WALL);
  // the stone: tapering as it rises, the lit side to the right
  const bs = 0.15, tp = 0.09, z0 = 9, z1 = 46;
  const stone = hex('#a9a49a');
  poly(ctx, [[x - bs, y + bs, z0], [x + bs, y + bs, z0], [x + tp, y + tp, z1], [x - tp, y + tp, z1]], rgb(shade(stone, 0.78)), 'rgba(40,35,30,0.45)', 0.8);
  poly(ctx, [[x + bs, y + bs, z0], [x + bs, y - bs, z0], [x + tp, y - tp, z1], [x + tp, y + tp, z1]], rgb(stone), 'rgba(40,35,30,0.45)', 0.8);
  poly(ctx, [[x - tp, y - tp, z1], [x + tp, y - tp, z1], [x + tp, y + tp, z1], [x - tp, y + tp, z1]], season === 3 ? '#eef3f5' : rgb(shade(stone, 1.15)));
  // gilded spiral on the front face
  const [sx, sy] = P(x, y + bs * 0.9, 26);
  ctx.strokeStyle = '#e2b84a'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) { const t = i / 28, a = t * Math.PI * 4.2, r = 0.6 + t * 4.2; const px = sx + Math.cos(a) * r, py = sy + Math.sin(a) * r * 0.9; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.stroke();
  // candles at the front corners, and flowers left as offerings
  for (const [cx, cy] of [[x - 0.22, y + 0.24], [x + 0.24, y - 0.22]] as const) {
    line(ctx, [cx, cy, 9], [cx, cy, 15], '#f1e7cf', 2.2);
    const [fx, fy] = P(cx, cy, 17);
    ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.ellipse(fx, fy, 1.4, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (season !== 3) {
    const cols = ['#e86f8a', '#f2cf4a', '#ffffff', '#b48ae8'];
    for (let i = 0; i < 5; i++) { const [fx, fy] = P(x - 0.25 + i * 0.1, y + 0.36, 4.5); ctx.fillStyle = cols[i % 4]; ctx.beginPath(); ctx.arc(fx, fy, 1.5, 0, Math.PI * 2); ctx.fill(); }
  }
}

function drawStall(ctx: Ctx, b: Building, season: number) {
  const x = b.x, y = b.y;
  const r = (k: number) => hash01(b.style.seed, k);
  const x0 = x - 0.38, x1 = x + 0.38, y0 = y - 0.38, y1 = y + 0.38;
  for (const [px, py] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) line(ctx, [px, py, 0], [px, py, 26], rgb(WOOD_DARK), 1.8);
  box(ctx, x0 + 0.05, y0 + 0.3, x1 - 0.05, y1, 0, 10, WOOD);
  // goods in crates
  const goods = ['#d9a944', '#c0412f', '#7fb54a', '#e07b3a', '#a8432a', '#f2cf4a'];
  for (let i = 0; i < 4; i++) {
    const gx = x0 + 0.12 + i * 0.17;
    const [px, py] = P(gx, y1 - 0.1, 11);
    ctx.fillStyle = goods[Math.floor(r(i) * goods.length)];
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(px + (k % 2) * 3 - 1.5, py - Math.floor(k / 2) * 2, 1.7, 0, Math.PI * 2); ctx.fill(); }
  }
  // striped canopy
  const c1 = rgb(CLOTH[Math.floor(r(9) * CLOTH.length)]);
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = x0 - 0.06 + (x1 - x0 + 0.12) * (i / n), bb = x0 - 0.06 + (x1 - x0 + 0.12) * ((i + 1) / n);
    poly(ctx, [[a, y0 - 0.06, 30], [bb, y0 - 0.06, 30], [bb, y1 + 0.1, 24], [a, y1 + 0.1, 24]], season === 3 ? (i % 2 ? '#e8eef2' : c1) : i % 2 ? '#f4ecd8' : c1);
  }
  poly(ctx, [[x1 + 0.06, y0 - 0.06, 30], [x1 + 0.06, y1 + 0.1, 24], [x1 + 0.06, y1 + 0.1, 21], [x1 + 0.06, y0 - 0.06, 27]], c1);
}

function drawDock(ctx: Ctx, b: Building) {
  const x0 = b.x - 0.5, y0 = b.y - 0.5, x1 = b.x + b.w - 0.5, y1 = b.y + b.h - 0.5;
  const along = b.w > b.h;
  const pts: V3[] = along ? [[x0 - 0.5, y0 + 0.18, 4], [x1, y0 + 0.18, 4], [x1, y1 - 0.18, 4], [x0 - 0.5, y1 - 0.18, 4]] : [[x0 + 0.18, y0 - 0.5, 4], [x1 - 0.18, y0 - 0.5, 4], [x1 - 0.18, y1, 4], [x0 + 0.18, y1, 4]];
  for (const p of pts) line(ctx, [p[0], p[1], -6], [p[0], p[1], 6], rgb(WOOD_DARK), 2);
  poly(ctx, pts, rgb(hex('#a27a52')), rgb(WOOD_DARK), 1);
  for (let i = 1; i < 10; i++) {
    const f = i / 10;
    if (along) line(ctx, [x0 - 0.5 + (x1 - x0 + 0.5) * f, y0 + 0.18, 4], [x0 - 0.5 + (x1 - x0 + 0.5) * f, y1 - 0.18, 4], 'rgba(80,55,35,0.6)', 0.7);
    else line(ctx, [x0 + 0.18, y0 - 0.5 + (y1 - y0 + 0.5) * f, 4], [x1 - 0.18, y0 - 0.5 + (y1 - y0 + 0.5) * f, 4], 'rgba(80,55,35,0.6)', 0.7);
  }
  // crates and nets
  box(ctx, x0 - 0.3, y0 + 0.25, x0 - 0.05, y0 + 0.5, 4, 10, hex('#8b6a45'));
  const [nx, ny] = P(x0 - 0.15, y1 - 0.3, 6);
  ctx.strokeStyle = 'rgba(220,210,180,0.8)'; ctx.lineWidth = 0.6;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(nx - 5 + i * 3, ny - 3); ctx.lineTo(nx - 3 + i * 3, ny + 3); ctx.stroke(); }
}

function drawMill(ctx: Ctx, b: Building, season: number, art: BuildingArt, bx: Box) {
  const cx = b.x + 0.5, cy = b.y + 0.5;
  // tapered stone tower
  const z1 = bx.H;
  const [bx0, by0] = P(cx, cy, 0), [, by1] = P(cx, cy, z1);
  const rb = 30, rt = 20;
  const g = ctx.createLinearGradient(bx0 - rb, 0, bx0 + rb, 0);
  g.addColorStop(0, '#b9aa92'); g.addColorStop(0.65, '#e6dccb'); g.addColorStop(1, '#cbbfa9');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(bx0 - rb, by0); ctx.lineTo(bx0 - rt, by1); ctx.lineTo(bx0 + rt, by1); ctx.lineTo(bx0 + rb, by0);
  ctx.ellipse(bx0, by0, rb, rb / 2, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,50,0.25)'; ctx.lineWidth = 0.8;
  for (let z = 8; z < z1; z += 7) { const t = z / z1; const rr = rb + (rt - rb) * t; ctx.beginPath(); ctx.ellipse(bx0, by0 - z, rr, rr / 2, 0, 0.1, Math.PI - 0.1); ctx.stroke(); }
  // door and window
  ctx.fillStyle = '#4a3528'; ctx.beginPath(); ctx.roundRect(bx0 - 5, by0 + 2, 10, 14 - 14, 2); ctx.fill();
  ctx.fillRect(bx0 - 4, by0 - 12, 8, 14);
  ctx.fillStyle = '#3d4c5c'; ctx.fillRect(bx0 + 5, by0 - 38, 5, 7);
  art.windows.push([bx0 + 7, by0 - 34]);
  // cap
  ctx.fillStyle = season === 3 ? '#e8eef2' : '#8a5a44';
  ctx.beginPath(); ctx.ellipse(bx0, by1, rt + 4, (rt + 4) / 2, 0, 0, Math.PI); ctx.lineTo(bx0, by1 - 24); ctx.closePath(); ctx.fill();
  ctx.fillStyle = season === 3 ? '#f4f7f9' : '#a06a50';
  ctx.beginPath(); ctx.moveTo(bx0 - rt - 4, by1); ctx.lineTo(bx0, by1 - 24); ctx.lineTo(bx0 + 2, by1 + 2); ctx.closePath(); ctx.fill();
  art.hub = [bx0 + 10, by1 - 6];
}

function drawLumberYard(ctx: Ctx, b: Building, bx: Box, season: number) {
  const { X0, X1, Y0, Y1 } = bx;
  // log piles
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
    const [lx, ly] = P(X1 - 0.15, Y0 + 0.3 + i * 0.22 + row * 0.11, 4 + row * 6);
    ctx.fillStyle = '#8a5a3a'; ctx.beginPath(); ctx.ellipse(lx, ly, 6, 3.4, 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d8b07a'; ctx.beginPath(); ctx.ellipse(lx + 4, ly + 2, 2.6, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  }
  // chopping block with axe
  cylinder(ctx, X0 + 0.3, Y1 - 0.1, 0.12, 0, 6, hex('#7a5232'));
  line(ctx, [X0 + 0.3, Y1 - 0.1, 6], [X0 + 0.42, Y1 - 0.05, 14], '#5e4430', 1.4);
  void season;
}

function drawQuarry(ctx: Ctx, b: Building, bx: Box) {
  const { X1, Y0, Y1 } = bx;
  for (let i = 0; i < 3; i++) box(ctx, X1 - 0.55 + (i % 2) * 0.12, Y0 + 0.25 + i * 0.3, X1 - 0.15 + (i % 2) * 0.12, Y0 + 0.5 + i * 0.3, 0, 7, hex('#c4bcae'));
  box(ctx, X1 - 0.45, Y1 - 0.45, X1 - 0.1, Y1 - 0.1, 7, 13, hex('#b2a998'));
  // crane
  line(ctx, [X1 - 0.1, Y0 + 0.1, 0], [X1 - 0.1, Y0 + 0.1, 40], rgb(WOOD_DARK), 2);
  line(ctx, [X1 - 0.1, Y0 + 0.1, 38], [X1 + 0.5, Y0 + 0.6, 34], rgb(WOOD), 1.6);
  line(ctx, [X1 + 0.5, Y0 + 0.6, 34], [X1 + 0.5, Y0 + 0.6, 20], '#3a3a3a', 0.7);
  void b;
}

function drawMine(ctx: Ctx, b: Building, bx: Box, season: number) {
  const { X0, X1, Y0, Y1 } = bx;
  // rocky mound with a timbered entrance
  const [mx, my] = P((X0 + X1) / 2, (Y0 + Y1) / 2, 0);
  ctx.fillStyle = '#8c867c';
  ctx.beginPath(); ctx.ellipse(mx, my - 4, 46, 30, 0, Math.PI, Math.PI * 2); ctx.ellipse(mx, my - 4, 46, 14, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = '#a29b90'; ctx.beginPath(); ctx.ellipse(mx + 6, my - 18, 30, 16, 0, Math.PI, Math.PI * 2); ctx.fill();
  if (season === 3) { ctx.fillStyle = '#eef2f5'; ctx.beginPath(); ctx.ellipse(mx + 2, my - 30, 26, 8, 0, 0, Math.PI * 2); ctx.fill(); }
  const ex = (X0 + X1) / 2, ey = Y1;
  poly(ctx, [[ex - 0.3, ey, 0], [ex + 0.3, ey, 0], [ex + 0.3, ey, 20], [ex - 0.3, ey, 20]], '#1d1915');
  line(ctx, [ex - 0.32, ey + 0.02, 0], [ex - 0.32, ey + 0.02, 22], rgb(WOOD_DARK), 3);
  line(ctx, [ex + 0.32, ey + 0.02, 0], [ex + 0.32, ey + 0.02, 22], rgb(WOOD_DARK), 3);
  line(ctx, [ex - 0.4, ey + 0.02, 22], [ex + 0.4, ey + 0.02, 22], rgb(WOOD), 3);
  // rails & cart
  line(ctx, [ex - 0.1, ey, 0], [ex - 0.1, ey + 0.9, 0], '#4a4a4a', 1);
  line(ctx, [ex + 0.1, ey, 0], [ex + 0.1, ey + 0.9, 0], '#4a4a4a', 1);
  box(ctx, ex - 0.18, ey + 0.5, ex + 0.18, ey + 0.8, 2, 9, hex('#6e5a4a'));
  const [ox, oy] = P(ex, ey + 0.65, 9);
  ctx.fillStyle = '#8a4a2e'; ctx.beginPath(); ctx.ellipse(ox, oy, 6, 2.5, 0, Math.PI, Math.PI * 2); ctx.fill();
  void b;
}

// ------------------------------------------------------------------ trees

export interface TreeArt { canvas: HTMLCanvasElement | OffscreenCanvas; w: number; h: number; ax: number; ay: number }

export function renderTree(species: number, season: number, variant: number, size: number, rs: number): TreeArt {
  const w = 64, h = 96;
  const canvas = makeCanvas(Math.ceil(w * rs), Math.ceil(h * rs));
  const ctx = (canvas as HTMLCanvasElement).getContext('2d') as Ctx;
  ctx.setTransform(rs, 0, 0, rs, 0, 0);
  const ax = w / 2, ay = h - 8;
  const r = (k: number) => hash01(species * 31 + variant, k, 77);
  ctx.translate(ax, ay);
  ctx.scale(size, size);
  const trunk = species === 3 ? '#e9e4da' : '#6e4a2e';
  if (species === 2) {
    // pine
    ctx.fillStyle = '#5a3e28'; ctx.fillRect(-2.5, -12, 5, 12);
    const tiers = 4;
    for (let i = 0; i < tiers; i++) {
      const y = -10 - i * 12, half = 17 - i * 3.4;
      const base: RGB = mix(hex('#2f5e3a'), hex('#3d7346'), r(i) * 0.5);
      ctx.fillStyle = rgb(shade(base, 0.85));
      ctx.beginPath(); ctx.moveTo(-half, y); ctx.lineTo(0, y - 20); ctx.lineTo(half, y); ctx.quadraticCurveTo(0, y + 5, -half, y); ctx.fill();
      ctx.fillStyle = rgb(shade(base, 1.12));
      ctx.beginPath(); ctx.moveTo(0, y - 20); ctx.lineTo(half, y); ctx.quadraticCurveTo(half * 0.4, y + 3, 0, y + 1); ctx.fill();
      if (season === 3) { ctx.fillStyle = '#f1f5f8'; ctx.beginPath(); ctx.moveTo(-half * 0.7, y - 4); ctx.lineTo(0, y - 18); ctx.lineTo(half * 0.6, y - 5); ctx.quadraticCurveTo(0, y - 8, -half * 0.7, y - 4); ctx.fill(); }
    }
  } else {
    // trunk & branches
    ctx.fillStyle = trunk;
    ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(-2, -26); ctx.lineTo(2, -26); ctx.lineTo(3.5, 0); ctx.fill();
    if (species === 3) { ctx.fillStyle = '#3a3a3a'; for (let i = 0; i < 4; i++) ctx.fillRect(-2, -5 - i * 6, 2.5, 1.2); }
    const bare = season === 3 && species !== 4 || (season === 3);
    if (bare) {
      ctx.strokeStyle = trunk; ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (r(i) - 0.5) * 2.2, len = 12 + r(i + 9) * 12;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(Math.cos(a) * len, -22 + Math.sin(a) * len); ctx.stroke();
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * len * 0.6, -22 + Math.sin(a) * len * 0.6); ctx.lineTo(Math.cos(a + 0.6) * len * 0.95, -22 + Math.sin(a + 0.6) * len * 0.95); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(241,245,248,0.9)';
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (r(i) - 0.5) * 2.2, len = 12 + r(i + 9) * 12; ctx.fillRect(Math.cos(a) * len * 0.7 - 2, -22 + Math.sin(a) * len * 0.7 - 1, 4, 1.4); }
    } else {
      const palettes: Record<number, RGB[][]> = {
        1: [[hex('#4f8a3a'), hex('#6aa548'), hex('#8cc25c')], [hex('#3f7a34'), hex('#56913f'), hex('#76ad52')], [hex('#b5652a'), hex('#d0883a'), hex('#e6b04e')], []],
        3: [[hex('#6fa84a'), hex('#8cc05e'), hex('#b0d67a')], [hex('#5f9a45'), hex('#7fb253'), hex('#a3c96c')], [hex('#c99a2a'), hex('#e2b93e'), hex('#f2d670')], []],
        4: [[hex('#6a9e46'), hex('#86b85a'), hex('#a6cf74')], [hex('#4f8a3a'), hex('#6aa548'), hex('#8cc25c')], [hex('#a8582a'), hex('#c47a36'), hex('#dca052')], []],
      };
      const pal = (palettes[species] ?? palettes[1])[season];
      const blobs = species === 4 ? 4 : 6;
      const rad = species === 4 ? 9 : species === 3 ? 9 : 11;
      const cy = species === 4 ? -30 : -36;
      for (let layer = 0; layer < 3; layer++) {
        ctx.fillStyle = rgb(pal[layer]);
        for (let i = 0; i < blobs; i++) {
          const a = (i / blobs) * Math.PI * 2 + r(i) * 0.8;
          const d = (layer === 0 ? 10 : layer === 1 ? 7 : 4) * (species === 3 ? 0.85 : 1);
          const bx2 = Math.cos(a) * d + (layer === 2 ? 3 : 0), by2 = cy + Math.sin(a) * d * 0.75 - layer * 3;
          ctx.beginPath(); ctx.arc(bx2, by2, rad - layer * 2 + r(i + 20) * 3, 0, Math.PI * 2); ctx.fill();
        }
      }
      if (species === 4 && (season === 1 || season === 2)) {
        ctx.fillStyle = season === 1 ? '#d8433a' : '#e9873a';
        for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc((r(i + 40) - 0.5) * 22, cy + (r(i + 50) - 0.5) * 18, 1.8, 0, Math.PI * 2); ctx.fill(); }
      }
      if (season === 0 && (species === 4 || species === 3)) {
        ctx.fillStyle = species === 4 ? '#f6c9d8' : '#f2f6e6';
        for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.arc((r(i + 60) - 0.5) * 24, cy + (r(i + 70) - 0.5) * 20, 1.5, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }
  return { canvas, w, h, ax, ay };
}
