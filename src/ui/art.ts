/**
 * Small flat illustrations for the popups (results, pause, out of energy, camera mode).
 * Original artwork in the night-room palette, drawn as inline SVG so they stay sharp at any
 * screen density and cost no downloads. Decorative only: always placed with aria-hidden.
 */

const NIGHT = '#1d2547';
const LINE = '#12162b';
const SKIN = '#f2c49b';
const HAIR = '#e8ecf3';
const LAMP = '#f4c84a';
const CORAL = '#ff8a65';
const BLUE = '#2563eb';
const WOOD = '#8b5a2b';

const frame = (body: string): string =>
  `<svg viewBox="0 0 120 90" xmlns="http://www.w3.org/2000/svg" role="presentation" focusable="false">${body}</svg>`;

const dadajiHead = (cx: number, cy: number, eyes: 'closed' | 'open'): string => `
  <circle cx="${cx}" cy="${cy}" r="13" fill="${SKIN}" stroke="${LINE}" stroke-width="2"/>
  <path d="M${cx - 13} ${cy - 2} q3 -14 13 -14 q10 0 13 14 q-4 -6 -13 -6 q-9 0 -13 6z" fill="${HAIR}" stroke="${LINE}" stroke-width="2"/>
  ${
    eyes === 'closed'
      ? `<path d="M${cx - 7} ${cy + 1} q3 3 6 0 M${cx + 1} ${cy + 1} q3 3 6 0" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/>`
      : `<circle cx="${cx - 4}" cy="${cy}" r="3.2" fill="#fff" stroke="${LINE}" stroke-width="1.6"/><circle cx="${cx + 5}" cy="${cy}" r="3.2" fill="#fff" stroke="${LINE}" stroke-width="1.6"/><circle cx="${cx - 4}" cy="${cy}" r="1.3" fill="${LINE}"/><circle cx="${cx + 5}" cy="${cy}" r="1.3" fill="${LINE}"/>`
  }
  <path d="M${cx - 7} ${cy + 7} q3.5 -3 7 0 q3.5 -3 7 0" fill="${HAIR}" stroke="${LINE}" stroke-width="1.6"/>`;

const mosquito = (x: number, y: number, s = 1): string => `
  <g transform="translate(${x} ${y}) scale(${s})">
    <ellipse cx="-6" cy="-9" rx="9" ry="4" fill="#dbeafe" opacity=".85" stroke="${LINE}" stroke-width="1.2" transform="rotate(-25 -6 -9)"/>
    <ellipse cx="5" cy="-10" rx="9" ry="4" fill="#dbeafe" opacity=".85" stroke="${LINE}" stroke-width="1.2" transform="rotate(20 5 -10)"/>
    <ellipse cx="-4" cy="0" rx="10" ry="4.5" fill="#2b2f3a" stroke="${LINE}" stroke-width="1.4"/>
    <path d="M-11 -2 v4 M-7 -3.5 v7 M-3 -4 v8" stroke="#e8ecf3" stroke-width="1.6"/>
    <circle cx="8" cy="-1" r="4" fill="#2b2f3a" stroke="${LINE}" stroke-width="1.4"/>
    <circle cx="9.5" cy="-2" r="1.5" fill="#ff5d73"/>
    <path d="M11 1 l9 4" stroke="${LINE}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M-6 4 l-4 7 M-1 4 l0 8 M4 3 l4 7" stroke="${LINE}" stroke-width="1.2" stroke-linecap="round"/>
  </g>`;

const star = (x: number, y: number, r: number, fill = LAMP): string => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    pts.push(`${(x + Math.cos(a) * rr).toFixed(1)},${(y + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
};

export const ART = {
  /** Dadaji asleep on his charpai under the moon: wins, first run, pause in Sleep Watch. */
  sleeping: frame(`
    <rect x="2" y="2" width="116" height="86" rx="14" fill="${NIGHT}"/>
    <path d="M96 12 a12 12 0 1 0 8 20 a10 10 0 1 1 -8 -20z" fill="${LAMP}"/>
    ${star(20, 16, 3, '#e8ecf3')}${star(40, 9, 2, '#e8ecf3')}${star(70, 14, 2.4, '#e8ecf3')}
    <rect x="14" y="60" width="92" height="7" rx="2" fill="${WOOD}" stroke="${LINE}" stroke-width="2"/>
    <path d="M20 67 v14 M100 67 v14" stroke="${WOOD}" stroke-width="5" stroke-linecap="round"/>
    <rect x="16" y="52" width="88" height="9" rx="4" fill="#f1f5f9" stroke="${LINE}" stroke-width="2"/>
    <path d="M44 52 q20 -12 58 0 v8 h-58z" fill="${BLUE}" stroke="${LINE}" stroke-width="2"/>
    ${dadajiHead(30, 44, 'closed')}
    <text x="48" y="30" font-family="Baloo 2, sans-serif" font-weight="800" font-size="13" fill="#9fd3ff">z</text>
    <text x="56" y="22" font-family="Baloo 2, sans-serif" font-weight="800" font-size="10" fill="#9fd3ff">z</text>`),

  /** Dadaji wide awake with alarm marks: lost because of noise. */
  awake: frame(`
    <rect x="2" y="2" width="116" height="86" rx="14" fill="#3a1833"/>
    <path d="M20 22 l8 8 M16 40 h10 M100 22 l-8 8 M104 40 h-10" stroke="${LAMP}" stroke-width="4" stroke-linecap="round"/>
    <g transform="translate(60 50) scale(1.9) translate(-60 -50)">${dadajiHead(60, 50, 'open')}</g>
    <path d="M44 26 l9 4 M76 26 l-9 4" stroke="${LINE}" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="60" cy="72" rx="5" ry="4" fill="${LINE}"/>`),

  /** A mosquito biting, with a drop: lost because of bites. */
  bitten: frame(`
    <rect x="2" y="2" width="116" height="86" rx="14" fill="#2a1630"/>
    <circle cx="60" cy="48" r="30" fill="#ff5d73" opacity=".18"/>
    ${mosquito(54, 44, 2.1)}
    <path d="M100 64 q6 9 0 13 q-6 -4 0 -13z" fill="#ff5d73" stroke="${LINE}" stroke-width="1.6"/>`),

  /** Gold trophy with stars: a level cleared. */
  trophy: frame(`
    <rect x="2" y="2" width="116" height="86" rx="14" fill="${NIGHT}"/>
    ${star(22, 24, 6)}${star(98, 22, 5)}${star(100, 64, 3.5)}${star(18, 62, 3.5)}
    <path d="M40 18 h40 v14 a20 20 0 0 1 -40 0z" fill="${LAMP}" stroke="${LINE}" stroke-width="2.4"/>
    <path d="M40 22 h-8 a8 8 0 0 0 9 14 M80 22 h8 a8 8 0 0 1 -9 14" fill="none" stroke="${LINE}" stroke-width="2.4"/>
    <rect x="55" y="51" width="10" height="12" fill="#b4861a" stroke="${LINE}" stroke-width="2"/>
    <rect x="44" y="63" width="32" height="9" rx="3" fill="${CORAL}" stroke="${LINE}" stroke-width="2.4"/>
    ${star(60, 31, 7, '#fff7d6')}`),

  /** Empty energy bolt: out of energy. */
  energy: frame(`
    <rect x="2" y="2" width="116" height="86" rx="14" fill="${NIGHT}"/>
    <rect x="28" y="24" width="58" height="42" rx="8" fill="#242b55" stroke="#a3abc6" stroke-width="3"/>
    <rect x="86" y="37" width="7" height="16" rx="2" fill="#a3abc6"/>
    <rect x="34" y="30" width="10" height="30" rx="3" fill="#ff5d73"/>
    <path d="M64 28 l-12 19 h9 l-5 15 l14 -21 h-9z" fill="${LAMP}" stroke="${LINE}" stroke-width="2" stroke-linejoin="round" opacity=".55"/>`),

  /** Crescent moon and pause bars: paused. */
  pause: frame(`
    <rect x="2" y="2" width="116" height="86" rx="14" fill="${NIGHT}"/>
    <path d="M52 18 a26 26 0 1 0 22 42 a22 22 0 1 1 -22 -42z" fill="${LAMP}"/>
    ${star(88, 20, 3, '#e8ecf3')}${star(96, 46, 2.4, '#e8ecf3')}${star(22, 70, 2.4, '#e8ecf3')}
    <rect x="76" y="56" width="7" height="20" rx="2" fill="#e8ecf3"/>
    <rect x="88" y="56" width="7" height="20" rx="2" fill="#e8ecf3"/>`),

  /** A phone showing a mosquito in a room, with the crosshair: camera mode. */
  camera: frame(`
    <rect x="2" y="2" width="116" height="86" rx="14" fill="#2a2140"/>
    <rect x="22" y="16" width="76" height="58" rx="9" fill="${LINE}"/>
    <rect x="27" y="21" width="66" height="48" rx="5" fill="#3b4a6b"/>
    <path d="M27 54 h66 v15 h-66z" fill="#6b4f3a"/>
    <rect x="38" y="32" width="18" height="14" fill="#9fd3ff" opacity=".7"/>
    ${mosquito(66, 40, 1.15)}
    <circle cx="60" cy="45" r="9" fill="none" stroke="#fff" stroke-width="2"/>
    <path d="M60 33 v6 M60 51 v6 M48 45 h6 M66 45 h6" stroke="#fff" stroke-width="2"/>
    <circle cx="94" cy="66" r="9" fill="${CORAL}" stroke="${LINE}" stroke-width="2"/>`),
} as const;

export type ArtName = keyof typeof ART;

/** Header with the illustration beside the kicker and title (keeps sheets short on landscape phones). */
export function sheetHead(art: ArtName, inner: string): string {
  return `<div class="ui-sheet-head"><div class="ui-art" aria-hidden="true">${ART[art]}</div><div class="ui-sheet-head-text">${inner}</div></div>`;
}
