/**
 * Materials painted once at start-up into small tileable images, so paper has grain and fibres and the
 * dock has a woven bookcloth, without shipping any image files. Exposed as CSS custom properties.
 */

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}

/** Paper: fine speckle, a few longer fibres and faint mottling, drawn with wrap-around so it tiles. */
function paper(size: number): string {
  const [c, g] = canvas(size, size);
  const rnd = lcg(1847);
  const wrap = (fn: (ox: number, oy: number) => void) => { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) fn(ox, oy); };
  // mottling: soft blotches of slightly darker and lighter paper
  for (let i = 0; i < 26; i++) {
    const x = rnd() * size, y = rnd() * size, r = 18 + rnd() * 46, dark = rnd() < 0.55;
    wrap((ox, oy) => {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, dark ? 'rgba(120,90,40,0.045)' : 'rgba(255,250,235,0.07)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    });
  }
  // speckle
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * size, y = rnd() * size, dark = rnd() < 0.7;
    g.fillStyle = dark ? `rgba(70,50,25,${0.05 + rnd() * 0.08})` : `rgba(255,252,240,${0.12 + rnd() * 0.15})`;
    const s = 0.5 + rnd() * 0.9;
    g.fillRect(x, y, s, s);
  }
  // fibres
  g.lineCap = 'round';
  for (let i = 0; i < 120; i++) {
    const x = rnd() * size, y = rnd() * size, len = 5 + rnd() * 18, a = rnd() * Math.PI, bend = (rnd() - 0.5) * 8;
    const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
    const col = rnd() < 0.75 ? `rgba(105,80,45,${0.06 + rnd() * 0.08})` : `rgba(255,250,232,${0.25 + rnd() * 0.2})`;
    wrap((ox, oy) => {
      g.strokeStyle = col; g.lineWidth = 0.45 + rnd() * 0.35;
      g.beginPath(); g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + dx / 2 - dy / len * bend, y + oy + dy / 2 + dx / len * bend, x + ox + dx, y + oy + dy);
      g.stroke();
    });
  }
  return c.toDataURL('image/png');
}

/** Bookcloth: a fine linen weave in light and shade. */
function weave(size: number): string {
  const [c, g] = canvas(size, size);
  const rnd = lcg(77);
  for (let y = 0; y < size; y += 2) { g.fillStyle = `rgba(255,255,255,${0.025 + rnd() * 0.03})`; g.fillRect(0, y, size, 1); }
  for (let x = 0; x < size; x += 2) { g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.05})`; g.fillRect(x, 0, 1, size); }
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`; g.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 2, 1); }
  return c.toDataURL('image/png');
}

/** A torn, deckled paper edge in the page colour, to sit along the top of a page. */
function deckle(w: number, h: number, color: string): string {
  const [c, g] = canvas(w, h);
  const rnd = lcg(9);
  g.fillStyle = color;
  g.beginPath(); g.moveTo(0, h);
  let y = h * 0.45;
  for (let x = 0; x <= w; x += 2) {
    y += (rnd() - 0.5) * 1.6; y = Math.max(h * 0.12, Math.min(h * 0.8, y));
    if (x === w) y = h * 0.45; // seamless when repeated
    g.lineTo(x, y);
  }
  g.lineTo(w, h); g.closePath(); g.fill();
  return c.toDataURL('image/png');
}

let installed = false;
export function installMaterials() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  try {
    const st = document.documentElement.style;
    st.setProperty('--grain', `url(${paper(256)})`);
    st.setProperty('--weave', `url(${weave(48)})`);
    st.setProperty('--deckle', `url(${deckle(240, 12, '#ece1c4')})`);
  } catch { /* a canvas may be unavailable (tests); the plain colours still work */ }
}
