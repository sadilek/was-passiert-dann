import { installierbar, neueVersion, neueVersionLaedt, neueVersionNehmen, onInstallierbar, onNeueVersion, onNeueVersionLaedt, onVorrat, vorrat } from '../app/index.ts';
import { farben, onFarben } from '../app/farben.ts';
import { ZIMMER } from '../app/zimmer.ts';
import type { Save } from '../game/save.ts';
import { button, h } from './dom.ts';
import { icon } from './icons.ts';

/**
 * What the installed app has to say, only on the title page: how far the files for playing without internet are, a new
 * version, and how to put the game on the home screen. All of it comes from src/app; without a service worker it is empty.
 */
export function onTheRoad(save: Save): HTMLElement {
  const el = h('div', { class: 'unterwegs' });
  const bar = h('i', { class: 'fuellstand' });
  const text = h('span', {});
  const load = h('p', { class: 'vorrat' }, text, h('span', { class: 'balken', role: 'progressbar', 'aria-label': 'Lädt für unterwegs', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar));
  const ready = h('p', { class: 'vorrat' }, icon('haken'), 'Spielt auch ohne Internet');

  const fill = (n: number) => {
    bar.style.scale = `${n.toFixed(3)} 1`;
    bar.parentElement!.setAttribute('aria-valuenow', String(Math.round(n * 100)));
  };
  const stock = () => {
    const v = vorrat(), fresh = neueVersionLaedt();
    if (fresh !== null) {
      fill(fresh);
      text.textContent = `Neue Version wird geladen, ${Math.floor(fresh * 100)} %`;
      return load;
    }
    const rooms = ZIMMER.filter((z) => v.raeume[z] < 0.9999).length;
    if (v.aktiv && !v.fertig && (rooms || v.post < 0.9999)) {
      fill(rooms ? v.haus : v.post);
      text.textContent = v.pausiert ? `Kein Internet, das ${rooms ? 'Aufschließen' : 'Laden'} geht später weiter`
        : !rooms ? `Die Post für unterwegs wird geholt, ${Math.floor(v.post * 100)} %`
        : `Noch ${rooms === 1 ? 'ein Zimmer wird' : `${rooms} Zimmer werden`} aufgeschlossen, ${Math.floor(v.haus * 100)} %`;
      return load;
    }
    const colours = farben();
    if (colours !== null) {
      fill(colours);
      text.textContent = 'Farben werden angerührt';
      return load;
    }
    return v.aktiv ? ready : null;
  };
  const draw = () => {
    const HINT = 'hinweis:installieren';
    el.replaceChildren(...[
      installierbar() && !save.data.seen.includes(HINT) && h('aside', { class: 'einladung', 'aria-label': 'Als App' },
        h('p', {}, h('strong', {}, 'Leg das Spiel auf den Home-Bildschirm'), h('span', {}, 'Tippe in Safari auf ', icon('freigeben'), ' Teilen und dann auf „Zum Home-Bildschirm“. Danach startet es wie eine App.')),
        button({ icon: 'zu', name: 'Schließen', class: 'btn schliessen', on: () => {
          save.once(HINT);
          draw();
        } })),
      neueVersion() && h('p', { class: 'vorrat' }, 'Eine neue Version ist da.', button({ label: 'Jetzt nehmen', class: 'verweis', on: () => {
        save.flush();
        void neueVersionNehmen();
      } })),
      stock(),
    ].filter((x): x is HTMLElement => Boolean(x)));
  };
  onVorrat(draw);
  onFarben(draw);
  onNeueVersion(draw);
  onNeueVersionLaedt(draw);
  onInstallierbar(draw);
  draw();
  return el;
}
