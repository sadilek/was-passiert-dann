import * as THREE from 'three/webgpu';
import { DT, getPart, paramsOf, SimWorld, snap, supportHeights, TABLE } from '../sim/index.ts';
import type { Params, Placement, SimEvent, SupportKind, WorldId } from '../sim/index.ts';
import { vorhanden } from '../app/vorhanden.ts';
import { datei, geraet, ohneAstc } from '../game/geraet.ts';
import type { Session } from '../game/session.ts';
import { COUNTDOWN } from '../sim/parts/rakete.ts';
import { Cables } from './cables.ts';
import { CameraRig, FOV } from './camera.ts';
import type { CameraPose } from './camera.ts';
import { openSky } from './camera-ride.ts';
import { Lighting } from './engine-lighting.ts';
import { Coarser } from './engine-lod.ts';
import { LightPool } from './engine-lights.ts';
import { CardClock } from './engine-clock.ts';
import { compareByHand } from './engine-compare.ts';
import { discard, forget, freeAfterUpload, keepShapes, MemoryMeter, settled, trustCompare, watchLimits } from './engine-device.ts';
import type { Speicher, Usage } from './engine-device.ts';
import { Guard } from './engine-guard.ts';
import { lean } from './engine-lean.ts';
import { IconStudio } from './engine-icons.ts';
import { applyGlassModeTo, glassMode, Hologram, settleGlass, tuneMaterial } from './engine-materials.ts';
import { commonLayout, commonMaps, shareShader } from './engine-common.ts';
import { lineUpCamera, prepareRoom } from './engine-prepare.ts';
import { Rehearsal } from './engine-rehearsal.ts';
import { Submitter } from './engine-submit.ts';
import { leanVaryings } from './engine-varyings.ts';
import { sameNames, Shaders, together } from './engine-shaders.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import { makeDust } from './environment-dust.ts';
import { Environment, ROOM_LAYER, texturesOf } from './environment.ts';
import { loadToneCurve } from './post-grade.ts';
import { iconName } from './icon-names.ts';
import { ForwardPipeline } from './post-forward.ts';
import { Look, PostPipeline } from './post.ts';
import type { Pipeline } from './post.ts';
import { neuLaden, sparstufe, verloren } from '../app/rueckkehr.ts';
import { vorfall } from '../app/vorfall.ts';
import type { Stufe } from '../app/zimmer.ts';
import { DynamicResolution, forWebGL, modest, QUALITY, resolution } from './quality.ts';
import type { Learned, Quality, QualitySettings } from './quality.ts';
import { endVfx, vfx } from './vfx/index.ts';
import type { PartView, ViewContext } from './view.ts';
import { createView } from './views/index.ts';

export type { CameraPose } from './camera.ts';
export type { Speicher } from './engine-device.ts';
export type { Quality } from './quality.ts';

type Style = 'hover' | 'selected' | 'invalid';
const OUTLINE: Record<Style, { color: number; strength: number }> = {
  hover: { color: 0xfff1cf, strength: 0.75 }, selected: { color: 0xffc04d, strength: 1 }, invalid: { color: 0xff4a30, strength: 1 },
};
/** Share of particles per quality level. */
const DETAIL: Record<Quality, number> = { tablet: 0.5, niedrig: 0.35, mittel: 0.65, hoch: 1, ultra: 1.4 };
const UP = new THREE.Vector3(0, 1, 0);
/** Meshes on this layer are drawn into the outline mask. */
const OUTLINE_LAYER = 2;
/** Pictures in the dark until all parts are there, see Engine.stepwise(). */
const STEPS = 5;
/** How much the director cares about an event. */
const INTEREST: Partial<Record<SimEvent['type'], number>> = {
  trigger: 1.2, ignite: 1.1, explode: 2.2, launch: 1.6, pop: 1.3, cut: 1, melt: 0.7, ring: 1.3, click: 0.8, signal: 0.5, done: 1.4, bounce: 0.3,
};

interface Shown {
  view: PartView;
  key: string;
  /** The pipeline that its shaders have been compiled for. */
  ready?: Pipeline;
  /** Its model has arrived and stands in the scene. */
  filled: Promise<void>;
}
interface Ghost { key: string; root: THREE.Group; view: PartView }

/** Everything visible. Game, UI and tools use only the public methods; how the picture is made is described in README.md. */
export class Engine {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 40);
  renderer!: THREE.WebGPURenderer;
  controls!: CameraRig;
  environment!: Environment;
  /** Exposure, focus, grading … every value may be animated. */
  readonly look = new Look();
  readonly lights = new LightPool(8);
  readonly cables = new Cables();
  /** On a tablet there is only one level; the dynamic resolution does the rest. */
  quality: Quality = geraet() === 'tablet' ? 'tablet' : 'hoch';
  /** Automatic resolution; switched off in ?dev so that screenshots are reproducible. */
  readonly dynamic = new DynamicResolution(0.62);
  /** Development: the shader with the most textures so far. */
  limits: () => Usage = () => ({ textures: 0, samplers: 0, name: '' });
  private settings: QualitySettings = QUALITY.hoch;
  post: Pipeline | null = null;
  private views = new Map<string, Shown>();
  private models = new Map<string, Promise<THREE.Group | null>>();
  private coarser = new Coarser();
  private session: Session | null = null;
  private unhook: (() => void)[] = [];
  private icons!: IconStudio;
  private iconCache = new Map<string, Promise<string>>();
  private warmed = new Set<string>();
  private warmLevel: unknown = null;
  private ghost: Ghost | null = null;
  private ghostWanted: { key: string; placement: Omit<Placement, 'id'>; valid: boolean } | null = null;
  private ghostBusy: string | null = null;
  private outlined: { id: string; style: Style } | null = null;
  private selected: string | null = null;
  private outlineLevel = 0;
  private mask = new THREE.RenderTarget(1, 1, { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: false, samples: 4 });
  private maskMaterial = new THREE.MeshBasicNodeMaterial();
  private dust: THREE.Sprite | null = null;
  private pixel = T.uniform(0.0005);
  private clock = T.uniform(0);
  private hologram = new Hologram(this.clock);
  /** Seconds since the simulation was left. */
  private idle = 0;
  private simClock: { world: SimWorld; at: number } | null = null;
  private state: unknown;
  private fade = { now: 1, goal: 1 };
  private canvas!: HTMLCanvasElement;
  private internal = 1;
  private busy = 0;
  private compiling: Promise<unknown> = Promise.resolve();
  private shaders!: Shaders;
  private arrived = 0;
  /** A new pipeline draws nothing before everything in the picture has its shader. */
  private closed = false;
  /** Compiled in the background, and the job that does it. */
  private queue: (() => Promise<void>)[] = [];
  /** More than zero while the player waits for something to be compiled; the queue rests as long. */
  private urgent = 0;
  /** The picture is black until it runs smoothly; see reveal(). */
  private veiled = false;
  /** Draws frames that nobody sees, so render() has to rest. */
  private settling = false;
  private building = 0;
  private warming: Promise<void> = Promise.resolve();
  private shownWorld: WorldId | null = null;
  private rest: Promise<void> | null = null;
  private compiled = new WeakSet<THREE.Material>();
  private rehearsal: Rehearsal | null = null;
  /** Only for the tablet, where the memory of the graphics process is short. */
  private guard!: Guard;
  private submitter: Submitter | null = null;
  private cardClock!: CardClock;
  /** Seconds that passed without a frame. */
  private owed = 0;
  private meter!: MemoryMeter;
  private world: WorldId | null = null;
  /** Resolves when the graphics device is gone: whoever waits for it would wait forever. */
  private lost!: Promise<null>;
  /** The same for steps that come again and again: what waits for a promise stays with it, even when it has long moved on. */
  private atLoss = new Set<() => void>();
  private recovery: Promise<void> | null = null;
  private ctx: ViewContext = {
    scene: this.scene, loadModel: (f) => this.loadModel(f), now: () => this.clock.value as number, time: this.clock, lights: this.lights,
    shake: (at, s) => this.controls.shake(at, s), preview: false, detail: () => DETAIL[this.quality] * (sparstufe() ? 0.6 : 1), openSky: () => openSky(this.world),
  };

  async init(canvas: HTMLCanvasElement): Promise<void> {
    const query = new URLSearchParams(location.search);
    this.canvas = canvas;
    this.scene.name = 'Szene';
    this.scene.matrixWorldAutoUpdate = false; // updated once per frame in render()
    this.camera.layers.enable(ROOM_LAYER);
    this.scene.add(this.camera, this.lights.group, this.cables.group);
    this.maskMaterial.name = 'Umriss';
    this.maskMaterial.color.set(0xffffff);
    this.maskMaterial.side = THREE.DoubleSide;
    this.maskMaterial.blending = THREE.NoBlending; // the mask has no alpha channel to blend with
    this.mask.texture.name = 'Umriss';
    await this.boot();
    this.controls = new CameraRig(this.camera, canvas);
    this.dynamic.enabled = !query.has('dev') && query.get('dynamik') !== '0';
    const wanted = query.get('qualitaet') as Quality | null;
    if (wanted && wanted in QUALITY) this.quality = wanted;
    this.settings = this.settingsFor(this.quality);
    glassMode.simple = this.settings.forward;
    this.resize();
    addEventListener('resize', () => this.resize());
    addEventListener('pagehide', () => this.leave());
    // Back with the browser's button: the page still stands there, but without its graphics.
    addEventListener('pageshow', (e) => e.persisted && location.reload());
  }

  /**
   * The page goes. WebKit keeps the graphics of a page until some garbage collection long after the next one has begun: 350 MB
   * more in the same process, and a graphics process that has to hold two games at once, beyond the 300 MB that iPadOS allows it.
   */
  private leave(): void {
    const { renderer } = this;
    const { device } = renderer.backend as N;
    if (!device) return;
    renderer.onDeviceLost = () => {}; // our own doing, nothing to rebuild and no loss to remember
    (renderer as N)._isDeviceLost = true;
    void renderer.setAnimationLoop(null);
    this.meter.destroyAll();
    device.destroy();
    try {
      renderer.dispose(); // WebKit frees a texture only when the bindings and views around it are gone as well
    } catch {
      // There is nothing left that could be freed.
    }
  }

  /** Everything that belongs to one graphics device. Throws if there is none at the moment. */
  private async boot(): Promise<void> {
    const renderer = new THREE.WebGPURenderer({
      canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).has('webgl'),
    } as never);
    trustCompare(renderer);
    renderer.lighting = new Lighting({ maxPointLights: 16, maxDirectionalLights: 2, maxSpotLights: 2, maxHemisphereLights: 1 }) as never;
    renderer.shadowMap.enabled = true; // our own shadow node still needs the switch
    renderer.toneMapping = THREE.NoToneMapping;
    await Promise.all([renderer.init(), loadToneCurve()]);
    commonMaps(renderer.hasFeature('texture-compression-etc2'));
    this.renderer = renderer;
    this.cardClock = new CardClock(renderer.backend);
    const { device } = renderer.backend as N;
    const tablet = geraet() === 'tablet';
    if (tablet && !renderer.hasFeature('texture-compression-astc')) ohneAstc();
    this.rehearsal = device ? new Rehearsal(device, tablet, compareByHand(device)) : null;
    this.submitter = device && tablet ? new Submitter(device, (renderer.backend as N).context, new URLSearchParams(location.search).get('abgabe') !== 'sofort') : null;
    this.dynamic.sparing = tablet;
    if (tablet) leanVaryings(renderer);
    else sameNames(renderer);
    lineUpCamera();
    this.shaders = new Shaders(renderer);
    this.guard = new Guard(renderer);
    lean(renderer);
    this.meter = new MemoryMeter(renderer);
    if (import.meta.env.DEV) this.limits = watchLimits(renderer);
    this.lost = new Promise((gone) => {
      renderer.onDeviceLost = (info: { message?: string }) => {
        (renderer as N)._isDeviceLost = true; // three then skips every call
        gone(null);
        for (const tell of this.atLoss) tell();
        if (this.recovery) return;
        verloren();
        void vorfall('Grafik verloren', { meldung: info.message ?? '', speicher: this.meter.read() });
        this.recovery = this.recover(info.message ?? '').finally(() => { this.recovery = null; });
        this.onLost?.(this.recovery);
      };
    });
    // three takes 'destroyed' for our own doing. WebKit also says so when it gives up on a page with too much open work.
    void ((renderer.backend as N).device as { lost: Promise<{ reason: string }> } | undefined)?.lost.then((info) => {
      if (info.reason === 'destroyed' && this.renderer === renderer) renderer.onDeviceLost({ api: 'WebGPU', message: 'destroyed', reason: info.reason, originalEvent: info } as never);
    });
    this.environment = new Environment(this.scene, renderer, this.lights);
    this.environment.prepare();
    this.icons = new IconStudio(renderer, (f) => this.loadModel(f), (f) => this.model(f));
  }

  /** Called when the graphics device is gone, with the promise of the new picture. */
  onLost: ((again: Promise<void>) => void) | null = null;

  /** True while the picture is being rebuilt after the system took the graphics device away. Hold the simulation. */
  get recovering(): boolean {
    return this.recovery !== null;
  }

  /**
   * The system may take the device at any time: a tablet does so with apps in the background, a computer after a driver
   * reset. Nothing on it survives, so everything is loaded anew; the level itself lives in the session and goes on.
   */
  private async recover(why: string): Promise<void> {
    console.warn(`[render] Grafikgerät verloren (${why}), baue das Bild neu auf`);
    for (let attempt = 1; attempt <= 3; attempt++) {
      this.dropPipeline();
      await visible();
      await new Promise((r) => setTimeout(r, attempt * 300));
      const { renderer: old, environment } = this;
      try {
        await this.boot();
      } catch {
        continue; // no device yet
      }
      // The frame loop belongs to whoever set it; it just moves to the new renderer.
      const loop = old.getAnimationLoop();
      if (loop) void this.renderer.setAnimationLoop(loop);
      void old.setAnimationLoop(null);
      this.settings = this.settingsFor(this.quality); // after the second loss a more modest picture
      this.clearViews();
      this.models.clear();
      this.coarser.dispose();
      environment.dispose();
      try {
        old.dispose();
      } catch {
        // There is nothing left that could be freed.
      }
      this.resize();
      const { world, session } = this;
      const refill = async (): Promise<boolean> => {
        if (world) await this.load(world);
        if (session?.level) await this.build(session);
        return !world || this.shows();
      };
      if (await Promise.race([refill().catch(() => null), this.lost])) return;
    }
    // Some versions of WebKit give a page no second device. The interface has saved everything, and a new page opens the
    // same level again.
    neuLaden();
    await new Promise(() => {});
  }

  /** Is there really a picture on the canvas? A canvas can stay with the device that is gone. */
  private shows(): boolean {
    this.unveil();
    this.fade.now = 1;
    this.frame(0);
    const small = new OffscreenCanvas(16, 12).getContext('2d', { willReadFrequently: true })!;
    small.drawImage(this.canvas, 0, 0, 16, 12);
    const { data } = small.getImageData(0, 0, 16, 12);
    return data.some((v, i) => i % 4 < 3 && v > 8);
  }

  private clearViews(): void {
    for (const { view } of this.views.values()) discard(view);
    this.views.clear();
    this.warmed.clear();
    if (!this.ghost) return;
    discard(this.ghost.view);
    this.ghost.root.removeFromParent();
    this.ghost = null;
  }

  /** Estimated memory of our textures and buffers in megabytes, for the test run on the tablet (src/app/messlauf.ts). */
  speicher(): Speicher {
    return this.meter.read();
  }

  /**
   * What the graphics process of the system had to hold at most: shader modules (0.65 MB each) and command buffers that the
   * card had not finished yet (one to two and a half MB each).
   * @param anew count from here on
   */
  spitzen(anew = false): { module: number; befehle: number } {
    const { rehearsal: r, submitter: b } = this;
    const out = { module: r?.most ?? 0, befehle: b?.most ?? 0 };
    if (anew && r) r.most = r.alive;
    if (anew && b) b.most = b.open;
    return out;
  }

  /** Milliseconds the graphics card works on a frame, smoothed. Stays 0 if it cannot tell; on a tablet from when it was last asked. */
  get gpuMs(): number {
    return this.cardClock.ms;
  }

  get isWebGL(): boolean {
    return (this.renderer.backend as N).isWebGLBackend === true;
  }

  /**
   * Compiles every shader that the levels of a room (or of a stage of the second notebook) ever need, without the room itself; the system keeps them, so later
   * the room is there at once. One room at a time.
   * @param melde 0…1
   * @param darf asked before each small piece: false = wait
   * @returns false if the graphics device was lost; then nothing is certain
   */
  async vorbereiten(raum: Stufe, melde: (anteil: number) => void, darf: () => boolean): Promise<boolean> {
    await this.recovery;
    const { renderer, lost } = this;
    const { device } = renderer.backend as N;
    if (!device) {
      melde(1);
      return true;
    }
    // The level that the player waits for comes first.
    const done = prepareRoom(device, raum, melde, () => this.urgent === 0 && darf(), lost);
    return (await Promise.race([done, lost])) === true;
  }

  // ---------------------------------------------------------------------------------------------------------- world

  /** Loads room, lightmaps, probes and mood of a world. */
  async setWorld(w: WorldId): Promise<void> {
    this.world = w;
    await this.surviving(() => this.load(w));
  }

  /** Runs a step that needs the device. If the device disappears meanwhile, the recovery does the step again. */
  private async surviving(step: () => Promise<void>): Promise<void> {
    await this.recovery;
    let gone = false, tell = (): void => {};
    const lost = new Promise<void>((resolve) => {
      tell = () => {
        gone = true;
        resolve();
      };
    });
    this.atLoss.add(tell);
    if ((this.renderer as N)._isDeviceLost) tell(); // and nobody could bring it back
    await Promise.race([step().catch((e) => { if (!gone) throw e; }), lost]).finally(() => this.atLoss.delete(tell));
    await this.recovery;
  }

  private async load(w: WorldId): Promise<void> {
    if (w !== this.shownWorld) this.forgetJobs();
    this.shownWorld = w;
    await this.compiling;
    const before = this.environment.config;
    const s = this.settings;
    const done = await this.environment.load(w, { parts: s.shadowMap, room: Math.min(4096, s.shadowMap) }, s.anisotropy, () => {
      // Parts are lit by their room. Whoever changes the room brings another level, and sync() builds that one.
      this.shaders.restart();
      this.clearViews();
      endVfx(this.scene, this.renderer);
      this.dropPipeline();
    });
    const cfg = this.environment.config;
    if (!done || !cfg || cfg === before) return;
    this.shaders.leaveRoom();
    const { look } = this;
    const g = cfg.grade ?? {};
    look.exposure.value = cfg.exposure;
    look.temperature.value = g.temperature ?? 0;
    look.tint.value = g.tint ?? 0;
    look.contrast.value = g.contrast ?? 1;
    look.saturation.value = g.saturation ?? 1;
    look.vignette.value = g.vignette ?? 0.25;
    (look.lift.value as THREE.Vector3).set(...(g.lift ?? [0, 0, 0]));
    look.rayDensity.value = cfg.godrays?.density ?? 0;
    (look.rayColor.value as THREE.Color).setRGB(...(cfg.godrays?.color ?? [1, 1, 1]));
    this.controls.setBounds(cfg.cameraBounds.min, cfg.cameraBounds.max);
    this.warmed.clear();
    this.dynamic.reset(this.settings.minDynamic, this.learned(w));
    this.buildPipeline();
    this.veiled = true;
    this.fade.now = this.fade.goal = 0;
    await this.shaders.idle();
    await this.open();
    // Nearly always a level follows, and its parts should appear together with the room.
    setTimeout(() => { if (!this.building) void this.reveal(); }, 300);
  }

  /** Creates/removes views so that they match session.world. Call after every 'level', 'change' and 'phase: build'. */
  async sync(session: Session): Promise<void> {
    if (this.session !== session) this.hook(session);
    await this.surviving(() => this.build(session));
  }

  private async build(session: Session): Promise<void> {
    this.building++;
    try {
      const keyOf = (id: string): string => {
        const p = session.world.part(id);
        return `${p.def.id}|${JSON.stringify(p.params)}`;
      };
      for (const [id, s] of this.views) {
        if (session.world.parts.has(id) && s.key === keyOf(id)) continue;
        discard(s.view);
        this.views.delete(id);
      }
      for (const [id, inst] of session.world.parts) {
        if (this.views.has(id)) continue;
        const shown: Shown = { view: createView(this.ctx, inst.def.id, inst.params), key: keyOf(id), filled: Promise.resolve() };
        this.views.set(id, shown);
        shown.filled = this.fill(id, shown, session);
      }
      // Also what an earlier call is still waiting for.
      await Promise.all([...this.views.values()].map((s) => s.filled));
      await (this.warming = this.warming.catch(() => {}).then(() => this.prewarm(session)));
    } finally {
      this.building--;
    }
    if (this.building) return;
    session.release(); // every view looks at the present world by now
    await this.reveal();
  }

  private async fill(id: string, shown: Shown, session: Session): Promise<void> {
    const { view } = shown;
    const mine = (): boolean => this.views.get(id) === shown;
    try {
      await this.model(view.modelFile());
      // The world may have been rebuilt while the file was loading.
      const now = session.world.parts.get(id);
      if (!mine() || !now) return;
      this.scene.add(view.group);
      await view.load(now);
      for (const o of view.objects()) settleGlass(o);
      if (mine()) this.applyOutline();
      else discard(view);
    } catch (e) {
      if (mine()) this.views.delete(id); // the next sync() tries again
      throw e;
    }
  }

  private hook(session: Session): void {
    for (const f of this.unhook) f();
    this.session = session;
    this.unhook = [
      session.on('sim', (e) => {
        const part = session.world.parts.get(e.part);
        if (part) this.views.get(e.part)?.view.onEvent(e, part);
        if (e.type === 'signal') this.cables.signal(e);
        const interest = e.type === 'impact' ? Math.min(0.5, e.strength * 0.12) : (INTEREST[e.type] ?? 0);
        if (interest) this.controls.notice(e.part, interest);
        if (e.type === 'ignite' && part?.def.id === 'rakete' && openSky(this.world)) this.controls.launch(session.world, part, e.tick * DT + COUNTDOWN);
        if (e.type === 'explode') this.controls.shake(e.pos, Math.max(0.6, e.strength));
      }),
    ];
  }

  /**
   * Everything that a level can ever show is compiled before it counts as ready, also what turns up later: flames,
   * sparks, hidden halves, the parts in the inventory. For a part that the player adds the hidden rest follows piece by
   * piece in the background; as a rule it is known from the inventory already.
   */
  private async prewarm(session: Session): Promise<void> {
    this.urgent++;
    try {
      await this.compileFresh(session);
    } finally {
      this.urgent--;
    }
  }

  private async compileFresh(session: Session): Promise<void> {
    const { post } = this;
    if (!post) return;
    const fresh = [...this.views.values()].filter((s) => s.ready !== post);
    for (const s of fresh) s.ready = post;
    const { level } = session;
    const entering = this.closed || level !== this.warmLevel;
    if (this.closed) await this.open();
    else if (entering) {
      if (!this.busy) this.shaders.restart();
      await this.compile(post.compile());
    } else if (fresh.length) {
      await this.compile(this.beside(() => post.compileObject(together(fresh.flatMap((s) => s.view.objects())), false)));
    }
    if (this.post !== post) return;
    if (entering) {
      const roots = fresh.flatMap((s) => s.view.objects());
      if (roots.length) await this.compile(post.compileObject(together(roots), true));
      await this.compileStock(level?.inventory ?? [], post);
      if (this.post === post) this.warmLevel = level;
      return;
    }
    for (const { view } of fresh) for (const root of view.objects()) this.enqueueHidden(root);
    this.rest ??= this.work().finally(() => { this.rest = null; });
  }

  /**
   * How far the shaders of the coming picture are, for the loading bar. The total grows while files arrive, so a bar has
   * to take care itself that it never goes back. What is compiled in the background does not count.
   */
  get shaderStand(): { fertig: number; gesamt: number } {
    return this.shaders?.progress ?? { fertig: 0, gesamt: 0 };
  }

  /** Resolves when nothing is left to compile, not even in the background. For tests and measurements. */
  async ready(): Promise<void> {
    while (this.closed || this.settling || this.building || this.rest || this.shaders.busy) {
      await this.rest;
      await this.shaders.idle();
      await pause();
    }
  }

  /** Does something between two frames that writes to the graphics card or draws, without disturbing it at work. */
  private beside<T>(act: () => T): T {
    return this.submitter ? this.submitter.beside(act) : act();
  }

  private async compile(job: Promise<void>): Promise<void> {
    this.busy++;
    this.compiling = Promise.all([this.compiling, job.catch(() => {})]).then(() => {}); // else the results nest ever deeper
    try {
      await job;
      await this.shaders.idle();
    } finally {
      this.busy--;
    }
  }

  /**
   * Lets the picture appear, but only when it runs smoothly: the first frames upload what is left, draw the shadows and
   * mirrors and find the right resolution, and nobody has to watch that.
   */
  private async reveal(): Promise<void> {
    if (!this.veiled || this.settling || this.closed) return;
    const { post, dynamic } = this;
    const mine = (): boolean => this.post === post && !this.building;
    this.settling = true;
    try {
      const { device } = this.renderer.backend as N;
      if (this.submitter && !document.hidden) await this.stepwise(mine);
      const most = document.hidden ? 0 : dynamic.enabled ? 2500 : 500;
      const start = performance.now();
      const clocked = this.cardClock.works;
      const timed = dynamic.enabled && device;
      // Unless this room has been seen before: some frames like those of a run, with new shadows, and some at rest.
      const guess = timed && !this.learned(this.world);
      const [run, rest]: [number[], number[]] = [[], []];
      let calm = 0, guessed = !guess;
      for (let last = start, i = 0; (calm < 6 || !guessed) && last - start < most && mine(); i++) {
        const list = i < 3 ? null : guess && run.length < 5 ? run : rest;
        if (guess && list === run) this.environment.key!.refresh(false);
        // One frame more than counts, see CardClock.start().
        this.frame(0, timed && i > 1 && rest.length < 5 ? (ms) => {
          if (!list) return;
          list.push(ms);
          if (!guess && mine()) dynamic.know(ms);
        } : undefined);
        const sent = performance.now();
        if (device) await device.queue.onSubmittedWorkDone();
        if (!clocked) list?.push(performance.now() - sent);
        if (!guessed && rest.length >= 5) {
          guessed = true;
          if (dynamic.settle(Math.min(...rest), Math.min(...run), clocked)) {
            post!.dynamic = dynamic.factor;
            calm = 0;
          }
        }
        await pause();
        const now = performance.now();
        calm = now - last < 40 && !this.shaders.busy ? calm + 1 : 0;
        last = now;
      }
    } finally {
      this.settling = false;
      if (mine()) this.unveil();
    }
  }

  /**
   * The driver of the card keeps a buffer for the triangles of a picture and never gives any of it back. It grows with them,
   * but if a room and a whole level appear at once, as after a loss of the graphics, it takes twice of what they need: 170 to
   * 190 MB instead of 80, and a tablet has 300 for everything. So the parts join the room bit by bit, still in the dark.
   */
  private async stepwise(mine: () => boolean): Promise<void> {
    const all = this.views, list = [...all], { queue } = (this.renderer.backend as N).device;
    for (let k = 0; k < STEPS && list.length && mine(); k++) {
      const there = Math.ceil((list.length * k) / STEPS);
      const held = list.slice(there).flatMap(([, s]) => s.view.objects()).filter((o) => !o.userData['effect']).map((o) => [o, o.visible] as const);
      // Only while this one picture is drawn: whoever compiles shaders meanwhile must find everything as it is.
      this.views = new Map(list.slice(0, there)); // draw() leaves the others alone
      for (const [o] of held) o.visible = false;
      try {
        this.frame(0);
      } finally {
        this.views = all;
        for (const [o, v] of held) o.visible = v;
      }
      await queue.onSubmittedWorkDone();
    }
  }

  private unveil(): void {
    this.veiled = false;
    this.fade.goal = 1;
    if (!this.dynamic.enabled) this.fade.now = 1; // screenshots
  }

  /** The resolutions that have proved right in a room; none in ?dev, so that screenshots are reproducible. */
  private learned(room: WorldId | null): Learned | undefined {
    return room && this.dynamic.enabled ? recall(room) : undefined;
  }

  /** Lets a new picture appear once nothing is missing in it. Until then the last one stays on the screen. */
  private async open(): Promise<void> {
    const { post } = this;
    if (!post) return;
    const last = this.shaders.job(8);
    await this.compile(post.compile());
    // The passes behind the scene are compiled by drawing them; what is drawn once per room is drawn again when complete.
    for (let i = 0, baked = false; i < 5 && this.closed && this.post === post; i++) {
      this.fade.now = 0; // then brighter with every frame, unless it stays veiled
      post.refresh();
      this.frame(0);
      const complete = !this.shaders.busy;
      await settled(this.renderer);
      if (!complete) await this.shaders.idle();
      else if (baked || !post.bake) break;
      else {
        await post.bake();
        baked = true; // and one more picture, because mirrors only look when something has moved
      }
    }
    last.done = last.all;
    if (this.post === post) this.closed = false;
  }

  /** Empties the queue. Whatever was in it is not compiled, so nothing may remember it as done. */
  private forgetJobs(): void {
    this.queue.length = 0;
    this.warmed.clear();
    this.compiled = new WeakSet();
    for (const s of this.views.values()) delete s.ready;
  }

  private enqueueHidden(root: THREE.Object3D): void {
    const visit = (o: THREE.Object3D, hidden: boolean): void => {
      hidden ||= !o.visible;
      const { material } = o as THREE.Mesh;
      if (hidden && material && !this.compiled.has(material as THREE.Material)) {
        this.compiled.add(material as THREE.Material);
        this.queue.push(async () => { if (root.parent) await this.beside(() => this.post?.compileObject(o, true)); });
      }
      for (const c of o.children) visit(c, hidden);
    };
    visit(root, root.userData['effect'] === true);
  }

  /** What the player can put on the table: exactly what a placed part looks like to the shaders, but never in a picture. */
  private async compileStock(items: readonly { part: string; params?: Params }[], post: Pipeline): Promise<void> {
    const wanted = new Map(items.map((i) => [`${i.part}|${JSON.stringify(i.params ?? {})}`, i]));
    for (const key of this.warmed) wanted.delete(key);
    const job = this.shaders.job(wanted.size);
    const stock: { view: PartView; world: SimWorld }[] = [];
    const cable = this.cables.sample();
    try {
      await Promise.all([...wanted.values()].map(async ({ part, params = {} }) => {
        const world = new SimWorld([{ id: 'vorrat', part, x: 0, y: 0, z: 0, yaw: 0, params }]);
        const inst = world.part('vorrat');
        const view = createView({ ...this.ctx, shake: () => {}, lights: new LightPool(0) }, part, inst.params);
        stock.push({ view, world });
        await this.model(view.modelFile());
        if (this.post !== post) return;
        this.scene.add(view.group);
        view.group.visible = false;
        await view.load(inst);
        view.update(inst, 1, 0, world);
        for (const o of view.objects()) {
          settleGlass(o);
          if (!o.userData['effect']) o.visible = false; // effects belong to all
        }
        job.done++;
      }));
      if (this.post !== post) return;
      this.scene.updateMatrixWorld(true);
      // The effects also when nothing on the table needs them yet, and again if a view has brought new ones.
      await this.compile(post.compileObject(together([...new Set(stock.flatMap((s) => s.view.objects())), vfx(this.ctx).root, cable]), true));
      for (const key of wanted.keys()) this.warmed.add(key);
    } catch (e) {
      console.warn('[render]', e); // then it is compiled when it is needed
    } finally {
      this.cables.drop(cable);
      for (const { view, world } of stock) {
        discard(view);
        world.free();
      }
    }
  }

  /** One job per frame, so that the picture keeps moving also where compiling is not free. */
  private async work(): Promise<void> {
    for (;;) {
      while (this.urgent > 0) await pause();
      const job = this.queue.shift();
      if (!job) return;
      await this.compile(job()).catch((e) => console.warn('[render]', e));
      await pause();
    }
  }

  // --------------------------------------------------------------------------------------------------------- camera

  setCamera(c: CameraPose): void {
    this.controls.set(c);
    this.focus = this.controls.focus;
  }

  /** Animated camera move; resolves when it has arrived or the user grabbed the camera. */
  flyTo(c: CameraPose, seconds: number): Promise<void> {
    return this.controls.flyTo(c, seconds);
  }

  /** Cinematic mode that keeps the current action in frame during a run. */
  setFollow(on: boolean): void {
    this.controls.setFollow(on);
  }

  // -------------------------------------------------------------------------------------------------------- quality

  setQuality(q: Quality): void {
    if (geraet() === 'tablet' && !import.meta.env.DEV) q = 'tablet';
    if (q === this.quality) return;
    this.quality = q;
    this.settings = this.settingsFor(q);
    if (glassMode.simple !== this.settings.forward) this.switchGlass();
    this.dynamic.reset(this.settings.minDynamic, this.learned(this.world));
    if (!this.environment.key) return;
    this.environment.key.setSize(this.settings.shadowMap, Math.min(4096, this.settings.shadowMap));
    this.buildPipeline();
    this.warmed.clear();
    void (this.session?.level ? this.prewarm(this.session) : this.open());
  }

  private switchGlass(): void {
    glassMode.simple = this.settings.forward;
    applyGlassModeTo(this.scene);
    for (const p of this.models.values()) void p.then((g) => g && applyGlassModeTo(g), () => {});
  }

  private settingsFor(q: Quality): QualitySettings {
    const s = modest(QUALITY[q], sparstufe());
    return this.isWebGL ? forWebGL(s) : s;
  }

  private dropPipeline(): void {
    if (!this.post) return;
    this.forgetJobs();
    this.post.dispose();
    this.post = null;
    forget(this.scene); // the shaders of all objects belong to the passes that are gone
    this.dust?.removeFromParent();
    this.dust?.material.dispose();
    this.dust = null;
  }

  private buildPipeline(): void {
    this.dropPipeline();
    this.lights.max = this.settings.effectLights;
    this.lights.setShadow(this.settings.lightShadow);
    this.resize();
    this.post = new (this.settings.forward ? ForwardPipeline : PostPipeline)(this.renderer, this.scene, this.camera, this.environment, this.settings, this.internal, this.look, this.mask.texture);
    const dust = this.environment.config?.dust;
    if (dust) this.dust = makeDust(this.environment, dust, this.settings.dust, this.clock, this.pixel);
    if (this.dust) this.scene.add(this.dust);
    this.post.dynamic = this.dynamic.factor;
    this.compiled = new WeakSet();
    this.closed = true;
  }

  private resize(): void {
    const { width, height, scale } = resolution(this.settings, innerWidth, innerHeight, devicePixelRatio);
    this.internal = scale;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.mask.setSize(width, height);
    this.post?.setBaseScale(scale);
  }

  // --------------------------------------------------------------------------------------------------- interaction

  /**
   * What is under the pointer (normalised device coordinates, y up): the topmost placed/fixed part, and the point on the
   * table or on a support where something could stand. Pass supportKind(part) of the part being placed to include
   * supports that are reserved for it (balls on rails).
   */
  pick(x: number, y: number, kind?: SupportKind): { part: string | null; point: { x: number; y: number; z: number } | null } {
    const ray = this.ray;
    ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    let part: string | null = null;
    let best = Infinity;
    const hits: THREE.Intersection[] = [];
    for (const [id, { view }] of this.views) {
      for (const root of view.objects()) root.traverseVisible((o) => {
        const m = o as THREE.InstancedMesh;
        if (!m.isMesh || m.userData['effect']) return;
        // Instances move without telling anybody; the cached sphere would cull them.
        if (m.isInstancedMesh) m.boundingSphere = null;
        hits.length = 0;
        m.raycast(ray, hits);
        for (const h of hits) if (h.distance < best) {
          best = h.distance;
          part = id;
        }
      });
    }
    const all = this.session?.level ? [...this.session.level.fixed, ...this.session.placements] : [];
    const heights = new Set([0]);
    for (const o of all) for (const r of getPart(o.part).supports?.(paramsOf(o)) ?? []) heights.add(snap(o.y + r.y));
    const p = new THREE.Vector3();
    for (const h of [...heights].sort((a, b) => b - a)) {
      if (!ray.ray.intersectPlane(this.plane.set(UP, -h), p)) continue;
      if (Math.abs(p.x) > TABLE.hx || Math.abs(p.z) > TABLE.hz) continue;
      if (supportHeights(p.x, p.z, all, kind).some((s) => Math.abs(s - h) < 1e-6)) return { part, point: { x: p.x, y: h, z: p.z } };
    }
    return { part, point: null };
  }
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane();

  /** Shows a translucent preview of a part that is not placed (yet); null hides it. */
  setGhost(p: Omit<Placement, 'id'> | null, valid = true): void {
    if (!p) {
      this.ghostWanted = null;
      if (this.ghost) this.ghost.root.visible = false;
      return;
    }
    const key = `${p.part}|${JSON.stringify(p.params ?? {})}`;
    this.ghostWanted = { key, placement: p, valid };
    if (this.ghost?.key === key) this.poseGhost();
    else if (this.ghostBusy !== key) void this.loadGhost(key, p);
  }

  private poseGhost(): void {
    const [g, w] = [this.ghost, this.ghostWanted];
    if (!g || !w || g.key !== w.key) return;
    const { x, y, z, yaw } = w.placement;
    g.root.visible = true;
    g.root.position.set(x, y, z);
    g.root.rotation.y = THREE.MathUtils.degToRad(yaw);
    this.hologram.set(w.valid);
  }

  private async loadGhost(key: string, p: Omit<Placement, 'id'>): Promise<void> {
    this.ghostBusy = key;
    const root = new THREE.Group();
    root.name = 'Vorschau';
    // The view is built once at the origin; moving the ghost only moves its root.
    const ctx: ViewContext = { ...this.ctx, scene: root as unknown as THREE.Scene, preview: true, shake: () => {}, lights: new LightPool(0) };
    const world = new SimWorld([{ id: 'ghost', part: p.part, params: p.params ?? {}, x: 0, y: 0, z: 0, yaw: 0 }]);
    const inst = world.part('ghost');
    const view = createView(ctx, p.part, inst.params);
    try {
      await this.model(view.modelFile());
      root.add(view.group);
      await view.load(inst);
      view.update(inst, 1, 0, world);
    } finally {
      world.free();
      if (this.ghostBusy === key) this.ghostBusy = null;
    }
    if (this.ghostWanted?.key !== key) {
      discard(view);
      return;
    }
    if (this.ghost) {
      discard(this.ghost.view);
      this.ghost.root.removeFromParent();
    }
    this.hologram.apply([root]);
    this.ghost = { key, root, view };
    this.scene.add(root);
    this.poseGhost();
  }

  /** Outlines a part (hover/selection); null clears. */
  highlight(id: string | null, style: Style = 'hover'): void {
    if (this.outlined?.id === id && this.outlined?.style === style) return;
    if (!id && !this.outlined) return;
    this.outlined = id ? { id, style } : null;
    this.applyOutline();
  }

  /** Tells the views which part is selected. The outline is a matter of its own: it may be around the part under the pointer. */
  select(id: string | null): void {
    this.selected = id;
  }

  private applyOutline(): void {
    const { outlined } = this;
    if (outlined) {
      // While fading out, the old part stays in the mask; only a new target replaces it.
      for (const [id, { view }] of this.views) {
        for (const root of view.objects()) root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh && !o.userData['effect'] && id === outlined.id) o.layers.enable(OUTLINE_LAYER);
          else o.layers.disable(OUTLINE_LAYER);
        });
      }
      (this.look.outlineColor.value as THREE.Color).set(OUTLINE[outlined.style].color).convertLinearToSRGB();
    }
  }

  private renderOutline(dt: number): void {
    const goal = this.outlined ? OUTLINE[this.outlined.style].strength : 0;
    this.outlineLevel += (goal - this.outlineLevel) * (1 - Math.exp(-dt * 22));
    if (this.outlineLevel < 0.01) this.outlineLevel = 0;
    this.look.outline.value = this.outlineLevel;
    if (!this.outlineLevel) return;
    const { renderer, scene, camera } = this;
    const layers = camera.layers.mask;
    const s = scene as unknown as { environmentNode: unknown };
    const { environmentNode } = s;
    this.state = (THREE.RendererUtils as N).resetRendererAndSceneState(renderer, scene, this.state);
    const name = scene.name;
    s.environmentNode = null;
    scene.overrideMaterial = this.maskMaterial;
    scene.name = 'Umriss';
    camera.layers.set(OUTLINE_LAYER);
    renderer.setRenderTarget(this.mask);
    renderer.render(scene, camera);
    camera.layers.mask = layers;
    scene.name = name;
    (THREE.RendererUtils as N).restoreRendererAndSceneState(renderer, scene, this.state);
    s.environmentNode = environmentNode;
  }

  /** Transparent PNG data URL of a part in studio lighting, for the inventory bar. */
  renderIcon(part: string, params: Record<string, string | number | boolean>, size: number): Promise<string> {
    const name = iconName(part, params as Params);
    const key = `${name}@${size}`;
    let p = this.iconCache.get(key);
    if (!p) {
      p = this.findIcon(name).then((url) => url ?? this.icons.render(part, params as Params, size));
      this.iconCache.set(key, p);
      p.catch(() => this.iconCache.delete(key));
    }
    return p;
  }

  /** Released builds ship the icons as files (tools/icons.ts); during development models change all the time. */
  private async findIcon(name: string): Promise<string | null> {
    const file = `icons/${name}.webp`;
    return import.meta.env.PROD && vorhanden(file) ? import.meta.env.BASE_URL + datei(file) : null;
  }

  // ---------------------------------------------------------------------------------------------------------- frame

  /** The picture changes as a whole: it fades, the camera flies, or something is still being prepared. */
  get stirring(): boolean {
    return this.fade.now !== this.fade.goal || this.busy > 0 || this.building > 0 || this.settling || this.veiled || this.controls.flying || this.controls.following;
  }

  /**
   * One frame. dt in wall-clock seconds.
   * @returns false if the graphics card has not kept up and this frame is left out
   */
  render(dt: number): boolean {
    if (this.closed || this.settling || (document.hidden && this.dynamic.enabled)) return true;
    this.owed = Math.min(0.1, this.owed + dt);
    if (this.submitter?.behind) {
      if (this.submitter.late()) this.dynamic.missed();
      return false;
    }
    this.frame(this.owed);
    this.owed = 0;
    return true;
  }

  /** @param tell hears later how many milliseconds the graphics card has worked on it. Without, only the resolution does, if it asks. */
  private frame(dt: number, tell?: (ms: number) => void): void {
    const { post, dynamic, submitter } = this;
    if (!post || !this.environment?.key) return;
    const stop = this.cardClock.start(!!tell || dynamic.asks);
    this.guard.try(this.scene, () => (submitter ? submitter.frame(() => this.draw(dt)) : this.draw(dt)));
    // While something is compiled or fades in, late frames say nothing about the resolution.
    const steady = !this.busy && !this.building && !this.settling && !this.shaders.busy && this.fade.now === 1;
    const { factor } = dynamic;
    stop((ms) => {
      tell?.(ms);
      if (steady && factor === dynamic.factor) dynamic.gpu(ms);
    });
    if (!steady || !dynamic.update(dt)) return;
    post.dynamic = dynamic.factor;
    if (this.world) remember(this.world, dynamic.learned);
  }

  private draw(dt: number): void {
    const { session, post, environment: env, look, controls, scene, dynamic } = this;
    const key = env?.key;
    if (!post || !key) return;
    const world = session?.world ?? null;
    const running = session !== null && session.phase !== 'build';
    if (dynamic.enter(running)) post.dynamic = dynamic.factor;
    const fx = this.effectTime(dt, running);
    this.clock.value = (this.clock.value as number) + fx;
    if (session && world) for (const [id, { view }] of this.views) {
      const p = world.parts.get(id);
      if (!p) continue;
      view.chosen = !running && id === this.selected;
      view.update(p, session.alpha, fx, world);
    }
    this.cables.update(world, fx);
    this.lights.update(fx || dt, this.clock.value as number);
    env.update(this.clock.value as number, dt);
    // Nothing burns or melts while building; a second later the last swinging has ended as well.
    this.idle = running ? 0 : this.idle + dt;
    if (this.idle < 1) key.time = this.clock.value as number;
    controls.update(dt, world, running, session?.alpha);

    this.aim(dt);
    look.frame.value = ((look.frame.value as number) + 1) % 1024;
    this.fade.now += Math.sign(this.fade.goal - this.fade.now) * Math.min(Math.abs(this.fade.goal - this.fade.now), dt * 2.5);
    look.fade.value = this.fade.now * this.fade.now;
    this.pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / (this.renderer.domElement.height * post.scale);

    scene.updateMatrixWorld();
    if (this.arrived !== this.shaders.arrived) {
      this.arrived = this.shaders.arrived;
      key.refresh(false); // something may have been missing in the shadow maps, which are only drawn after a movement
    }
    if (this.settings.forward) {
      this.coarser.choose(this.roots(), this.camera, this.renderer.domElement.height * post.scale);
      this.coarser.forShadows(() => post.prepare());
    } else post.prepare();
    this.renderOutline(dt);
    post.render();
  }

  private *roots(): Generator<THREE.Object3D> {
    for (const { view } of this.views.values()) yield* view.objects();
  }

  /** Lens: the whole table is sharp while building; it gets shallow only while the camera tells the story. */
  private aim(dt: number): void {
    const { controls, look, camera } = this;
    const { cinema } = controls;
    this.focus += (Math.max(0.2, controls.focus) - this.focus) * (1 - Math.exp(-dt * 5));
    look.aperture.value = 0.002 + 0.0045 * cinema;
    let [near, far] = [this.focus, this.focus];
    for (let i = 0; i < 8; i++) {
      const z = -this.corner.set(i & 1 ? TABLE.hx : -TABLE.hx, i & 2 ? 0.7 : 0, i & 4 ? TABLE.hz : -TABLE.hz).applyMatrix4(camera.matrixWorldInverse).z;
      near = Math.min(near, z);
      far = Math.max(far, z);
    }
    const story = cinema * cinema * (3 - 2 * cinema);
    (look.sharp.value as THREE.Vector2).set(THREE.MathUtils.lerp(Math.max(0.05, near), this.focus, story), THREE.MathUtils.lerp(far, this.focus, story));
  }
  private focus = 2.3;
  private corner = new THREE.Vector3();

  /** Seconds that have passed for effects: simulated time during a run, wall time while building. */
  private effectTime(dt: number, running: boolean): number {
    const { session } = this;
    if (!session?.world || !running) {
      this.simClock = null;
      return dt;
    }
    const { world } = session;
    const at = world.time + session.alpha * DT;
    const before = this.simClock?.world === world ? this.simClock.at : at;
    this.simClock = { world, at };
    return THREE.MathUtils.clamp(at - before, 0, 0.1);
  }

  // --------------------------------------------------------------------------------------------------------- models

  /** Fills the cache; the group itself is a template and must not be shown. */
  private model(file: string): Promise<THREE.Group | null> {
    let p = this.models.get(file);
    if (!p) {
      const path = `models/parts/${file}.glb`;
      p = !vorhanden(path) ? Promise.resolve(null) : fetch(import.meta.env.BASE_URL + datei(path)).then(async (r) => {
        if (!r.ok || (r.headers.get('content-type') ?? '').includes('html')) return null;
        const { scene } = await this.environment.loader.parseAsync(await r.arrayBuffer(), '');
        const tuned = new Map<THREE.Material, THREE.Material>();
        const tune = (m: THREE.Material): THREE.Material => {
          let t = tuned.get(m);
          if (!t) tuned.set(m, (t = tuneMaterial(m, this.settings.anisotropy)));
          return t;
        };
        scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.material = Array.isArray(m.material) ? m.material.map(tune) : tune(m.material);
          keepShapes(m.geometry);
        });
        for (const m of tuned.values()) freeAfterUpload(texturesOf(m));
        if (this.settings.forward) {
          scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) commonLayout((o as THREE.Mesh).geometry); });
          for (const m of tuned.values()) shareShader(m);
          this.coarser.add(scene);
        }
        return scene;
      });
      this.models.set(file, p);
      p.catch(() => this.models.delete(file));
    }
    return p;
  }

  private loadModel(file: string): Promise<THREE.Group | null> {
    return this.model(file).then((g) => (g ? g.clone(true) : null));
  }
}

/**
 * Resolutions that have proved right on this device, per room. Without storage every start begins with a guess. Those under
 * the name without a number are often too low, see CardClock.
 */
const MEMORY = 'wpd.aufloesung.2';

function recall(room: WorldId): Learned | undefined {
  try {
    return (JSON.parse(localStorage.getItem(MEMORY) ?? '{}') as Partial<Record<WorldId, Learned>>)[room];
  } catch {
    return undefined;
  }
}

function remember(room: WorldId, learned: Learned): void {
  try {
    localStorage.setItem(MEMORY, JSON.stringify({ ...JSON.parse(localStorage.getItem(MEMORY) ?? '{}') as object, [room]: learned }));
  } catch {
    // Private mode or no room left.
  }
}

/** The next frame, or a moment if there are none. */
const pause = (): Promise<void> => new Promise((r) => { document.hidden ? setTimeout(r, 20) : requestAnimationFrame(() => r()); });

/** Resolves as soon as the page can be seen. */
function visible(): Promise<void> {
  if (!document.hidden) return Promise.resolve();
  return new Promise((done) => {
    const look = (): void => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', look);
      done();
    };
    document.addEventListener('visibilitychange', look);
  });
}
