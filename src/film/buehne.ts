import * as THREE from 'three/webgpu';
import type { Placement, SimEvent, WorldId } from '../sim/index.ts';
import type { Engine } from '../render/engine.ts';
import { tuneMaterial } from '../render/engine-materials.ts';
import { T } from '../render/engine-tsl.ts';
import type { N } from '../render/engine-tsl.ts';
import type { Look, Pipeline } from '../render/post.ts';
import type { Session } from '../game/session.ts';
import { klemme, zittern } from './kurve.ts';

type V3 = [number, number, number];

/** Where the camera stands and how its lens is set. */
export interface Blick {
  pos: V3;
  ziel: V3;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Point that is sharp; default: `ziel`. */
  fokus?: V3;
  /** Radius of the blur of something infinitely far away, as a fraction of the picture height. 0 = everything sharp. */
  blende?: number;
  /** Degrees, positive = picture turns clockwise. */
  neigung?: number;
  /** Strength of a hand-held drift; 1 = clearly visible. */
  hand?: number;
}

/** One shot of the film. All times in seconds from its start. */
export interface Einstellung {
  name: string;
  dauer: number;
  welt: WorldId;
  teile: Omit<Placement, 'id'>[];
  /** Simulated seconds that have already passed when the shot begins. */
  vorlauf?: number;
  /** false: the machine stands still, only what `bild` moves is moving. */
  lauf?: boolean;
  /** Speed of the simulation; default 1. */
  tempo?(t: number): number;
  /** Called right after the simulation has started: a push that a shot off screen would have given. */
  start?(b: Buehne): void;
  /** Extra props, lights … Called once, after the room and all parts are there. */
  aufbau?(b: Buehne): Promise<void>;
  /** Called for every sub-frame before it is drawn. */
  bild?(t: number, dt: number, b: Buehne): void;
  kamera(t: number, b: Buehne): Blick;
  /** Exposure, bloom … on top of the mood of the room. */
  look?(t: number, look: Look): void;
}

export interface Guete {
  /** Sub-frames per picture. */
  proben: number;
  /** Share of the frame time during which the shutter is open. */
  verschluss: number;
}

export const FPS = 24;
/** Range compression for averaging: highlights keep more weight than their display value, so they draw bright streaks. */
const HELL = 1.045;

/**
 * Renders a shot picture by picture with the game's own engine. Every picture is the mean of many complete renderings
 * spread over the open shutter, the lens and the pixel. That gives true motion blur, depth of field and anti-aliasing, and
 * whatever noise the real-time effects have averages out; the temporal filter of the game is switched off (film.html).
 */
export class Buehne {
  readonly gruppe = new THREE.Group();
  /** Everything that has happened in the machine, with the time in the shot. For cutting the sound. */
  readonly protokoll: { t: number; typ: string; teil: string; staerke: number }[] = [];
  /** Freely animated by a shot. */
  readonly lichter: Record<string, ReturnType<Engine['lights']['acquire']>> = {};
  private einst!: Einstellung;
  private t = 0;
  private blick!: Blick;
  private linse: [number, number] = [0, 0];
  private versatz: [number, number] = [0, 0];
  private rest = 1;
  private ziel: THREE.RenderTarget;
  private summe: [THREE.RenderTarget, THREE.RenderTarget];
  private fertig: THREE.RenderTarget;
  private quads: { add: THREE.QuadMesh[]; out: THREE.QuadMesh; clear: THREE.QuadMesh };
  private anteil = T.uniform(0);
  private korn = T.uniform(0.02);
  private kornSaat = T.uniform(0);
  private blende = T.uniform(1);
  /** What a shot has changed about the room or its light, to be undone before the next one. */
  readonly zurueck: (() => void)[] = [];
  private seite = 0;
  private verpackt = new WeakSet<Pipeline>();
  private grund: Record<string, number> = {};
  private bildNr = 0;

  constructor(readonly engine: Engine, readonly session: Session, readonly breite: number, readonly hoehe: number) {
    const rt = (type: THREE.TextureDataType, name: string): THREE.RenderTarget => {
      const r = new THREE.RenderTarget(breite, hoehe, { type, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      r.texture.name = name;
      r.texture.colorSpace = THREE.NoColorSpace;
      return r;
    };
    this.ziel = rt(THREE.HalfFloatType, 'Film Teilbild');
    this.summe = [rt(THREE.FloatType, 'Film Summe A'), rt(THREE.FloatType, 'Film Summe B')];
    this.fertig = rt(THREE.HalfFloatType, 'Film fertig');
    this.gruppe.name = 'Requisiten';
    engine.scene.add(this.gruppe);
    session.on('sim', (e: SimEvent) => this.protokoll.push({ t: this.t, typ: e.type, teil: e.part, staerke: 'strength' in e ? Number(e.strength) : 0 }));

    const quad = (node: N, name: string): THREE.QuadMesh => {
      const m = new THREE.NodeMaterial();
      m.name = name;
      m.fragmentNode = node;
      m.depthTest = m.depthWrite = false;
      m.blending = THREE.NoBlending;
      return new THREE.QuadMesh(m);
    };
    const auf = (tex: THREE.Texture): N => T.textureLoad(tex, T.ivec2(T.screenCoordinate.xy));
    const linear = (c: N): N => c.clamp(0, 1).pow(2.2);
    const add = [0, 1].map((i) => quad(T.Fn(() => {
      const c = linear(auf(this.ziel.texture).rgb).toVar();
      return T.vec4(auf(this.summe[i]!.texture).rgb.add(c.div(T.float(HELL).sub(c)).mul(this.anteil)), 1);
    })(), `Film sammeln ${i}`));
    const out = quad(T.Fn(() => {
      const h = auf(this.summe[0].texture).rgb.toVar();
      const c = h.mul(HELL).div(h.add(1)).max(0).pow(1 / 2.2).mul(this.blende).toVar();
      // Grain of about 1.4 pixels: two octaves of white noise, strongest in the mid-tones.
      const p = T.screenCoordinate.xy.add(this.kornSaat.mul(T.vec2(37.7, 91.3))).toVar();
      const n = (o: N): N => T.hash(T.vec2(p.add(o)).floor().dot(T.vec2(1, 1973)).add(this.kornSaat.mul(7919)));
      const g = n(T.vec2(0, 0)).mul(2).add(n(T.vec2(1, 0))).add(n(T.vec2(0, 1))).add(n(T.vec2(-1, 0))).add(n(T.vec2(0, -1))).div(6).sub(0.5).mul(2);
      const l = c.dot(T.vec3(0.2126, 0.7152, 0.0722)).toVar();
      return T.vec4(c.add(g.mul(this.korn).mul(l.mul(l.oneMinus()).mul(2.6).add(0.22))), 1);
    })(), 'Film entwickeln');
    this.quads = { add, out, clear: quad(T.vec4(0, 0, 0, 1), 'Film leeren') };
  }

  // -------------------------------------------------------------------------------------------------------- set-up

  /** The pictures on the walls have to be those of the game, completely loaded, before anything is drawn. */
  private pruefeBilder(): void {
    let n = 0;
    this.engine.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as unknown as { name: string; plusMap?: THREE.Texture; _plusMix: number } | undefined;
      if (!m?.plusMap) return;
      if (m._plusMix !== 1) throw new Error(`Wandbild „${m.name}“ ist nicht geladen`);
      n++;
    });
    if (!n) throw new Error('Keine Wandbilder im Raum gefunden');
  }

  async lade(e: Einstellung): Promise<void> {
    const { engine, session } = this;
    this.einst = e;
    for (const l of Object.values(this.lichter)) l.release();
    for (const k of Object.keys(this.lichter)) delete this.lichter[k];
    this.gruppe.clear();
    for (const f of this.zurueck.splice(0)) f();
    this.protokoll.length = 0;
    await engine.setWorld(e.welt);
    this.pruefeBilder();
    session.load({
      n: 0, world: e.welt, title: '', goalText: '', story: '', goal: [], fixed: e.teile.map((p, i) => ({ id: `${p.part}${i}`, ...p })),
      inventory: [], solution: [], hints: ['', '', ''], parParts: 0, timeout: 1e9,
    });
    await engine.sync(session);
    if (e.aufbau) await e.aufbau(this);
    const l = engine.look as unknown as Record<string, { value: number }>;
    this.grund = Object.fromEntries(['exposure', 'bloom', 'vignette', 'contrast', 'saturation', 'temperature', 'tint', 'rayDensity'].map((k) => [k, l[k]!.value]));
    engine.look.grain.value = 0;
    engine.look.sharpen.value = 0;
    this.wickle(engine.post!);
    this.setze(0);
    engine.controls.update = () => this.stelleKamera(); // not before: the engine draws with its own camera while it loads
    e.bild?.(0, 0, this);
    // Compiles what the props need, and gives the reflections something to look back at.
    await engine.post!.compile();
    engine.post!.refresh();
    for (let i = 0; i < 4; i++) {
      this.rendere(1e-4);
      await naechstes();
    }
    await engine.ready();
    if (e.lauf !== false) {
      if (!session.start()) throw new Error(`${e.name}: Aufbau ungültig: ${JSON.stringify(session.invalid())}`);
      e.start?.(this);
    }
    // Run up in steps small enough for flames and cords, drawing only now and then.
    const vor = e.vorlauf ?? 0;
    this.t = -vor;
    for (let i = Math.round(vor * 120); i > 0; i--) {
      session.update(1 / 120);
      this.t += 1 / 120;
      if (i % 5 === 0 || i < 12) this.rendere(1 / 120);
    }
    this.t = 0;
    this.bildNr = 0;
    for (let i = 0; i < 10; i++) {
      this.setze(0);
      this.rendere(1e-5);
      await naechstes();
    }
    // Compiles the averaging on the targets it will be used with; the picture itself is thrown away.
    for (let i = 0; i < 2; i++) {
      this.rendere(1e-6);
      this.zeichne(this.quads.clear, this.summe[0]);
      this.zeichne(this.quads.add[0]!, this.summe[1]);
      this.zeichne(this.quads.add[1]!, this.summe[0]);
      this.zeichne(this.quads.out, this.fertig);
      await naechstes();
      await fertigAuf(engine.renderer);
      await new Promise((r) => { setTimeout(r, 150); });
    }
  }

  /** Loads a GLB (path from the project root) as a prop that casts shadows and is lit like a part. */
  async requisit(pfad: string): Promise<THREE.Group> {
    const r = await fetch(`/${pfad}`);
    if (!r.ok || (r.headers.get('content-type') ?? '').includes('html')) throw new Error(`${pfad} fehlt`);
    const { scene } = await this.engine.environment.loader.parseAsync(await r.arrayBuffer(), '');
    const fertig = new Map<THREE.Material, THREE.Material>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      const src = m.material as THREE.Material;
      let t = fertig.get(src);
      if (!t) fertig.set(src, (t = tuneMaterial(src, 16)));
      m.material = t;
    });
    this.gruppe.add(scene);
    return scene;
  }

  /** The engine calls prepare() after it has set its own lens and before anything is drawn: the place for ours. */
  private wickle(post: Pipeline): void {
    if (this.verpackt.has(post)) return;
    this.verpackt.add(post);
    const { engine } = this;
    const [prepare, render] = [post.prepare.bind(post), post.render.bind(post)];
    post.prepare = () => {
      const { blick } = this;
      const l = engine.look;
      const f = this.fokusAbstand;
      l.sharp.value.set(f, f);
      l.aperture.value = (blick.blende ?? 0) * this.rest;
      l.fade.value = 1;
      const roh = l as unknown as Record<string, { value: number }>;
      for (const [k, v] of Object.entries(this.grund)) roh[k]!.value = v;
      this.einst.look?.(this.t, l);
      prepare();
    };
    post.render = () => {
      const r = engine.renderer;
      const alt = r.getRenderTarget();
      r.setRenderTarget(this.ziel);
      render();
      r.setRenderTarget(alt);
    };
  }

  /** Sets a body of a part moving. */
  stoss(teil: string, koerper: string, v: V3): void {
    this.session.world!.part(teil).bodies.get(koerper)!.rb.setLinvel({ x: v[0], y: v[1], z: v[2] }, true);
  }

  /** Lets a body fly in from outside the picture. */
  wirf(teil: string, koerper: string, ort: V3, v: V3): void {
    this.session.world!.part(teil).bodies.get(koerper)!.rb.setTranslation({ x: ort[0], y: ort[1], z: ort[2] }, true);
    this.stoss(teil, koerper, v);
  }

  /** A flame outside the picture that burns there during the first tenths of a second: what the shot before hands over. */
  zuende(ort: V3): void {
    const w = this.session.world!;
    const pos = { x: ort[0], y: ort[1], z: ort[2] };
    w.heatSources.push({ part: { id: 'vorher', def: { id: 'vorher' } } as never, pos: () => pos, radius: 0.05, active: () => w.time < 0.3 });
  }

  /**
   * A cord takes over the flame at the moment the one before it has burnt down, not 3 cm earlier: one spark, not two. With
   * the shorter reach the drawn flame has no reason to hurry ahead either (`ties` in render/views/_anschluss.ts).
   */
  nacheinander(erst: string, dann: string): void {
    const w = this.session.world!;
    const st = w.part(erst).state;
    for (const g of w.ignitables) {
      if (g.part.id !== dann) continue;
      const { active } = g;
      g.active = () => (st['burn'] as number) > 0.955 && active();
      (g as { radius: number }).radius = 0.0095;
    }
  }

  /** Takes pieces of a model out of the picture that have nothing to do in this shot. */
  verstecke(teil: string, namen: string[]): void {
    const { view } = (this.engine as N).views.get(teil);
    for (const name of namen) {
      let da = false;
      for (const g of view.objects() as THREE.Object3D[]) {
        const o = g.getObjectByName(name);
        if (o) da = true;
        o?.removeFromParent();
      }
      if (!da) throw new Error(`${teil}: ${name} fehlt`);
    }
  }

  /** Removes everything of the room that lies completely inside a box, e.g. a door knob that is baked into the wall. */
  entferne(von: V3, bis: V3): number {
    const kiste = new THREE.Box3(new THREE.Vector3(...von), new THREE.Vector3(...bis));
    let weg = 0;
    this.engine.scene.updateMatrixWorld(true);
    this.engine.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry?.index || !m.geometry.attributes['position']) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (!_box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld).intersectsBox(kiste)) return;
      const pos = m.geometry.attributes['position'];
      const alt = m.geometry.index;
      const neu: number[] = [];
      for (let i = 0; i < alt.count; i += 3) {
        const drin = [0, 1, 2].every((k) => kiste.containsPoint(_a.fromBufferAttribute(pos, alt.getX(i + k)).applyMatrix4(m.matrixWorld)));
        if (drin) weg++;
        else neu.push(alt.getX(i), alt.getX(i + 1), alt.getX(i + 2));
      }
      if (neu.length < alt.count) m.geometry.setIndex(neu);
    });
    return weg;
  }

  /** Runs after the view of a part has taken over the pose from the simulation, e.g. to make it tremble. */
  nachAnsicht(teil: string, f: (knoten: Map<string, THREE.Object3D>, ansicht: N) => void): void {
    const { view } = (this.engine as N).views.get(teil);
    const { update } = view;
    view.update = (...a: unknown[]) => {
      update.apply(view, a);
      f(view.nodes, view);
    };
  }

  /** Lets what a view derives from the clock of the simulation glide between two steps instead of jumping 240 times a second. */
  glatt(teil: string): void {
    const { view } = (this.engine as N).views.get(teil);
    const { update } = view;
    view.update = (part: unknown, alpha: number, dt: number, world: object & { time: number }) => {
      Object.defineProperty(world, 'time', { value: Math.max(0, world.time - (1 - alpha) / 240), configurable: true });
      update.call(view, part, alpha, dt, world);
      delete (world as { time?: number }).time;
    };
  }

  /** Seconds since the shot began. */
  get zeit(): number {
    return this.t;
  }

  /** Where a body of a part is right now. */
  ort(teil: string, koerper: string): V3 {
    const t = this.session.world!.part(teil).bodies.get(koerper)!.rb.translation();
    return [t.x, t.y, t.z];
  }

  private fokusAbstand = 1;

  private stelleKamera(): void {
    const { camera } = this.engine;
    const b = this.blick;
    const hand = (b.hand ?? 0) * 0.004;
    const t = this.t;
    const pos = _a.set(...b.pos);
    const ziel = _b.set(...b.ziel);
    const weite = pos.distanceTo(ziel);
    if (hand) {
      ziel.x += hand * weite * zittern(t, 1);
      ziel.y += hand * weite * zittern(t, 2);
      pos.x += hand * weite * 0.6 * zittern(t, 3);
      pos.y += hand * weite * 0.6 * zittern(t, 4);
    }
    camera.position.copy(pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(ziel);
    if (b.neigung) camera.rotateZ(THREE.MathUtils.degToRad(-b.neigung));
    camera.fov = b.fov;
    camera.aspect = this.breite / this.hoehe;
    camera.updateMatrixWorld(true);
    const vorn = camera.getWorldDirection(_c);
    this.fokusAbstand = Math.max(0.05, vorn.dot(_d.set(...(b.fokus ?? b.ziel)).sub(pos)));
    // The lens: the camera moves across the aperture while the plane in focus stays where it is in the picture.
    const halb = 2 * Math.tan(THREE.MathUtils.degToRad(b.fov / 2));
    const radius = (b.blende ?? 0) * halb * this.fokusAbstand;
    const px = this.hoehe / (halb * this.fokusAbstand);
    const [lx, ly] = [this.linse[0] * radius, this.linse[1] * radius];
    camera.translateX(lx);
    camera.translateY(ly);
    camera.setViewOffset(this.breite, this.hoehe, this.versatz[0] - lx * px, this.versatz[1] + ly * px, this.breite, this.hoehe);
    camera.updateMatrixWorld(true);
  }

  /** One complete rendering. Passes run once per frame of the browser unless they are told that a new one has begun. */
  private rendere(dt: number): void {
    (this.engine.renderer as N)._animation.updateFrame(Math.max(dt, 1e-6));
    this.engine.render(dt);
  }

  private setze(t: number): void {
    this.t = t;
    this.blick = this.einst.kamera(t, this);
  }

  // -------------------------------------------------------------------------------------------------------- pictures

  /** The next picture as RGBA half floats, display values 0…1. Pictures have to be asked for in order. */
  async bild(g: Guete): Promise<Uint16Array> {
    const { session, einst } = this;
    const r = this.engine.renderer;
    const start = this.bildNr / FPS;
    const n = g.proben;
    const offen = g.verschluss / FPS;
    this.rest = n > 1 ? Math.min(1, 1.25 / Math.sqrt(n)) : 1;
    this.anteil.value = 1 / n;
    this.zeichne(this.quads.clear, this.summe[0]);
    this.seite = 0;
    const schritt = sprung(n);
    let t = start;
    const weiter = (nach: number): void => {
      const dt = Math.max(0, nach - t);
      t = nach;
      this.setze(t);
      if (session.phase !== 'build') session.update(dt * (einst.tempo?.(t) ?? 1) + (dt ? 1e-9 : 0));
      einst.bild?.(t, dt, this);
      this.rendere(Math.max(dt, 1e-6));
    };
    for (let i = 0; i < n; i++) {
      // Lens: sunflower pattern, visited in jumps so that neighbours in time are not neighbours on the lens.
      const k = (i * schritt) % n;
      const rad = n > 1 ? Math.sqrt((k + 0.5) / n) : 0;
      this.linse = [rad * Math.cos(k * 2.399963), rad * Math.sin(k * 2.399963)];
      // Pixel: R2 sequence through a tent filter of 1.5 pixels.
      this.versatz = [zelt((0.5 + i * 0.7548776662) % 1), zelt((0.5 + i * 0.5698402910) % 1)];
      weiter(start + ((i + 0.5) / n) * offen);
      this.zeichne(this.quads.add[this.seite]!, this.summe[1 - this.seite]!);
      this.seite = 1 - this.seite;
      if (i % 4 === 3) await fertigAuf(r);
    }
    // While the shutter is closed the world goes on.
    this.linse = [0, 0];
    this.versatz = [0, 0];
    if (g.verschluss < 1) weiter(start + 1 / FPS);
    this.bildNr++;
    if (this.seite === 1) {
      this.anteil.value = 0; // copies the sum over to the side that is read
      this.zeichne(this.quads.add[1]!, this.summe[0]);
    }
    this.kornSaat.value = this.bildNr % 512;
    this.zeichne(this.quads.out, this.fertig);
    return (await r.readRenderTargetPixelsAsync(this.fertig, 0, 0, this.breite, this.hoehe)) as Uint16Array;
  }

  /** Skips pictures without drawing them (much). */
  async vor(bilder: number): Promise<void> {
    for (let i = 0; i < bilder; i++) {
      for (let k = 1; k <= 4; k++) {
        const t = (this.bildNr + k / 4) / FPS;
        this.setze(t);
        if (this.session.phase !== 'build') this.session.update((1 / FPS / 4) * (this.einst.tempo?.(t) ?? 1) + 1e-9);
        this.einst.bild?.(t, 1 / FPS / 4, this);
        if (k === 4 || i > bilder - 6) this.rendere(1 / FPS / 4);
      }
      this.bildNr++;
      if (i % 8 === 0) await fertigAuf(this.engine.renderer);
    }
  }

  set filmkorn(v: number) {
    this.korn.value = v;
  }

  /** Darkens the whole picture, 1 = normal. */
  set helligkeit(v: number) {
    this.blende.value = klemme(v);
  }

  private zeichne(quad: THREE.QuadMesh, auf: THREE.RenderTarget): void {
    const r = this.engine.renderer;
    const alt = r.getRenderTarget();
    const [tm, cs] = [r.toneMapping, r.outputColorSpace];
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.setRenderTarget(auf);
    quad.render(r as never);
    r.setRenderTarget(alt);
    r.toneMapping = tm;
    r.outputColorSpace = cs;
  }
}

const _box = new THREE.Box3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const naechstes = (): Promise<void> => new Promise((r) => { requestAnimationFrame(() => r()); });
const fertigAuf = (r: THREE.WebGPURenderer): Promise<void> => (r.backend as N).device.queue.onSubmittedWorkDone();
const zelt = (u: number): number => 0.75 * (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u));

/** A stride near the golden section that visits all n places. */
function sprung(n: number): number {
  const ggt = (a: number, b: number): number => (b ? ggt(b, a % b) : a);
  let s = Math.max(1, Math.round(n * 0.618));
  while (ggt(s, n) !== 1) s++;
  return s;
}
