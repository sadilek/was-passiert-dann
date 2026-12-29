import { h } from './dom.ts';
import { ink } from './icons.ts';
import { drawing } from './pictures.ts';

/**
 * Postage stamps of the ten stages and the covers of the two notebooks: the ways through the notebook for somebody who
 * does not read yet. Strokes as in icons.ts, 24-unit grid.
 */
const MOTIFS = [
  // Hamburg: anchor
  'M12 7.200V20M12 3.400a1.900 1.900 0 1 0 .01 0ZM8.200 10h7.600M4.200 13.600c.6 4 3.600 6.400 7.800 6.400s7.200-2.400 7.800-6.400M4.200 13.600 3 16.400M4.200 13.600l2.600 1.500M19.800 13.600l1.200 2.800M19.800 13.600l-2.600 1.500',
  // North Sea: lighthouse
  'M9 20 10 9.400h4L15 20ZM9.200 9.400h5.600M10.200 9.200V6.200h3.600v3M9.800 6.200 12 3.600l2.200 2.600M9.500 15h5M16.600 6.800l3.600-1.400M16.600 8.600l3.600 1M7.400 6.800 3.800 5.400M7.400 8.600l-3.600 1M4 20.200h16',
  // Lisbon: tram
  'M5.600 8.200h12.800v9.400H5.600ZM5.600 13.200h12.800M9.900 8.400v4.600M14.100 8.400v4.600M7.200 8V6.200h9.600V8M12 6V3.600M9.200 3.400h5.600M8.600 17.800v1.600M15.400 17.800v1.600M3.600 20.400h16.800',
  // Paris: the tower
  'M12 2.800v3.800M12 6.600c-.6 5-2.600 9.400-6 13.600M12 6.600c.6 5 2.600 9.400 6 13.600M9.700 12.400h4.600M8 16h8M9.600 20.200c.2-1.700 1.100-2.600 2.400-2.600s2.200.9 2.400 2.600',
  // Vienna: the big wheel
  'M12 3.800a6.800 6.800 0 1 0 .01 0ZM12 3.800v13.600M5.200 10.600h13.600M7.200 5.800l9.600 9.600M16.800 5.800 7.200 15.400M12 10.600 8 20.600M12 10.600l4 10M5.800 20.600h12.400',
  // Prague: two towers
  'M5 20.400V11.200L7.600 5l2.600 6.200v9.200M13.800 20.400v-9.200L16.400 5l2.600 6.200v9.200M10.200 14.400h3.600M7.600 13v2.400M16.400 13v2.400M7.600 5V3.200M16.400 5V3.200M3.600 20.400h16.800',
  // Amsterdam: two gables
  'M4.400 20.400V9.800h1.500V7.600h1.500V5.400h2v2.200h1.500v2.200h1.500v10.600M12.400 11.400c1.400-.2 1.600-1.400 1.600-3 0-1.100.9-1.900 2-1.900s2 .8 2 1.900c0 1.600.2 2.800 1.600 3v9M6.900 12.400h3M6.900 16h3M14.600 13.800h2.800M14.600 17h2.800M3 20.400h18',
  // Black Forest: fir
  'M12 3 8.400 8.400h2L6.800 13.200H9L4.800 18h14.400L15 13.200h2.200L13.600 8.400h2ZM12 18v3',
  // London: umbrella
  'M12 5.200V17.600c0 1.900 2.900 1.900 2.900 0M3.600 13c.2-4.600 3.800-7.800 8.400-7.800s8.200 3.200 8.400 7.800c-1.500-1.500-3.300-1.500-4.200 0-1-1.500-3.200-1.500-4.200 0-1-1.500-3.200-1.500-4.200 0-.9-1.500-2.700-1.500-4.200 0ZM12 5.200V3.400',
  // North Cape: a star above the last hills
  'M2.800 20.200 8.400 12.800l3.400 4 2.600-3 6.800 6.400ZM15.600 3l1 2.700 2.900.1-2.300 1.800.8 2.800-2.400-1.600-2.400 1.600.8-2.800-2.300-1.800 2.900-.1Z',
];

const [W, H, TOOTH] = [30, 35, 5];
/** Outline of a stamp: a bite out of the paper in the middle of every tooth. */
const PAPER = (() => {
  const side = (n: number, x: number, y: number) => Array.from({ length: n }, () => `l${x * 1.1} ${y * 1.1}a1.400 1.400 0 0 0 ${x * 2.8} ${y * 2.8}l${x * 1.1} ${y * 1.1}`).join('');
  return `M0 0${side(W / TOOTH, 1, 0)}${side(H / TOOTH, 0, 1)}${side(W / TOOTH, -1, 0)}${side(H / TOOTH, 0, -1)}Z`;
})();
const WAVES = [0, 1, 2].map((i) => `M-1 ${9 + i * 4.4}q4-3 8 0t8 0 8 0 8 0`).join('');

const svg = (box: string, cls: string, inner: string): HTMLElement => {
  const el = h('span', { class: cls, 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="${box}">${inner}</svg>`;
  return el;
};

/** Stamp of a stage. @param used postmarked: the letter that ends the stage has come */
export const stamp = (stage: number, used: boolean): HTMLElement => svg(`0 0 ${W} ${H}`, 'postmarke',
  `<path class="zacken" d="${PAPER}"/><rect class="rahmen" x="3" y="3" width="${W - 6}" height="${H - 6}"/><g class="motiv" transform="translate(4.200 6.100) scale(0.9)">${ink(MOTIFS[stage - 1]!)}</g>${used ? `<path class="stempel" d="${WAVES}"/>` : ''}`);

const GEAR = (() => {
  const teeth = 10, at = (r: number, a: number) => `${(45 + r * Math.sin(a)).toFixed(2)} ${(56 - r * Math.cos(a)).toFixed(2)}`, step = (2 * Math.PI) / teeth;
  return `M${Array.from({ length: teeth }, (_, i) => [[19, -0.3], [24, -0.18], [24, 0.18], [19, 0.3]].map(([r, d]) => at(r!, (i + d!) * step)).join('L')).join('L')}Z`;
})();
/** Until the painted covers are there: leather, spine, brass corners and what tells the two apart. */
const COVERS = [
  `<path class="messing" fill-rule="evenodd" d="${GEAR}M45 48a8 8 0 1 0 .01 0Z"/>`,
  `<path class="schnur" d="M9 78H88M60 1V119"/><g transform="rotate(-7 32 38)"><rect class="etikett" x="15" y="20" width="36" height="34" rx="3"/><g class="motiv" transform="translate(20 24) scale(1.080)">${ink(MOTIFS[0]!)}</g></g>
   <circle class="etikett" cx="38" cy="98" r="14"/><g class="motiv" transform="translate(28 88) scale(0.84)">${ink(MOTIFS[3]!)}</g><path class="schnur" d="M60 78c-9-11-17-3-1 0 9-12 18-5 1 0M60 78l-7 10M60 78l8 9"/>`,
];
/** Cover of the first or the second notebook. */
export const cover = (volume: 1 | 2): HTMLElement => drawing(`einband-${volume}`, () => svg('0 0 90 120', `deckel band-${volume}`,
  `<rect class="leder" width="90" height="120" rx="4"/><path class="ruecken" d="M4 0H9V120H4A4 4 0 0 1 0 116V4A4 4 0 0 1 4 0Z"/><path class="messing" d="M76 0h10a4 4 0 0 1 4 4v10ZM76 120h10a4 4 0 0 0 4-4V106Z"/>${COVERS[volume - 1]}`));
