import { installiert, version } from '../app/index.ts';
import { zuhause } from '../app/zuhause.ts';
import { geraet } from '../game/geraet.ts';
import type { QualitySetting, Save, Settings, VolumeKind } from '../game/save.ts';
import { ask, openPage } from './dialog.ts';
import { button, finger, h } from './dom.ts';
import { FINGER_HELP, KEY_HELP } from './labels.ts';
import { sound, voice } from './sound.ts';
import { systemVoice } from './systemstimme.ts';

export interface SettingsHost {
  save: Save;
  apply(): void;
  erased(): void;
  /** Extra buttons, e.g. back to the title while a level is open. */
  ways: { label: string; go(): void }[];
}

const QUALITY: [QualitySetting, string][] = [['niedrig', 'Niedrig'], ['mittel', 'Mittel'], ['hoch', 'Hoch'], ['ultra', 'Ultra']];
const MOTION: [Settings['motion'], string][] = [['system', 'Wie im System'], ['an', 'Voll'], ['reduziert', 'Reduziert']];
const VOLUME: [VolumeKind, string][] = [['musik', 'Musik'], ['effekte', 'Effekte'], ['raum', 'Raumklang'], ['stimme', 'Adele']];

export function choice<T extends string>(name: string, label: string, values: [T, string][], now: T, set: (v: T) => void): HTMLElement {
  return h('fieldset', { class: 'wahl' }, h('legend', {}, label), ...values.map(([v, text]) => h('label', {},
    h('input', { type: 'radio', name, value: v, checked: v === now, onchange: () => {
      sound.ui('klick');
      set(v);
    } }), h('span', {}, text))));
}

export function openSettings(host: SettingsHost): void {
  const s = host.save.data.settings;
  const changed = () => {
    host.save.touch();
    host.apply();
  };
  const slider = ([kind, label]: [VolumeKind, string]) => {
    const out = h('output', {}, `${Math.round(s.volume[kind] * 100)} %`);
    const input = h('input', { type: 'range', id: `v-${kind}`, min: 0, max: 100, step: 5, value: Math.round(s.volume[kind] * 100) });
    const sync = () => {
      input.style.setProperty('--wert', `${input.value}%`);
      input.setAttribute('aria-valuetext', `${input.value} Prozent`);
      out.textContent = `${input.value} %`;
    };
    input.addEventListener('input', () => {
      s.volume[kind] = Number(input.value) / 100;
      sync();
      changed();
    });
    input.addEventListener('change', () => sound.ui('klick'));
    sync();
    return h('div', { class: 'regler' }, h('label', { for: `v-${kind}` }, label), input, out);
  };
  const captions = h('input', { type: 'checkbox', role: 'switch', checked: s.captions, onchange: () => {
    s.captions = captions.checked;
    sound.ui('klick');
    changed();
  } });
  const aloud = h('input', { type: 'checkbox', role: 'switch', checked: host.save.aloud, onchange: () => {
    s.aloud = aloud.checked;
    sound.ui('klick');
    changed();
  } });
  // Installed on the home screen it has no frame that could go away.
  const app = matchMedia('(display-mode: standalone)').matches;
  const full = () => document.fullscreenElement !== null;
  const fullscreen = document.fullscreenEnabled && !app ? button({
    icon: 'vollbild', label: full() ? 'Vollbild verlassen' : 'Vollbild', class: 'taste', on: () => {
      void (full() ? document.exitFullscreen() : document.documentElement.requestFullscreen()).then(() => {
        fullscreen!.querySelector('span')!.textContent = full() ? 'Vollbild verlassen' : 'Vollbild';
      }, () => undefined);
    },
  }) : null;
  // On the home screen there is no address to add `?messlauf` to.
  const build = h('p', { class: 'fein' }, geraet() === 'tablet' && zuhause() && button({ label: 'Gerät messen', class: 'verweis', on: () => {
    host.save.flush();
    // Not assign(): WebKit would keep this whole page for a way back, with everything in its memory.
    location.replace(`${location.pathname}?messlauf=neu`);
  } }));
  void version().then((v) => v && build.prepend(`Version ${v} `));
  // An installed app has no way back from another page, and at home nobody needs these.
  if (!zuhause() && !installiert()) {
    const link = (href: string, text: string) => h('a', { class: 'verweis', href, target: '_blank', rel: 'noopener' }, text);
    build.append(link('https://github.com/sadilek/was-passiert-dann', 'Quelltext'), ' · ', link(`${import.meta.env.BASE_URL}lizenzen.txt`, 'Lizenzen'));
  }
  const page = openPage('einstellungen', 'Einstellungen', [
    h('div', { class: 'spalten' },
      h('section', {}, h('h2', {}, 'Bild'),
        // On a tablet the engine always uses the settings made for it.
        geraet() === 'rechner' && choice('q', 'Qualität', QUALITY, s.quality, (v) => {
          s.quality = v;
          changed();
        }),
        choice('m', 'Bewegung', MOTION, s.motion, (v) => {
          s.motion = v;
          changed();
        }),
        fullscreen),
      h('section', {}, h('h2', {}, 'Ton'), ...VOLUME.filter(([k]) => k !== 'stimme' || voice.available || systemVoice.available).map(slider),
        (voice.available || systemVoice.available) && h('label', { class: 'schalter' }, aloud, h('span', {}, 'Alles von selbst vorlesen')),
        h('label', { class: 'schalter' }, captions, h('span', {}, 'Untertitel für Geräusche')))),
    h('details', { class: 'tasten' }, h('summary', {}, finger() ? 'So geht es mit dem Finger' : 'Tasten und Griffe'),
      h('div', { class: 'spalten' }, ...(finger() ? FINGER_HELP : KEY_HELP).map((g) => h('section', {}, h('h2', {}, g.title),
        h('dl', {}, ...g.rows.flatMap(([k, t]) => [h('dt', {}, k), h('dd', {}, t)]))))),
    ),
    h('footer', {},
      ...host.ways.map((w) => h('button', { type: 'button', class: 'taste', onclick: () => {
        page.close();
        w.go();
      } }, w.label)),
      h('button', { type: 'button', class: 'verweis rot', onclick: async () => {
        if (!(await ask('Spielstand löschen?', 'Sterne, angefangene Aufbauten und gespeicherte Maschinen sind dann weg. Das lässt sich nicht rückgängig machen.', 'Alles löschen', 'Behalten'))) return;
        host.save.erase();
        page.close();
        host.erased();
      } }, 'Spielstand löschen')),
    host.save.available ? null : h('p', { class: 'fein' }, 'Dieser Browser erlaubt kein Speichern. Dein Fortschritt gilt nur, solange das Fenster offen ist.'),
    build,
  ]);
}
