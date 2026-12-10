// Visual identity: a warm, controlled palette shared by terrain, buildings, characters and UI.

export const TW = 64, TH = 32;
/** tile (x,y) centre → screen offset (unscaled) */
export const isoX = (x: number, y: number) => (x - y) * (TW / 2);
export const isoY = (x: number, y: number) => (x + y) * (TH / 2);
export function unIso(sx: number, sy: number): [number, number] {
  const a = sx / (TW / 2), b = sy / (TH / 2);
  return [(a + b) / 2, (b - a) / 2];
}

export type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const rgb = (c: RGB, a = 1) => (a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (c: RGB, k: number): RGB => (k < 1 ? [c[0] * k, c[1] * k, c[2] * k] : mix(c, [255, 255, 255], k - 1));

// season index: 0 spring 1 summer 2 autumn 3 winter
export const GRASS: RGB[] = [hex('#86b552'), hex('#79a646'), hex('#a3a14f'), hex('#dce3e2')];
export const GRASS2: RGB[] = [hex('#9cc560'), hex('#8db553'), hex('#b8a957'), hex('#e8edee')];
export const MEADOW: RGB[] = [hex('#93bd5e'), hex('#8aaf52'), hex('#b39a52'), hex('#d6ddda')];
export const FOREST_FLOOR: RGB[] = [hex('#5f8b3f'), hex('#557f38'), hex('#7f7238'), hex('#c2cac6')];
export const SNOW: RGB = hex('#eef2f5');
export const SAND: RGB = hex('#e3cf98');
export const WATER: RGB = hex('#4f8fb0');
export const WATER_DEEP: RGB = hex('#3b7296');
export const WATER_ICE: RGB = hex('#b9d3df');
export const DIRT: RGB = hex('#b08b5c');
export const ROAD: RGB = hex('#c9b48e');
export const COBBLE: RGB = hex('#b9ac98');
export const PLAZA: RGB = hex('#cdbfa4');
export const ROCK: RGB = hex('#9a958c');
export const SOIL: RGB = hex('#8a6442');
export const SLAB_TOP: RGB = hex('#7a5a3c');
export const SLAB: RGB = hex('#5e4430');

export const WALLS: RGB[] = ['#efe2c6', '#e8d3b0', '#f2e9d8', '#d9c2a0', '#e9dcc9', '#cfd6cf', '#e6c9b4', '#dfd3bb'].map(hex);
export const TIMBER: RGB = hex('#5b3f2b');
export const ROOFS: RGB[] = ['#b4573d', '#9c4a35', '#5d6f86', '#6f7d5a', '#8a5a44', '#c06a45', '#4f5f74'].map(hex);
export const THATCH: RGB = hex('#c9a45c');
export const STONE_WALL: RGB = hex('#b7ada0');
export const WOOD: RGB = hex('#9a6b43');
export const WOOD_DARK: RGB = hex('#6e4a2e');

export const SKIN: RGB[] = ['#f6d7bf', '#efc7a5', '#e0b08a', '#c99066', '#ad7650', '#8c5a3b', '#6d432b', '#4f2f1e'].map(hex);
export const HAIR: RGB[] = ['#2a1d15', '#4a3020', '#6b4528', '#9a6a3a', '#c99a55', '#e2c27a', '#a8432a', '#8a8580', '#d9d6d0'].map(hex);
export const CLOTH: RGB[] = ['#a8443a', '#c97b3a', '#d9b54a', '#6d8f3e', '#3f7a64', '#3d6f99', '#56589a', '#7d4f8c', '#9b5e6e', '#6b5a48', '#8c8c86', '#3e4a5a', '#b9a27c', '#5f7f8f'].map(hex);

export const UI = {
  ink: '#2b2a33', parchment: '#f5eedb', amber: '#d98e32', moss: '#6b8f47', rose: '#b4573d', sky: '#5d86a8',
};

export const CAT_COLOR: Record<string, string> = {
  economy: '#c98a2c', social: '#4f8f86', family: '#b4577a', politics: '#5d6fa8', environment: '#5f8f4a', discovery: '#8f6bb0',
  conflict: '#b4473d', emergency: '#d0542f', migration: '#7a8f9e', construction: '#9a7046', intervention: '#7d5fb0', history: '#8a7a66', spirit: '#c9a227',
};
