import { getPart, paramsOf } from '../sim/index.ts';
import type { Params, Placement } from '../sim/index.ts';
import type { Engine } from '../render/engine.ts';
import { geraet } from '../game/geraet.ts';
import { convex, corners } from './stage.ts';

/**
 * Construction drawings straight from the parts' bounding volumes. They stand in for rendered icons and level pictures
 * until those exist, and look like a page from Adele's notebook rather than like a missing image.
 */
type Pt = { x: number; y: number };
const iso = (p: { x: number; y: number; z: number }): Pt => ({ x: p.x * 0.94 + p.z * 0.46, y: -p.y + p.z * 0.5 - p.x * 0.2 });

export function sketch(list: Placement[], opts: { ground?: { hx: number; hz: number }; missing?: Placement[] } = {}): SVGSVGElement {
  const shapes: { pts: Pt[]; depth: number; cls: string; ball?: { c: Pt; r: number } }[] = [];
  const add = (p: Placement, cls: string) => {
    const def = getPart(p.part);
    const depth = p.z - p.x * 0.2 + p.y * 0.3;
    if (def.category === 'kugeln') {
      const r = def.bounds(paramsOf(p))[0]!.h[1];
      const c = iso({ x: p.x, y: p.y + r, z: p.z });
      shapes.push({ pts: [{ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r }], depth, cls, ball: { c, r } });
      return;
    }
    const all = corners(p);
    for (let i = 0; i < all.length; i += 8) shapes.push({ pts: all.slice(i, i + 8).map(iso), depth: depth + i * 1e-4, cls });
  };
  for (const p of list) add(p, 'koerper');
  for (const p of opts.missing ?? []) add(p, 'fehlt');
  shapes.sort((a, b) => a.depth - b.depth);
  const g = opts.ground;
  const floor = g ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => iso({ x: i! * g.hx, y: 0, z: j! * g.hz })) : [];
  const pts = [...floor, ...shapes.flatMap((s) => s.pts)];
  const x0 = Math.min(...pts.map((p) => p.x));
  const x1 = Math.max(...pts.map((p) => p.x));
  const y0 = Math.min(...pts.map((p) => p.y));
  const y1 = Math.max(...pts.map((p) => p.y));
  const size = Math.max(x1 - x0, y1 - y0) || 0.1;
  const pad = size * 0.06;
  const f = (p: Pt) => `${((p.x - x0) / size).toFixed(4)} ${((p.y - y0) / size).toFixed(4)}`;
  const poly = (l: Pt[], cls: string) => `<path class="${cls}" d="M${l.map(f).join('L')}Z"/>`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'zeichnung');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', `${-pad / size} ${-pad / size} ${(x1 - x0 + 2 * pad) / size} ${(y1 - y0 + 2 * pad) / size}`);
  svg.innerHTML = (floor.length ? poly(floor, 'tisch') : '') + shapes.map((s) => (s.ball
    ? `<circle class="${s.cls}" cx="${(s.ball.c.x - x0) / size}" cy="${(s.ball.c.y - y0) / size}" r="${s.ball.r / size}"/>`
    : poly(convex(s.pts), s.cls) + box(s.pts, f))).join('');
  return svg;
}

/** The three visible inner edges of a box. Corner index bits: 4 = +x, 2 = +y, 1 = +z. */
function box(c: Pt[], f: (p: Pt) => string): string {
  const near = [2, 3, 6, 7].reduce((a, b) => (c[b]!.y > c[a]!.y ? b : a)); // of the four top corners the one facing the viewer
  return `<path class="kante" d="${[1, 2, 4].map((i) => `M${f(c[near]!)}L${f(c[near ^ i]!)}`).join('')}"/>`;
}

const cache = new Map<string, Promise<string>>();
const pending = new Set<Promise<void>>();
/** Resolves when every part picture asked for so far can be shown. */
export const iconsReady = async (): Promise<void> => void (await Promise.all(pending));

/** Address of the studio render of a part, or nothing. */
function render(engine: Engine, part: string, params: Params): Promise<string> {
  const key = `${part}|${JSON.stringify(params)}`;
  let p = cache.get(key);
  if (!p) {
    cache.set(key, (p = engine.renderIcon(part, { ...getPart(part).defaultParams, ...params }, 192).catch(() => '')));
    void p.then((url) => url || cache.delete(key));
  }
  return p;
}

/**
 * The shadow of a part in the hand, as shares of its height: how far below it lies, how soft it is, and how much wider the
 * picture gets on every side for it (`.mit-schatten` in ui.css).
 */
const SHADOW = { down: 0.13, soft: 0.093, margin: 0.42 };
const fits = new Map<string, Promise<string>>();

/**
 * The picture in exactly as many pixels as it gets on the screen, if wanted with its shadow painted in.
 *
 * Whenever WebKit paints a picture in another size than its own, or with `filter: drop-shadow()`, its graphics process takes
 * 85 MB more for a good second (docs/IPAD.md). The shelf is painted anew with every part that a child takes, carries across
 * it or puts back, and with every start. A canvas that is read back is painted without the graphics card.
 * @param size height of the part in pixels; 0: as it is
 */
async function paint(url: string, size: number, lifted: boolean): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  size ||= img.naturalHeight;
  const edge = lifted ? Math.round(size * SHADOW.margin) : 0;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size + 2 * edge;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  if (lifted) {
    c.shadowColor = 'rgb(0 0 0 / 0.45)';
    c.shadowOffsetY = size * SHADOW.down;
    c.shadowBlur = size * SHADOW.soft * 2;
  }
  c.drawImage(img, edge, edge, size, size);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r));
  return blob ? URL.createObjectURL(blob) : '';
}

/**
 * Address of the picture of a part, or nothing.
 * @param height in CSS pixels. Only counts on the tablet: elsewhere windows change their size, and the memory does not matter.
 */
async function fitted(engine: Engine, part: string, params: Params, height: number, lifted: boolean): Promise<string> {
  const url = await render(engine, part, params);
  const size = geraet() === 'tablet' ? Math.round(height * devicePixelRatio) || 0 : 0;
  if (!url || !(size || lifted)) return url;
  const key = `${url}|${size}|${lifted}`;
  let p = fits.get(key);
  if (!p) fits.set(key, (p = paint(url, size, lifted).catch(() => '')));
  return p;
}

/** A length from ui.css in pixels: of a part on the shelf, of a part in the hand. */
const length = (name: '--teil' | '--hand-teil'): number => {
  const root = getComputedStyle(document.documentElement);
  return parseFloat(root.getPropertyValue(name)) * parseFloat(root.fontSize);
};
/** Height of a part's picture, also while the shelf is hidden. What is not in the page yet waits behind another tab. */
const heightOf = (el: Element): number => (el.isConnected ? parseFloat(getComputedStyle(el).height) : length('--teil'));

/** Paints the picture of a part in the hand ahead of time, so that it is there when a hand takes it. */
export const prepare = (engine: Engine, part: string, params: Params = {}): void => void fitted(engine, part, params, length('--hand-teil'), true);

/** Address of the picture with its shadow for this place, or nothing. */
export const shadowed = (engine: Engine, part: string, params: Params, place: Element): Promise<string> => fitted(engine, part, params, heightOf(place), true);

/**
 * Part picture: the engine's studio render, or the drawing as long as there is none.
 * @param lifted with a shadow, for a part in the hand
 */
export function partIcon(engine: Engine, part: string, params: Params = {}, lifted = false): HTMLElement {
  const el = document.createElement('span');
  el.className = 'teilbild';
  el.append(sketch([{ id: 'icon', part, x: 0, y: 0, z: 0, yaw: 0, params }]));
  const shown = (async () => {
    const plain = await render(engine, part, params); // by now the caller has put the element into the page
    if (!plain) return;
    const fit = await fitted(engine, part, params, heightOf(el), lifted);
    const img = new Image();
    img.alt = '';
    img.draggable = false;
    img.src = fit || plain;
    img.classList.toggle('mit-schatten', lifted && Boolean(fit));
    await img.decode().then(() => el.replaceChildren(img), () => undefined);
  })();
  pending.add(shown);
  void shown.finally(() => pending.delete(shown));
  return el;
}
