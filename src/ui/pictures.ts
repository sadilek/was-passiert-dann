import { vorhanden } from '../app/vorhanden.ts';
import { datei } from '../game/geraet.ts';
import { bildfassung } from '../game/variante.ts';
import { h } from './dom.ts';

/**
 * Ink drawings: public/illustrationen/<edition>/index.json, looked up by the ids of texte.ts (list in docs/VARIANTEN.md).
 * Everything works without them; then the fallback stays.
 */
interface Drawing { src: string; width: number; height: number; alt: string; /** Cut out with an alpha channel and painted in full tones, instead of ink on white. */ alpha: boolean }

const drawings = new Map<string, Drawing>();
const FADE = { duration: 420, easing: 'ease-in-out' };

const first = (o: Record<string, unknown>, keys: string[]): unknown => keys.map((k) => o[k]).find((v) => v !== undefined);

export async function loadDrawings(): Promise<void> {
  const base = `illustrationen/${bildfassung()}/`;
  if (!vorhanden(`${base}index.json`)) return;
  try {
    const list = (await (await fetch(`${import.meta.env.BASE_URL}${base}index.json`)).json()) as Record<string, Record<string, unknown>>;
    for (const [id, d] of Object.entries(list)) {
      const file = typeof d === 'string' ? d : first(d, ['datei', 'file', 'src']);
      if (typeof file !== 'string') continue;
      drawings.set(id, {
        src: import.meta.env.BASE_URL + datei(base + file), width: Number(first(d, ['breite', 'width', 'w'])) || 4, height: Number(first(d, ['hoehe', 'height', 'h'])) || 3,
        alt: String(first(d, ['alt', 'alternativtext']) ?? ''), alpha: d['alpha'] === true,
      });
    }
  } catch {
    // Broken or cut off: the game does without.
  }
}

/**
 * Until the drawings in there are unpacked, or half a second has passed: a page that turns over while ten of them are being
 * unpacked jerks.
 */
export async function unpacked(...pages: Element[]): Promise<void> {
  const all = pages.flatMap((p) => [...p.querySelectorAll('img')]).map((i) => i.decode().catch(() => undefined));
  await Promise.race([Promise.all(all), new Promise((r) => setTimeout(r, 500))]);
}

/** A place for a drawing. Without a picture it holds the fallback, or hides itself. */
export function drawing(id: string, fallback?: () => Element): HTMLElement {
  const slot = h('span', { class: 'tusche', 'data-bild': id });
  const without = () => {
    slot.style.aspectRatio = '';
    slot.hidden = !fallback;
    slot.classList.remove('zart');
    slot.classList.add('ersatz');
    slot.replaceChildren(fallback ? h('span', { class: 'platzhalter' }, fallback()) : '');
  };
  const d = drawings.get(id);
  if (!d) {
    without();
    return slot;
  }
  const img = h('img', { src: d.src, alt: d.alt, decoding: 'async', draggable: 'false' });
  img.addEventListener('error', () => {
    drawings.delete(id);
    without();
  }, { once: true });
  // The files for the tablet are as dark as they should be already (pipeline/tablet.ts).
  slot.classList.toggle('zart', bildfassung() === 'plus' && !d.alpha && !d.src.includes('tablet/'));
  slot.classList.toggle('deckend', d.alpha);
  slot.style.aspectRatio = `${d.width} / ${d.height}`;
  slot.append(img);
  if (!img.complete) {
    // Not strip by strip from the top while it loads.
    img.style.opacity = '0';
    img.decode().then(() => {
      img.style.opacity = '';
      img.animate([{ opacity: 0 }, { opacity: 1 }], FADE);
    }, () => {});
  }
  return slot;
}
