/**
 * Ink icons. Every stroke is swept along the edge of a broad nib held at 40°, like the pen that wrote the title
 * lettering: the same path is drawn several times, shifted along the nib. That gives thick and thin strokes without
 * hand-made outlines. 24-unit grid, colour = currentColor.
 */
const PATHS = {
  tagebuch: 'M12 6.4C9.6 4.6 6.6 4.2 3.4 4.8V18.6c3.2-.6 6.2-.2 8.6 1.6 2.4-1.8 5.4-2.2 8.6-1.6V4.8C17.400 4.200 14.400 4.600 12 6.400ZM12 6.400V20.200M6.200 8.600c1.200 0 2.200.2 3.200.7M6.200 12c1.200 0 2.200.2 3.200.7',
  zurueck: 'M8.600 4.800 3.900 9.300 8.600 13.800M4.300 9.300h9.300c3.700 0 6.300 2.100 6.300 5.200S17.300 19.700 13.600 19.700H9.200',
  vor: 'M15.400 4.800 20.100 9.300 15.400 13.800M19.700 9.300H10.400c-3.700 0-6.300 2.100-6.300 5.200S6.700 19.700 10.400 19.700H14.800',
  leeren: 'M14.200 3.600 10.900 11M6.300 10.200c3.200-.6 6.900.9 9 3.700M6.300 10.200c-.5 3.400-1.500 6.200-3.200 8.500 3.400 1.700 7 2.200 10.600 1.500 1-1.900 1.500-4 1.600-6.300M7.100 19.900c.8-1.300 1.300-2.500 1.600-3.900M10.700 20.500c.6-1.300 1-2.500 1.200-3.900M18.600 16.200h2.600M18 19.400h3.200',
  tipp: 'M9 17.300h6M9.800 20.200h4.400M9 17.300c0-2.600-3.200-4.100-3.200-8A6.200 6.200 0 0 1 12 3.300a6.200 6.200 0 0 1 6.200 6c0 3.900-3.200 5.400-3.200 8M10 10.200l2 2 2-2M12 12.200v5',
  einstellungen: 'M4 7.200h8.700M17.300 7.200H20M4 16.800h2.700M11.300 16.800H20M15 4.900a2.300 2.300 0 1 0 .01 0ZM9 14.500a2.300 2.300 0 1 0 .01 0Z',
  start: 'M7.400 4.600 19 12 7.400 19.400Z',
  aufbau: 'M9.200 5 4 9.800l5.200 4.800M4.600 9.800h9.600c3 0 5.400 2 5.400 4.700s-2.400 4.700-5.400 4.700H7',
  linksrum: 'M4.200 5v5h5M4.600 9.700A8 8 0 1 1 4.300 14.500',
  rechtsrum: 'M19.800 5v5h-5M19.400 9.700A8 8 0 1 0 19.700 14.500',
  hoeher: 'M12 20V5M6.300 10.500 12 4.700l5.700 5.800',
  tiefer: 'M12 4v15M6.300 13.500 12 19.300l5.700-5.800',
  doppelt: 'M8.600 8.600h11.200v11.200H8.600ZM15.400 5.300V4.200H4.200v11.200h1.100M14.200 11.600v5.200M11.600 14.200h5.200',
  weg: 'M4.400 6.600h15.200M9.200 6.400V4h5.600v2.400M6.200 6.800l1 13.200h9.600l1-13.200M10.200 10.400v6M13.800 10.400v6',
  folgen: 'M2.800 12C5.200 8 8.400 6 12 6s6.800 2 9.200 6c-2.400 4-5.600 6-9.200 6s-6.800-2-9.200-6ZM12 9.100a2.900 2.900 0 1 0 .01 0Z',
  blick: 'M4 8.600V4.400h4.200M15.800 4.400H20v4.200M20 15.400v4.200h-4.200M8.200 19.600H4v-4.200M12 9.800a2.200 2.200 0 1 0 .01 0Z',
  oben: 'M12 3.200v6.600M9.200 7.200 12 10l2.800-2.800M4.200 14.400 12 11.600l7.800 2.800L12 17.400ZM4.200 14.400v2.800L12 20.400l7.800-3.200v-2.800',
  schloss: 'M5.600 10.800h12.800V20H5.600ZM8.200 10.600V8c0-2.400 1.600-4.200 3.800-4.200S15.800 5.600 15.800 8v2.600M12 14v2.800',
  zu: 'M5.400 5.400 18.600 18.600M18.600 5.400 5.400 18.600',
  teilen: 'M9.800 14.200 14.200 9.800M11.200 7.200l2.400-2.400a4 4 0 0 1 5.600 5.600l-2.400 2.400M12.800 16.800l-2.400 2.400a4 4 0 0 1-5.600-5.600l2.400-2.400',
  vollbild: 'M4.200 9.200v-5h5M14.800 4.200h5v5M19.800 14.800v5h-5M9.200 19.800h-5v-5',
  speichern: 'M5 3.800h11.600L20 7.200v13H5ZM8 3.800v5h7.200v-5M8.200 20v-6.400h8.600V20',
  haken: 'M4.600 12.800 9.600 18 19.600 6',
  wiederholen: 'M19.400 9.600A8 8 0 1 0 20 13M19.900 4.600v5.200h-5.200M10.300 9.200v5.800l4.800-2.900Z',
  mehr: 'M12 5v14M5 12h14',
  weniger: 'M5 12h14',
  links: 'M14.800 5 7.800 12l7 7',
  rechts: 'M9.200 5l7 7-7 7',
  ziehen: 'M8.600 12.600V5.700c0-2 2.800-2 2.800 0v5M11.400 10.500c0-1.900 2.700-1.900 2.700 0v1M14.100 11.500c0-1.700 2.600-1.700 2.600 0v1.200c0-1.500 2.500-1.500 2.500 0 0 5.500-1.800 8.300-6.200 8.300-4 0-5.300-2.300-8-6.800-1-1.700 1.200-2.900 2.300-1.500l1.300 1.600',
  welt: 'M3.800 20.200h16.400M5.600 20V10.400L12 4.200l6.400 6.200V20M10 20v-5.400h4V20',
  stopp: 'M6.800 6.800h10.400v10.400H6.800Z',
  freigeben: 'M8.200 9.800H5.200V20.400h13.600V9.800h-3M12 14.800V3.600M8.200 7.200 12 3.400l3.800 3.800',
  zettel: 'M5.200 3.800h9.400L19 8.200v12H5.200ZM14.400 4v4.400h4.400M8.200 11.400h7.600M8.200 14.200h7.600M8.200 17h4.600',
  naeher: 'M10.400 4.200a6.200 6.200 0 1 0 .01 0ZM15 15l5.200 5.200M10.400 7.600v5.600M7.600 10.400h5.600',
  ferner: 'M10.400 4.200a6.200 6.200 0 1 0 .01 0ZM15 15l5.200 5.200M7.600 10.400h5.600',
  post: 'M3.600 6h16.800v12.400H3.600ZM3.900 6.400 12 13l8.100-6.600',
  ton: 'M4.200 9.400v5.200h3.400l4.600 4V5.400l-4.600 4ZM15.400 9.200c1.500 1.700 1.500 3.900 0 5.600M18 6.600c3 3.100 3 7.700 0 10.800',
} as const;
export type IconName = keyof typeof PATHS;

const NIB = [-1, -0.5, 0, 0.5, 1].map((t) => [t * 0.62, t * -0.52] as const);
const NS = 'http://www.w3.org/2000/svg';

/** The strokes of the nib along any path. */
export const ink = (path: string): string => NIB.map(([x, y]) => `<path d="${path}" transform="translate(${x} ${y})"/>`).join('');

export function icon(name: IconName, cls = 'ico'): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ink(PATHS[name]);
  return svg;
}

const STAR = 'M12 2.9 14.500 8.900 20.900 9.400 16 13.600 17.500 19.900 12 16.500 6.500 19.900 8 13.600 3.100 9.400 9.500 8.900Z';
/** Star as an inked outline; `full` fills it with brass. */
export function star(full: boolean, cls = ''): SVGSVGElement {
  const svg = icon('zu', `stern ${full ? 'voll' : 'leer'} ${cls}`);
  svg.innerHTML = `${full ? `<path class="fuellung" d="${STAR}"/>` : ''}${NIB.map(([x, y]) =>
    `<path d="${STAR}" transform="translate(${x * 0.7} ${y * 0.7})"/>`).join('')}`;
  return svg;
}

export function stars(got: number, of = 3): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = 'sterne';
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', `${got} von ${of} Sternen`);
  for (let i = 0; i < of; i++) s.append(star(i < got));
  return s;
}
