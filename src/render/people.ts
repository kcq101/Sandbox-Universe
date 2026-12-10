// Character sprites drawn live (cheap vector parts) and procedural portraits for the inspector.
import type { Agent } from '../sim/types';
import { SKIN, HAIR, CLOTH, rgb, shade, mix, hex, type RGB } from './palette';

type Ctx = CanvasRenderingContext2D;

export type Pose = 'idle' | 'walk' | 'hoe' | 'chop' | 'pick' | 'fish' | 'hammer' | 'talk' | 'play' | 'sit';

export function hairColor(a: Agent, age: number): RGB {
  const base = HAIR[a.look.hair % HAIR.length];
  if (age > 50) return mix(base, hex('#cfccc6'), Math.min(1, (age - 50) / 22));
  return base;
}

const APRON: Record<string, string> = { baker: '#f2ece0', smith: '#5a4030', innkeeper: '#e8dcc6', carpenter: '#9a7a52', merchant: '#4f5f74' };

const OUTLINE = 'rgba(38,27,20,0.9)';

/**
 * Villagers are drawn twice: once as a dark silhouette a little thicker than the figure (the outline),
 * then in colour. Light comes from screen-right, matching the buildings.
 */
export function drawPerson(ctx: Ctx, a: Agent, x: number, y: number, age: number, pose: Pose, phase: number, facing: number, t: number, highlight = false) {
  const kid = age < 13;
  const s = (kid ? 0.58 + age * 0.028 : 1.08) * a.look.height;
  const flip = facing === 1 || facing === 2;
  const back = facing === 2 || facing === 3;
  ctx.save();
  ctx.translate(x, y);
  // soft contact shadow, cast a little toward lower-left (sun from the upper right)
  ctx.fillStyle = 'rgba(18,26,16,0.3)';
  ctx.beginPath(); ctx.ellipse(-1.6 * s, 0.6, 6.2 * s, 2.5 * s, -0.12, 0, Math.PI * 2); ctx.fill();
  if (highlight) {
    ctx.strokeStyle = 'rgba(255,236,170,0.95)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(0, 0, 10 * s, 4.6 * s, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.scale(flip ? -s : s, s);
  const lit = flip ? -1 : 1; // local x direction that faces the sun
  const skinC = SKIN[a.look.skin % SKIN.length];
  const shirtC = CLOTH[a.look.shirt % CLOTH.length];
  const pantsC = shade(CLOTH[a.look.pants % CLOTH.length], 0.72);
  const hairC = hairColor(a, age);
  const old = age > 64;
  const walk = pose === 'walk';
  const sw = walk ? Math.sin(phase) : 0;
  // idle breathing only when standing still; working poses keep one clean period so they can be cached
  const bob = walk ? Math.abs(Math.cos(phase)) * 0.9 : pose === 'idle' || pose === 'sit' ? Math.sin(t * 2 + a.id) * 0.25 : 0;
  const hunch = old ? 1.2 : 0;
  ctx.translate(0, -bob);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const dress = a.sex === 'f' && a.look.pants % 3 === 0;
  const apron = APRON[a.occupation];
  // arm angles and tools
  let la = walk ? -sw * 0.55 : 0.12, ra = walk ? sw * 0.55 : -0.12;
  const tt = t * 6 + a.id;
  let tool: null | (() => void) = null;
  switch (pose) {
    case 'hoe': ra = -0.9 + Math.sin(tt) * 0.6; la = -0.6 + Math.sin(tt) * 0.5; tool = () => toolHoe(ctx, ra); break;
    case 'chop': ra = -1.6 + Math.max(0, Math.sin(tt * 1.2)) * 1.6; la = ra * 0.8; tool = () => toolAxe(ctx, ra); break;
    case 'pick': ra = -1.8 + Math.max(0, Math.sin(tt)) * 1.9; la = ra * 0.9; tool = () => toolPick(ctx, ra); break;
    case 'hammer': ra = -1.2 + Math.abs(Math.sin(tt * 1.6)) * 1.0; tool = () => toolHammer(ctx, ra); break;
    case 'fish': ra = -0.9 + Math.sin(t * 0.8 + a.id) * 0.05; la = -0.8; tool = () => toolRod(ctx, t + a.id); break;
    case 'talk': ra = -0.55 + Math.sin(tt * 0.7) * 0.45; break;
    case 'play': ra = -2 + Math.sin(tt * 1.5) * 0.8; la = -2 - Math.sin(tt * 1.5) * 0.8; break;
  }
  const hy = -22 + hunch * 1.3;     // head centre
  const sh = -16.6 + hunch;         // shoulder line
  const hip = -8.6;
  const HR = kid ? 4.7 : 4.3;       // head radius (children get bigger heads)

  // one pass draws shapes; `o` = outline pass (all dark and a bit fatter)
  const pass = (o: boolean) => {
    const W = o ? 1.5 : 0;
    const col = (c: RGB, k = 1) => (o ? OUTLINE : rgb(shade(c, k)));
    // legs (back leg first)
    for (const [lx, d, k] of [[-1.5, sw, 0.82], [1.5, -sw, 1]] as const) {
      ctx.strokeStyle = col(pantsC, k); ctx.lineWidth = 3 + W;
      ctx.beginPath(); ctx.moveTo(lx, hip); ctx.lineTo(lx + d * 2.3, -1.2); ctx.stroke();
      ctx.fillStyle = o ? OUTLINE : '#3b2a1f';
      ctx.beginPath(); ctx.ellipse(lx + d * 2.3 + 0.6, -0.9, 2 + W / 2, 1.2 + W / 2, 0, 0, Math.PI * 2); ctx.fill();
    }
    // back arm
    limb(la, -1, o, col(shirtC, 0.78), W);
    // torso
    ctx.fillStyle = col(shirtC);
    ctx.beginPath();
    if (dress) { ctx.moveTo(-3.8 - W / 2, sh - W / 2); ctx.lineTo(3.8 + W / 2, sh - W / 2); ctx.lineTo(5.3 + W / 2, -4 + W / 2); ctx.quadraticCurveTo(0, -2.6 + W, -5.3 - W / 2, -4 + W / 2); }
    else { ctx.moveTo(-3.9 - W / 2, sh - W / 2); ctx.lineTo(3.9 + W / 2, sh - W / 2); ctx.lineTo(3.4 + W / 2, hip + 0.4 + W / 2); ctx.lineTo(-3.4 - W / 2, hip + 0.4 + W / 2); }
    ctx.closePath(); ctx.fill();
    if (!o) {
      // shaded side, belt, collar, apron
      ctx.save(); ctx.clip();
      ctx.fillStyle = rgb(shade(shirtC, 0.78)); ctx.fillRect(lit > 0 ? -7 : 0.6, sh - 1, 6.4, 20);
      ctx.fillStyle = rgb(shade(shirtC, 1.14), 0.7); ctx.fillRect(lit > 0 ? 2.2 : -3.6, sh + 0.5, 1.4, 6);
      ctx.restore();
      if (!dress) { ctx.fillStyle = '#3b2a1f'; ctx.fillRect(-3.5, hip - 1.2, 7, 1.3); ctx.fillStyle = '#c9a23a'; ctx.fillRect(lit > 0 ? 0.6 : -1.6, hip - 1.1, 1.1, 1.1); }
      if (!back) { ctx.fillStyle = rgb(shade(shirtC, 1.22)); ctx.beginPath(); ctx.moveTo(-1.6, sh); ctx.lineTo(0, sh + 2); ctx.lineTo(1.6, sh); ctx.fill(); }
      if (apron && !back) { ctx.fillStyle = apron; ctx.beginPath(); ctx.roundRect(-2.6, sh + 2.6, 5.2, dress ? 9 : 8, 1.2); ctx.fill(); }
    }
    // neck & head
    ctx.fillStyle = o ? OUTLINE : rgb(shade(skinC, 0.86));
    ctx.fillRect(-1.2 - W / 2, hy + HR - 1.5, 2.4 + W, 2.6);
    ctx.fillStyle = col(skinC);
    ctx.beginPath(); ctx.arc(0.4, hy, HR + W / 2, 0, Math.PI * 2); ctx.fill();
    if (!o) {
      ctx.save(); ctx.beginPath(); ctx.arc(0.4, hy, HR, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = rgb(shade(skinC, 0.86)); ctx.beginPath(); ctx.arc(0.4 - lit * 2.6, hy + 1, HR, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    hairStyle(ctx, a, hy, back, o ? OUTLINE : rgb(hairC), age, HR, W, o ? '' : rgb(shade(hairC, 1.25)), lit);
    // front arm + tool + hand
    if (!o) { ctx.save(); ctx.translate(3.7, sh + 0.6); if (tool) tool(); ctx.restore(); }
    limb(ra, 1, o, col(shirtC, 1.02), W);
    if (a.look.hat || a.occupation === 'farmer') hat(ctx, a.occupation === 'farmer' ? 1 : a.look.hat, hy, o, W);
  };
  const limb = (ang: number, side: number, o: boolean, c: string, W: number) => {
    ctx.save(); ctx.translate(side * 3.7, sh + 0.6); ctx.rotate(ang);
    ctx.strokeStyle = c; ctx.lineWidth = 2.6 + W; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 6.6); ctx.stroke();
    ctx.fillStyle = o ? OUTLINE : rgb(SKIN[a.look.skin % SKIN.length]);
    ctx.beginPath(); ctx.arc(0, 7.4, 1.4 + W / 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };
  pass(true);
  pass(false);
  // face
  if (!back) {
    const ex = 1.4;
    ctx.fillStyle = '#21170f';
    ctx.beginPath(); ctx.ellipse(ex, hy - 0.2, 0.62, 0.9, 0, 0, Math.PI * 2); ctx.ellipse(ex + 2.4, hy - 0.2, 0.62, 0.9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(214,110,100,0.38)';
    ctx.beginPath(); ctx.ellipse(ex - 0.4, hy + 1.6, 1, 0.6, 0, 0, Math.PI * 2); ctx.ellipse(ex + 3.2, hy + 1.6, 0.8, 0.55, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,30,0.75)'; ctx.lineWidth = 0.6;
    ctx.beginPath();
    if (a.mood > 55) ctx.arc(ex + 1.3, hy + 1.6, 1, 0.2, Math.PI - 0.2); else { ctx.moveTo(ex + 0.6, hy + 2.3); ctx.lineTo(ex + 2, hy + 2.3); }
    ctx.stroke();
    if (a.look.beard && age >= 18) { ctx.fillStyle = rgb(hairC); ctx.beginPath(); ctx.ellipse(ex + 0.9, hy + 2.6, 2.8, 1.8, 0, 0, Math.PI); ctx.fill(); }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Sprite cache. A villager is ~40 small vector shapes drawn twice (outline + colour), which is the
// single biggest per-frame cost with 50 people on screen. Every pose is periodic, so each one is
// cut into a few frames and rasterised once per villager, facing and zoom level, then blitted.
const TAU = Math.PI * 2;
const PERIOD: Partial<Record<Pose, number>> = { hoe: TAU / 6, pick: TAU / 6, chop: TAU / 7.2, hammer: Math.PI / 9.6, talk: TAU / 4.2, play: TAU / 9, idle: Math.PI, sit: Math.PI };
const FRAMES: Partial<Record<Pose, number>> = { walk: 8, idle: 4, sit: 4, talk: 8 };
const TOOLS = new Set<Pose>(['hoe', 'chop', 'pick', 'hammer', 'play']);
type Spr = { c: HTMLCanvasElement; ox: number; oy: number; w: number; h: number; px: number };
const sprites = new Map<string, Spr>();
let spritePx = 0, freshLeft = 0;
const SPRITE_BUDGET = 6_000_000; // pixels (~24 MB)
/** Call once per frame: limits how many new sprites get rasterised so zooming never stalls a frame. */
export function beginPeopleFrame() { freshLeft = 16; }
export const peopleCacheStats = () => ({ sprites: sprites.size, px: spritePx });

/** Same picture as drawPerson, from the cache when possible. `scale` = device pixels per world unit. */
export function drawPersonFast(ctx: Ctx, a: Agent, x: number, y: number, age: number, pose: Pose, phase: number, facing: number, t: number, highlight: boolean, scale: number) {
  if (pose === 'fish' || scale > 7 || typeof document === 'undefined') return drawPerson(ctx, a, x, y, age, pose, phase, facing, t, highlight);
  const ag = Math.floor(age);
  let fr: number, ph = 0, tq = 0;
  if (pose === 'walk') { const n = FRAMES.walk!; fr = Math.round((((phase % TAU) + TAU) % TAU) / TAU * n) % n; ph = (fr / n) * TAU; }
  else { const P = PERIOD[pose] ?? Math.PI, n = FRAMES[pose] ?? 12; fr = Math.floor(((((t % P) + P) % P) / P) * n) % n; tq = (fr / n) * P; }
  const q = 2 ** (Math.ceil(Math.log2(scale) * 4) / 4);
  const key = `${a.id}|${pose}|${fr}|${facing}|${ag}|${a.mood > 55 ? 1 : 0}|${a.occupation}|${q}`;
  if (highlight) {
    const s = (ag < 13 ? 0.58 + ag * 0.028 : 1.08) * a.look.height;
    ctx.strokeStyle = 'rgba(255,236,170,0.95)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(x, y, 10 * s, 4.6 * s, 0, 0, Math.PI * 2); ctx.stroke();
  }
  let spr = sprites.get(key);
  if (spr) { sprites.delete(key); sprites.set(key, spr); }
  else {
    if (freshLeft <= 0) return drawPerson(ctx, a, x, y, ag, pose, ph, facing, tq, false);
    freshLeft--;
    const s = (ag < 13 ? 0.58 + ag * 0.028 : 1.08) * a.look.height;
    const tool = TOOLS.has(pose);
    const ox = (tool ? -24 : -14) * s, oy = (tool ? -46 : -37) * s, w = (tool ? 48 : 28) * s, h = (tool ? 54 : 42) * s;
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * q); c.height = Math.ceil(h * q);
    const g = c.getContext('2d')!;
    g.setTransform(q, 0, 0, q, -ox * q, -oy * q);
    drawPerson(g, a, 0, 0, ag, pose, ph, facing, tq, false);
    spr = { c, ox, oy, w: c.width / q, h: c.height / q, px: c.width * c.height };
    sprites.set(key, spr); spritePx += spr.px;
    for (const [k, v] of sprites) { if (spritePx <= SPRITE_BUDGET) break; sprites.delete(k); spritePx -= v.px; }
  }
  ctx.drawImage(spr.c, x + spr.ox, y + spr.oy, spr.w, spr.h);
}

function hairStyle(ctx: Ctx, a: Agent, hy: number, back: boolean, hair: string, age: number, R = 4.3, W = 0, hi = '', lit = 1) {
  ctx.fillStyle = hair;
  const st = age > 70 && a.sex === 'm' ? 4 : a.look.hairStyle;
  const r = R + W / 2;
  // crown
  ctx.beginPath();
  ctx.arc(0.4, hy - 0.7, r + 0.2, Math.PI * 0.92, Math.PI * 2.08); ctx.fill();
  switch (st) {
    case 0: // long
      ctx.beginPath(); ctx.roundRect(-R - W / 2, hy - 1.4, back ? R * 2 + 1 + W : R * 0.9 + W, back ? 10 + W : 9 + W, 2); ctx.fill();
      break;
    case 1: // bun
      ctx.beginPath(); ctx.arc(-R + 0.6, hy - R * 0.8, 2.2 + W / 2, 0, Math.PI * 2); ctx.fill();
      if (back) { ctx.beginPath(); ctx.roundRect(-R, hy - 1.6, R * 2 + 0.8, 4.4, 1.5); ctx.fill(); }
      break;
    case 2: // short
      ctx.beginPath(); ctx.roundRect(-R - W / 2, hy - 1.6, 2.6 + W, 3.8 + W / 2, 1); ctx.fill();
      if (back) { ctx.beginPath(); ctx.roundRect(-R - W / 2, hy - 1.6, R * 2 + 1 + W, 4.8, 1.5); ctx.fill(); }
      break;
    case 3: // crop
      if (back) { ctx.beginPath(); ctx.roundRect(-R, hy - 1.6, R * 2 + 0.8, 3.4, 1.5); ctx.fill(); }
      break;
    case 4: // receding
      ctx.beginPath(); ctx.roundRect(-R - W / 2, hy - 0.6, 2 + W, 3 + W / 2, 1); ctx.fill();
      break;
    case 5: // ponytail
      ctx.beginPath(); ctx.moveTo(-R + 0.6, hy - 1.8); ctx.quadraticCurveTo(-R - 4.4 - W, hy + 1, -R - 2.2, hy + 7 + W); ctx.lineTo(-R + 0.6, hy + 1); ctx.fill();
      if (back) { ctx.beginPath(); ctx.roundRect(-R, hy - 1.6, R * 2 + 0.8, 4.4, 1.5); ctx.fill(); }
      break;
    case 6: // curly
      for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(-R + 0.4 + i * 1.35, hy - R + 0.6 + (i % 2) * 0.8, 1.8 + W / 2, 0, Math.PI * 2); ctx.fill(); }
      ctx.beginPath(); ctx.arc(-R + 0.2, hy + 0.4, 1.8 + W / 2, 0, Math.PI * 2); ctx.fill();
      if (back) { ctx.beginPath(); ctx.roundRect(-R - W / 2, hy - 2, R * 2 + 1 + W, 5, 2); ctx.fill(); }
      break;
  }
  if (hi && st !== 4) { ctx.fillStyle = hi; ctx.beginPath(); ctx.ellipse(0.4 + lit * 1.2, hy - R + 0.6, 1.6, 0.7, lit * 0.3, 0, Math.PI * 2); ctx.fill(); }
}

function hat(ctx: Ctx, kind: number, hy: number, o = false, W = 0) {
  const c = (x: string) => (o ? OUTLINE : x);
  if (kind === 1) { // straw
    ctx.fillStyle = c('#e2c27a'); ctx.beginPath(); ctx.ellipse(0.4, hy - 3, 6.6 + W / 2, 1.8 + W / 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c('#d4ad5e'); ctx.beginPath(); ctx.ellipse(0.4, hy - 3.9, 3.6 + W / 2, 2.8 + W / 2, 0, Math.PI, Math.PI * 2); ctx.fill();
    if (!o) { ctx.fillStyle = '#a8443a'; ctx.fillRect(-3.2, hy - 3.8, 7.2, 0.9); }
  } else if (kind === 2) { // cap
    ctx.fillStyle = c('#4b4f57'); ctx.beginPath(); ctx.ellipse(0.4, hy - 3.2, 4.4 + W / 2, 2.6 + W / 2, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(1.8, hy - 3.5, 4.2 + W, 1.2 + W / 2, 0.6); ctx.fill();
  } else if (kind === 3) { // bonnet
    ctx.fillStyle = c('#efe6d4'); ctx.beginPath(); ctx.arc(0.2, hy - 1.2, 4.9 + W / 2, Math.PI * 0.85, Math.PI * 2.1); ctx.fill();
  }
}

function toolHoe(ctx: Ctx, ang: number) { ctx.rotate(ang + 0.4); ctx.strokeStyle = '#8a6a45'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 15); ctx.stroke(); ctx.fillStyle = '#7d8088'; ctx.fillRect(-3, 14, 4, 1.6); }
function toolAxe(ctx: Ctx, ang: number) { ctx.rotate(ang); ctx.strokeStyle = '#8a6a45'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, 13); ctx.stroke(); ctx.fillStyle = '#9aa0a8'; ctx.beginPath(); ctx.moveTo(0, 11); ctx.lineTo(3.5, 10); ctx.lineTo(3.5, 14.5); ctx.lineTo(0, 13.5); ctx.fill(); }
function toolPick(ctx: Ctx, ang: number) { ctx.rotate(ang); ctx.strokeStyle = '#8a6a45'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, 13); ctx.stroke(); ctx.strokeStyle = '#7d8088'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-4, 11); ctx.quadraticCurveTo(0, 14, 4, 11); ctx.stroke(); }
function toolHammer(ctx: Ctx, ang: number) { ctx.rotate(ang); ctx.strokeStyle = '#8a6a45'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, 10); ctx.stroke(); ctx.fillStyle = '#6d7078'; ctx.fillRect(-2, 9, 4, 2.4); }
function toolRod(ctx: Ctx, t: number) {
  ctx.rotate(-1.1); ctx.strokeStyle = '#8a6a45'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, 24); ctx.stroke();
  ctx.rotate(1.1);
  ctx.strokeStyle = 'rgba(240,240,230,0.7)'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(-20, -7); ctx.quadraticCurveTo(-24, 4, -22 + Math.sin(t) * 0.6, 14); ctx.stroke();
}

// ------------------------------------------------------------------ portraits

const portraitCache = new Map<string, string>();

export function portrait(a: Agent, age: number, size = 160): string {
  const key = `${a.id}|${a.look.hair}|${a.look.hairStyle}|${a.look.skin}|${Math.floor(age / 6)}|${Math.round(a.mood / 20)}|${a.occupation}|${a.alive ? 1 : 0}|${size}`;
  const hit = portraitCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.scale(size / 96, size / 96);
  const ink = '#2b1f16';
  let seed = a.id * 9301 + 49297;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  // a painted backdrop: warm vellum washed with the household's colour, deeper toward the rim
  const tint = CLOTH[(a.householdId * 3 + 5) % CLOTH.length];
  const g = ctx.createRadialGradient(40, 32, 6, 48, 50, 66);
  g.addColorStop(0, rgb(mix(hex('#f1e7cb'), tint, 0.14))); g.addColorStop(1, rgb(mix(hex('#a8936a'), tint, 0.3)));
  ctx.fillStyle = g; ctx.fillRect(0, 0, 96, 96);
  ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) { // loose brush strokes in the wash
    ctx.strokeStyle = rnd() < 0.5 ? 'rgba(255,248,228,0.13)' : 'rgba(70,50,25,0.07)'; ctx.lineWidth = 4 + rnd() * 6;
    const x = rnd() * 96, y = rnd() * 96; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14 + rnd() * 16, y - 8 - rnd() * 10); ctx.stroke();
  }
  const skin = SKIN[a.look.skin % SKIN.length];
  const hair = hairColor(a, age);
  const shirt = CLOTH[a.look.shirt % CLOTH.length];
  const T = a.traits;
  const kid = age < 13;
  const sc = kid ? 0.84 : 1;
  ctx.translate(48, 58); ctx.scale(sc, sc); ctx.translate(-48, -58);
  ctx.lineJoin = 'round';
  const line = (w = 1.5) => { ctx.strokeStyle = ink; ctx.lineWidth = w; ctx.stroke(); };
  // shoulders and clothes, lit from the upper left
  ctx.beginPath(); ctx.moveTo(10, 100); ctx.bezierCurveTo(12, 77, 29, 68.5, 48, 68.5); ctx.bezierCurveTo(67, 68.5, 84, 77, 86, 100); ctx.closePath();
  ctx.fillStyle = rgb(shirt); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = rgb(shade(shirt, 0.78)); ctx.beginPath(); ctx.moveTo(60, 68); ctx.bezierCurveTo(72, 74, 80, 84, 82, 100); ctx.lineTo(96, 100); ctx.lineTo(96, 60); ctx.fill();
  ctx.strokeStyle = rgb(shade(shirt, 0.7)); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(26, 84); ctx.quadraticCurveTo(30, 92, 29, 100); ctx.moveTo(68, 82); ctx.quadraticCurveTo(66, 90, 67, 100); ctx.stroke();
  const ap = APRON[a.occupation];
  if (ap) { ctx.fillStyle = ap; ctx.beginPath(); ctx.moveTo(35, 100); ctx.lineTo(37, 80); ctx.lineTo(59, 80); ctx.lineTo(61, 100); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.stroke(); }
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(10, 100); ctx.bezierCurveTo(12, 77, 29, 68.5, 48, 68.5); ctx.bezierCurveTo(67, 68.5, 84, 77, 86, 100); line();
  // neck, with the chin's shadow
  ctx.fillStyle = rgb(shade(skin, 0.9)); ctx.beginPath(); ctx.moveTo(41.5, 56); ctx.lineTo(41.5, 69); ctx.quadraticCurveTo(48, 73, 54.5, 69); ctx.lineTo(54.5, 56); ctx.closePath(); ctx.fill(); line(1.3);
  ctx.fillStyle = 'rgba(60,30,20,0.18)'; ctx.beginPath(); ctx.ellipse(48, 60, 7, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  // collar
  if (a.sex === 'm' || kid) { ctx.fillStyle = rgb(shade(shirt, 0.86)); ctx.beginPath(); ctx.moveTo(38, 69.5); ctx.lineTo(48, 79); ctx.lineTo(43, 69); ctx.closePath(); ctx.moveTo(58, 69.5); ctx.lineTo(48, 79); ctx.lineTo(53, 69); ctx.closePath(); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.stroke(); }
  else { ctx.strokeStyle = rgb(shade(shirt, 0.62)); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(48, 69, 9, 4, 0, 0.1, Math.PI - 0.1); ctx.stroke(); }
  const st = age > 70 && a.sex === 'm' ? 4 : a.look.hairStyle;
  // long hair falls behind the head
  ctx.fillStyle = rgb(hair);
  if (st === 0) { ctx.beginPath(); ctx.moveTo(29, 40); ctx.bezierCurveTo(26, 58, 28, 70, 34, 72); ctx.lineTo(62, 72); ctx.bezierCurveTo(68, 70, 70, 58, 67, 40); ctx.closePath(); ctx.fill(); line(1.3); }
  if (st === 5) { ctx.beginPath(); ctx.ellipse(68, 52, 5.5, 15, 0.35, 0, Math.PI * 2); ctx.fill(); line(1.3); }
  // ears and head
  ctx.fillStyle = rgb(skin);
  for (const ex of [31, 65]) { ctx.beginPath(); ctx.ellipse(ex, 46, 3.6, 5.2, 0, 0, Math.PI * 2); ctx.fill(); line(1.2); }
  ctx.beginPath(); ctx.ellipse(48, 44, 17, 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = rgb(shade(skin, 0.86)); ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.ellipse(61, 49, 10, 24, -0.1, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(255,250,235,0.16)'; ctx.beginPath(); ctx.ellipse(41, 35, 8, 6, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.ellipse(48, 44, 17, 20, 0, 0, Math.PI * 2); line(1.5);
  // hair on top, outlined, with a highlight where the light falls
  ctx.fillStyle = rgb(hair);
  ctx.beginPath();
  if (st === 4) { ctx.ellipse(33, 38, 4, 8, 0.2, 0, Math.PI * 2); ctx.ellipse(63, 38, 4, 8, -0.2, 0, Math.PI * 2); }
  else if (st === 6) { for (let i = 0; i < 9; i++) { ctx.moveTo(32 + i * 4 + 6, 28.5 + (i % 2) * 3); ctx.arc(32 + i * 4, 28.5 + (i % 2) * 3, 6, 0, Math.PI * 2); } }
  else if (st === 3) { ctx.moveTo(31, 36); ctx.quadraticCurveTo(33, 22, 48, 22); ctx.quadraticCurveTo(63, 22, 65, 36); ctx.quadraticCurveTo(56, 29, 48, 30); ctx.quadraticCurveTo(39, 29, 31, 36); }
  else { ctx.moveTo(29.5, 42); ctx.bezierCurveTo(28, 26, 38, 20.5, 49, 21); ctx.bezierCurveTo(61, 21.5, 69, 28, 66.5, 41); ctx.quadraticCurveTo(62, 31, 52, 30); ctx.quadraticCurveTo(44, 33, 37, 31); ctx.quadraticCurveTo(32, 34, 29.5, 42); }
  ctx.fill();
  if (st === 6) { // curls: soft texture inside, one outline around the whole mass
    ctx.strokeStyle = rgb(shade(hair, 0.72)); ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i < 7; i++) { const cx = 35 + i * 4.3, cy = 29 + (i % 2) * 2.5; ctx.moveTo(cx + 2.4, cy); ctx.arc(cx, cy, 2.4, 0, Math.PI * 1.4); }
    ctx.stroke();
    ctx.strokeStyle = ink; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(48, 31, 21.5, 11.5, 0, Math.PI * 1.02, Math.PI * 1.98); ctx.stroke();
  }
  else if (st !== 4) line(1.3);
  if (st === 1) { ctx.beginPath(); ctx.arc(48, 18.5, 7, 0, Math.PI * 2); ctx.fill(); line(1.3); }
  if (st !== 4) { ctx.strokeStyle = rgb(mix(hair, hex('#fff6de'), 0.35)); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(36, 27); ctx.quadraticCurveTo(42, 23.5, 48, 24); ctx.stroke(); }
  // the face: brows from temperament, a mouth from mood
  const stern = (0.5 - T.agreeableness) * 2.6, worried = (T.neuroticism - 0.5) * 2.4;
  const happy = a.mood > 60, sad = a.mood < 35;
  ctx.strokeStyle = rgb(shade(hair, 0.65)); ctx.lineWidth = 1.9;
  ctx.beginPath(); ctx.moveTo(37, 39.5 - worried * 0.4); ctx.lineTo(44.5, 39.2 + stern - worried); ctx.moveTo(51.5, 39.2 + stern - worried); ctx.lineTo(59, 39.5 - worried * 0.4); ctx.stroke();
  ctx.fillStyle = '#24160f';
  for (const ex of [41, 55]) { ctx.beginPath(); ctx.ellipse(ex, 45, 2.1, sad ? 1.7 : 2.5, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; for (const ex of [40.3, 54.3]) { ctx.beginPath(); ctx.arc(ex, 44.2, 0.7, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = rgb(shade(skin, 0.62)); ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(49, 46.5); ctx.quadraticCurveTo(50.5, 51, 47.5, 52); ctx.stroke();
  ctx.fillStyle = 'rgba(214,104,92,0.26)'; ctx.beginPath(); ctx.ellipse(37.5, 51.5, 4, 2.8, 0, 0, Math.PI * 2); ctx.ellipse(58.5, 51.5, 4, 2.8, 0, 0, Math.PI * 2); ctx.fill();
  const smile = Math.max(-1, Math.min(1, (a.mood - 50) / 40 + (T.extraversion - 0.5) * 0.5));
  ctx.strokeStyle = '#7a3128'; ctx.lineWidth = 1.7;
  if (smile > 0.75) { ctx.fillStyle = '#6a2a22'; ctx.beginPath(); ctx.moveTo(43, 55.5); ctx.quadraticCurveTo(48, 61.5, 53, 55.5); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#f4ecdc'; ctx.fillRect(44.5, 55.6, 7, 1.3); }
  else { ctx.beginPath(); ctx.moveTo(43.5, 56.5 - smile * 0.6); ctx.quadraticCurveTo(48, 56.5 + smile * 3.4, 52.5, 56.5 - smile * 0.6); ctx.stroke(); }
  if (age > 45) { ctx.strokeStyle = rgb(shade(skin, 0.76)); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(35.5, 48.5); ctx.lineTo(38.5, 49.8); ctx.moveTo(57.5, 49.8); ctx.lineTo(60.5, 48.5); ctx.moveTo(42, 34.5); ctx.lineTo(54, 34.5); ctx.stroke(); }
  if (a.look.beard && age >= 18) { ctx.fillStyle = rgb(hair); ctx.beginPath(); ctx.moveTo(33, 50); ctx.quadraticCurveTo(35, 66, 48, 67); ctx.quadraticCurveTo(61, 66, 63, 50); ctx.quadraticCurveTo(57, 58, 48, 58.5); ctx.quadraticCurveTo(39, 58, 33, 50); ctx.fill(); line(1.2); ctx.strokeStyle = '#7a3128'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(45, 56.5); ctx.lineTo(51, 56.5); ctx.stroke(); }
  // what they wear on their heads for work
  if (a.occupation === 'farmer') { ctx.fillStyle = '#e2c27a'; ctx.beginPath(); ctx.ellipse(48, 27, 31, 6.5, 0, 0, Math.PI * 2); ctx.fill(); line(1.3); ctx.fillStyle = '#d6ae5c'; ctx.beginPath(); ctx.ellipse(48, 24.5, 16, 12, 0, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill(); line(1.3); ctx.fillStyle = '#a8443a'; ctx.fillRect(32.2, 21.5, 31.6, 3); }
  else if (a.occupation === 'baker') { ctx.fillStyle = '#f6f1e4'; ctx.beginPath(); ctx.moveTo(31, 30); ctx.bezierCurveTo(26, 14, 38, 8, 48, 11); ctx.bezierCurveTo(58, 8, 70, 14, 65, 30); ctx.closePath(); ctx.fill(); line(1.3); ctx.beginPath(); ctx.moveTo(31, 30); ctx.lineTo(65, 30); ctx.lineTo(64, 26); ctx.lineTo(32, 26); ctx.closePath(); ctx.fill(); line(1.1); }
  else if (a.occupation === 'fisher') { ctx.fillStyle = '#4f6476'; ctx.beginPath(); ctx.moveTo(30, 33); ctx.bezierCurveTo(29, 17, 40, 13, 48, 13); ctx.bezierCurveTo(56, 13, 67, 17, 66, 33); ctx.closePath(); ctx.fill(); line(1.3); ctx.fillStyle = '#3f5162'; ctx.fillRect(30, 29, 36, 5); ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; ctx.beginPath(); for (let x = 33; x < 64; x += 3) { ctx.moveTo(x, 29); ctx.lineTo(x, 34); } ctx.stroke(); }
  else if (a.occupation === 'smith' || a.occupation === 'miner') { ctx.fillStyle = a.occupation === 'miner' ? '#6a5a44' : '#4a3426'; ctx.beginPath(); ctx.moveTo(30.5, 32); ctx.bezierCurveTo(30, 19, 40, 16, 48, 16); ctx.bezierCurveTo(56, 16, 66, 19, 65.5, 32); ctx.quadraticCurveTo(48, 27, 30.5, 32); ctx.fill(); line(1.3); }
  ctx.setTransform(size / 96, 0, 0, size / 96, 0, 0);
  // the medallion's own shadow at its rim
  const v = ctx.createRadialGradient(48, 46, 34, 48, 48, 68);
  v.addColorStop(0, 'rgba(40,25,10,0)'); v.addColorStop(1, 'rgba(40,25,10,0.32)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, 96, 96);
  if (!a.alive) { ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#888'; ctx.fillRect(0, 0, 96, 96); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(236,225,196,0.25)'; ctx.fillRect(0, 0, 96, 96); }
  const url = c.toDataURL();
  portraitCache.set(key, url);
  if (portraitCache.size > 400) portraitCache.delete(portraitCache.keys().next().value!);
  return url;
}
