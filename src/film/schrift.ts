import * as THREE from 'three/webgpu';
import { effectMaterial, markEffect } from '../render/engine-materials.ts';
import { T } from '../render/engine-tsl.ts';
import type { N } from '../render/engine-tsl.ts';

/** Lettering for the film, drawn with the fonts of the user interface. */

const SCHRIFTEN = { hand: 'la-belle-aurore', titel: 'federo' } as const;
let geladen: Promise<unknown> | null = null;
export const schriften = (): Promise<unknown> => (geladen ??= Promise.all(Object.entries(SCHRIFTEN).map(async ([k, f]) => {
  const face = new FontFace(`film-${k}`, `url(/src/ui/fonts/${f}.woff2)`);
  document.fonts.add(await face.load());
})));

export type Stift = CanvasRenderingContext2D;

/** Canvas of the given size in pixels as a texture. */
export function leinwand(breite: number, hoehe: number, male: (c: Stift) => void, farbe = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = breite;
  canvas.height = hoehe;
  const c = canvas.getContext('2d')!;
  male(c);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = farbe ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 16;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export interface Zeile {
  mesh: THREE.Mesh;
  /** 0 = not yet written, 1 = complete. */
  zeige(k: number): void;
  helligkeit(v: number): void;
  /** Width of the lettering in metres. */
  breite: number;
}

/** One line of glowing letters of the height `hoehe` metres (font size), centred; written from left to right. */
export function zeile(text: string, art: keyof typeof SCHRIFTEN, hoehe: number, farbe: [number, number, number], weich = 0.12): Zeile {
  const px = 220;
  const font = `${px}px film-${art}`;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width + px * 0.8);
  const h = Math.ceil(px * 1.9);
  const tex = leinwand(w, h, (c) => {
    c.font = font;
    c.fillStyle = '#fff';
    c.textBaseline = 'alphabetic';
    c.fillText(text, px * 0.4, px * 1.25);
  }, false);
  const k = T.uniform(0);
  const hell = T.uniform(1);
  const uv: N = T.uv();
  const auf = k.mul(1 + weich * 2).sub(uv.x.add(uv.y.oneMinus().mul(0.03))).div(weich).clamp(0, 1);
  const m = effectMaterial({
    color: T.vec3(...farbe).mul(hell), opacity: T.texture(tex, uv).a.mul(auf.mul(auf)), additive: false, soft: 0,
  });
  const s = hoehe / px;
  const mesh = markEffect(new THREE.Mesh(new THREE.PlaneGeometry(w * s, h * s), m));
  mesh.renderOrder = 4;
  return { mesh, breite: (w - px * 0.8) * s, zeige: (v) => { k.value = v; mesh.visible = v > 0; }, helligkeit: (v) => { hell.value = v; } };
}

/** Right page of the diary: the farewell in Adele's hand. */
export function abschied(c: Stift): void {
  const { width: w, height: h } = c.canvas;
  papier(c, 3);
  c.fillStyle = 'rgba(38,26,20,0.92)';
  c.font = `${w * 0.195}px film-hand`;
  c.save();
  c.rotate(-0.025);
  c.lineWidth = w * 0.0035;
  c.strokeStyle = 'rgba(38,26,20,0.92)';
  for (const [text, x, y] of [['Ich bin', 0.13, 0.25], ['dann mal', 0.15, 0.39], ['weg.', 0.24, 0.53]] as const) {
    c.fillText(text, w * x, h * y);
    c.strokeText(text, w * x, h * y);
  }
  c.restore();
  c.strokeStyle = 'rgba(38,26,20,0.85)';
  linie(c, [[0.25, 0.555], [0.40, 0.548], [0.56, 0.556], [0.66, 0.546]], w * 0.0055);
  c.font = `${w * 0.115}px film-hand`;
  c.fillText('Adele', w * 0.17, h * 0.668);
}

/** Left page: two drawings of the game (docs/VARIANTEN.md), the marble run and the row of stones with its gap. */
export async function skizze(): Promise<(c: Stift) => void> {
  const [bahn, reihe] = await Promise.all(['level-02', 'level-01'].map(async (n) => {
    const bild = new Image();
    bild.src = `/illustrationen/plus/${n}.webp`;
    await bild.decode();
    return bild;
  })) as [HTMLImageElement, HTMLImageElement];
  return (c) => {
    const { width: w, height: h } = c.canvas;
    papier(c, 8);
    c.save();
    c.globalCompositeOperation = 'multiply'; // the white of the drawings becomes paper
    const b = w * 0.86;
    c.drawImage(bahn, w * 0.06, h * 0.05, b, b * bahn.height / bahn.width);
    c.drawImage(reihe, w * 0.07, h * 0.50, b, b * reihe.height / reihe.width);
    c.restore();
    c.fillStyle = 'rgba(38,26,20,0.90)';
    c.font = `${w * 0.080}px film-hand`;
    c.fillText('erst die Murmel,', w * 0.10, h * 0.475);
    c.fillText('dann die Steine', w * 0.36, h * 0.925);
  };
}

/** Yellowed paper with stains, darker towards the edges. */
function papier(c: Stift, saat: number): void {
  const { width: w, height: h } = c.canvas;
  let s = saat * 7919;
  const z = (): number => ((s = (s * 48271) % 2147483647) / 2147483647);
  c.fillStyle = '#e6d6b3';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const [x, y, r] = [z() * w, z() * h, (0.02 + z() * 0.16) * w];
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const [col, a] = [z() < 0.5 ? '150,112,60' : '255,246,220', 0.05 * z()];
    g.addColorStop(0, `rgba(${col},${a})`);
    g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (const [x0, y0, x1, y1] of [[0, 0, w * 0.07, 0], [w, 0, w * 0.93, 0], [0, 0, 0, h * 0.05], [0, h, 0, h * 0.95]] as const) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(120,80,35,0.28)');
    g.addColorStop(1, 'rgba(120,80,35,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = `rgba(${z() < 0.6 ? '95,66,34' : '255,250,235'},${0.10 * z()})`;
    c.fillRect(z() * w, z() * h, 1 + z() * 3, 1 + z() * 2);
  }
}

/** Hand-drawn line through points given in page widths / heights. */
function linie(c: Stift, p: [number, number][], dicke: number): void {
  const { width: w, height: h } = c.canvas;
  c.lineWidth = dicke;
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(p[0]![0] * w, p[0]![1] * h);
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1]!, p[i]!];
    const q = Math.sin(i * 7.3 + a[0] * 90) * 0.003;
    c.quadraticCurveTo(((a[0] + b[0]) / 2 + q) * w, ((a[1] + b[1]) / 2 - q) * h, b[0] * w, b[1] * h);
  }
  c.stroke();
}
