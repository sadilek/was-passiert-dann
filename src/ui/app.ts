import { Abnutzung, LANGE } from '../app/abnutzung.ts';
import { ladeWenn } from '../app/index.ts';
import { hier, neuLaden } from '../app/rueckkehr.ts';
import { spur } from '../app/vorfall.ts';
import { geraet } from '../game/geraet.ts';
import { allParts, cardOf, getPart, goalMet, hasPart } from '../sim/index.ts';
import type { InventoryItem, LevelDef, Placement, SimWorld, WorldId } from '../sim/index.ts';
import type { CameraPose, Engine } from '../render/engine.ts';
import { Editor } from '../game/editor.ts';
import type { Draft, EditResult } from '../game/editor.ts';
import { Forecast } from '../game/forecast.ts';
import { LEVEL_COUNT, Progress, stageOf, STAGES } from '../game/progress.ts';
import type { Save } from '../game/save.ts';
import { Hint } from '../game/hint.ts';
import type { Advice } from '../game/hint.ts';
import { matches } from '../game/session.ts';
import type { Session } from '../game/session.ts';
import { decodeMachine } from '../game/share.ts';
import { tonfassung } from '../game/variante.ts';
import type { SharedMachine } from '../game/share.ts';
import { gaps, Trail } from '../game/trail.ts';
import { undelivered } from '../levels/index.ts';
import { Bench } from './bench.ts';
import { Captions } from './captions.ts';
import { Coach } from './coach.ts';
import { anyPageOpen, openPage } from './dialog.ts';
import type { Page } from './dialog.ts';
import { button, clamp, finger, h, wait } from './dom.ts';
import { filmAvailable, playFilm, warmFilm } from './film.ts';
import { Gizmo } from './gizmo.ts';
import { fullscreenButton, Hud, installHints, SPEEDS } from './hud.ts';
import { icon, star, stars } from './icons.ts';
import type { IconName } from './icons.ts';
import { openJournal } from './journal.ts';
import { CREDITS } from './labels.ts';
import { LoadMeter } from './loader.ts';
import { openMachines, openRooms } from './machines.ts';
import { drawing } from './pictures.ts';
import { openSettings } from './settings.ts';
import { Slip } from './slip.ts';
import { sound } from './sound.ts';
import { beside, corners, DEFAULT_VIEW, extent, homePose, samples, shiftWith, showPose, Stage, topPose } from './stage.ts';
import type { Cover, P3 } from './stage.ts';
import { ABSPANN, ANSAGEN, BAND2, BRIEFE, ETAPPENSEITEN, levelId, POST, raum } from './texte.ts';
import type { Ansage, Eintrag } from './texte.ts';
import { setupTales, stopTale, Tale } from './tale.ts';
import { TITLE_MACHINE } from './titlemachine.ts';
import { iconsReady } from './sketch.ts';
import { Tray } from './tray.ts';
import { variantOf } from './variant.ts';
import { onTheRoad } from './unterwegs.ts';

type Mode = 'titel' | 'level' | 'frei';

/** Seconds of the run after its limit in which reaching the goal is still worth a word. */
const LATE = 3;
/** Degrees beside the front of the level from which left and right in the hints no longer fit the picture. */
const ASKEW = 40;
/**
 * For the hint after the third one: the share of every frame that goes to the silent runs, in milliseconds at least and at
 * most: where pictures come slowly, the answer must not. After `long` seconds the game says what it knows by then.
 */
const PONDER = { share: 0.45, least: 7, most: 60, long: 4, word: 'Moment …' };

/** Everything around the 3D scene: which screen is shown, how the player gets from one to the next. */
export class App {
  readonly root = h('div', { id: 'ui' });
  readonly editor: Editor;
  readonly stage: Stage;
  readonly bench: Bench;
  readonly gizmo: Gizmo;
  readonly tray: Tray;
  readonly hud: Hud;
  readonly progress: Progress;
  readonly captions = new Captions();
  readonly coach: Coach;
  mode: Mode = 'titel';
  /** Milliseconds the last return to the build phase took, scene included. */
  lastReset = 0;
  /** True while a level, room or flight is on its way in; tests wait for it. */
  busy = false;

  /** The opening film hides the scene completely. */
  covered = false;
  private filming = false;
  /** Until the film is out of the memory as well: nothing big is loaded next to it. */
  private projector = false;

  private about = new Slip(() => this.taken());
  /** Where the last run came to its end. */
  private mark = new Slip(() => this.taken());
  private road: HTMLElement;
  private title = h('section', { class: 'titelbild', hidden: true });
  private story = h('aside', { class: 'zettel geschichte', hidden: true, 'aria-label': 'Aus dem Tagebuch' });
  /** What is left of the story when it is folded away. */
  private corner = button({ icon: 'zettel', name: 'Zettel aufklappen', class: 'zettel ecke', on: () => this.toggleStory() });
  private tips = h('aside', { class: 'zettel tipps', hidden: true, 'aria-label': 'Tipps' });
  private card = h('section', { class: 'karte', hidden: true, 'aria-label': 'Geschafft' });
  private veil = h('div', { class: 'vorhang', 'aria-hidden': 'true' });
  /** The room that is being loaded, or the last one. Never rejects. */
  private room: Promise<unknown> = Promise.resolve();
  /** Ends the progress bar on the curtain. */
  private meter: (() => void) | null = null;
  private world: WorldId | null = null;
  private token = 0;
  private replay: number | null = null;
  private told = false;
  private quietN = 0;
  private buildPose: CameraPose | null = null;
  /** The goal that was reached last. */
  private reached = '';
  /** The opening flight of a level while it lasts. */
  private tour: { home: CameraPose } | null = null;
  private hintGhost: Draft | null = null;
  private trail: Trail | null = null;
  /** What has lit up in this run because it stood in the way of a beam. */
  private shades: { world: SimWorld | null; left: number; cells: Set<string>; told: Set<string> } = { world: null, left: 0, cells: new Set(), told: new Set() };
  /** The view from above, and the one to go back to. */
  private top: { back: CameraPose; there: boolean } | null = null;
  /** The view before the scene moved aside for the hints, and where it moved to. */
  private aside: { from: CameraPose; to: CameraPose } | null = null;
  /** The line above the shelf offers to undo the last step; pointless after the next one. */
  private undoable = false;
  /** The part the line above the shelf talks about; it goes when the player turns to another one. */
  private saidOf: string | null = null;
  /** Where the camera was when a fixed part was explained. */
  private seen: CameraPose | null = null;
  /** The slip with the story stays open: the player has touched it, or opened it on purpose. */
  private pinned = false;
  private storyN = 0;
  /** During a run or after it: the interface has taken the camera from the director, and the player has not touched it since. */
  private leading = false;
  /** What the machine on the table is going to do, for the camera. Computed in slices, see foresee(). */
  private forecast: Forecast | null = null;
  /** Looks for the part to hint at, see ponder(). `asked`: when the player asked for it, by the clock; null once it is told. */
  private hint: Hint | null = null;
  private asked: number | null = null;
  /** The window for which the camera knows what lies over the run. */
  private over: { width: number; height: number } | null = null;
  /** Seconds since the table was changed last. */
  private settled = 0;
  private titleTime = 0;
  private titleWait = 0;
  private wonAt = 0;

  constructor(readonly session: Session, readonly engine: Engine, readonly save: Save, private levels: LevelDef[], canvas: HTMLCanvasElement, all: boolean) {
    // Adele's own voice speaks by itself; the voice of the device stays quiet until somebody asks.
    save.aloudByDefault = () => tonfassung() === 'plus';
    this.stage = new Stage(engine, canvas);
    this.road = onTheRoad(save);
    this.editor = new Editor(session);
    this.progress = new Progress(save, levels, all);
    this.tray = new Tray(session, engine, () => this.bench);
    this.hud = new Hud({
      journal: () => this.openJournal(), settings: () => this.openSettings(),
      undo: () => this.editor.undo() && sound.ui('rueckgaengig'), redo: () => this.editor.redo() && sound.ui('rueckgaengig'),
      clear: () => this.clear(), hint: () => this.toggleTips(), machines: () => this.openMachines(), rooms: () => this.openRooms(), go: () => this.go(),
      speed: (v) => this.setSpeed(v), follow: (on) => this.setFollow(on), story: () => this.toggleStory(), look: (d) => this.look(d),
      above: () => this.fromAbove(),
    }, (p) => this.tray.picture(p));
    // Before the bench: registered first, it decides first.
    for (const type of ['pointerdown', 'wheel'] as const) window.addEventListener(type, (e) => {
      if (anyPageOpen()) return;
      if (!this.tour) {
        if (e.target !== this.stage.canvas) return;
        this.leading = false;
        this.closeStory();
        if (SMALL.matches) this.closeTips();
        return;
      }
      this.skipTour();
      // On the scene the first touch only ends the flight; what it would hit is not where the player saw it.
      if (e.target === this.stage.canvas) e.stopImmediatePropagation();
    }, { capture: true, passive: true });
    this.bench = new Bench(this.stage, this.editor, {
      active: () => this.building(),
      overTray: (x, y) => this.tray.contains(x, y),
      carrying: (c) => this.carrying(c),
      say: (t, box) => (box || t === null ? this.hud.why(t, box) : this.hud.say(t)),
      inspect: (id) => this.inspect(id),
      did: (w) => this.coach.did(w),
      back: (p, item, from, home) => this.back(p, item, from, home),
    });
    this.gizmo = new Gizmo(this.stage, this.editor, {
      report: (r) => this.report(r),
      free: () => ({
        top: this.hud.top.getBoundingClientRect().bottom + 8, bottom: this.tray.el.getBoundingClientRect().top - 8,
        sides: boxes([this.hud.view, this.hud.knob]), papers: boxes([this.story, this.tips]),
      }),
      did: (w) => this.coach.did(w),
    });
    this.coach = new Coach(save, this.editor, this.stage, () => this.bench, {
      shelf: () => this.tray.el.querySelector('.teil:not([aria-disabled=true])'), knob: this.hud.knob,
      ring: () => this.gizmo.el.querySelector('.drehen'), lift: () => this.gizmo.el.querySelector('.heben'),
      avoid: () => this.taken(),
    });
    this.about.el.classList.add('auskunft');
    this.story.addEventListener('pointerdown', () => (this.pinned = true));
    this.mark.el.classList.add('bisher');
    this.root.append(
      this.gizmo.el, this.captions.el, this.hud.top, this.hud.view, this.story, this.corner, this.tray.el, this.hud.run, this.hud.knob, this.hud.note, this.tips, this.coach.el,
      this.about.el, this.mark.el, this.hud.reason, this.flying, this.card, this.title, this.hud.live, this.veil,
    );
    document.body.append(this.root);
    installHints();
    setupTales({ save, calm: () => this.calm });
    this.listen();
    this.applySettings();
    this.show('titel');
  }

  /** The system took the graphics away; the engine builds the picture anew. Until then a curtain, not a black screen. */
  private blackout(again: Promise<void>): void {
    if (this.veil.classList.contains('zu')) return; // a room change is going on, and its curtain stays closed anyway
    this.veil.replaceChildren(h('span', {}, 'Licht geht gleich wieder an'), h('div', { class: 'balken' }, h('i', { class: 'fuellstand' })));
    this.veil.classList.add('zu');
    const stop = this.watchLoading(), mine = this.token;
    void again.finally(() => {
      stop();
      if (mine === this.token) this.veil.classList.remove('zu');
    });
  }

  private flying = h('div', { class: 'fliegend', hidden: true, 'aria-hidden': 'true' });

  private listen(): void {
    const { session, engine } = this;
    engine.onLost = (again) => this.blackout(again);
    // Files are loaded and shaders prepared only while nobody plays: on the title, with an open page, on the result card.
    ladeWenn(() => !this.busy && !this.touring && !this.projector && !this.reading && !engine.recovering && (this.mode === 'titel' || !this.card.hidden || (anyPageOpen() && session.phase !== 'run')));
    session.on('change', () => {
      this.settled = 0;
      this.redraw();
      this.tray.refresh();
      this.about.hide();
      this.mark.hide();
      if (this.undoable) this.hud.say(null);
      this.undoable = false;
      this.remember();
      this.touchHistory();
      if (this.hintGhost && session.placements.some((p) => this.isHinted(p))) this.setHintGhost(null);
    });
    session.on('phase', (p) => this.phase(p));
    session.on('sim', (e) => {
      this.captions.event(e);
      this.trail?.event(e);
      if (!session.level.goal.some((g) => g.part === e.part)) return;
      if (e.type === 'done') this.reached = e.part;
      if (e.type === 'ignite') this.showGoal(e.part); // the rocket still counts down: enough time to get there
    });
    session.on('step', () => {
      this.trail?.watch();
      this.shade();
    });
    this.editor.onChange(() => {
      this.touchHistory();
      this.bench?.refreshHighlight();
      if (this.saidOf && this.editor.selected !== this.saidOf) {
        this.saidOf = null;
        this.hud.say(null);
      }
      if (!this.editor.selected) return;
      this.about.hide();
      stopTale(); // whoever has a part in hand is no longer listening
    });
    window.addEventListener('keydown', (e) => this.key(e));
    // Buttons that were clicked give the keyboard back to the table, so that Space means "start" again.
    this.root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button, label');
      if (b && e.detail > 0 && !b.closest('.zettel, .karte, .titelbild')) this.stage.canvas.focus({ preventScroll: true });
    });
    // Turning a tablet: the old view no longer shows the whole machine.
    let tall = innerHeight > innerWidth;
    window.addEventListener('resize', () => {
      const now = innerHeight > innerWidth;
      if (now === tall) return;
      tall = now;
      if (this.mode !== 'titel' && this.session.phase === 'build') void this.engine.flyTo(this.seat(), this.calm ? 0 : 0.5);
      this.buildPose = this.buildPose && this.seat();
    });
    window.addEventListener('pagehide', () => this.save.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.save.flush();
      const due = this.wear.hintergrund(document.hidden);
      if (due && !this.busy && !this.projector && !anyPageOpen() && this.card.hidden && !engine.recovering) void this.renew(this.mode === 'titel' ? null : this.session.level.n);
    });
    window.addEventListener('hashchange', () => void this.openLink());
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => this.applySettings());
  }

  // ---------------------------------------------------------------- state helpers

  get calm(): boolean {
    const m = this.save.data.settings.motion;
    return m === 'reduziert' || (m === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  /** The player's seat for this level: nothing of the machine lies under the interface. */
  private seat(): CameraPose {
    return homePose(this.session.level, this.covers());
  }
  /** The same from the front of the level, also in an upright window: hints say left, right, front and back as seen from there. */
  private front(but?: HTMLElement): CameraPose {
    const l = this.session.level;
    const { azimuth, polar } = l.camera ?? DEFAULT_VIEW;
    return homePose({ ...l, camera: { ...(l.camera ?? DEFAULT_VIEW), upright: { azimuth, polar } } }, this.covers(but));
  }
  /** Is this a view in which left and right of the hints are wrong? */
  private askew(pose: CameraPose): boolean {
    return Math.abs(((pose.azimuth - (this.session.level.camera ?? DEFAULT_VIEW).azimuth + 540) % 360) - 180) > ASKEW;
  }
  private covers(but?: HTMLElement): Cover[] {
    // The first slip of the coach will lie above the shelf, a little wider than a short one.
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const lesson = this.mode === 'level' && !this.save.data.seen.includes('erste:nehmen');
    return [...this.hud.top.children, this.hud.view, this.story.hidden ? this.corner : this.story, this.tips, this.tray.el, this.hud.knob]
      .filter((e): e is HTMLElement => e instanceof HTMLElement && e !== but && e.offsetWidth > 0)
      .map((e) => {
        const r = this.place(e);
        const more = lesson && e === this.tray.el ? { x: Math.max(0, 14 * rem - (r.right - r.left - 12)) / 2, y: 4.6 * rem } : { x: 0, y: 0 };
        return { left: Math.round(r.left - more.x), top: Math.round(r.top - more.y), right: Math.round(r.right + more.x), bottom: r.bottom, passing: e === this.story };
      });
  }
  /** What lies over the picture during a run. */
  private overRun(): Cover[] {
    const { top, view, run, knob } = this.hud;
    // One goal alone needs no sign at the top.
    return [...(this.session.level.goal.length > 1 ? top.children : []), view, run, knob]
      .filter((e): e is HTMLElement => e instanceof HTMLElement && e.offsetWidth > 0).map((e) => this.place(e));
  }
  /** Where something of the interface lies, with a little room around it and without the transform of an animation. */
  private place(e: HTMLElement): Cover {
    const { top } = this.hud;
    const [x, y] = e.parentElement === top ? [e.offsetLeft + top.offsetLeft, e.offsetTop + top.offsetTop] : [e.offsetLeft, e.offsetTop];
    return { left: x - 6, top: y - 6, right: x + e.offsetWidth + 6, bottom: y + e.offsetHeight + 6 };
  }
  /** What slips of paper have to keep clear of: everything to be read or pressed, and the part in question. */
  private taken(): Cover[] {
    const p = this.bench.carry?.spot?.[0] ?? this.bench.carry?.want ?? this.editor.get(this.editor.selected);
    const b = p && this.stage.screenBox(p);
    return [
      ...boxes([...this.hud.top.children, this.tray.el, this.hud.knob, this.hud.view, this.story, this.corner, this.tips, this.hud.note.classList.contains('sichtbar') && this.hud.note]),
      ...this.gizmo.boxes(), ...(b ? [{ left: b.x0, top: b.y0, right: b.x1, bottom: b.y1 }] : []),
    ];
  }
  private building(): boolean {
    return this.mode !== 'titel' && this.session.phase === 'build' && !anyPageOpen() && this.card.hidden && !this.veil.classList.contains('zu');
  }
  private touchHistory(): void {
    this.hud.history(this.editor.canUndo, this.editor.canRedo, this.session.placements.length > 0);
  }
  private report(r: EditResult): void {
    if (r.message) {
      this.hud.say(r.message);
      this.saidOf = this.editor.selected;
      this.hud.live.textContent = r.message;
    }
  }
  /** Writes the current table into the save. Not while a part is in the hand: only finished steps count. */
  private remember(): void {
    const parts = this.session.placements.map(({ id: _id, ...p }) => p);
    if (this.mode === 'level') this.save.level(this.session.level.n).table = parts;
    else if (this.mode === 'frei') this.save.data.sandbox = { world: this.session.level.world, parts };
    else return;
    this.save.touch();
  }

  applySettings(): void {
    const s = this.save.data.settings;
    this.engine.setQuality(s.quality);
    this.engine.controls.reduced = this.calm;
    for (const k of ['musik', 'effekte', 'raum', 'stimme'] as const) sound.volume(k, this.filming || (k === 'effekte' && this.halted) ? 0 : s.volume[k]);
    this.captions.on = s.captions;
    if (!s.captions) this.captions.clear();
    document.documentElement.toggleAttribute('data-ruhig', this.calm);
  }

  private show(mode: Mode): void {
    this.mode = mode;
    this.root.dataset['modus'] = mode;
    this.title.hidden = mode !== 'titel';
    this.engine.controls.enabled = mode !== 'titel';
  }

  // ---------------------------------------------------------------- scenes

  private wear = new Abnutzung();
  /**
   * Goes to a level (0 = building freely, null = title) in a new page, see src/app/abnutzung.ts. The curtain closes first, as
   * for a change of rooms, and the loading page is made of the same paper.
   */
  private async renew(n: number | null): Promise<void> {
    this.token++;
    this.busy = true;
    this.bench.cancel();
    stopTale();
    spur('Neue Seite');
    this.veil.replaceChildren();
    this.veil.classList.add('zu');
    await wait(420);
    hier(n);
    // A level in the address would win over the place to come back to.
    const to = new URL(location.href);
    to.searchParams.delete('level');
    history.replaceState(null, '', to);
    this.save.flush();
    neuLaden();
    await new Promise(() => {});
  }

  /** Room change behind a curtain with the room's name; without a change nothing is covered. */
  private async enter(world: WorldId): Promise<boolean> {
    const mine = ++this.token;
    this.busy = true;
    this.tour = null;
    this.bench.cancel();
    this.closeSlips();
    this.setHintGhost(null);
    this.hud.say(null);
    this.leaveTop();
    this.card.hidden = true;
    this.replay = null;
    this.trail = null;
    this.engine.setFollow(false);
    stopTale();
    if (world === this.world) await this.room;
    else {
      const first = this.world === null;
      const read: Promise<unknown>[] = [];
      if (!first) {
        const r = raum(world);
        const bar = h('i', { class: 'fuellstand' });
        this.veil.replaceChildren(drawing(r.id), h('span', {}, r.titel), h('div', { class: 'balken' }, bar));
        this.veil.classList.add('zu');
        await wait(420);
        if (mine !== this.token) return false;
        // Long enough to read the page, also when the room was already in memory.
        read.push(wait(900));
        this.meter?.();
        this.meter = this.watchLoading();
      }
      this.world = world;
      sound.world(world);
      const loaded = this.engine.setWorld(world);
      this.room = loaded.catch(() => {});
      await Promise.all([loaded, ...read]);
    }
    return mine === this.token;
  }

  /**
   * Puts the loaded level on the table. The curtain of a room change stays closed until the engine can draw all of it
   * without a hitch, and nothing expensive may follow right after it has opened: the picture is fading in then.
   * Returns false if the player has gone somewhere else meanwhile.
   */
  private async furnish(): Promise<boolean> {
    const mine = this.token;
    await this.engine.sync(this.session);
    if (this.curtain) await Promise.race([iconsReady(), wait(2000)]);
    if (mine !== this.token) return false;
    this.meter?.();
    this.meter = null;
    this.veil.classList.remove('zu');
    return true;
  }
  /**
   * The table has changed. While a level is being opened furnish() does this, once: a second sync() would find the parts
   * already on their way and return before they are there.
   */
  private redraw(): void {
    if (!this.busy) void this.engine.sync(this.session);
  }
  private get curtain(): boolean {
    return this.veil.classList.contains('zu');
  }

  /** Fills the bar on the curtain; it never goes back. */
  private watchLoading(): () => void {
    const bar = this.veil.querySelector<HTMLElement>('.fuellstand')!, meter = new LoadMeter();
    let shown = 0;
    const set = (v: number): void => { bar.style.scale = `${(shown = Math.max(shown, v)).toFixed(3)} 1`; };
    set(0);
    const clock = setInterval(() => set(meter.of(this.engine.shaderStand)), 100);
    return () => {
      clearInterval(clock);
      meter.stop();
      set(1);
    };
  }

  async openTitle(): Promise<void> {
    if (this.wear.faellig()) return this.renew(null);
    // The player's own latest machine is the best title picture there is.
    const last = Object.entries(this.save.data.levels).filter(([n, r]) => r.solution?.length && this.progress.exists(Number(n)))
      .map(([n, r]) => ({ l: this.levels.find((x) => x.n === Number(n))!, parts: r.solution! })).at(-1);
    const l = last ? { ...last.l, n: 0, inventory: last.l.inventory } : TITLE_MACHINE;
    if (!(await this.enter(l.world))) return;
    this.show('titel');
    hier(null);
    spur('Titelbild');
    this.session.load(l, last?.parts);
    this.fillTitle();
    this.titleTime = 0;
    this.titleWait = Infinity;
    if (!(await this.furnish())) return;
    this.titleWait = 2.5;
    this.busy = false;
  }

  /** Nobody has played here yet, and the opening film may introduce the house. Not with reduced motion. */
  get firstTime(): boolean {
    const d = this.save.data;
    return filmAvailable() && !this.calm && !d.seen.includes('vorspann') && Object.keys(d.levels).length === 0;
  }
  warmFilm = warmFilm;
  /** @param dark nothing of the scene is to be seen yet, so it is not drawn behind the film from the first moment on */
  async playFilm(dark = false): Promise<void> {
    if (this.projector || anyPageOpen()) return;
    this.save.once('vorspann');
    this.filming = this.projector = true;
    this.covered = dark;
    this.applySettings(); // the film brings its own music
    const { volume: v, captions } = this.save.data.settings;
    try {
      await playFilm({
        volume: (v.musik + v.effekte + v.stimme) / 3, captions, calm: this.calm, covers: (on) => {
          this.covered = on;
          if (on) return;
          this.filming = false;
          this.applySettings();
        },
      });
    } finally {
      // Normally covers(false) has done the other two. If the film broke off, the scene must not stay dark.
      this.projector = this.filming = this.covered = false;
    }
  }

  private fillTitle(): void {
    const d = this.save.data;
    const cur = this.levels.find((l) => l.n === this.progress.resume)!;
    const mail = this.mail();
    const begun = Object.keys(d.levels).length > 0;
    const item = (label: string, sub: string | null, go: () => void, off = false, sign?: IconName) => h('li', { class: sign }, h('button', { type: 'button', disabled: off, onclick: () => {
      sound.ui('klick');
      go();
    } }, sign && icon(sign), h('span', {}, label), sub ? h('small', {}, sub) : null));
    this.title.replaceChildren(
      h('h1', {}, h('span', {}, 'Was passiert'), ' ', h('span', {}, 'dann?')),
      h('p', { class: 'unterzeile' }, ...(this.has(POST.at(-1)!.id) ? ['Adele Zwirbel kommt nach Hause.', 'Ihre Maschinen sind fertig.'] : ['Adele Zwirbel ist verreist.', 'Ihre Maschinen sind halb fertig.']).flatMap((s) => [h('span', {}, s), ' '])),
      h('nav', { 'aria-label': 'Hauptmenü' }, h('ul', {},
        mail && item('Es ist Post da', mail.title, mail.open, false, 'post'),
        item(begun ? 'Weiterspielen' : 'Anfangen', begun ? `${cur.n}. ${cur.title}` : null, () => void this.openLevel(cur.n)),
        item('Tagebuch', begun ? `${this.progress.stars()} von ${this.progress.most} Sternen` : 'Alle Räume und Maschinen', () => this.openJournal()),
        item('Freies Bauen', !this.progress.sandbox ? 'Öffnet sich nach Level 4' : d.sandbox.parts.length ? null : 'Alle Teile, kein Ziel', () => void this.openSandbox(), !this.progress.sandbox),
        item('Einstellungen', null, () => this.openSettings()),
        filmAvailable() && item('Vorspann ansehen', null, () => void this.playFilm()),
      )),
      this.road, fullscreenButton(),
    );
  }

  async openLevel(n: number): Promise<void> {
    const l = this.levels.find((x) => x.n === n);
    if (!l) return;
    if (this.wear.faellig()) return this.renew(n);
    if (!(await this.enter(l.world))) return;
    this.show('level');
    hier(n);
    spur(`Level ${n}, ${l.world}`);
    this.save.data.current = n;
    const r = this.progress.begin(n);
    this.session.load(l, r.table);
    this.session.attempts = r.runs ?? 0;
    this.hud.level(l, false);
    this.prepare();
    const open = () => {
      const tell = r.table.length ? () => void this.hud.goal?.offer() : this.openStory(l, true);
      const fly = this.intro(l);
      return () => {
        tell();
        void fly();
      };
    };
    // Behind the curtain slip, drawing and view are made before it opens. In the same room the last machine is still in
    // the picture until the new one stands there.
    const ready = this.curtain ? open() : null;
    if (await this.furnish()) (ready ?? open())();
  }

  async openSandbox(m?: { world: WorldId; parts: Draft[]; name?: string }): Promise<void> {
    if (!m && this.wear.faellig()) return this.renew(0);
    const box = m ?? this.save.data.sandbox;
    if (!(await this.enter(box.world))) return;
    this.show('frei');
    hier(0);
    spur(`Freies Bauen, ${box.world}`);
    const l: LevelDef = {
      n: 0, world: box.world, title: 'Freies Bauen', goalText: '', story: '', goal: [], fixed: [], solution: [], hints: ['', '', ''],
      inventory: allParts().filter((p) => !undelivered(p)).map((p) => ({ part: p.id, count: Infinity })), parParts: 0, timeout: Infinity,
    };
    this.session.load(l, box.parts.filter((p) => hasPart(p.part) && !undelivered(getPart(p.part))));
    this.hud.level(l, true, m?.name);
    this.remember();
    this.prepare();
    if (this.curtain) this.engine.setCamera(this.seat());
    if (!(await this.furnish())) return;
    this.engine.setCamera(this.seat());
    this.busy = false;
    if (m && this.session.placements.length < box.parts.length) this.hud.say('Ein paar Teile passten nicht auf diesen Tisch und fehlen.');
  }

  private prepare(): void {
    this.setSpeed(1);
    this.told = false;
    this.buildPose = null;
    this.setHintGhost(null);
    this.captions.clear();
    this.hud.say(null);
    this.tray.build(this.mode === 'frei');
    this.touchHistory();
  }

  /** Camera flight from the goal back along the machine to the player's seat. Any input ends it, see skipTour(). */
  private intro(l: LevelDef): () => Promise<void> {
    const home = this.seat();
    const tour = { home };
    const goal = l.fixed.find((p) => p.id === l.goal[0]?.part);
    if (goal && !this.calm) {
      const near = (p: Placement, turn: number): CameraPose => ({
        target: [p.x, p.y + 0.08, p.z], azimuth: home.azimuth + turn, polar: Math.min(74, home.polar + 12), distance: Math.max(0.9, home.distance * 0.42),
      });
      const far = [...l.fixed].sort((a, b) => Math.hypot(b.x - goal.x, b.z - goal.z) - Math.hypot(a.x - goal.x, a.z - goal.z))[0]!;
      this.engine.setCamera(near(goal, 22));
      return async () => {
        this.busy = false;
        this.tour = tour;
        await wait(500);
        if (this.tour === tour) await this.engine.flyTo(near(far, -8), 2.4);
        if (this.tour === tour) await this.engine.flyTo(home, 1.6);
        if (this.tour === tour) this.tour = null;
      };
    }
    this.engine.setCamera(home);
    return async () => {
      this.busy = false;
    };
  }
  /** The player wants to play: straight to the seat. Returns whether there was a flight to cut short. */
  get touring(): boolean {
    return this.tour !== null;
  }
  private skipTour(): boolean {
    if (!this.tour) return false;
    const { home } = this.tour;
    this.tour = null;
    void this.engine.flyTo(home, 0.45);
    return true;
  }

  // ---------------------------------------------------------------- run

  /** Start knob and Space. */
  go(): void {
    if (this.mode === 'titel' || this.busy) return;
    if (this.replay !== null) {
      this.endReplay();
      return;
    }
    if (this.session.phase === 'build') this.startRun();
    else this.stopRun();
  }

  private startRun(): void {
    this.bench.cancel();
    this.editor.select(null);
    const bad = this.session.invalid()[0];
    if (bad) {
      this.hud.say(this.editor.reason(bad) ?? 'Ein Teil steht nicht richtig.');
      this.bench.refreshHighlight();
      sound.ui('ungueltig');
      return;
    }
    this.closeSlips();
    stopTale();
    this.setSpeed(1);
    this.told = false;
    this.buildPose = this.top?.back ?? this.stage.pose();
    this.leaveTop();
    this.engine.setGhost(null);
    this.leading = false;
    this.engine.controls.overview = this.seat();
    if (!this.session.start()) return;
    const r = this.mode === 'level' ? this.save.level(this.session.level.n) : null;
    if (r?.runs !== undefined) {
      r.runs = this.session.attempts;
      this.save.touch();
    }
    this.trail = new Trail(this.session.world, this.session.level.goal, gaps(this.session.level, this.session.placements));
    this.engine.setFollow(this.save.data.settings.follow && !this.calm);
    sound.ui('start');
    this.coach.did('gestartet');
  }

  stopRun(): void {
    const t = performance.now();
    this.card.hidden = true;
    this.replay = null;
    this.trail = null; // it reads the world of this run, which is about to be freed
    this.session.reset();
    this.lastReset = performance.now() - t;
    sound.ui('zurueck');
    // Back to the view the player had before the run, but only if the camera went off on its own.
    const pose = this.buildPose;
    this.buildPose = null;
    if (this.lead() && pose) void this.engine.flyTo(pose, 0.8);
    this.engine.setFollow(false);
    this.leading = false;
  }

  /** Takes the camera from the director for a move of our own. False if the player has it. */
  private lead(): boolean {
    if (this.calm) return false;
    if (this.engine.controls.following) {
      this.engine.setFollow(false);
      this.leading = true;
    }
    return this.leading;
  }
  /** Does the camera go its own way? While building: will it? */
  private get follows(): boolean {
    return this.session.phase === 'build' ? this.save.data.settings.follow : this.engine.controls.following || this.leading;
  }

  private phase(p: Session['phase']): void {
    if (this.mode === 'titel') {
      if (p === 'build') this.redraw();
      return;
    }
    const run = p !== 'build';
    if (p !== 'won') spur(p === 'run' ? 'Start' : 'Aufbau');
    if (p === 'run') this.wear.start();
    this.root.toggleAttribute('data-lauf', run);
    this.hud.state(!run ? 'start' : this.replay !== null ? 'ende' : 'aufbau');
    if (!run) {
      if (this.wear.faellig(LANGE) && !this.busy) return void this.renew(this.session.level.n);
      this.redraw();
      this.hud.done([]);
      this.hud.say(null);
      this.captions.clear();
      this.engine.setGhost(this.hintGhost);
      return;
    }
    if (p === 'won') {
      this.mark.hide();
      if (this.told && this.leading) { // it was only thinking
        this.leading = false;
        this.engine.setFollow(true);
      }
      if (this.replay === null) void this.won();
      this.showGoal(this.reached);
    }
  }

  /** The chain has come to its end. A pendulum may go on swinging: then nobody says that nothing moves. */
  private quiet(): void {
    if (this.told || this.replay !== null || this.session.phase === 'won') return;
    const n = this.quietN++;
    this.verdict(this.session.quietFor > 0.5 ? `ruhe-${1 + (n % 5)}` as Ansage : `ruhe-${3 + (n % 3)}` as Ansage);
    this.showEnd();
  }
  /** The time is up, but maybe not everything has come to rest: is it only late? Asked in every frame until there is a verdict. */
  private overtime(): void {
    const { world, level, quietFor } = this.session;
    const over = world.time - (level.timeout ?? 30);
    if (goalMet(world, level.goal)) this.verdict('zeit-2');
    // Some machines hold their breath: a seesaw that is only just tipping, a ball that hesitates at an edge.
    else if (quietFor > 0.5 || (over > 1 && !this.trail?.underWay())) this.quiet();
    else if (over > LATE) this.verdict('zeit-1');
  }
  private verdict(id: Ansage): void {
    this.told = true;
    const text = ANSAGEN[id];
    void new Tale(id, [text]).offer();
    this.hud.say(text, { stay: true, action: { label: 'Zurück zum Aufbau', go: () => this.stopRun() } });
  }

  /** Looks at the place where the chain broke off and marks it. What is missing there is for the player to find out. */
  private showEnd(): void {
    const end = this.trail?.end();
    if (!end || this.mode !== 'level') return;
    const at = { x: end.x, y: Math.max(0, end.y), z: end.z };
    this.mark.show('ende', [h('span', { class: 'hand' }, 'Bis hierher.')], () => this.stage.project(at), () => {
      const p = this.stage.project(at);
      return [{ left: p.x - 46, top: p.y - 46, right: p.x + 46, bottom: p.y + 46 }];
    });
    const { fixed, goal } = this.session.level;
    const open = fixed.filter((f) => goal.some((g) => g.part === f.id && !goalMet(this.session.world, [g])));
    this.bring([at], undefined, open.flatMap((f) => corners(f)));
  }

  /**
   * Moves the camera only if one of these points is outside of the picture or at its very edge, and no closer than it is.
   * If a card is about to come, it gets its place at once, so that the camera does not have to move a second time.
   * `also` stays in the picture if that is possible without turning.
   */
  private bring(pts: P3[], card?: Cover, also: P3[] = []): void {
    const free = { left: innerWidth * 0.1, top: innerHeight * 0.1, right: innerWidth * 0.9, bottom: innerHeight * 0.86 };
    const wide = { left: innerWidth * 0.02, top: innerHeight * 0.06, right: innerWidth * 0.96, bottom: free.bottom };
    const seen = pts.map((q) => this.stage.project(q)).every((p) => p.ok && p.x > free.left && p.x < free.right && p.y > free.top && p.y < free.bottom);
    if (seen || !this.lead()) return;
    if (card) {
      const left = beside(card);
      Object.assign(free, { left: Math.max(free.left, left.left), top: Math.max(free.top, left.top), right: Math.min(free.right, left.right), bottom: Math.min(free.bottom, left.bottom) });
    }
    void this.engine.flyTo(shiftWith(pts, also, this.stage.pose(), free, card ? free : wide, [...this.session.level.fixed, ...this.session.placements]), card ? 2.4 : 1.6);
  }

  /** The moment everything was built for has to be seen, even if the camera is following something else right now. */
  private showGoal(id: string): void {
    const { fixed, goal: goals } = this.session.level;
    const goal = fixed.find((f) => f.id === id);
    // All of them, or going to one basket would push the other one under the buttons.
    const covers = this.overRun();
    if (goals.every((g) => fixed.some((f) => f.id === g.part && this.stage.uncovered(f, covers)))) return;
    // The engine has a flight of its own for the launch of the rocket (CameraRig.ride); setFollow() would end it.
    if (!goal || goal.part === 'rakete' || this.mode === 'titel') return;
    const others = fixed.filter((f) => f !== goal && goals.some((g) => g.part === f.id));
    this.bring(corners(goal), this.session.phase === 'won' ? this.cardAt() : undefined, others.flatMap((f) => corners(f)));
  }
  private async won(): Promise<void> {
    const mine = this.token;
    const attempt = this.session.attempts;
    const l = this.session.level;
    const time = this.session.world.time;
    this.wonAt = time;
    const parts = this.session.placements.map(({ id: _id, ...p }) => p);
    const r = this.progress.finish(l, time, parts.length);
    this.save.level(l.n).solution = parts;
    this.save.touch();
    this.hud.say(null);
    sound.ui('geschafft');
    this.root.setAttribute('data-finale', '');
    this.fillCard(l, r, time, parts.length, attempt);
    // The machine has earned a moment of its own, and nothing lies before the sky while the camera follows the rocket.
    await Promise.all([wait(2600), this.engine.controls.ride]);
    this.root.removeAttribute('data-finale');
    if (mine !== this.token || this.session.attempts !== attempt || this.session.phase !== 'won') return;
    this.showCard(r);
  }

  private fillCard(l: LevelDef, r: { noHint: boolean; par: boolean; atOnce: boolean }, time: number, parts: number, attempt: number): void {
    const next = this.progress.next(l.n);
    const letter = BRIEFE[l.n], stage = stageOf(l.n);
    // The seventh of a stage brings a letter. Whoever leaves it lying finds it again after the next one. The last letter
    // comes with the last machine, wherever that was left out.
    const post = stage > 0 && [stage, STAGES].find((s) => this.progress.letter(s) && !this.has(POST[s - 1]!.id));
    const line = (got: boolean, yes: string, no: string, i: number) => {
      const li = h('li', { class: got ? 'da' : 'fehlt' }, star(got), h('span', {}, got ? yes : no));
      li.style.setProperty('--i', String(i));
      return li;
    };
    const go = l.n === LEVEL_COUNT ? { label: 'Es ist Post da', do: () => this.ending() }
      : letter && next ? { label: 'Weiterlesen', do: () => this.letter(l.n) }
        : post ? { label: 'Es ist Post da', do: () => this.post(post) }
          : next ? { label: 'Nächstes Level', do: () => this.leave(l.n, () => void this.openLevel(next)) }
            : { label: 'Zum Tagebuch', do: () => this.openJournal(stage && stage < STAGES ? stage + 1 : undefined) };
    const main = h('button', { type: 'button', class: 'taste haupt', onclick: go.do }, go.label);
    const seconds = time.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    // Of a table from an older version nobody knows how often it has been tried.
    const which = this.save.level(l.n).runs === undefined ? `Nach ${seconds} Sekunden.` : `Im ${attempt === 1 ? 'ersten' : `${attempt}.`} Versuch, nach ${seconds} Sekunden.`;
    this.card.replaceChildren(
      h('h2', {}, 'Geschafft'),
      h('p', { class: 'hand' }, r.atOnce ? 'Auf Anhieb. Ich habe drei Wochen gebraucht.' : which),
      h('ul', { class: 'urteil' },
        line(true, r.atOnce ? `Gelöst in ${seconds} Sekunden` : 'Gelöst', '', 0),
        line(r.noHint, 'Ohne Tipp', 'Mit Tipp gelöst', 1),
        line(r.par, parts === 1 ? 'Mit einem Teil' : `Mit ${parts} Teilen`, `${count(parts)}. Es geht auch mit ${l.parParts}.`, 2)),
      main,
      h('div', { class: 'nebenbei' },
        button({ icon: 'wiederholen', label: 'Noch einmal ansehen', class: 'verweis', on: () => this.startReplay() }),
        button({ icon: 'aufbau', label: 'Weiter tüfteln', class: 'verweis', on: () => this.stopRun() }),
        next || letter || l.n === LEVEL_COUNT ? button({ icon: 'tagebuch', label: 'Tagebuch', class: 'verweis', on: () => this.openJournal() }) : ''),
    );
  }

  private showCard(r: { noHint: boolean; par: boolean }): void {
    this.card.hidden = false;
    this.besideCard();
    this.hud.live.textContent = `Geschafft. ${1 + Number(r.noHint) + Number(r.par)} von 3 Sternen.`;
    this.card.querySelector<HTMLElement>('.haupt')?.focus({ preventScroll: true });
    const got = 1 + Number(r.noHint) + Number(r.par), id = `geschafft-${got}` as Ansage;
    void new Tale(id, [ANSAGEN[id]]).offer();
    for (let i = 0; i < got; i++) setTimeout(() => sound.ui('stern'), 300 + i * 220);
  }

  /** Where the card is going to lie, not where its animation begins. */
  private cardAt(): DOMRect {
    const { card } = this, { hidden } = card;
    card.classList.remove('links');
    card.hidden = false;
    card.style.animation = 'none';
    const r = card.getBoundingClientRect();
    card.style.animation = '';
    card.hidden = hidden;
    return r;
  }

  /**
   * The card must not lie on what has just been achieved: the camera glides along the table until the goal is beside it.
   * If the player has the camera, it stays, and the card goes to the other side.
   */
  private besideCard(): void {
    const { card, session, stage } = this;
    const r = this.cardAt();
    const goal = session.level.fixed.find((f) => f.id === (this.reached || session.level.goal[0]?.part));
    if (!goal || goal.part === 'rakete') return; // the rocket is gone
    const parts = [...session.level.fixed, ...session.placements];
    if (this.lead()) {
      void this.engine.flyTo(showPose(goal, stage.pose(), beside(r), parts), 2);
      return;
    }
    const b = stage.screenBox(goal);
    if (b.x1 > r.left - 8 && b.x0 < r.right && b.y1 > r.top && b.y0 < r.bottom && b.x0 > innerWidth - r.left) card.classList.add('links');
  }

  /** Leaves a solved level: its table is cleared so that it can be solved anew later. */
  private leave(n: number, go: () => void): void {
    this.save.level(n).table = [];
    this.save.touch();
    go();
  }

  private startReplay(): void {
    this.card.hidden = true;
    this.session.reset();
    this.replay = this.wonAt + 2.6;
    const n = this.session.attempts;
    this.setSpeed(1);
    this.trail = null;
    // The view at the card is no place to watch from.
    if (this.buildPose && this.save.data.settings.follow && !this.calm) this.engine.setCamera(this.buildPose);
    this.leading = false;
    this.engine.controls.overview = this.seat();
    this.session.start();
    this.session.attempts = n;
    this.engine.setFollow(!this.calm);
  }
  private endReplay(): void {
    this.replay = null;
    this.hud.state('aufbau');
    this.card.hidden = false;
    this.besideCard();
    this.card.querySelector<HTMLElement>('.haupt')?.focus({ preventScroll: true });
  }

  private setSpeed(v: number): void {
    this.session.speed = v;
    this.hud.tempo(v);
  }
  private setFollow(on: boolean): void {
    this.save.data.settings.follow = on;
    this.save.touch();
    this.leading = false;
    // Off first: that also takes the camera back from the player.
    this.engine.setFollow(false);
    if (this.session.phase !== 'build') this.engine.setFollow(on);
  }

  // ---------------------------------------------------------------- building

  private carrying(c: Parameters<ConstructorParameters<typeof Bench>[2]['carrying']>[0]): void {
    if (c && !this.root.hasAttribute('data-traegt')) stopTale();
    this.root.toggleAttribute('data-traegt', c !== null);
    this.tray.setDrop(c?.over === 'leiste' && !c.fresh);
    const tapped = c?.tapped ?? null;
    if (tapped !== this.tray.tapped) {
      this.tray.setTapped(tapped);
      if (tapped) {
        const card = cardOf(tapped.part, tapped.params);
        void new Tale(`teil-${card.id}`, [`${getPart(tapped.part).name}.`, card.text]).offer();
      }
      this.hud.say(tapped && 'Tippe auf den Tisch, wo es hin soll.', { stay: true });
    }
    const loose = c !== null && c.over !== 'tisch' && !c.tapped;
    this.flying.hidden = !loose;
    if (c === null) {
      if (this.hintGhost) this.engine.setGhost(this.hintGhost);
      return;
    }
    this.about.hide();
    this.closeStory();
    if (!loose) return;
    const key = JSON.stringify([c.part.part, c.part.params]);
    if (this.flying.dataset['key'] !== key) {
      this.flying.dataset['key'] = key;
      this.flying.replaceChildren(this.tray.picture(c.part, true));
    }
    this.flying.style.transform = `translate(${c.x}px, ${c.y}px) translate(-50%, -62%)`;
  }

  /** A part that found no place flies back to where it came from, so that nobody has to look for it. */
  private back(part: Placement, item: InventoryItem | null, from: { x: number; y: number }, home: { x: number; y: number } | null): void {
    const to = item ? this.tray.slot(item) : home;
    if (!to || this.calm) return;
    const el = h('div', { class: 'fliegend', 'aria-hidden': 'true' }, this.tray.picture(part, true));
    this.root.append(el);
    const at = (p: { x: number; y: number }, size: number) => `translate(${p.x}px, ${p.y}px) translate(-50%, -62%) scale(${size})`;
    const way = Math.hypot(to.x - from.x, to.y - from.y);
    void el.animate([{ transform: at(from, 1), opacity: 1 }, { transform: at(to, item ? 0.8 : 0.5), opacity: item ? 1 : 0.3 }], {
      duration: clamp(way * 0.8, 180, 420), easing: 'cubic-bezier(0.35, 0, 0.2, 1)',
    }).finished.catch(() => undefined).then(() => {
      el.remove();
      if (item) this.tray.land(item);
    });
  }

  private inspect(id: string | null): void {
    const p = id ? this.session.level.fixed.find((x) => x.id === id) : undefined;
    if (!p) {
      this.about.hide();
      return;
    }
    stopTale();
    const def = getPart(p.part);
    const goal = this.session.level.goal.some((g) => g.part === p.id);
    sound.ui('klick');
    this.about.hide();
    this.seen = this.stage.pose();
    // Its name is the heading of the slip.
    const card = cardOf(p.part, p.params);
    const tale = new Tale(`teil-${card.id}`, [`${def.name}.`, card.text], { hand: false });
    this.about.show(p.id, [h('strong', {}, def.name), ...tale.lines.slice(1), h('span', { class: 'fein' }, goal ? 'Das Ziel. Es steht fest.' : 'Steht fest.'), tale.sign],
      () => this.stage.project({ ...p, y: extent(p).top }), () => {
        const b = this.stage.screenBox(p);
        return [{ left: b.x0, top: b.y0, right: b.x1, bottom: b.y1 }];
      });
    void tale.offer();
  }

  private clear(): void {
    const n = this.session.placements.length;
    if (!n || !this.editor.clear().ok) return;
    sound.ui('loeschen');
    this.hud.say(`Tisch geräumt, ${count(n)} zurück in der Leiste.`, { action: { label: 'Rückgängig', go: () => {
      this.editor.undo();
      this.hud.say(null);
    } } });
    this.undoable = true;
  }

  // ---------------------------------------------------------------- slips of paper

  /** Lays the slip on the table; the returned function starts pen or voice. */
  private openStory(l: LevelDef, first = false): () => void {
    const tale = new Tale(levelId(l.n), [l.story]);
    this.story.replaceChildren(h('div', {}, ...tale.lines), drawing(tale.id),
      button({ icon: 'zu', name: 'Weglegen', class: 'btn schliessen', on: () => {
        this.closeStory();
        tale.stop();
      } }), tale.sign);
    tale.lines.forEach((p) => tale.on(p));
    this.story.hidden = false;
    this.pinned = !first;
    const mine = ++this.storyN;
    const { attempts } = this.session;
    // For children who cannot read yet: first the story, then what there is to do.
    return () => {
      const since = performance.now();
      void tale.begin().then((heard) => {
        if (heard && first && this.session.level === l && this.session.attempts === attempts) void this.hud.goal?.offer();
        void this.foldStory(mine, tale.heard ? 1500 : READING.start + l.story.split(/\s+/).length * READING.word - (performance.now() - since));
      });
    };
  }
  /** Once it has been read the slip folds away by itself, but only if it lies on the machine and nobody holds on to it. */
  private async foldStory(mine: number, ms: number): Promise<void> {
    await wait(Math.max(0, ms));
    while (mine === this.storyN && !this.story.hidden && !this.pinned) {
      // On its way past the goals the camera comes so close that everything lies below the slip.
      if (!this.touring && !this.story.matches(':hover') && !this.story.contains(document.activeElement)) {
        const r = this.story.getBoundingClientRect();
        const covers = [...this.session.level.fixed, ...this.session.level.solution.map((p) => ({ ...p, id: '' }))].flatMap((p) => samples(p)).some((q) => {
          const s = this.stage.project(q);
          return s.x > r.left && s.x < r.right && s.y > r.top && s.y < r.bottom;
        });
        if (covers) this.closeStory();
      }
      await wait(1000);
    }
  }
  private closeStory(): void {
    this.story.hidden = true;
  }
  private toggleStory(): void {
    if (this.mode !== 'level') return;
    if (this.story.hidden) this.openStory(this.session.level)();
    else this.closeStory();
  }
  private closeSlips(): void {
    this.closeStory();
    this.tips.hidden = true;
    this.aside = null;
    this.about.hide();
    this.mark.hide();
  }
  /** Puts the hints away, and the scene back to where it was if nobody has touched the camera since. */
  private closeTips(): void {
    if (this.tips.hidden) return;
    this.tips.hidden = true;
    const { aside } = this;
    this.aside = null;
    if (aside && near(this.stage.pose(), aside.to)) void this.engine.flyTo(aside.from, this.calm ? 0 : 0.45);
  }
  /**
   * The hints lie over the right of the table: the scene moves aside, so that one can see what they talk about. Whoever looks
   * from elsewhere is turned to the front, and stays there when the hints are closed.
   */
  private moveAside(): void {
    if (this.bench.carry) return;
    const now = this.stage.pose();
    const seat = this.seat();
    const sideways = this.askew(seat);
    const turn = sideways || this.askew(now);
    const to = sideways ? this.front() : seat;
    if (this.aside && near(this.aside.to, to) && !this.askew(now)) return;
    this.aside = { from: turn ? this.front(this.tips) : this.aside?.from ?? now, to };
    this.leaveTop();
    void this.engine.flyTo(to, this.calm ? 0 : turn ? 1 : 0.6);
  }

  private toggleTips(): void {
    if (this.mode !== 'level' || this.session.phase !== 'build') return;
    if (!this.tips.hidden) {
      this.closeTips();
      return;
    }
    this.closeStory();
    this.tips.hidden = false;
    this.fillTips(false);
    sound.ui('auf');
  }

  private fillTips(fresh: boolean): void {
    const l = this.session.level;
    const r = this.save.level(l.n);
    const seen = Math.min(3, r.hints);
    const reveal = () => {
      r.hints++;
      this.save.touch();
      sound.ui('tipp');
      if (r.hints >= 3) this.showMissing();
      this.fillTips(true);
    };
    const risk = r.hints === 0 && !r.noHint;
    const tales = l.hints.slice(0, seen).map((t, i) => new Tale(`${levelId(l.n)}-tipp-${i + 1}`, [t], { hand: false }));
    const list = h('ol', {}, ...tales.map((t, i) => h('li', { class: fresh && i === seen - 1 ? 'neu' : null }, ...t.lines, t.sign)));
    if (fresh) void tales.at(-1)?.offer();
    const more = seen < 3
      ? button({ label: seen === 0 ? 'Ersten Tipp zeigen' : seen === 1 ? 'Zweiten Tipp zeigen' : 'Dritten Tipp zeigen', class: 'taste', on: reveal })
      : button({ label: 'Nächstes Teil andeuten', class: 'taste', on: () => {
        this.closeTips();
        this.showMissing();
      } });
    // Whoever has one read out again wants to see it from there as well.
    list.addEventListener('click', () => this.moveAside());
    this.tips.replaceChildren(
      h('h2', {}, 'Tipps'),
      seen ? list : h('p', {}, 'Es gibt drei. Der letzte zeigt dir ein Teil an seinem Platz.'),
      risk ? h('p', { class: 'preis' }, star(false), 'Schon der erste kostet dich den Stern für „Ohne Tipp“.') : '',
      h('div', { class: 'antworten' }, more, risk ? button({ label: 'Lieber selbst', class: 'verweis', on: () => this.closeTips() }) : ''),
      button({ icon: 'zu', name: 'Schließen', class: 'btn schliessen', on: () => this.closeTips() }),
    );
    this.moveAside();
  }

  private isHinted(p: Placement): boolean {
    const g = this.hintGhost;
    return g !== null && p.part === g.part && Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) < 0.01;
  }
  private setHintGhost(p: Draft | null): void {
    this.hintGhost = p;
    if (!this.bench.carry) this.engine.setGhost(p);
  }
  /** Outlines the next part that is missing, or stands where the machine does not work. The answer comes from ponder(). */
  private showMissing(): void {
    this.asked = performance.now();
    // At once, not with the next picture: that one may take its time.
    if (!this.think(0)) this.hud.say(PONDER.word, { stay: true });
  }

  /** Tries out the machine on the table without showing it, in the pause between two pictures. */
  private think(dt: number): Advice | null {
    if (this.hint?.placed !== this.session.placements) {
      this.hint?.dispose();
      this.hint = new Hint(this.session.level, this.session.placements);
    }
    if (this.asked !== null && performance.now() - this.asked > PONDER.long * 1000) this.hint.hurry();
    return this.hint.answer ?? this.hint.advance(clamp(dt * 1000 * PONDER.share, PONDER.least, PONDER.most));
  }
  private forget(): void {
    this.hint?.dispose();
    this.hint = null;
  }

  /**
   * Tells what is missing as soon as it is known. Whoever goes on building in the meantime gets the answer for what stands
   * there then, and whoever presses Start gets it from the machine.
   */
  private ponder(dt: number): void {
    const s = this.session;
    if (s.phase !== 'build' || this.mode !== 'level') {
      this.asked = null;
      this.hud.unsay(PONDER.word);
      this.forget();
      return;
    }
    if (this.bench.carry) return;
    const answer = this.think(dt);
    if (!answer) return;
    this.asked = null;
    const name = (p: Placement) => {
      const twins = s.level.inventory.filter((i) => i.part === p.part);
      const which = twins.length > 1 ? variantOf(twins.find((i) => matches(i, p)) ?? p) : '';
      return `${getPart(p.part).name}${which ? ` (${which})` : ''}`;
    };
    if (answer.type === 'steht') {
      this.setHintGhost(null);
      this.hud.say('Alles steht, wo es stehen soll. Leg los.');
    } else if (answer.type === 'stoert') {
      this.setHintGhost(null);
      this.hud.say(`Zu viel auf dem Tisch: ${name(s.placements.find((p) => p.id === answer.id)!)}. Nimm dieses Teil weg.`);
      this.engine.highlight(answer.id, 'hover');
    } else {
      const { id: _, ...next } = answer.next;
      this.setHintGhost(next);
      this.hud.say(`Angedeutet: ${name(answer.next)}.${answer.id ? ' Bei dir steht dieses Teil noch anders.' : ''}`);
      if (answer.id) this.engine.highlight(answer.id, 'hover');
    }
  }

  // ---------------------------------------------------------------- pages

  /** The notebook is open. Then no shaders are prepared: that made the pages jerk, and it takes memory just when they need it. */
  private reading = false;
  /**
   * On a tablet the notebook also has the graphics card for itself. Its pages are large, and behind them there is next to
   * nothing to see: the last picture stays, a run waits, and its sounds are silent.
   */
  get halted(): boolean {
    return this.reading && geraet() === 'tablet';
  }

  /** @param stage opens the second notebook at this stage, cover first */
  openJournal(stage?: number): void {
    if (anyPageOpen()) return;
    this.reading = true;
    spur('Tagebuch auf');
    if (this.halted) this.applySettings();
    this.bench.cancel();
    this.closeSlips();
    const n = this.mode === 'level' ? this.session.level.n : this.progress.resume;
    if (this.session.phase !== 'build' && this.mode !== 'titel') {
      if (this.session.phase === 'won') this.save.level(n).table = [];
      this.card.hidden = true;
    }
    const page = openJournal({
      levels: this.levels, progress: this.progress, current: this.progress.exists(n) ? n : 1, motion: !this.calm, aloud: this.save.aloud, open: (k) => void this.openLevel(k),
      sandbox: () => void this.openSandbox(), stage, letter: (k) => this.post(k, true), viewed: (k) => this.noted(ETAPPENSEITEN[k - 1]!.id),
    });
    void page.done.then((v) => {
      this.reading = false;
      this.applySettings();
      spur('Tagebuch zu');
      if (this.mode === 'titel') this.fillTitle();
      if (v !== 'level' && v !== 'frei' && this.session.phase === 'won' && this.mode === 'level' && this.replay === null) this.card.hidden = this.card.childElementCount === 0;
    });
  }

  openSettings(): void {
    if (anyPageOpen()) return;
    this.bench.cancel();
    openSettings({
      save: this.save, apply: () => this.applySettings(), erased: () => {
        this.applySettings();
        void this.openTitle();
      },
      ways: this.mode === 'titel' ? [] : [{ label: 'Zum Titelbild', go: () => void this.openTitle() }],
    });
  }

  private openMachines(): void {
    if (anyPageOpen()) return;
    this.bench.cancel();
    openMachines({
      save: this.save, world: this.session.level.world, parts: () => this.session.placements.map(({ id: _id, ...p }) => p),
      open: (m) => void this.openSandbox(m), say: (t) => this.hud.say(t),
    });
  }

  private openRooms(): void {
    if (anyPageOpen()) return;
    this.bench.cancel();
    openRooms({ world: this.session.level.world, go: (world) => void this.openSandbox({ world, parts: this.session.placements.map(({ id: _id, ...p }) => p) }) });
  }

  private letter(n: number): void {
    const l = BRIEFE[n]!;
    // Building without a goal has just been unlocked: Adele says so in this letter, and here is the way there.
    const free = n === SANDBOX_AFTER && h('button', { type: 'button', class: 'taste', onclick: () => page.close('frei') }, 'Freies Bauen');
    const { page, tale } = this.openLetter('brief', l, [
      h('div', { class: 'antworten' }, h('button', { type: 'button', class: 'taste haupt', autofocus: true, onclick: () => page.close('weiter') }, l.weiter), free),
    ]);
    void page.done.then((v) => {
      tale.stop();
      if (!v) return;
      if (v === 'frei') this.save.data.current = n + 1;
      this.leave(n, () => void (v === 'frei' ? this.openSandbox() : this.openLevel(n + 1)));
    });
  }

  // What Adele sends from her journey: once it has come it waits on the title page until it has been looked at.
  private has = (id: string): boolean => this.save.data.seen.includes(`gelesen:${id}`);
  private noted = (id: string): void => void this.save.once(`gelesen:${id}`);
  private mail(): { title: string; open: () => void } | null {
    const p = this.progress;
    if (!p.band2) return null;
    if (!this.has(BAND2.id)) return { title: BAND2.titel, open: () => this.parcel() };
    const stages = ETAPPENSEITEN.map((_, i) => i + 1);
    const letter = stages.find((s) => p.letter(s) && !this.has(POST[s - 1]!.id));
    if (letter) return { title: POST[letter - 1]!.titel, open: () => this.post(letter) };
    // A stage that was delivered after its letter had been read.
    const fresh = stages.find((s) => p.delivered(s) && p.stageOpen(s) && !this.has(ETAPPENSEITEN[s - 1]!.id));
    return fresh ? { title: ETAPPENSEITEN[fresh - 1]!.titel, open: () => this.openJournal(fresh) } : null;
  }
  /** From now on "Weiterspielen" leads to this stage. */
  private travel(stage: number): void {
    const first = this.progress.open(stage)[0];
    if (first) this.save.data.current = first;
    this.save.touch();
  }

  /** The letter that brings the second notebook. */
  private parcel(): void {
    this.noted(BAND2.id);
    this.travel(1);
    const { page, tale } = this.openLetter('brief', BAND2, [h('button', { type: 'button', class: 'taste haupt', autofocus: true, onclick: () => page.close('weiter') }, BAND2.weiter)]);
    void page.done.then((v) => {
      tale.stop();
      if (v) this.openJournal(1);
      else if (this.mode === 'titel') this.fillTitle();
    });
  }

  /** The letter at the end of a stage. @param again from the notebook, and back there */
  private post(stage: number, again = false): void {
    const e = POST[stage - 1]!, last = stage === STAGES;
    this.noted(e.id);
    const { page, tale } = this.openLetter(last ? 'brief ende' : 'brief', e, [
      ...(last ? [h('p', { class: 'stand' }, stars(1, 1), ` ${this.progress.stars()} von ${this.progress.most}`)] : []),
      h('button', { type: 'button', class: 'taste haupt', autofocus: true, onclick: () => page.close('weiter') }, e.weiter ?? 'Zum Titelbild'),
    ]);
    void page.done.then((v) => {
      tale.stop();
      if (v && last) void this.openTitle();
      else if (v) {
        if (!again) this.travel(stage + 1);
        this.openJournal(stage + 1);
      } else if (again) this.openJournal(stage);
      else if (this.mode === 'titel') this.fillTitle();
    });
  }

  private ending(): void {
    this.leave(LEVEL_COUNT, () => undefined);
    const more = this.progress.band2 && !this.has(BAND2.id);
    const { page } = this.openLetter('brief ende', ABSPANN, [
      h('p', { class: 'stand' }, stars(1, 1), ` ${this.progress.stars('band1')} von ${LEVEL_COUNT * 3}`),
      h('dl', { class: 'abspann' }, ...CREDITS.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])),
      h('button', { type: 'button', class: 'taste haupt', autofocus: true, onclick: () => page.close(more ? 'paket' : 'titel') }, more ? 'Da liegt noch ein Paket' : 'Zum Titelbild'),
    ]);
    void page.done.then((v) => (v === 'paket' ? this.parcel() : void this.openTitle()));
  }

  /** A sheet with a drawing and something Adele wrote. */
  private openLetter(cls: string, e: Eintrag, rest: Node[]): { page: Page; tale: Tale } {
    const tale = new Tale(e.id, [...e.text, ...(e.unterschrift ? [e.unterschrift] : [])]);
    if (e.unterschrift) tale.lines.at(-1)!.classList.add('unterschrift');
    const page = openPage(cls, e.titel, [drawing(e.bild ?? e.id), ...tale.lines, ...rest, tale.sign]);
    tale.on(page.el);
    void tale.begin();
    return { page, tale };
  }

  /** Opens a machine from the address (#maschine=…). */
  async openLink(): Promise<boolean> {
    if (!location.hash.startsWith('#maschine=')) return false;
    const m = await decodeMachine(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (!m) {
      this.hud.say('Dieser Link enthält keine lesbare Maschine.');
      return false;
    }
    this.offer(m);
    return true;
  }
  private offer(m: SharedMachine): void {
    const page = openPage('frage', m.name, [
      h('p', {}, `Jemand hat dir eine Maschine geschickt: ${count(m.parts.length)}, ${raum(m.world).titel}. Was gerade in „Freies Bauen“ auf dem Tisch steht, wird ersetzt.`),
      h('div', { class: 'antworten' }, h('button', { type: 'button', class: 'taste haupt', autofocus: true, onclick: () => page.close('ja') }, 'Maschine aufbauen'),
        h('button', { type: 'button', class: 'verweis', onclick: () => page.close() }, 'Nicht jetzt')),
    ]);
    void page.done.then((v) => v && void this.openSandbox(m));
  }

  // ---------------------------------------------------------------- keyboard

  private key(e: KeyboardEvent): void {
    if (this.mode === 'titel' || anyPageOpen() || this.busy) return;
    const t = e.target as HTMLElement;
    if (t.matches('input[type=text], textarea')) return;
    if (!/^(Shift|Alt|Control|Meta|Tab)$/.test(e.key) && this.skipTour() && /^( |Enter|Escape)$/.test(e.key) && !t.closest('button')) {
      e.preventDefault();
      return;
    }
    const { bench, gizmo, editor } = this;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const done = () => e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      if (k !== 'z' && k !== 'y') return;
      done();
      if (!this.building()) return;
      bench.cancel();
      if (k === 'y' || e.shiftKey ? editor.redo() : editor.undo()) sound.ui('rueckgaengig');
      return;
    }
    if (e.altKey) return;
    if (k === ' ') {
      if (t.closest('button, input, summary')) return;
      done();
      if (!e.repeat) this.go();
      return;
    }
    if (k === ',' || k === '.') {
      const i = SPEEDS.findIndex(([v]) => v === this.session.speed);
      this.setSpeed(SPEEDS[clamp(i + (k === '.' ? 1 : -1), 0, SPEEDS.length - 1)]![0]);
      return;
    }
    if (k === 'f') {
      this.setFollow(!this.follows);
      return;
    }
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k];
    if (arrow && t.matches('input')) return;
    if (!this.building()) {
      if (k === 'Escape' && this.session.phase !== 'build') this.go();
      else if (arrow) this.orbit(arrow[0]! * 6, arrow[1]! * -4, 1);
      return;
    }
    if (arrow) {
      done();
      const size = e.shiftKey ? 0.2 : 0.05;
      const { right, up } = this.stage.screenAxes();
      const dx = (arrow[0]! * right[0] + arrow[1]! * up[0]) * size;
      const dz = (arrow[0]! * right[1] + arrow[1]! * up[1]) * size;
      if (bench.carry) bench.step(dx, dz);
      else if (editor.selected) {
        const r = editor.nudge(editor.selected, dx, dz);
        this.report(r);
        sound.ui(r.ok ? 'raster' : 'ungueltig');
      } else this.orbit(arrow[0]! * 6, arrow[1]! * -4, 1);
      return;
    }
    if (/^[1-9]$/.test(k)) this.tray.take(Number(k) - 1);
    else if (k === 'Enter') {
      if (!bench.carry) return;
      done();
      bench.drop(e.shiftKey);
    } else if (k === 'Escape') {
      if (bench.carry) bench.cancel();
      else if (!this.tips.hidden) this.closeTips();
      else if (editor.selected || this.about.key) {
        editor.select(null);
        this.about.hide();
      } else if (!this.story.hidden) this.closeStory();
      else this.openSettings();
    } else if (k === 'r') (bench.carry ? (d: number) => bench.turn(d) : gizmo.rotate)(e.shiftKey ? -1 : 1);
    else if (k === 'q' || k === 'e') (bench.carry ? (d: number) => bench.raise(d) : gizmo.raise)(k === 'e' ? 1 : -1);
    else if (k === 'Delete' || k === 'Backspace') {
      if (bench.carry) bench.cancel();
      else gizmo.remove();
    } else if (k === 'd') gizmo.duplicate();
    else if (k === 'o') gizmo.option();
    else if (k === 'n') this.cycle(e.shiftKey ? -1 : 1);
    else if (k === 't') this.toggleTips();
    else if (k === 'a') this.fromAbove();
    else if (k === 'c' || k === 'Home') this.look(0);
    else if (k === 'PageUp') this.orbit(0, 0, 0.88);
    else if (k === 'PageDown') this.orbit(0, 0, 1.14);
    else return;
    if (k !== 'Tab') done();
  }

  /** Buttons for the view: closer to the selected part, farther away, back to the seat. */
  private look(d: 1 | 0 | -1): void {
    if (this.busy) return;
    this.about.hide();
    this.leading = false;
    const home = this.seat();
    const seconds = this.calm ? 0 : 0.35;
    if (d === 0) {
      this.leaveTop();
      void this.engine.flyTo(home, seconds);
      return;
    }
    const p = this.stage.pose();
    const part = d > 0 ? this.editor.get(this.editor.selected) : undefined;
    // Going away, the picture finds back to the middle of the table by itself.
    const target = part ? ([part.x, part.y + 0.06, part.z] as const) : d < 0 ? p.target.map((v, i) => v + (home.target[i]! - v) * 0.4) : p.target;
    void this.engine.flyTo({ ...p, target: [target[0]!, target[1]!, target[2]!], distance: clamp(p.distance * (d > 0 ? 0.72 : 1.32), 0.5, Math.max(3, home.distance)) }, seconds);
  }

  /** Straight down on the table and back again: nothing shows better where a ball will land. */
  private fromAbove(): void {
    if (this.busy) return;
    this.about.hide();
    this.leading = false;
    const seconds = this.calm ? 0 : 0.6;
    if (this.top) {
      const { back } = this.top;
      this.leaveTop();
      void this.engine.flyTo(back, seconds);
      return;
    }
    const top = { back: this.stage.pose(), there: false };
    this.top = top;
    this.hud.above(true);
    this.closeStory();
    const head = this.hud.top.getBoundingClientRect();
    const free: Cover = {
      left: 12, right: (this.hud.view.offsetWidth ? this.hud.view.getBoundingClientRect().left : innerWidth) - 12,
      top: (head.height && this.session.phase === 'build' ? head.bottom : 0) + 12, bottom: (this.session.phase === 'build' ? this.tray.el.getBoundingClientRect().top : innerHeight) - 12,
    };
    // The places that are still empty belong in the picture as well, not under the buttons.
    const { fixed, solution } = this.session.level;
    void this.engine.flyTo(topPose([...fixed, ...solution.map((p) => ({ ...p, id: '' })), ...this.session.placements], free, this.engine.controls.ceiling), seconds).then(() => {
      top.there = true;
    });
  }
  private leaveTop(): void {
    if (!this.top) return;
    this.top = null;
    this.hud.above(false);
  }

  private orbit(az: number, pol: number, zoom: number): void {
    this.leading = false;
    const p = this.stage.pose();
    void this.engine.flyTo({ ...p, azimuth: p.azimuth + az, polar: clamp(p.polar + pol, 10, 88), distance: clamp(p.distance * zoom, 0.5, 5.5) }, this.calm ? 0 : 0.12);
  }

  /** Selects the next placed part from left to right. */
  private cycle(dir: number): void {
    const list = [...this.session.placements].sort((a, b) => a.x - b.x || a.z - b.z);
    if (!list.length) return;
    const i = list.findIndex((p) => p.id === this.editor.selected);
    const p = list[(i + dir + list.length + (i < 0 && dir < 0 ? 1 : 0)) % list.length]!;
    this.editor.select(p.id);
    this.hud.live.textContent = `${getPart(p.part).name} gewählt`;
  }

  // ---------------------------------------------------------------- frame

  /** Call once per frame, before engine.render(): what the player holds in the hand is then drawn where the pointer is now. */
  hand(): void {
    if (this.mode !== 'titel') this.bench.frame();
  }

  /** Call once per frame, after engine.render(): overlays then sit exactly on the picture just drawn. */
  frame(dt: number): void {
    this.wear.frame(dt);
    const s = this.session;
    const build = this.building();
    // A part that stands fixed counts as selected while its slip is open.
    this.engine.select(build ? this.editor.selected ?? (this.about.key || null) : null);
    if (this.mode === 'titel') {
      this.titleFrame(dt);
      return;
    }
    const c = this.bench.carry;
    this.gizmo.frame(build && !c, c?.shown ?? undefined, c?.group);
    if (build && !c && this.hud.note.classList.contains('sichtbar')) this.hud.giveWay(this.gizmo.boxes(), boxes([this.hud.view, this.hud.knob]));
    if (this.top?.there && this.stage.pose().polar > 32) this.leaveTop(); // turned away by hand
    // What is explained moves away from its slip, and the slip would come to lie on a button.
    if (this.about.key && this.seen && !near(this.seen, this.stage.pose())) this.about.hide();
    this.about.frame();
    this.mark.frame();
    this.hud.following(this.follows);
    if (s.phase !== 'build' && s.level.goal.length > 1) this.hud.done(s.level.goal.map((g) => goalMet(s.world, [g])));
    if (this.shades.left > 0) {
      this.shades.left -= dt;
      if (this.shades.left <= 0 && s.phase !== 'build') this.engine.highlight(null);
    }
    this.captions.frame();
    this.coach.frame(dt, build && this.mode === 'level' && !this.busy && Boolean(this.tips.hidden), s.level.n);
    if (this.asked !== null) this.ponder(dt);
    // While the button is there to be seen, the answer can be on its way already.
    else if (this.mode === 'level' && build && !c && !this.tips.hidden && this.save.level(s.level.n).hints >= 3) this.think(dt);
    else {
      if (this.hint && !this.hint.answer) this.forget();
      this.foresee(dt);
    }
    if (this.replay !== null && s.world.time > this.replay && !this.engine.controls.ride) this.endReplay();
    if (s.phase === 'run' && s.quietFor > 1.8) this.quiet();
    if (s.phase === 'failed' && !this.told && this.replay === null) this.overtime();
  }

  /**
   * What stands in the way of a beam that is meant for a photocell lights up for a moment: with a beam that is only there
   * for a blink, nobody could tell otherwise why nothing happened. Asked after every step: in Level 19 the beam rests on
   * the domino for 14 steps, which at double speed is less than a frame of a busy tablet.
   */
  private shade(): void {
    const { world, phase } = this.session;
    if (phase !== 'run' || !this.trail || this.mode === 'titel') return;
    if (this.shades.world !== world) {
      const cells = [...world.parts.values()].filter((p) => p.def.id === 'fotozelle' && p.params['bei'] !== 'schatten').map((p) => p.id);
      this.shades = { world, left: 0, cells: new Set(cells), told: new Set() };
    }
    const { cells } = this.shades;
    if (!cells.size) return;
    for (const l of world.lasers) {
      if (!l.onto || cells.has(l.onto) || this.trail.steady.has(l.part.id) || this.shades.told.has(l.onto)) continue;
      this.shades.told.add(l.onto);
      this.shades.left = 1.4;
      this.engine.highlight(l.onto, 'hover');
    }
  }

  /**
   * Tells the camera what is about to happen. The forecast is mostly ready before the player presses the knob: it is
   * computed in the pauses while building, and the rest during the run, always well ahead of it.
   */
  private foresee(dt: number): void {
    const s = this.session;
    const { controls } = this.engine;
    const run = s.phase !== 'build';
    controls.cues = [];
    if (!run) this.over = null;
    this.settled += dt;
    if (this.calm || !(this.save.data.settings.follow || this.replay !== null)) return;
    if (!run && (this.mode !== 'level' || !s.placements.length || this.settled < 0.4 || this.busy || this.touring || this.bench.carry)) return;
    if (this.forecast?.placed !== s.placements || this.forecast.level !== s.level) {
      this.forecast?.dispose();
      this.forecast = new Forecast(s.level, s.placements);
    }
    this.forecast.advance(run ? clamp(dt * 120 * s.speed, 1.5, 5) : 3);
    if (!run) return;
    controls.cues = this.forecast.at(s.world.time);
    if (!this.over || this.over.width !== innerWidth || this.over.height !== innerHeight) {
      this.over = { width: innerWidth, height: innerHeight };
      controls.panels = this.overRun().map((c) => ({ x0: (2 * c.left) / innerWidth - 1, x1: (2 * c.right) / innerWidth - 1, y0: 1 - (2 * c.bottom) / innerHeight, y1: 1 - (2 * c.top) / innerHeight }));
    }
  }

  private titleFrame(dt: number): void {
    const s = this.session;
    const l = s.level;
    if (!l) return;
    this.titleTime += this.calm ? 0 : dt;
    const t = this.titleTime;
    const base = l.camera ?? DEFAULT_VIEW;
    const wide = innerWidth / innerHeight > 1.05;
    const az = ((base.azimuth + 12 * Math.sin(t * 0.07)) * Math.PI) / 180;
    const distance = base.distance * (0.86 + 0.04 * Math.cos(t * 0.05));
    // The lettering needs the left (or, on tall screens, the upper) part: push the machine out of the way.
    const side = wide ? -0.3 * distance : 0;
    this.engine.setCamera({
      target: [base.target[0] + Math.cos(az) * side, base.target[1] + (wide ? 0.04 : 0.3), base.target[2] - Math.sin(az) * side],
      azimuth: (az * 180) / Math.PI, polar: Math.min(72, base.polar + 5 + 2 * Math.sin(t * 0.05)), distance,
    });
    if (this.calm) return;
    this.titleWait -= dt;
    if (this.titleWait > 0) return;
    if (s.phase === 'build') {
      s.start();
      this.titleWait = 4;
    } else if (s.quietFor > 3 || s.world.time > 25) {
      s.reset();
      this.titleWait = 2.5;
    }
  }
}

/** Milliseconds a child needs to find its way into a text, and for each word. */
const READING = { start: 4000, word: 750 };
const SANDBOX_AFTER = 4;
/** Windows in which a slip of paper covers most of the table. */
const SMALL = matchMedia('(max-height: 30rem), (max-width: 40rem)');

/** Screen boxes of everything in the list that can be seen. */
function boxes(list: (Element | null | false | undefined)[]): Cover[] {
  return list.filter((e): e is HTMLElement => e instanceof HTMLElement && e.offsetWidth > 0 && getComputedStyle(e).visibility !== 'hidden').map((e) => e.getBoundingClientRect());
}

const near = (a: CameraPose, b: CameraPose): boolean =>
  Math.hypot(...a.target.map((v, i) => v - b.target[i]!)) < 0.03 && Math.abs(a.distance - b.distance) < 0.05 && Math.abs(a.polar - b.polar) < 1.5 && Math.abs(((a.azimuth - b.azimuth + 540) % 360) - 180) < 1.5;

const count = (n: number): string => (n === 1 ? '1 Teil' : `${n} Teile`);
