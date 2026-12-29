import type { WorldId } from '../sim/index.ts';
import type { Draft } from '../game/editor.ts';
import type { Machine, Save } from '../game/save.ts';
import { decodeMachine, encodeMachine } from '../game/share.ts';
import { ask, openPage } from './dialog.ts';
import { button, h } from './dom.ts';
import { drawing } from './pictures.ts';
import { sound } from './sound.ts';
import { raum, RAEUME } from './texte.ts';

export interface MachinesHost {
  save: Save;
  world: WorldId;
  parts(): Draft[];
  open(m: { name?: string; world: WorldId; parts: Draft[] }): void;
  say(text: string): void;
}

/** Which room the table for free building stands in. What is on it moves along. */
export function openRooms(host: { world: WorldId; go(w: WorldId): void }): void {
  const page = openPage('raeume', 'In welchem Raum?', [
    h('ul', {}, ...RAEUME.map((r) => h('li', {}, h('button', {
      type: 'button', 'aria-current': r.welt === host.world ? 'true' : null, autofocus: r.welt === host.world, onclick: () => {
        sound.ui('klick');
        page.close();
        if (r.welt !== host.world) host.go(r.welt);
      },
    }, drawing(r.id), h('span', {}, r.titel))))),
  ]);
}

/** Own machines: save, open, share, delete. */
export function openMachines(host: MachinesHost): void {
  const all = host.save.data.machines;
  const list = h('ul', { class: 'maschinen' });
  const status = h('p', { class: 'fein', role: 'status' });
  const name = h('input', { type: 'text', id: 'maschinenname', maxlength: 60, placeholder: `Maschine ${all.length + 1}`, autocomplete: 'off' });
  const now = (): Machine => ({ id: '', name: name.value.trim() || name.placeholder, world: host.world, parts: host.parts(), saved: Date.now() });

  const share = async (m: Machine) => {
    const link = `${location.origin}${location.pathname}#maschine=${await encodeMachine(m)}`;
    try {
      if (matchMedia('(pointer: coarse)').matches && navigator.share) await navigator.share({ title: m.name, url: link });
      else {
        await navigator.clipboard.writeText(link);
        status.textContent = `Der Link zu „${m.name}“ liegt in der Zwischenablage.`;
      }
    } catch {
      // No clipboard permission: show the link for copying by hand.
      code.value = link;
      code.focus();
      code.select();
      status.textContent = 'Kopier den Link aus dem Feld unten.';
    }
  };
  const draw = () => {
    list.replaceChildren(...(all.length ? [...all].sort((a, b) => b.saved - a.saved).map((m) => h('li', {},
      h('div', {}, h('strong', {}, m.name), h('small', {}, `${raum(m.world).titel}, ${m.parts.length === 1 ? '1 Teil' : `${m.parts.length} Teile`}${m.saved ? `, ${new Date(m.saved).toLocaleDateString('de-DE')}` : ''}`)),
      h('button', { type: 'button', class: 'taste', onclick: () => {
        page.close();
        host.open(m);
      } }, 'Öffnen'),
      button({ icon: 'teilen', name: 'Link kopieren', on: () => void share(m) }),
      button({ icon: 'weg', name: 'Löschen', on: async () => {
        if (!(await ask(`„${m.name}“ löschen?`, 'Die Maschine ist dann weg.', 'Löschen', 'Behalten'))) return;
        all.splice(all.indexOf(m), 1);
        host.save.touch();
        sound.ui('loeschen');
        draw();
      } }))) : [h('li', { class: 'leer' }, 'Noch keine gespeichert. Bau etwas und gib ihm einen Namen.')]));
  };
  const store = () => {
    if (!host.parts().length) {
      status.textContent = 'Auf dem Tisch steht noch nichts, was man speichern könnte.';
      return;
    }
    const m = now();
    const old = all.find((x) => x.name === m.name);
    if (old) Object.assign(old, m, { id: old.id });
    else all.push({ ...m, id: `m${Date.now().toString(36)}` });
    host.save.touch();
    status.textContent = old ? `„${m.name}“ überschrieben.` : `„${m.name}“ gespeichert.`;
    name.value = '';
    name.placeholder = `Maschine ${all.length + 1}`;
    sound.ui('setzen');
    draw();
  };
  const code = h('input', { type: 'text', id: 'maschinencode', placeholder: 'Link oder Text einfügen', autocomplete: 'off', spellcheck: 'false' });
  const load = async () => {
    const m = await decodeMachine(code.value);
    if (!m) {
      status.textContent = 'Darin steckt keine Maschine. Füge den ganzen Link ein.';
      return;
    }
    page.close();
    host.open(m);
  };
  const submit = (fn: () => void) => (e: SubmitEvent) => {
    e.preventDefault();
    fn();
  };
  const page = openPage('werkbank', 'Meine Maschinen', [
    h('form', { class: 'zeile', onsubmit: submit(store) }, h('label', { for: 'maschinenname' }, 'Was jetzt auf dem Tisch steht, heißt'), name,
      h('button', { type: 'submit', class: 'taste haupt' }, 'Speichern'), button({ icon: 'teilen', name: 'Link zum Tisch kopieren', on: () => void share(now()) })),
    status, list,
    h('form', { class: 'zeile', onsubmit: submit(() => void load()) }, h('label', { for: 'maschinencode' }, 'Maschine von jemand anderem'), code,
      h('button', { type: 'submit', class: 'taste' }, 'Aufbauen')),
  ]);
  draw();
}
