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

export function drawPerson(ctx: Ctx, a: Agent, x: number, y: number, age: number, pose: Pose, phase: number, facing: number, t: number, highlight = false) {
  const kid = age < 13;
  const s = (kid ? 0.55 + age * 0.025 : 1) * a.look.height;
  const flip = facing === 1 || facing === 2;
  const back = facing === 2 || facing === 3;
  ctx.save();
  ctx.translate(x, y);
  // shadow
  ctx.fillStyle = 'rgba(20,30,20,0.28)';
  ctx.beginPath(); ctx.ellipse(0, 0, 5.5 * s, 2.3 * s, 0, 0, Math.PI * 2); ctx.fill();
  if (highlight) {
    ctx.strokeStyle = 'rgba(255,236,170,0.95)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(0, 0, 9 * s, 4.2 * s, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.scale(flip ? -s : s, s);
  const skin = rgb(SKIN[a.look.skin % SKIN.length]);
  const shirt = CLOTH[a.look.shirt % CLOTH.length];
  const pants = shade(CLOTH[a.look.pants % CLOTH.length], 0.7);
  const hair = rgb(hairColor(a, age));
  const old = age > 64;
  const walk = pose === 'walk';
  const sw = walk ? Math.sin(phase) : 0;
  const bob = walk ? Math.abs(Math.cos(phase)) * 0.8 : Math.sin(t * 2 + a.id) * 0.25;
  const hunch = old ? 1 : 0;
  ctx.translate(0, -bob);
  // legs
  const legLen = 8;
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgb(pants); ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-1.4, -legLen); ctx.lineTo(-1.4 + sw * 2.2, -0.6); ctx.stroke();
  ctx.strokeStyle = rgb(shade(pants, 0.85));
  ctx.beginPath(); ctx.moveTo(1.4, -legLen); ctx.lineTo(1.4 - sw * 2.2, -0.6); ctx.stroke();
  ctx.fillStyle = '#3a2a20';
  ctx.fillRect(-2.6 + sw * 2.2, -1.4, 2.6, 1.6); ctx.fillRect(0.4 - sw * 2.2, -1.4, 2.6, 1.6);
  // torso (skirt/dress silhouette for some styles)
  const dress = a.sex === 'f' && (a.look.pants % 3 === 0);
  ctx.fillStyle = rgb(shirt);
  ctx.beginPath();
  if (dress) { ctx.moveTo(-3.2, -16 + hunch); ctx.lineTo(3.2, -16 + hunch); ctx.lineTo(4.6, -5); ctx.lineTo(-4.6, -5); }
  else { ctx.moveTo(-3.4, -16 + hunch); ctx.lineTo(3.4, -16 + hunch); ctx.lineTo(3, -7.5); ctx.lineTo(-3, -7.5); }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = rgb(shade(shirt, 0.82));
  ctx.fillRect(-3.2, -9, 6.4, 1.3);
  const apron = APRON[a.occupation];
  if (apron && !back) { ctx.fillStyle = apron; ctx.fillRect(-2.4, -13 + hunch, 4.8, 6.5); }
  // arms & tools
  const armY = -15 + hunch;
  let la = walk ? -sw * 0.6 : 0.15, ra = walk ? sw * 0.6 : -0.15;
  const tt = t * 6 + a.id;
  let tool: null | (() => void) = null;
  switch (pose) {
    case 'hoe': ra = -0.9 + Math.sin(tt) * 0.6; la = -0.6 + Math.sin(tt) * 0.5; tool = () => toolHoe(ctx, ra); break;
    case 'chop': ra = -1.6 + Math.max(0, Math.sin(tt * 1.2)) * 1.6; la = ra * 0.8; tool = () => toolAxe(ctx, ra); break;
    case 'pick': ra = -1.8 + Math.max(0, Math.sin(tt)) * 1.9; la = ra * 0.9; tool = () => toolPick(ctx, ra); break;
    case 'hammer': ra = -1.2 + Math.abs(Math.sin(tt * 1.6)) * 1.0; tool = () => toolHammer(ctx, ra); break;
    case 'fish': ra = -0.9 + Math.sin(t * 0.8 + a.id) * 0.05; la = -0.8; tool = () => toolRod(ctx, t + a.id); break;
    case 'talk': ra = -0.5 + Math.sin(tt * 0.7) * 0.4; break;
    case 'play': ra = -2 + Math.sin(tt * 1.5) * 0.8; la = -2 - Math.sin(tt * 1.5) * 0.8; break;
  }
  const arm = (ang: number, side: number, col: string) => {
    ctx.save(); ctx.translate(side * 3.4, armY); ctx.rotate(ang);
    ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 6.5); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, 7.2, 1.25, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };
  arm(la, -1, rgb(shade(shirt, 0.8)));
  ctx.save(); ctx.translate(3.4, armY); if (tool) tool(); ctx.restore();
  arm(ra, 1, rgb(shirt));
  // head
  const hy = -19.6 + hunch * 1.5;
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0.3, hy, 3.7, 0, Math.PI * 2); ctx.fill();
  hairStyle(ctx, a, hy, back, hair, age);
  if (!back) {
    ctx.fillStyle = '#241a15';
    ctx.fillRect(1.6, hy - 0.4, 0.9, 1.1);
    if (a.look.beard && age >= 18) { ctx.fillStyle = hair; ctx.beginPath(); ctx.arc(0.8, hy + 2.2, 2.4, 0, Math.PI); ctx.fill(); }
    ctx.fillStyle = 'rgba(220,120,110,0.35)'; ctx.fillRect(2.2, hy + 0.9, 1.3, 0.9);
  }
  if (a.look.hat || a.occupation === 'farmer') hat(ctx, a.occupation === 'farmer' ? 1 : a.look.hat, hy);
  ctx.restore();
}

function hairStyle(ctx: Ctx, a: Agent, hy: number, back: boolean, hair: string, age: number) {
  ctx.fillStyle = hair;
  const st = age > 70 && a.sex === 'm' ? 4 : a.look.hairStyle;
  ctx.beginPath();
  ctx.arc(0.3, hy - 0.9, 3.9, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  switch (st) {
    case 0: // long
      ctx.fillRect(-3.6, hy - 1.2, back ? 7.8 : 2.8, back ? 8 : 7.5);
      if (back) ctx.fillRect(-3.6, hy - 1.5, 7.8, 8.5);
      break;
    case 1: // bun
      ctx.beginPath(); ctx.arc(-3, hy - 2.6, 2, 0, Math.PI * 2); ctx.fill();
      if (back) ctx.fillRect(-3.4, hy - 1.5, 7.2, 4);
      break;
    case 2: // short
      ctx.fillRect(-3.6, hy - 1.5, 2.4, 3.2);
      if (back) ctx.fillRect(-3.5, hy - 1.5, 7.4, 4.2);
      break;
    case 3: // crop
      if (back) ctx.fillRect(-3.4, hy - 1.5, 7, 3);
      break;
    case 4: // receding
      ctx.fillStyle = shade(hex('#cfccc6'), 1) ? hair : hair;
      ctx.fillRect(-3.6, hy - 0.5, 1.8, 2.5);
      break;
    case 5: // ponytail
      ctx.beginPath(); ctx.moveTo(-3.2, hy - 1.6); ctx.quadraticCurveTo(-7, hy + 1, -5, hy + 6); ctx.lineTo(-3.4, hy + 1); ctx.fill();
      if (back) ctx.fillRect(-3.4, hy - 1.5, 7, 4);
      break;
    case 6: // curly
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(-3 + i * 1.3, hy - 3.2 + (i % 2), 1.6, 0, Math.PI * 2); ctx.fill(); }
      ctx.beginPath(); ctx.arc(-3.2, hy + 0.2, 1.6, 0, Math.PI * 2); ctx.fill();
      if (back) ctx.fillRect(-3.6, hy - 2, 7.6, 4.6);
      break;
  }
}

function hat(ctx: Ctx, kind: number, hy: number) {
  if (kind === 1) { // straw
    ctx.fillStyle = '#e2c27a'; ctx.beginPath(); ctx.ellipse(0.3, hy - 2.6, 6, 1.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d4ad5e'; ctx.beginPath(); ctx.ellipse(0.3, hy - 3.6, 3.3, 2.4, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a8443a'; ctx.fillRect(-2.8, hy - 3.4, 6.2, 0.8);
  } else if (kind === 2) { // cap
    ctx.fillStyle = '#4b4f57'; ctx.beginPath(); ctx.ellipse(0.3, hy - 3, 3.9, 2.2, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(1.5, hy - 3.2, 3.6, 1);
  } else if (kind === 3) { // bonnet
    ctx.fillStyle = '#efe6d4'; ctx.beginPath(); ctx.arc(0.1, hy - 1.2, 4.4, Math.PI * 0.85, Math.PI * 2.1); ctx.fill();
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

export function portrait(a: Agent, age: number, size = 96): string {
  const key = `${a.id}|${a.look.hair}|${a.look.hairStyle}|${a.look.skin}|${Math.floor(age / 6)}|${Math.round(a.mood / 25)}|${a.alive ? 1 : 0}|${size}`;
  const hit = portraitCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const k = size / 96;
  ctx.scale(k, k);
  const bgc = mix(CLOTH[(a.look.shirt + 5) % CLOTH.length], hex('#f5eedb'), 0.72);
  const g = ctx.createRadialGradient(48, 40, 8, 48, 48, 60);
  g.addColorStop(0, rgb(shade(bgc, 1.08))); g.addColorStop(1, rgb(shade(bgc, 0.88)));
  ctx.fillStyle = g; ctx.fillRect(0, 0, 96, 96);
  const skin = SKIN[a.look.skin % SKIN.length];
  const hair = hairColor(a, age);
  const shirt = CLOTH[a.look.shirt % CLOTH.length];
  const kid = age < 13;
  const sc = kid ? 0.82 : 1;
  ctx.translate(48, 56); ctx.scale(sc, sc); ctx.translate(-48, -56);
  // shoulders
  ctx.fillStyle = rgb(shirt);
  ctx.beginPath(); ctx.moveTo(14, 100); ctx.quadraticCurveTo(18, 70, 48, 68); ctx.quadraticCurveTo(78, 70, 82, 100); ctx.fill();
  ctx.fillStyle = rgb(shade(shirt, 0.8)); ctx.beginPath(); ctx.moveTo(40, 68); ctx.lineTo(48, 78); ctx.lineTo(56, 68); ctx.fill();
  const ap = APRON[a.occupation];
  if (ap) { ctx.fillStyle = ap; ctx.fillRect(36, 80, 24, 20); }
  // neck & head
  ctx.fillStyle = rgb(shade(skin, 0.9)); ctx.fillRect(42, 56, 12, 14);
  // long hair behind
  ctx.fillStyle = rgb(hair);
  const st = age > 70 && a.sex === 'm' ? 4 : a.look.hairStyle;
  if (st === 0) { ctx.beginPath(); ctx.ellipse(48, 52, 22, 28, 0, 0, Math.PI * 2); ctx.fill(); }
  if (st === 5) { ctx.beginPath(); ctx.ellipse(70, 50, 6, 16, 0.4, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = rgb(skin);
  ctx.beginPath(); ctx.ellipse(48, 44, 17, 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(31, 46, 3.5, 5, 0, 0, Math.PI * 2); ctx.ellipse(65, 46, 3.5, 5, 0, 0, Math.PI * 2); ctx.fill();
  // hair on top
  ctx.fillStyle = rgb(hair);
  ctx.beginPath();
  if (st === 4) { ctx.ellipse(33, 38, 4, 8, 0.2, 0, Math.PI * 2); ctx.ellipse(63, 38, 4, 8, -0.2, 0, Math.PI * 2); }
  else if (st === 6) { for (let i = 0; i < 9; i++) ctx.arc(32 + i * 4, 28 + (i % 2) * 3, 6, 0, Math.PI * 2); }
  else if (st === 3) ctx.ellipse(48, 30, 17, 9, 0, Math.PI, Math.PI * 2);
  else { ctx.ellipse(48, 32, 19, 14, 0, Math.PI, Math.PI * 2); ctx.ellipse(36, 34, 7, 10, 0.4, 0, Math.PI * 2); }
  ctx.fill();
  if (st === 1) { ctx.beginPath(); ctx.arc(48, 18, 7, 0, Math.PI * 2); ctx.fill(); }
  // face
  const happy = a.mood > 60, sad = a.mood < 35;
  ctx.fillStyle = '#2a1d16';
  ctx.beginPath(); ctx.ellipse(41, 45, 2, sad ? 1.6 : 2.3, 0, 0, Math.PI * 2); ctx.ellipse(55, 45, 2, sad ? 1.6 : 2.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = rgb(shade(hair, 0.8)); ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(37, sad ? 39 : 40); ctx.lineTo(44, sad ? 41 : 39.5); ctx.moveTo(52, sad ? 41 : 39.5); ctx.lineTo(59, sad ? 39 : 40); ctx.stroke();
  ctx.strokeStyle = rgb(shade(skin, 0.75)); ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(48, 47); ctx.lineTo(46.5, 52); ctx.lineTo(49, 52.5); ctx.stroke();
  ctx.strokeStyle = '#8a3f35'; ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (happy) ctx.arc(48, 55, 5, 0.2, Math.PI - 0.2); else if (sad) ctx.arc(48, 61, 5, Math.PI + 0.4, -0.4); else { ctx.moveTo(44, 57); ctx.lineTo(52, 57); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(220,110,100,0.25)'; ctx.beginPath(); ctx.arc(37, 52, 3.5, 0, Math.PI * 2); ctx.arc(59, 52, 3.5, 0, Math.PI * 2); ctx.fill();
  if (age > 45) { ctx.strokeStyle = rgb(shade(skin, 0.82)); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(36, 49); ctx.lineTo(39, 50); ctx.moveTo(57, 50); ctx.lineTo(60, 49); ctx.stroke(); }
  if (a.look.beard && age >= 18) { ctx.fillStyle = rgb(hair); ctx.beginPath(); ctx.ellipse(48, 58, 13, 9, 0, 0, Math.PI); ctx.fill(); ctx.fillStyle = '#8a3f35'; ctx.fillRect(45, 56.5, 6, 1.6); }
  if (a.occupation === 'farmer') { ctx.fillStyle = '#e2c27a'; ctx.beginPath(); ctx.ellipse(48, 27, 30, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#d4ad5e'; ctx.beginPath(); ctx.ellipse(48, 24, 16, 11, 0, Math.PI, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#a8443a'; ctx.fillRect(33, 21, 30, 3); }
  if (!a.alive) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = 'rgba(80,80,90,0.45)'; ctx.fillRect(0, 0, size, size); }
  const url = c.toDataURL();
  portraitCache.set(key, url);
  if (portraitCache.size > 400) portraitCache.delete(portraitCache.keys().next().value!);
  return url;
}
