import * as THREE from 'three/webgpu';
import { forget, freeBuffers } from '../engine-device.ts';
import type { EffectLight } from '../engine-lights.ts';
import type { ViewContext } from '../view.ts';
import { Air } from './air.ts';
import { Flame, Flames } from './flame.ts';
import type { FlameOptions } from './flame.ts';
import { Jet, Scorch, Shocks } from './jet.ts';
import { Dice } from './pool.ts';
import type { Vec } from './pool.ts';
import { Scraps } from './scraps.ts';
import { Smoke } from './smoke.ts';
import { Sparks } from './sparks.ts';

export type { Flame } from './flame.ts';
export type { Vec } from './pool.ts';
export { Dice } from './pool.ts';

/** The burning head of a fuse: flame, sparks, a thread of smoke and light. */
export interface FuseFire {
  readonly position: THREE.Vector3;
  on: boolean;
  /** 1 = fuse cord; bigger for a rocket's igniter. */
  size: number;
  release(): void;
}

const UP: Vec = { x: 0, y: 1, z: 0 };
const STEAM: [number, number, number] = [0.9, 0.91, 0.93];
const PARTY = ['#C8372D', '#2C6FB0', '#3C8C4A', '#E0A526', '#E9DDC4', '#D9577A', '#1F8A8E'];
const scenes = new WeakMap<object, Vfx>();

/**
 * The effects of a scene. Call it in `load()`: the first call builds everything, later ones return the same instance.
 * In previews it returns an instance whose methods do nothing.
 */
export function vfx(ctx: ViewContext): Vfx {
  if (ctx.preview) return new Vfx(ctx, true);
  const old = scenes.get(ctx.scene);
  if (old && old.room === Air.roomOf(ctx.scene)) return old;
  old?.dispose();
  const made = new Vfx(ctx, false);
  scenes.set(ctx.scene, made);
  return made;
}

/** For the engine: the room is about to go, and with it all effects. The next view that asks for some gets new ones. */
export function endVfx(scene: THREE.Scene, renderer: THREE.WebGPURenderer): void {
  const old = scenes.get(scene);
  if (!old) return;
  old.dispose();
  freeBuffers(renderer, old.buffers());
  scenes.delete(scene);
}

/**
 * Reusable effects, shared by all views of a scene: every kind is one draw call, however many parts burn. Everything is
 * created up front and compiled with the level; triggering an effect only writes a few numbers.
 */
export class Vfx {
  readonly room: unknown;
  /** Add this to the result of `objects()` of a view, so that the engine compiles the shaders before they are needed. */
  readonly root = new THREE.Group();
  private air!: Air;
  private smoke!: Smoke;
  private sparksPool!: Sparks;
  private flames!: Flames;
  private bits!: Scraps;
  private shocks!: Shocks;
  private scorch!: Scorch;
  private jet!: Jet;
  private fuses = new Set<Fuse>();
  private exhausts = new Set<Exhaust>();
  private last = -1;
  /** A view has called tick() since the last frame. */
  private driven = false;
  private world: object | null = null;
  private smokeUntil = 0;
  private sparksUntil = 0;

  constructor(private ctx: ViewContext, private off: boolean) {
    this.room = off ? null : Air.roomOf(ctx.scene);
    if (off) return;
    this.air = new Air(ctx.scene, ctx.now);
    // The shaders are built once per scene; a later change of the quality level only changes the number of particles.
    const light = ctx.detail() < 0.6;
    this.smoke = new Smoke(this.air, ctx.time, light ? 480 : 900, light);
    this.sparksPool = new Sparks(this.air, ctx.time, 1100);
    this.flames = new Flames(ctx.time, light ? 9 : 14);
    this.bits = new Scraps(this.air);
    this.shocks = new Shocks(this.air);
    this.scorch = new Scorch();
    this.jet = new Jet(ctx.time, light ? 13 : 22);
    this.root.name = 'Effekte';
    this.root.userData['effect'] = true;
    this.last = ctx.now();
    const update = this.root.updateMatrixWorld.bind(this.root);
    this.root.updateMatrixWorld = (force?: boolean): void => {
      this.idle();
      update(force);
    };
    this.root.add(this.scorch.object, this.smoke.object, this.flames.object, this.jet.object, this.sparksPool.object, ...this.bits.objects, ...this.shocks.objects);
    this.smoke.object.visible = this.sparksPool.object.visible = false;
    ctx.scene.add(this.root);
  }

  /**
   * Call it in `update()` before anything else: when the machine has been reset or another level has begun, everything
   * that the old one has left behind is cleared away.
   */
  enter(world: object): void {
    if (this.off || world === this.world) return;
    if (this.world) this.clear();
    this.world = world;
  }

  /** Call in every `update()`; only the first call of a frame does anything. */
  tick(dt: number): void {
    if (this.off) return;
    this.driven = true;
    const now = this.ctx.now();
    if (now !== this.last) this.step(now, dt);
  }

  /**
   * Runs once per frame, right before the scene is drawn. If no view has called tick(), the last one with effects is gone
   * (another level): nothing of it may stay. From then on the effects run by themselves, e.g. confetti for a victory.
   */
  private idle(): void {
    const now = this.ctx.now();
    if (now === this.last) return;
    if (this.driven) {
      this.driven = false;
      this.world = null;
      this.clear();
    }
    this.step(now, Math.min(0.1, Math.max(0, now - this.last)));
  }

  private step(now: number, dt: number): void {
    this.last = now;
    this.air.update();
    for (const f of this.fuses) f.update(dt);
    for (const e of this.exhausts) e.update(dt);
    this.jet.object.visible = this.roaring();
    this.bits.update(dt);
    this.shocks.update();
    this.flames.update();
    this.smoke.flush();
    this.sparksPool.flush();
    this.smoke.object.visible = now < this.smokeUntil;
    this.sparksPool.object.visible = now < this.sparksUntil;
  }

  private roaring(): boolean {
    return [...this.exhausts].some((e) => e.power > 0.01);
  }

  /** Removes everything that is still lying or flying around. Things that burn go out; they are gone when their owner calls release(). */
  clear(): void {
    if (this.off) return;
    this.bits.clear();
    this.shocks.clear();
    this.scorch.clear();
    this.smoke.clear();
    this.sparksPool.clear();
    this.smokeUntil = this.sparksUntil = 0;
    // Views say after this what is burning now. Until then nothing may throw out one more cloud.
    for (const f of this.fuses) f.on = false;
    for (const e of this.exhausts) e.stop();
  }

  // --- things that burn for a while ----------------------------------------------------------------------------------

  flame(o: FlameOptions): Flame {
    // In a preview the flame exists but is never drawn.
    return this.off ? new Flame({ drop: () => {} }, o, 0) : this.flames.add(o);
  }

  fuse(): FuseFire {
    const f = new Fuse(this, this.ctx, this.off);
    if (!this.off) this.fuses.add(f);
    return f;
  }

  /** Rocket engine: flame, light and rolling smoke. Set position, power and ground every frame. */
  exhaust(): Exhaust {
    const e = new Exhaust(this, this.ctx, this.off ? null : this.jet);
    if (!this.off) this.exhausts.add(e);
    return e;
  }

  drop(x: Fuse | Exhaust): void {
    this.fuses.delete(x as Fuse);
    this.exhausts.delete(x as Exhaust);
    if (!this.off && !this.roaring()) this.jet.object.visible = false;
  }

  // --- building blocks ---------------------------------------------------------------------------------------------

  /** One cloud. Sizes are diameters in metres. */
  puff(at: Vec, o: Parameters<Smoke['puff']>[1]): void {
    if (this.off) return;
    // fewer clouds have to be bigger to fill the same space
    const k = Math.min(1.25, Math.max(1, this.ctx.detail() ** -0.25));
    this.smoke.puff(at, k > 1 ? { ...o, size: [o.size[0] * k, o.size[1] * k] } : o);
    this.smokeUntil = Math.max(this.smokeUntil, this.air.now + (o.delay ?? 0) + o.life);
  }

  spark(at: Vec, o: Parameters<Sparks['spark']>[1]): void {
    if (this.off) return;
    this.sparksPool.spark(at, o);
    this.sparksUntil = Math.max(this.sparksUntil, this.air.now + (o.delay ?? 0) + o.life);
  }

  scrap(kind: Parameters<Scraps['add']>[0], at: Vec, o: Parameters<Scraps['add']>[2]): void {
    if (!this.off) this.bits.add(kind, at, o);
  }

  /** How many particles this quality level gets out of `n`. */
  many(n: number): number {
    return Math.max(1, Math.round(n * this.ctx.detail()));
  }

  // --- ready-made events ---------------------------------------------------------------------------------------------

  /** Shower of sparks: metal on metal, a short circuit, a match being struck. */
  sparks(at: Vec, o: { count?: number; speed?: number; axis?: Vec; spread?: number; life?: number; size?: number; color?: [number, number, number]; glitter?: number } = {}): void {
    if (this.off) return;
    const d = Dice.at(at, 1);
    const v = new THREE.Vector3();
    for (let i = this.many(o.count ?? 30); i > 0; i--) {
      d.cone(o.axis ?? UP, o.spread ?? 1, v).multiplyScalar((o.speed ?? 1.5) * (0.25 + 0.95 * d.next()));
      this.spark(at, { velocity: v, life: (o.life ?? 0.6) * d.range(0.4, 1.1), size: (o.size ?? 0.0011) * d.range(0.6, 1.3), color: o.color, glitter: o.glitter });
    }
  }

  /** Dust that something heavy knocks out of the table. strength 1 = bowling ball from half a metre. */
  dust(at: Vec, strength = 0.5, radius = 0.03): void {
    if (this.off || strength < 0.04) return;
    const s = Math.min(1.6, strength);
    const d = Dice.at(at, 2);
    const n = this.many(8 + 14 * s);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + d.soft() * 0.4;
      const v = (0.25 + 0.75 * s) * d.range(0.5, 1.2);
      this.puff({ x: at.x + Math.cos(a) * radius, y: at.y + 0.004, z: at.z + Math.sin(a) * radius }, {
        velocity: { x: Math.cos(a) * v, y: 0.10 * v, z: Math.sin(a) * v }, drag: 6, life: d.range(0.5, 1.3), size: [0.012, 0.05 + 0.07 * s], opacity: 0.13 + 0.12 * s,
        color: [0.58, 0.5, 0.41], rise: 0.015, turbulence: 0.008,
      });
    }
  }

  /** Puff of steam or smoke that rises gently, e.g. when a flame goes out. */
  wisp(at: Vec, o: { count?: number; color?: [number, number, number]; opacity?: number; size?: number; seconds?: number } = {}): void {
    if (this.off) return;
    const n = this.many(o.count ?? 10);
    const s = o.size ?? 0.05;
    for (let i = 0; i < n; i++) this.puff(at, {
      delay: (i / n) * (o.seconds ?? 0.8), life: 1.5, size: [s * 0.16, s], opacity: (o.opacity ?? 0.35) * (1 - (0.7 * i) / n), color: o.color ?? [0.7, 0.7, 0.72], rise: 0.17, drag: 3, turbulence: s * 0.18,
    });
  }

  /** Water on something hot: a white cloud shoots up with a hiss, a thinner one follows, drops jump. size 1 = candle flame. */
  hiss(at: Vec, size = 1): void {
    if (this.off) return;
    const d = Dice.at(at, 8);
    for (let i = this.many(16); i > 0; i--) {
      const a = d.next() * Math.PI * 2;
      const v = d.range(0.04, 0.20) * size;
      this.puff(at, {
        velocity: { x: Math.cos(a) * v, y: d.range(0.10, 0.42) * size, z: Math.sin(a) * v }, drag: 4.5, life: d.range(0.7, 1.5), size: [0.010 * size, d.range(0.045, 0.085) * size],
        opacity: 0.5, color: STEAM, rise: 0.16, turbulence: 0.012,
      });
    }
    this.wisp(at, { count: 14, seconds: 1.1, size: 0.07 * size, opacity: 0.34, color: STEAM });
    this.splash(at, { count: 7, speed: 0.55 * size, spread: 0.7 });
  }

  /** Firecracker. size 1 = the game's firecracker, with a pressure wave of 0.42 m. */
  explosion(at: Vec, o: { size?: number; scraps?: string[] } = {}): void {
    if (this.off) return;
    const s = o.size ?? 1;
    const d = Dice.at(at, 3);
    const { lights } = this.ctx;
    const over = { x: at.x, y: Math.max(at.y, 0.05) + 0.02, z: at.z };
    lights.flash(over, 0xffd9a8, 26 * s, 0.13, 3.2);
    lights.flash(over, 0xffa458, 4 * s, 0.55, 1.6);
    this.shocks.add(at, 0.46 * s, 0.17);
    this.scorch.add({ x: at.x, y: 0, z: at.z }, 0.12 * s, at.y < 0.12 ? 0.8 : 0, d.next());
    const v = new THREE.Vector3();
    for (let i = 0; i < 3; i++) this.spark(at, { velocity: { x: 0, y: 0, z: 0 }, life: 0.07, size: (0.09 + 0.07 * i) * s, color: [60, 38, 16], weight: 0, glitter: 0 });
    // fireball, cooling down to smoke
    for (let i = this.many(13); i > 0; i--) {
      d.cone(UP, 1.3, v).multiplyScalar(d.range(0.5, 2.3) * s);
      this.puff(at, { velocity: v, drag: 11, life: d.range(0.5, 1.1), size: [0.035 * s, d.range(0.11, 0.20) * s], opacity: 0.85, color: [0.30, 0.28, 0.26], heat: d.range(0.75, 1.15), rise: 0.2, turbulence: 0.015 });
    }
    for (let i = this.many(34); i > 0; i--) {
      d.cone(UP, 1.1, v).multiplyScalar(d.range(0.3, 1.9) * s);
      this.puff(at, { delay: 0.03, velocity: v, drag: 5, life: d.range(1.3, 3.2), size: [0.04 * s, d.range(0.12, 0.27) * s], opacity: 0.36, color: [0.5, 0.49, 0.48], rise: 0.10, turbulence: 0.035 });
    }
    // the pressure wave sweeps the table
    const ring = this.many(30);
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2 + d.soft() * 0.15;
      const w = d.range(2.4, 3.1) * s;
      this.puff({ x: at.x + Math.cos(a) * 0.04, y: at.y - 0.02, z: at.z + Math.sin(a) * 0.04 }, {
        velocity: { x: Math.cos(a) * w, y: 0.03, z: Math.sin(a) * w }, drag: 6.8, life: d.range(0.5, 0.95), size: [0.02, d.range(0.08, 0.13) * s], opacity: 0.3, color: [0.6, 0.54, 0.47], rise: 0.01, turbulence: 0.01,
      });
    }
    for (let i = this.many(110); i > 0; i--) {
      d.cone(UP, 1.15, v).multiplyScalar(d.range(0.8, 5.2) * s);
      this.spark(at, { velocity: v, life: d.range(0.25, 1.1), size: d.range(0.0009, 0.0022), color: d.next() < 0.3 ? [44, 30, 16] : [38, 16, 4], drag: 2.4, glitter: 0.6 });
    }
    const colors = o.scraps ?? ['#8E1F18', '#A32A1F', '#6E1812', '#C9A04A', '#E9DDC4', '#2A1712'];
    for (let i = this.many(56); i > 0; i--) {
      d.cone(UP, 1.05, v).multiplyScalar(d.range(1.2, 6.5) * s);
      this.scrap('papier', { x: at.x + d.soft() * 0.03, y: at.y + d.soft() * 0.02, z: at.z + d.soft() * 0.03 }, { velocity: v, size: d.range(0.006, 0.021), color: colors[Math.floor(d.next() * colors.length)]!, life: 40 });
    }
  }

  /** Muzzle flash. `axis` = unit vector out of the barrel. */
  muzzle(at: Vec, axis: Vec, size = 1): void {
    if (this.off) return;
    const d = Dice.at(at, 4);
    const front = new THREE.Vector3(at.x, at.y, at.z).addScaledVector(_v.set(axis.x, axis.y, axis.z), 0.04 * size);
    this.ctx.lights.flash(front, 0xffc27a, 32 * size, 0.12, 2.6);
    const v = new THREE.Vector3();
    for (let i = 0; i < 2; i++) this.spark(front, { velocity: ZERO, life: 0.05, size: (0.07 + 0.05 * i) * size, color: [50, 27, 10], weight: 0, glitter: 0 });
    for (let i = this.many(12); i > 0; i--) {
      d.cone(axis, 0.10, v).multiplyScalar(d.range(0.15, 4.4));
      this.puff(at, { velocity: v, drag: 17, life: d.range(0.3, 0.7), size: [0.03 * size, d.range(0.06, 0.13) * size], opacity: 0.85, color: [0.4, 0.38, 0.36], heat: d.range(0.8, 1.2), rise: 0.1, turbulence: 0.01 });
    }
    // white powder smoke: a thrust forward that rolls up into a cloud
    for (let i = this.many(38); i > 0; i--) {
      d.cone(axis, 0.13, v).multiplyScalar(0.2 + 3.1 * d.next() ** 1.4);
      this.puff(at, { velocity: v, drag: 5.5, life: d.range(1.6, 3.8), size: [0.045 * size, d.range(0.17, 0.36) * size], opacity: 0.44, color: [0.74, 0.73, 0.71], heat: d.next() < 0.3 ? 0.35 : 0, rise: 0.055, turbulence: 0.035 });
    }
    for (let i = this.many(55); i > 0; i--) {
      d.cone(axis, 0.16, v).multiplyScalar(d.range(1, 6));
      this.spark(at, { velocity: v, life: d.range(0.15, 0.7), size: d.range(0.0008, 0.0018), drag: 3, glitter: 0.5 });
    }
  }

  /** A balloon bursts. `r` = radius of the balloon. */
  pop(at: Vec, r: number, color: THREE.ColorRepresentation): void {
    if (this.off) return;
    const d = Dice.at(at, 5);
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    this.shocks.add(at, r * 3, 0.12);
    const count = 20;
    for (let i = 0; i < count; i++) {
      // evenly over the sphere
      const y = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.39996 + 0.4;
      n.set(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
      v.copy(n).multiplyScalar(d.range(1.2, 3.8)).add(_v.set(d.soft(), d.soft() + 0.6, d.soft()));
      this.scrap('latex', { x: at.x + n.x * r, y: at.y + n.y * r, z: at.z + n.z * r }, { velocity: v, size: r * d.range(0.45, 1.5), color, normal: n, life: 40 });
    }
    for (let i = this.many(9); i > 0; i--) {
      d.cone(UP, 2, v).multiplyScalar(d.range(0.4, 1.4));
      this.puff(at, { velocity: v, drag: 8, life: d.range(0.3, 0.6), size: [r * 0.7, r * 1.5], opacity: 0.10, color: [0.85, 0.83, 0.8], rise: 0.0, turbulence: 0.02 });
    }
  }

  /** Drops of water. */
  splash(at: Vec, o: { count?: number; speed?: number; spread?: number } = {}): void {
    if (this.off) return;
    const d = Dice.at(at, 6);
    const v = new THREE.Vector3();
    for (let i = this.many(o.count ?? 16); i > 0; i--) {
      d.cone(UP, o.spread ?? 0.8, v).multiplyScalar((o.speed ?? 0.9) * d.range(0.3, 1.1));
      this.scrap('wasser', at, { velocity: v, size: d.range(0.0032, 0.0085), color: 0xffffff, life: 2 });
    }
  }

  /** A charge of confetti, fired along `axis`. */
  confetti(at: Vec, o: { count?: number; axis?: Vec; speed?: number; spread?: number; colors?: THREE.ColorRepresentation[] } = {}): void {
    if (this.off) return;
    const d = Dice.at(at, 7);
    const v = new THREE.Vector3();
    const colors = o.colors ?? PARTY;
    for (let i = this.many(o.count ?? 320); i > 0; i--) {
      d.cone(o.axis ?? UP, o.spread ?? 0.22, v).multiplyScalar((o.speed ?? 9) * d.range(0.35, 1.1));
      this.scrap('konfetti', at, { velocity: v, size: d.range(0.010, 0.021), color: colors[Math.floor(d.next() * colors.length)]!, life: 40, delay: d.next() * 0.05 });
    }
  }

  /** Gold leaf and glowing specks trickle down over the whole table. */
  goldRain(o: { seconds?: number; count?: number; height?: number; center?: Vec; radius?: number } = {}): void {
    if (this.off) return;
    const d = new Dice(77);
    const c = o.center ?? ZERO;
    const h = o.height ?? 1.5;
    for (let i = this.many(o.count ?? 640); i > 0; i--) {
      const at = { x: c.x + d.soft() * (o.radius ?? 1.1), y: h + d.next() * 0.3, z: c.z + d.soft() * (o.radius ?? 1.1) * 0.6 };
      const delay = d.next() * (o.seconds ?? 4);
      if (i % 2) this.scrap('gold', at, { velocity: { x: d.soft() * 0.4, y: -0.3, z: d.soft() * 0.4 }, size: d.range(0.008, 0.017), color: d.next() < 0.7 ? 0xf0b440 : 0xffe2a0, life: 40, delay });
      else this.spark(at, { velocity: { x: d.soft() * 0.2, y: 0, z: d.soft() * 0.2 }, life: d.range(1.8, 3.4), size: d.range(0.0022, 0.0052), color: [44, 25, 7], weight: 0.05, drag: 0.6, glitter: 0.95, delay });
    }
  }

  /** The numbers of all particles, on the graphics card. */
  buffers(): THREE.InterleavedBuffer[] {
    return this.off ? [] : [this.smoke.pool.buffer, this.sparksPool.pool.buffer, this.flames.buffer, this.scorch.buffer];
  }

  dispose(): void {
    if (this.off) return;
    this.root.removeFromParent();
    forget(this.root);
    for (const f of [...this.fuses]) f.release();
    for (const e of [...this.exhausts]) e.release();
    for (const x of [this.smoke, this.sparksPool, this.flames, this.bits, this.shocks, this.scorch, this.jet, this.air]) x.dispose();
  }
}

class Fuse implements FuseFire {
  readonly position = new THREE.Vector3();
  on = false;
  size = 1;
  private flame: Flame | null;
  private light: EffectLight | null;
  private owed = { sparks: 0, smoke: 0 };
  private heat = 0;
  private shine = 0;
  private before = new THREE.Vector3(NaN);
  private dice = new Dice(99);

  constructor(private fx: Vfx, ctx: ViewContext, off: boolean) {
    this.flame = off ? null : fx.flame({ height: 0.017, width: 0.52, rough: 1 });
    this.light = off ? null : ctx.lights.acquire({ color: 0xffb676, intensity: 0, range: 0.7, flicker: 1.6 });
  }

  update(dt: number): void {
    const { flame, light, fx, dice, size } = this;
    if (!flame || !light) return;
    this.heat += ((this.on ? 1 : 0) - this.heat) * Math.min(1, dt * 14);
    flame.position.copy(this.position);
    flame.height = 0.017 * size;
    flame.strength = this.heat;
    light.position.set(this.position.x, this.position.y + 0.014, this.position.z);
    // The table mirrors the light. Once the fire has gone on to the next cord, no spot may stay behind where it was.
    this.shine = this.on ? this.shine + (1 - this.shine) * Math.min(1, dt * 30) : Math.max(0, this.shine - dt * 20);
    light.intensity = this.shine * 0.034 * size * size;
    if (dt > 0 && Number.isFinite(this.before.x)) {
      // the flame trails behind its own movement
      _v.copy(this.position).sub(this.before).divideScalar(dt);
      const k = Math.min(1, dt * 12);
      flame.lean.x += (THREE.MathUtils.clamp(-_v.x * 1.6, -0.6, 0.6) - flame.lean.x) * k;
      flame.lean.z += (THREE.MathUtils.clamp(-_v.z * 1.6, -0.6, 0.6) - flame.lean.z) * k;
    }
    this.before.copy(this.position);
    if (!this.on || dt <= 0) return;
    this.owed.sparks += dt * 95 * size;
    this.owed.smoke += dt * 13;
    const v = new THREE.Vector3();
    while (this.owed.sparks >= 1) {
      this.owed.sparks -= 1 / Math.min(1, fx.many(100) / 100);
      dice.cone(UP, 1.1, v).multiplyScalar(dice.range(0.15, 1.15) * (dice.next() < 0.12 ? 1.6 : 1));
      fx.spark(this.position, { velocity: v, life: dice.range(0.08, 0.42), size: dice.range(0.0005, 0.0012), color: dice.next() < 0.35 ? [46, 30, 15] : [36, 15, 3.6], drag: 3.5, glitter: 0.6, weight: 0.8 });
    }
    while (this.owed.smoke >= 1) {
      this.owed.smoke -= 1;
      fx.puff({ x: this.position.x, y: this.position.y + 0.012 * size, z: this.position.z }, {
        velocity: { x: dice.soft() * 0.03, y: 0.12, z: dice.soft() * 0.03 }, drag: 2, life: dice.range(1.1, 2.2), size: [0.010 * size, dice.range(0.05, 0.085) * size], opacity: 0.26, color: [0.66, 0.65, 0.64], rise: 0.11, turbulence: 0.012,
      });
    }
  }

  release(): void {
    this.flame?.release();
    this.light?.release();
    this.fx.drop(this);
  }
}

/** Rocket engine. See Vfx.exhaust(). */
export class Exhaust {
  /** World position of the nozzle's mouth. */
  readonly position = new THREE.Vector3();
  /** 0…1 */
  power = 0;
  /** Height of the pad that the flame hits, in metres. */
  ground = 0;
  /** Direction in which the smoke leaves the nozzle (unit vector). */
  readonly axis = new THREE.Vector3(0, -1, 0);
  /** The trail ends this many metres above the pad. */
  reach = 3.2;
  private lights: EffectLight[] = [];
  private owed = { roll: 0, trail: 0, sparks: 0 };
  private dice = new Dice(1234);
  private t = 0;
  private before = new THREE.Vector3(NaN);

  constructor(private fx: Vfx, ctx: ViewContext, private jet: Jet | null) {
    if (!jet) return;
    this.lights.push(ctx.lights.acquire({ color: 0xffb26c, intensity: 0, range: 3.4, flicker: 0.9 }), ctx.lights.acquire({ color: 0xffa055, intensity: 0, range: 1.6, flicker: 1.8 }));
  }

  update(dt: number): void {
    const { jet, dice, fx, position: p, power } = this;
    if (!jet) return;
    this.t += dt;
    const height = p.y - this.ground;
    const beat = 1 + 0.06 * Math.sin(this.t * 61) + 0.05 * Math.sin(this.t * 97);
    (jet.position.value as THREE.Vector3).copy(p);
    jet.length.value = 0.34 * Math.max(0.12, power) * beat;
    jet.power.value = power;
    jet.ground.value = this.ground;
    const [far, near] = this.lights as [EffectLight, EffectLight];
    far.position.set(p.x, Math.max(this.ground + 0.05, p.y - 0.08), p.z);
    // close to the ground the light has no room to spread: it would burn out everything next to the nozzle
    far.intensity = power * (0.35 + 2.05 * Math.min(1, Math.max(0, height - 0.03) / 0.3));
    near.position.set(p.x, this.ground + 0.06, p.z);
    near.intensity = power * 0.4 * Math.exp(-height * 5);
    if (power < 0.02) this.before.x = NaN;
    if (power < 0.02 || dt <= 0) return;
    const v = new THREE.Vector3();
    // where the flame hits the ground: smoke shoots out sideways and rolls over the table
    const hits = Math.exp(-Math.max(0, height - 0.05) * 1.5) * power;
    this.owed.roll += dt * fx.many(230) * hits;
    while (this.owed.roll >= 1) {
      this.owed.roll -= 1;
      const a = dice.next() * Math.PI * 2;
      // before lift-off everything is blown clear of the pad, or the rocket would vanish in its own smoke
      const low = Math.max(0, 1 - height / 0.12);
      const w = (0.25 + 0.75 * low + 2.5 * dice.next() ** 1.4) * (0.5 + 0.5 * power);
      const r = 0.03 + 0.045 * low;
      const hot = dice.next() < 0.22 ? dice.range(0.5, 0.9) : 0;
      fx.puff({ x: p.x + Math.cos(a) * r, y: this.ground + 0.012, z: p.z + Math.sin(a) * r }, {
        velocity: { x: Math.cos(a) * w, y: dice.range(0.02, 0.35 - 0.2 * low), z: Math.sin(a) * w }, drag: 2.6, life: hot ? dice.range(0.5, 1.1) : dice.range(2.2, 4.8), size: [0.045, dice.range(0.26, 0.58)], opacity: hot ? 0.5 : 0.33,
        color: [0.7, 0.685, 0.665], heat: hot, rise: 0.03, turbulence: 0.06,
      });
    }
    // the trail that it leaves in the air: by distance, so that it does not break up into beads as the rocket gets faster
    const { axis } = this;
    const from = Number.isFinite(this.before.x) ? this.before : p;
    const flown = from.distanceTo(p);
    // High up the clouds are bigger and stand further apart: a lens on the ground sees the same dense column.
    const wide = 1 + 0.2 * Math.max(0, height - 2.2);
    if (height < this.reach) this.owed.trail += ((fx.many(100) / 100) * power * (dt * 26 + flown * 62) * Math.min(1, height * 6)) / wide ** 1.7;
    while (this.owed.trail >= 1) {
      this.owed.trail -= 1;
      _v.lerpVectors(from, p, dice.next()).addScaledVector(axis, jet.length.value * 0.75);
      const w = 0.014 * wide;
      fx.puff({ x: _v.x + dice.soft() * w, y: Math.max(this.ground + 0.05, _v.y), z: _v.z + dice.soft() * w }, {
        velocity: { x: axis.x * 0.9 + dice.soft() * 0.10 * wide, y: axis.y * 0.9, z: axis.z * 0.9 + dice.soft() * 0.10 * wide }, drag: 3, life: dice.range(2, 4.4) * Math.min(1.5, wide), size: [0.05 * wide, dice.range(0.18, 0.36) * wide], opacity: 0.38, color: [0.74, 0.725, 0.705], heat: dice.next() < 0.25 ? 0.5 : 0, rise: 0.03, turbulence: 0.04 * wide,
      });
    }
    this.before.copy(p);
    this.owed.sparks += dt * fx.many(260) * power;
    while (this.owed.sparks >= 1) {
      this.owed.sparks -= 1;
      dice.cone({ x: 0, y: -1, z: 0 }, 0.12, v).multiplyScalar(dice.range(1.5, 4));
      if (height < 0.12) v.set((v.x + dice.soft() * 0.6) * 4, Math.abs(v.y) * 0.25 * dice.next(), (v.z + dice.soft() * 0.6) * 4);
      fx.spark({ x: p.x, y: Math.max(this.ground + 0.015, p.y - 0.05), z: p.z }, { velocity: v, life: dice.range(0.25, 0.9), size: dice.range(0.0008, 0.002), drag: 1.6, glitter: 0.5 });
    }
  }

  /** At once, without a last puff. */
  stop(): void {
    this.power = 0;
    this.owed = { roll: 0, trail: 0, sparks: 0 };
    this.before.x = NaN;
  }

  release(): void {
    for (const l of this.lights) l.release();
    this.fx.drop(this);
  }
}

const ZERO: Vec = { x: 0, y: 0, z: 0 };
const _v = new THREE.Vector3();
