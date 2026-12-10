/**
 * The valley's engraved icon set. Every icon is drawn on a 24-unit grid with a 1.5 stroke in the current
 * text colour, like a woodcut line, with an optional wash (class "w") like hand-tinting on a print.
 * No emoji anywhere in the interface: everything here was drawn for this game.
 */

/** An Archimedean spiral from the centre outwards: the spirit's sigil, carved on its shrine. */
export function spiralPath(cx: number, cy: number, rMax: number, turns = 2.6, start = 0.6): string {
  const steps = Math.round(turns * 36);
  const a = rMax / (turns * Math.PI * 2);
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const th = start + (i / steps) * turns * Math.PI * 2;
    const r = a * (th - start) + 0.4;
    const x = cx + Math.cos(th) * r, y = cy + Math.sin(th) * r;
    d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
  }
  return d;
}

const CLOUD = 'M7 17h10.6a3.4 3.4 0 0 0 .2-6.8 5.1 5.1 0 0 0-9.8-1.1A4 4 0 0 0 7 17z';
const CLOUD_HI = 'M7 14h10.6a3.4 3.4 0 0 0 .2-6.8 5.1 5.1 0 0 0-9.8-1.1A4 4 0 0 0 7 14z';
const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/><circle class="w" cx="12" cy="12" r="4"/>';
const HOUSE = '<path class="w" d="M5.5 10.5 12 5l6.5 5.5v10h-13z"/><path d="M3.5 12 12 4.5l8.5 7.5"/><path d="M5.5 10.5v10h13v-10"/><path d="M10 20.5v-5h4v5"/><path d="M16 7V4.5h2v4.2"/>';
const LOAF = '<path class="w" d="M4 14.5C4 10.3 7.6 8 12 8s8 2.3 8 6.5v3.2a1.3 1.3 0 0 1-1.3 1.3H5.3A1.3 1.3 0 0 1 4 17.7z"/><path d="M4 14.5C4 10.3 7.6 8 12 8s8 2.3 8 6.5v3.2a1.3 1.3 0 0 1-1.3 1.3H5.3A1.3 1.3 0 0 1 4 17.7z"/><path d="M8.6 9.2 7.4 12.4M12.6 8.6l-1.2 3.4M16.6 9.6l-1.2 3"/>';
const HAMMER = '<path class="w" d="m14.2 3.2 6.6 6.6-2.6 2.6-6.6-6.6z"/><path d="m14.2 3.2 6.6 6.6-2.6 2.6-6.6-6.6z"/><path d="M13.6 9.4 4.4 18.6a1.6 1.6 0 0 0 2.3 2.3l9.2-9.2"/>';
const PURSE = '<path class="w" d="M6 11c-1.6 1.7-2.5 3.8-2.5 5.6 0 2.6 3.8 3.9 8.5 3.9s8.5-1.3 8.5-3.9c0-1.8-.9-3.9-2.5-5.6z"/><path d="M6 11c-1.6 1.7-2.5 3.8-2.5 5.6 0 2.6 3.8 3.9 8.5 3.9s8.5-1.3 8.5-3.9c0-1.8-.9-3.9-2.5-5.6"/><path d="M6 11h12M7.5 11 6 6.5c2 .8 4 .8 6-1 2 1.8 4 1.8 6 1L16.5 11"/><path d="M12 14v3.5M10.5 15.5h3"/>';
const BOLT = '<path class="w" d="M13.5 2.5 5.5 13.5h6l-1.5 8 8-11h-6z"/><path d="M13.5 2.5 5.5 13.5h6l-1.5 8 8-11h-6z"/>';
const WHEAT = '<path d="M12 21V6"/><path d="M12 6c-1.6-.8-2.3-2.2-2-3.6 1.5.2 2.4 1.5 2 3.6zM12 6c1.6-.8 2.3-2.2 2-3.6-1.5.2-2.4 1.5-2 3.6z"/><path d="M12 10.5c-2.2-.4-3.4-1.9-3.4-3.7 2 0 3.4 1.5 3.4 3.7zM12 10.5c2.2-.4 3.4-1.9 3.4-3.7-2 0-3.4 1.5-3.4 3.7zM12 15c-2.2-.4-3.4-1.9-3.4-3.7 2 0 3.4 1.5 3.4 3.7zM12 15c2.2-.4 3.4-1.9 3.4-3.7-2 0-3.4 1.5-3.4 3.7z"/>';
const BOOK = '<path class="w" d="M4 5.5c2.7-.8 5.4-.6 8 1.2v13c-2.6-1.8-5.3-2-8-1.2z"/><path d="M4 5.5c2.7-.8 5.4-.6 8 1.2 2.6-1.8 5.3-2 8-1.2v13c-2.7-.8-5.4-.6-8 1.2-2.6-1.8-5.3-2-8-1.2z"/><path d="M12 6.7v13"/>';

export const ICONS: Record<string, string> = {
  // ---- the dock
  people: '<circle class="w" cx="9" cy="8.5" r="3.3"/><circle cx="9" cy="8.5" r="3.3"/><path d="M3 20.5c.3-3.7 2.8-6.2 6-6.2s5.7 2.5 6 6.2"/><path d="M14.4 5.4a2.9 2.9 0 1 1 1.3 5.6"/><path d="M17.4 13.7c2 .7 3.4 2.6 3.6 5.3"/>',
  chronicle: '<path class="w" d="M8 7.5h10.5v11a2 2 0 0 1-2 2H8z"/><rect x="6" y="3.5" width="14.5" height="4" rx="2"/><path d="M8 7.5v9M8 16.5H5.5a2 2 0 0 0 0 4h11a2 2 0 0 0 2-2v-11"/><path d="M10.8 11h5M10.8 14h5"/>',
  village: '<path class="w" d="M5 20.5v-7l5-4.5 5 4.5v7z"/><path d="M2.5 20.5h19"/><path d="M3.3 14.2 10 8.2l6.7 6"/><path d="M5 12.8v7.7M15 12.8v7.7"/><path d="M8.5 20.5V17h3v3.5"/><circle cx="18.2" cy="9.6" r="3"/><path d="M18.2 12.6v7.9"/>',
  build: HAMMER,
  spirit: '<path d="' + spiralPath(12, 12, 9.2, 2.5, 0.3) + '"/>',
  lab: '<path class="w" d="M4.2 15.6a4.9 4.9 0 0 0 9.6 0z"/><circle cx="9" cy="14.8" r="5"/><path d="M12.6 11.3c1.9-2.9 4.5-4.6 8-4.2M13.9 13c2-1.9 4.4-3 7.2-3.4M21 7.1l.6 2.4"/><path d="M5 21.2h8"/>',

  // ---- time, season and weather
  spring: '<path d="M12 20.5v-8"/><path class="w" d="M12 14c-3.9 0-6.4-2.2-6.4-6 3.9 0 6.4 2 6.4 6zM12 11.8c0-3.6 2.2-5.8 6.4-5.8 0 3.8-2.6 5.8-6.4 5.8z"/><path d="M12 14c-3.9 0-6.4-2.2-6.4-6 3.9 0 6.4 2 6.4 6zM12 11.8c0-3.6 2.2-5.8 6.4-5.8 0 3.8-2.6 5.8-6.4 5.8z"/><path d="M7.5 20.5h9"/>',
  summer: SUN,
  autumn: '<path class="w" d="M5 19C5 10.5 10.8 4.6 19.5 4.5 19.5 13 13.8 19 5 19z"/><path d="M5 19C5 10.5 10.8 4.6 19.5 4.5 19.5 13 13.8 19 5 19z"/><path d="M3.5 20.5 15 9M9.5 14.5h4M12.5 11.5V8"/>',
  winter: '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6"/><path d="M9.8 4.6 12 6.6l2.2-2M9.8 19.4l2.2-2 2.2 2M4.4 10.6l2.9.7.6-2.9M19.6 13.4l-2.9-.7-.6 2.9M5.4 14.9l2.5-1.7M18.6 9.1l-2.5 1.7M4.4 13.4l2.9-.7.6 2.9M19.6 10.6l-2.9.7-.6-2.9"/>',
  clear: SUN,
  cloudy: '<path d="M8.5 6.2a3.6 3.6 0 0 1 6.4 1.4M8 3v1.4M3.2 7.8h1.4M4.6 4l1 1"/><path class="w" d="' + CLOUD + '"/><path d="' + CLOUD + '"/>',
  rain: '<path class="w" d="' + CLOUD_HI + '"/><path d="' + CLOUD_HI + '"/><path d="m8.5 17-1.2 3M12.5 17l-1.2 3M16.5 17l-1.2 3"/>',
  storm: '<path class="w" d="' + CLOUD_HI + '"/><path d="' + CLOUD_HI + '"/><path d="m12.8 14.5-2.6 3.7h3.2l-2.2 3.6"/>',
  snow: '<path class="w" d="' + CLOUD_HI + '"/><path d="' + CLOUD_HI + '"/><path d="M8 18.2h.01M12 17.2h.01M16 18.2h.01M10 21h.01M14 21h.01" stroke-width="2.2"/>',
  fog: '<path d="M4 8.5h16M3 12h14M6 15.5h15M4 19h11"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="2.6"/>',

  // ---- prayers
  food: LOAF,
  customers: '<path class="w" d="M4 10.5h16l-1.7 9a1.5 1.5 0 0 1-1.5 1.2H7.2a1.5 1.5 0 0 1-1.5-1.2z"/><path d="M4 10.5h16l-1.7 9a1.5 1.5 0 0 1-1.5 1.2H7.2a1.5 1.5 0 0 1-1.5-1.2z"/><path d="M7.5 10.5 10 4.5M16.5 10.5 14 4.5"/><path d="M9 13.5v4.5M12 13.5v4.5M15 13.5v4.5"/>',
  work: '<path class="w" d="M15.4 3.6 20.4 8.6l-2 2-5-5z"/><path d="m15.4 3.6 5 5-2 2-5-5z"/><path d="M14.4 7.6 3.9 18.1a1.5 1.5 0 0 0 2 2.1L16.4 9.6"/><path d="M4 5.5h5M6.5 3v5"/>',
  love: '<path class="w" d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/><path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
  comfort: '<path class="w" d="M12 3.5s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z"/><path d="M12 3.5s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  victory: '<path d="M8 20.5c-3.6-2.2-5-6.2-4-11M16 20.5c3.6-2.2 5-6.2 4-11"/><path class="w" d="M4.6 12.5c1.6.1 2.7 1 3 2.4-1.6 0-2.7-.9-3-2.4zM4.2 9.3c1.5-.4 2.8.2 3.4 1.5-1.5.4-2.8-.2-3.4-1.5zM6 16.2c1.6-.3 2.8.5 3.2 1.8-1.6.3-2.8-.4-3.2-1.8zM19.4 12.5c-1.6.1-2.7 1-3 2.4 1.6 0 2.7-.9 3-2.4zM19.8 9.3c-1.5-.4-2.8.2-3.4 1.5 1.5.4 2.8-.2 3.4-1.5zM18 16.2c-1.6-.3-2.8.5-3.2 1.8 1.6.3 2.8-.4 3.2-1.8z"/><path d="M4.6 12.5c1.6.1 2.7 1 3 2.4-1.6 0-2.7-.9-3-2.4zM4.2 9.3c1.5-.4 2.8.2 3.4 1.5-1.5.4-2.8-.2-3.4-1.5zM6 16.2c1.6-.3 2.8.5 3.2 1.8-1.6.3-2.8-.4-3.2-1.8zM19.4 12.5c-1.6.1-2.7 1-3 2.4 1.6 0 2.7-.9 3-2.4zM19.8 9.3c-1.5-.4-2.8.2-3.4 1.5 1.5.4 2.8-.2 3.4-1.5zM18 16.2c-1.6-.3-2.8.5-3.2 1.8 1.6.3 2.8-.4 3.2-1.8z"/><path d="m12 4 1.1 2.3 2.4.3-1.8 1.7.5 2.4L12 9.5l-2.2 1.2.5-2.4-1.8-1.7 2.4-.3z"/>',
  vengeance: '<path class="w" d="M12 2.5 14 6v8h-4V6z"/><path d="M12 2.5 14 6v8h-4V6zM12 5.5V13"/><path d="M7 14h10M10.8 14v4.5h2.4V14"/><circle cx="12" cy="20" r="1.5"/>',
  home: HOUSE,

  // ---- powers
  storm_power: '<path class="w" d="' + CLOUD_HI + '"/><path d="' + CLOUD_HI + '"/><path d="m12.8 14.5-2.6 3.7h3.2l-2.2 3.6"/>',
  drought: '<circle class="w" cx="12" cy="9" r="3.6"/><circle cx="12" cy="9" r="3.6"/><path d="M12 2.5v1.6M5.5 9h1.6M16.9 9h1.6M7.4 4.4l1.1 1.1M15.5 5.5l1.1-1.1"/><path d="M3 16h18M6 16l1.5 2.2-1 2.3M12 16l-1 2 1.4 2.5M17.5 16l1.2 2.4-.7 2.1"/>',
  flood: '<path d="M3 8.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0M3 13c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0M3 17.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0"/>',
  blight: '<path d="M12 21v-7.5c0-3 1.5-5.3 4.8-6.3"/><path class="w" d="M16.8 7.2c-.4 2.9.9 5 3.3 6-0-2.8-1.1-5-3.3-6z"/><path d="M16.8 7.2c-.4 2.9.9 5 3.3 6-0-2.8-1.1-5-3.3-6z"/><path d="M12 15c-2.4-.2-4.5 1-5.6 3.6 2.6.4 4.7-.7 5.6-3.6z"/><path d="M7 4.5l1.5 1.5M10 3v2M4.5 8h2"/><path d="M8 21h8"/>',
  bumper_harvest: WHEAT,
  fish_bloom: '<path class="w" d="M3.5 12c2.6-3.6 6.6-5 10.8-3.8 1.8.5 3.2 1.8 4.2 3.8-1 2-2.4 3.3-4.2 3.8C10.1 17 6.1 15.6 3.5 12z"/><path d="M3.5 12c2.6-3.6 6.6-5 10.8-3.8 1.8.5 3.2 1.8 4.2 3.8-1 2-2.4 3.3-4.2 3.8C10.1 17 6.1 15.6 3.5 12z"/><path d="m18.5 12 3-3v6z"/><circle cx="7.6" cy="11.4" r=".6" class="f"/><path d="M10.5 9.3c.9 1.7.9 3.7 0 5.4"/>',
  caravan: '<path class="w" d="M3.5 15V9.5C3.5 6.5 6.5 4.5 10 4.5s6.5 2 6.5 5V15z"/><path d="M3.5 15V9.5C3.5 6.5 6.5 4.5 10 4.5s6.5 2 6.5 5V15z"/><path d="M7 5.5v9.5M13 5.5v9.5M2.5 15h18.5l-1.5-3h-3"/><circle cx="7" cy="18.2" r="2.3"/><circle cx="16" cy="18.2" r="2.3"/>',
  gift_treasury: PURSE,
  drain_treasury: '<path d="M6 11c-1.6 1.7-2.5 3.8-2.5 5.6 0 2.6 3.8 3.9 8.5 3.9s8.5-1.3 8.5-3.9c0-1.8-.9-3.9-2.5-5.6M6 11h12M7.5 11 6 6.5c2 .8 4 .8 6-1 2 1.8 4 1.8 6 1L16.5 11"/><path d="m10 14.5 1.2 1.6-1.4 1.4 1.3 1.6"/><path d="M14.5 21.5v.01M16.5 22.5v.01" stroke-width="2"/>',
  remove_food: '<path class="w" d="M4 16c0-3.5 3-6 7-6 3.2 0 5.5 1.6 6.6 4l2.4.6-2 1.4z"/><path d="M4 16c0-3.5 3-6 7-6 3.2 0 5.5 1.6 6.6 4l2.4.6-2 1.4H4z"/><path d="M4 16c-1.4 0-2 1-1.4 2.2.8 1.4 3 1.3 4.6.6"/><circle cx="14" cy="9.8" r="1.6"/><circle cx="16.6" cy="13.2" r=".5" class="f"/><path d="M8 16v2M13 16v2"/>',
  newcomers: '<path d="M3.5 21 15.5 5"/><path class="w" d="M13.2 9.4c-2.4.6-3.7 2.6-3.2 4.9.6 2.4 3 3.7 5.6 3.1s4.1-2.9 3.5-5.3c-.5-2.1-2.6-3.3-4.8-3.1z"/><path d="M13.2 9.4c-2.4.6-3.7 2.6-3.2 4.9.6 2.4 3 3.7 5.6 3.1s4.1-2.9 3.5-5.3c-.5-2.1-2.6-3.3-4.8-3.1z"/><path d="M14.3 9.1l-.8-2.2 2.5 1M12.8 12.2c1.2.6 2.6.7 4 .2"/><path d="M2 21h6"/>',
  festival: '<path d="M2.5 5c6.3 4 12.7 4 19 0"/><path class="w" d="m5 6.5 1 4.6 2.4-3.6zM10 8.3l1.6 4.3 1.6-4.3zM15.6 7.5l2.4 3.6 1-4.6z"/><path d="m5 6.5 1 4.6 2.4-3.6M10 8.3l1.6 4.3 1.6-4.3M15.6 7.5l2.4 3.6 1-4.6"/><path d="M6.5 16.5l1.2 1.2M12 15.5v1.8M17.5 16.5l-1.2 1.2M9 20.5h6"/>',
  scandal: '<path class="w" d="M4 6.5h12a2 2 0 0 1 2 2V14a2 2 0 0 1-2 2h-6l-4 3.5V16H4a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2z"/><path d="M4 6.5h12a2 2 0 0 1 2 2V14a2 2 0 0 1-2 2h-6l-4 3.5V16H4a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2z"/><path d="M5.5 11.2c1-1 2-1 3 0s2 1 3 0 2-1 3 0"/><path d="M20 4.5l1.5-1.5M20.8 8h1.7"/>',
  lightning: BOLT,
  tech: '<path class="w" d="M12.00 5.40 L13.68 3.57 L15.29 4.05 L15.67 6.51 L16.67 7.33 L19.15 7.22 L19.95 8.71 L18.47 10.71 L18.60 12.00 L20.43 13.68 L19.95 15.29 L17.49 15.67 L16.67 16.67 L16.78 19.15 L15.29 19.95 L13.29 18.47 L12.00 18.60 L10.32 20.43 L8.71 19.95 L8.33 17.49 L7.33 16.67 L4.85 16.78 L4.05 15.29 L5.53 13.29 L5.40 12.00 L3.57 10.32 L4.05 8.71 L6.51 8.33 L7.33 7.33 L7.22 4.85 L8.71 4.05 L10.71 5.53Z"/><path d="M12.00 5.40 L13.68 3.57 L15.29 4.05 L15.67 6.51 L16.67 7.33 L19.15 7.22 L19.95 8.71 L18.47 10.71 L18.60 12.00 L20.43 13.68 L19.95 15.29 L17.49 15.67 L16.67 16.67 L16.78 19.15 L15.29 19.95 L13.29 18.47 L12.00 18.60 L10.32 20.43 L8.71 19.95 L8.33 17.49 L7.33 16.67 L4.85 16.78 L4.05 15.29 L5.53 13.29 L5.40 12.00 L3.57 10.32 L4.05 8.71 L6.51 8.33 L7.33 7.33 L7.22 4.85 L8.71 4.05 L10.71 5.53Z"/><circle cx="12" cy="12" r="2.6"/>',
  tax: '<path d="M12 3.5v17M7 20.5h10M4.5 7h15"/><path d="M12 4.6 4.5 7l-2 6.5M4.5 7l2 6.5M19.5 7l-2 6.5M19.5 7l2 6.5"/><path class="w" d="M2.5 13.5a2 2 0 0 0 4 0zM17.5 13.5a2 2 0 0 0 4 0z"/><path d="M2.5 13.5a2 2 0 0 0 4 0zM17.5 13.5a2 2 0 0 0 4 0z"/>',
  ally: '<circle class="w" cx="9" cy="12" r="5.5"/><circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>',
  discord: '<path d="M4 4l11 11M20 4 9 15"/><path d="M13.5 16.5l3 3M16 14l3 3M10.5 16.5l-3 3M8 14l-3 3"/><path d="M4 4h3v3M20 4h-3v3"/>',

  // ---- technologies
  iron_plough: '<path class="w" d="M6.5 14.5 12 9l5 5.5c-1.8 2.6-4.5 3.6-7.5 2.8z"/><path d="M6.5 14.5 12 9l5 5.5c-1.8 2.6-4.5 3.6-7.5 2.8zM12 9l5.5-5.5M15.5 3.5l3.5 3.5"/><path d="M3 20.5c3-1.5 6-1.5 9 0s6 1.5 9 0"/>',
  crop_rotation: '<path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3M4.5 12a7.5 7.5 0 0 1 12.8-5.3"/><path d="m17.8 3.2-.5 3.7-3.7-.5M6.2 20.8l.5-3.7 3.7.5"/><path class="w" d="M12 14c-1.6 0-2.6-1-2.6-2.6 1.6 0 2.6 1 2.6 2.6zM12 12.8c0-1.6 1-2.6 2.6-2.6 0 1.6-1 2.6-2.6 2.6z"/><path d="M12 15.5v-3.5"/>',
  fishing_nets: '<path d="M3 4.5c6 2 12 2 18 0L18 20c-4 1-8 1-12 0z"/><path d="M7 5.7 9 20.7M12 6.2v14.8M17 5.7l-2 15M4 9.5c5.3 1.4 10.7 1.4 16 0M5 14.5c4.7 1.2 9.3 1.2 14 0"/>',
  water_mill: '<circle class="w" cx="12" cy="11" r="7"/><circle cx="12" cy="11" r="7"/><circle cx="12" cy="11" r="1.8"/><path d="M12 4v5.2M12 12.8V18M5 11h5.2M13.8 11H19M7 6l3.7 3.7M13.3 12.3 17 16M7 16l3.7-3.7M13.3 9.7 17 6"/><path d="M3 20c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0"/>',
  bellows: '<path class="w" d="M4 8.5 13 5l3 7-3 7-9-3.5z"/><path d="M4 8.5 13 5l3 7-3 7-9-3.5zM4 8.5c-1.4 2.4-1.4 4.6 0 7"/><path d="M16 12h5.5M13 5l-1.5-2M13 19l-1.5 2"/>',
  bookkeeping: BOOK + '<path d="M6 9.5c1.4-.3 2.8-.2 4 .4M6 12.5c1.4-.3 2.8-.2 4 .4M14 9.9c1.2-.6 2.6-.7 4-.4M14 12.9c1.2-.6 2.6-.7 4-.4"/>',
  notice_board: '<path class="w" d="M3.5 4.5h17v10h-17z"/><path d="M3.5 4.5h17v10h-17zM6 14.5v6.5M18 14.5v6.5"/><path d="M6.5 7.5h4.5v4.5H6.5zM13.5 7.5h4M13.5 10h3"/><circle cx="8.75" cy="7.5" r=".6" class="f"/>',
  herbal_medicine: '<path d="M12 21v-9.5M12 15.5c-2.6-.2-4.6-2-5-4.7 2.7.1 4.6 1.9 5 4.7zM12 12.5c2.6-.2 4.6-2 5-4.7-2.7.1-4.6 1.9-5 4.7zM12 11.5c-1.6-1.7-1.8-4.4-.4-6.5 1.7 1.7 1.8 4.4.4 6.5z"/><path class="w" d="M12 15.5c-2.6-.2-4.6-2-5-4.7 2.7.1 4.6 1.9 5 4.7zM12 12.5c2.6-.2 4.6-2 5-4.7-2.7.1-4.6 1.9-5 4.7z"/><path d="M8 21h8"/>',

  // ---- buildings
  house: HOUSE,
  cottage: '<path class="w" d="M4 11.5c2-4 5-6.5 8-6.5s6 2.5 8 6.5v9H4z"/><path d="M2.5 13C4.6 7.7 8 4.5 12 4.5s7.4 3.2 9.5 8.5"/><path d="M4.5 11v9.5h15V11"/><path d="M10 20.5V16h4v4.5"/><path d="M6.5 9.8c1.6-.8 3.5-.4 5 .5M13 9.6c1.6-.9 3.3-.9 4.7 0"/>',
  shop: '<path d="M4 9.5v11h16v-11"/><path class="w" d="M3 5h18l-1 4.5c-.6 1-1.6 1.5-2.6 1.5-1.2 0-2.2-.7-2.6-1.6-.4.9-1.6 1.6-2.8 1.6s-2.4-.7-2.8-1.6C8.8 10.3 7.8 11 6.6 11 5.6 11 4.6 10.5 4 9.5z"/><path d="M3 5h18l-1 4.5c-.6 1-1.6 1.5-2.6 1.5-1.2 0-2.2-.7-2.6-1.6-.4.9-1.6 1.6-2.8 1.6s-2.4-.7-2.8-1.6C8.8 10.3 7.8 11 6.6 11 5.6 11 4.6 10.5 4 9.5z"/><path d="M7 20.5V14h4v6.5M13.5 14h4v3.5h-4z"/>',
  farmhouse: '<path class="w" d="M4 10 12 4l8 6v10.5H4z"/><path d="M2.5 11 12 4l9.5 7"/><path d="M4.5 9.5v11h15v-11"/><path d="M9 20.5v-6h6v6M9 14.5l6 6M15 14.5l-6 6"/><path d="M10.5 10h3"/>',
  tavern: '<path class="w" d="M5 7h10v12a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 5 19z"/><path d="M5 7h10v12a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 5 19z"/><path d="M15 9.5h2.5a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H15"/><path d="M4.5 7c0-1.6 1.2-2.7 2.5-2.7.6-1 1.7-1.6 3-1.6s2.4.6 3 1.6c1.3 0 2.5 1.1 2.5 2.7"/><path d="M8.5 10.5v6.5M11.5 10.5v6.5"/>',
  bakery: LOAF,
  smithy: '<path class="w" d="M3 7.5h14.5c0 2.4-1.6 3.8-4 4.3v2.7h-7v-2.7C4.8 11.3 3 9.9 3 7.5z"/><path d="M3 7.5h14.5c0 2.4-1.6 3.8-4 4.3v2.7h-7v-2.7C4.8 11.3 3 9.9 3 7.5zM17.5 7.5l3.5 1.3-3.5 1"/><path d="M7.5 14.5 5.5 20h12l-2-5.5"/><path d="M4 20.5h15"/>',
  carpentry: '<path class="w" d="M3.5 13.5 15 6l2 3.5-11.5 7.5z"/><path d="M3.5 13.5 15 6l2 3.5-11.5 7.5z"/><path d="M15 6l2-1.4a2.3 2.3 0 0 1 2.6 3.7L17 9.5"/><path d="m5.6 17 .8-1.3M7.8 15.6l.8-1.3M10 14.1l.8-1.3M12.2 12.7l.8-1.3"/>',
  store: '<path class="w" d="M7 6.5h10v11H7z"/><path d="M5.5 4.5h13v2h-13zM5.5 17.5h13v2h-13z"/><path d="M7 6.5h10v11H7z"/><path d="M7 9.5c3.3 1 6.7 1 10 0M7 12.5c3.3 1 6.7 1 10 0M7 15.5c3.3 1 6.7 1 10 0"/><path d="M17 12.5c1.6.3 3 1.5 3.5 4.5"/>',
  lumber: '<path d="M14.5 6.5 4 21"/><path class="w" d="M13.4 3.3c3.2-.4 6 1.3 7.3 4.3l-5.8 2.2c-.3-2.4-1.1-4.5-1.5-6.5z"/><path d="M13.4 3.3c3.2-.4 6 1.3 7.3 4.3l-5.8 2.2c-.3-2.4-1.1-4.5-1.5-6.5z"/>',
  quarry: '<path class="w" d="M3 20.5 6.5 13l4.5-1.5 3 3.5-1.5 5.5z"/><path d="M3 20.5 6.5 13l4.5-1.5 3 3.5-1.5 5.5zM12.5 20.5h8.5L19 15.5l-3.5-1-1.5 1.5"/><path d="M9 6.5l2.8-2.8 3.6 1.3.4 3.6-3 1.7-3.3-1z"/><path d="M6.5 13l2.5 2.5"/>',
  mine: '<path d="M12.5 10 4 21"/><path class="w" d="M4 7.5c4.8-4.4 11.2-4.4 16 0-1.4-.4-3-.6-4.4-.5L12.5 10l-1.6-3.2C8.6 6.6 6 6.9 4 7.5z"/><path d="M4 7.5c4.8-4.4 11.2-4.4 16 0-1.4-.4-3-.6-4.4-.5L12.5 10l-1.6-3.2C8.6 6.6 6 6.9 4 7.5z"/>',
  well: '<path class="w" d="M5 13.5h14v6.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M5 13.5h14v6.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM5 17h14"/><path d="M6.5 13.5V7M17.5 13.5V7M3.5 7.5 12 3l8.5 4.5"/><path d="M6.5 9h11M12 9v3"/><path d="M10.8 12h2.4v1.5h-2.4z"/>',
  market: '<path class="w" d="M3 9c2-1.6 4-1.6 6 0 2-1.6 4-1.6 6 0 2-1.6 4-1.6 6 0L19 4H5z"/><path d="M3 9c2-1.6 4-1.6 6 0 2-1.6 4-1.6 6 0 2-1.6 4-1.6 6 0L19 4H5zM9 4l-.3 4.6M15 4l.3 4.6"/><path d="M4.5 9v11.5M19.5 9v11.5M4.5 15h15"/><circle cx="8.5" cy="13" r="1.6"/><circle cx="12" cy="13" r="1.6"/><circle cx="15.5" cy="13" r="1.6"/>',
  mill: '<path class="w" d="M9 21l1-8h4l1 8z"/><path d="M9 21l1-8h4l1 8zM8 21h8"/><circle cx="12" cy="10" r="1.3"/><path d="M12.9 9.1 18.5 3.5l2 2-6.6 5.4M11.1 10.9 5.5 16.5l-2-2 6.6-5.4M11.1 9.1 5.5 3.5l-2 2 6.6 5.4M12.9 10.9l5.6 5.6 2-2-6.6-5.4"/>',
  shrine: '<path class="w" d="M9.5 18V6.8c0-1.6 1.1-3.3 2.5-3.3s2.5 1.7 2.5 3.3V18z"/><path d="M9.5 18V6.8c0-1.6 1.1-3.3 2.5-3.3s2.5 1.7 2.5 3.3V18zM6.5 18h11v3h-11z"/><path d="' + spiralPath(12, 10.2, 2.3, 1.9, 0.2) + '"/>',

  // ---- tools and actions
  inspect: '<circle class="w" cx="10.5" cy="10.5" r="6"/><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 6 6" stroke-width="2.4"/><path d="M7.5 9a3.4 3.4 0 0 1 2.4-2.4"/>',
  demolish: '<path d="M3 20.5h18M4.5 20.5v-5h5v5M9.5 15.5h5v5M14.5 18h3.5"/><path d="M4.5 15.5v-4h4M8.5 11.5l1.5 2"/><path class="w" d="M14 11l3-1 1 2.4-3 1zM17 5.5l2.5-.5.5 2.5-2.5.5zM11.5 6.5 13 5l1.5 1.5L13 8z"/><path d="M14 11l3-1 1 2.4-3 1zM17 5.5l2.5-.5.5 2.5-2.5.5zM11.5 6.5 13 5l1.5 1.5L13 8z"/>',
  hamlet: '<path d="M6 21V3.5"/><path class="w" d="M6 4c4-2 7 2 13 0v8.5c-6 2-9-2-13 0z"/><path d="M6 4c4-2 7 2 13 0v8.5c-6 2-9-2-13 0"/><path d="M3.5 21h5"/>',
  eye: '<path class="w" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="1" class="f"/>',
  gift: PURSE,
  save: BOOK + '<path d="M15.5 5.2V11l1.5-1.2 1.5 1.2V4.9"/>',
  snapshot: '<path d="M6 3.5h12M6 20.5h12"/><path class="w" d="M8.5 20.5c0-2.6 3.5-3.5 3.5-5s-0 0 0 0 3.5 2.4 3.5 5z"/><path d="M7.5 3.5c0 4.4 4.5 5.6 4.5 8.5s-4.5 4.1-4.5 8.5M16.5 3.5c0 4.4-4.5 5.6-4.5 8.5s4.5 4.1 4.5 8.5"/>',
  export: '<path d="M12 14.5V3.5M8 7.5l4-4 4 4"/><path d="M5 11.5v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8"/>',
  import: '<path d="M12 3.5v11M8 10.5l4 4 4-4"/><path d="M5 11.5v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8"/>',
  copy: '<path class="w" d="M8.5 7.5h11v13h-11z"/><path d="M8.5 7.5h11v13h-11z"/><path d="M15.5 7.5v-4h-11v13h4"/>',
  branch: '<circle cx="6" cy="5.5" r="2"/><circle cx="6" cy="18.5" r="2"/><circle cx="18" cy="8.5" r="2"/><path d="M6 7.5v9M18 10.5c0 4-5 3-10.6 6.6"/>',
  play: '<path class="w" d="M7 4.5v15l12-7.5z"/><path d="M7 4.5v15l12-7.5z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  candle: '<path class="w" d="M9 10h6v10.5H9z"/><path d="M9 10h6v10.5H9zM7 20.5h10"/><path d="M12 10V8.5"/><path d="M12 8.4c-1.4-.9-1.7-2.6-.3-4.9 1.8 1.6 2 3.6.3 4.9z"/>',
  scales: '<path d="M12 3.5v17M8 20.5h8M5 6.5h14"/><path d="M5 6.5 2.5 13M5 6.5 7.5 13M19 6.5 16.5 13M19 6.5l2.5 6.5"/><path class="w" d="M2.5 13a2.5 2.5 0 0 0 5 0zM16.5 13a2.5 2.5 0 0 0 5 0z"/><path d="M2.5 13a2.5 2.5 0 0 0 5 0zM16.5 13a2.5 2.5 0 0 0 5 0z"/>',
  hourglass: '<path d="M6 3.5h12M6 20.5h12M7.5 3.5c0 4.4 4.5 5.6 4.5 8.5s-4.5 4.1-4.5 8.5M16.5 3.5c0 4.4-4.5 5.6-4.5 8.5s4.5 4.1 4.5 8.5"/>',
  mood: '<circle class="w" cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.2c1.9 2 5.1 2 7 0"/><path d="M9 9.8h.01M15 9.8h.01" stroke-width="2.2"/>',
};

/** Which icon each power, prayer, building and technology uses. */
export const POWER_ICON: Record<string, string> = { rain: 'rain', storm: 'storm_power', drought: 'drought', flood: 'flood', blight: 'blight', bumper_harvest: 'bumper_harvest', fish_bloom: 'fish_bloom', caravan: 'caravan', gift_treasury: 'gift_treasury', drain_treasury: 'drain_treasury', remove_food: 'remove_food', newcomers: 'newcomers', festival: 'festival', scandal: 'scandal' };
export const GOOD_GLYPH: Record<string, string> = { grain: 'bumper_harvest', produce: 'market', fish: 'fish_bloom', bread: 'food', wood: 'lumber', stone: 'quarry', ore: 'mine', tools: 'work', furniture: 'carpentry', wares: 'store' };
export const WEATHER_GLYPH: Record<string, string> = { clear: 'clear', cloudy: 'cloudy', rain: 'rain', storm: 'storm', snow: 'snow', fog: 'fog' };
export const SEASON_GLYPH = ['spring', 'summer', 'autumn', 'winter'];

export function Icon({ name, size, className, title }: { name: string; size?: number; className?: string; title?: string }) {
  const body = ICONS[name] ?? ICONS.spirit;
  return (
    <svg viewBox="0 0 24 24" className={'ico' + (className ? ' ' + className : '')} width={size} height={size} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}
      dangerouslySetInnerHTML={{ __html: (title ? `<title>${title}</title>` : '') + body }} />
  );
}

/** A contact sheet of every icon, for review (?icons=1). */
export function IconSheet() {
  return (
    <div className="icon-sheet">
      {Object.keys(ICONS).map((k) => <figure key={k}><Icon name={k} /><figcaption>{k}</figcaption></figure>)}
    </div>
  );
}
