import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import { DT } from '../../sim/index.ts';
import { climb, COUNTDOWN } from '../../sim/parts/rakete.ts';
import { Course, FAR, POINT, RIDE } from '../camera-ride.ts';
import type { EffectLight } from '../engine-lights.ts';
import { effectSprite, makeGlow, markEffect, ORDER } from '../engine-materials.ts';
import type { Glow } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { Exhaust, FuseFire } from '../vfx/index.ts';
import { Cord, FireView } from './_feuer.ts';

/** Mouth of the nozzle above the rocket's foot. */
const NOZZLE = 0.0162;
const PAD = 0.0092;
/** The engine starts this many seconds before lift-off. */
const IGNITION = 0.38;
/** Hinges of the hold-down arms on the mast, in the part's space (the mast stands at the back right). */
const HINGE = 0.0585 * Math.SQRT1_2 - 0.0072 * Math.SQRT1_2;

/** The finale: fuse, countdown lamp, engine start, the arms swing away, lift-off, a new star, gold rain. */
export class RaketeView extends FireView {
  private cord?: Cord;
  private fire!: FuseFire;
  private engine!: Exhaust;
  private lampGlow?: Glow;
  private lampLight!: EffectLight;
  private lampAt = new THREE.Vector3();
  private arms: THREE.Group[] = [];
  private rained = false;
  /** Only under the open dome: the way out into the night. */
  private course: Course | null = null;
  private star: Star | null = null;
  private liftOff = Infinity;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.fire = this.fx.fuse();
    this.fire.size = 1.15;
    this.engine = this.fx.exhaust();
    this.lampLight = this.ctx.lights.acquire({ color: 0xff2a1a, intensity: 0, range: 0.9 });
    const c = this.node('lunte') as THREE.Mesh | undefined;
    if (c?.isMesh) this.cord = new Cord(c, this.ctx);
    this.connect(this.cord?.mesh);
    const lamp = this.node('lampe') as THREE.Mesh | undefined;
    if (lamp?.isMesh) {
      this.lampGlow = makeGlow(lamp, 0xff2a16);
      lamp.updateMatrix();
      this.lampAt.copy(lamp.position);
    }
    for (const n of ['arm_oben', 'arm_unten']) {
      const arm = this.node(n);
      if (arm) this.arms.push(this.pivot(HINGE, 0, -HINGE, arm));
    }
    if (this.ctx.openSky?.() && !this.ctx.preview) {
      this.star = new Star(this.ctx.time);
      this.ctx.scene.add(this.star.object);
    }
  }

  override objects(): THREE.Object3D[] {
    return this.star ? [...super.objects(), this.star.object] : super.objects();
  }

  protected override reset(part: PartInstance): void {
    this.rained = false;
    this.liftOff = Infinity;
    this.course = this.star && new Course(part.pos);
  }

  protected show(part: PartInstance, _alpha: number, dt: number, world: SimWorld): void {
    const st = part.state;
    const lit = st['lit'] === true;
    const done = st['done'] === true;
    const flight = st['flight'] as number;
    const left = st['countdown'] as number;
    const body = part.bodies.get('rakete');
    const { cord, fire, engine, lampLight } = this;

    // the fuse reaches the nozzle when the engine starts
    const p = done ? 1 : Math.min(1, (COUNTDOWN - left) / (COUNTDOWN - IGNITION));
    if (cord) {
      cord.soak(world);
      cord.set(p >= 1 ? [] : [p, 1]);
      cord.glow.value = lit ? 1 : (cord.glow.value as number) * Math.exp(-dt * 3);
      fire.on = lit && p < 1;
      if (fire.on) cord.at(p, fire.position);
      if (done) for (const m of cord.meshes) m.visible = false; // blown away
    }

    // lamp on the mast: blinks faster and faster
    const beat = lit ? Math.floor((COUNTDOWN - left) ** 1.6 * 3.2) % 2 === 0 : false;
    const on = beat || (done && flight < 25);
    if (this.lampGlow) this.lampGlow.strength += ((on ? 14 : 0) - this.lampGlow.strength) * Math.min(1, dt * 22);
    this.toWorld(this.lampAt.x, this.lampAt.y + 0.012, this.lampAt.z, lampLight.position);
    lampLight.intensity = on ? 0.05 : 0;

    const { course, star } = this;
    // metres since lift-off; outside the dome the show goes on where the simulation has ended
    const way = done ? climb(Math.max(0, world.time - (1 - _alpha) * DT - this.liftOff)) : 0;
    const start = lit && left < IGNITION ? 0.55 * (1 - left / IGNITION) ** 1.5 : 0;
    const [out, fade] = course ? [POINT.to + 4, 12] : [9, 3];
    engine.power = done && body?.alive ? Math.min(1, 0.6 + flight * 4) * Math.min(1, Math.max(0, (out - flight) / fade)) : start;
    engine.reach = course ? 15 : 3.2;
    engine.ground = part.pos.y + PAD;
    const node = this.nodes.get('rakete');
    if (node && body?.alive) {
      // strains against its clamps before it is let go
      const shiver = engine.power > 0 ? Math.exp(-flight * 3) * 0.0006 : 0;
      const t = world.time;
      const m = node.matrix.elements;
      m[12]! += Math.sin(t * 211) * shiver;
      m[14]! += Math.cos(t * 187) * shiver;
      _p.set(part.pos.x + Math.sin(t * 211) * shiver, 0, part.pos.z);
      const y = body.prevPos.y + (body.rb.translation().y - body.prevPos.y) * _alpha;
      engine.position.set(_p.x, y + NOZZLE, _p.z);
      if (course && done) {
        course.at(way, _p);
        course.heading(way, engine.axis);
        node.matrix.premultiply(_m.makeTranslation(-part.pos.x, -y, -part.pos.z));
        node.matrix.premultiply(_m.makeRotationFromQuaternion(_q.setFromUnitVectors(_up, engine.axis)));
        node.matrix.premultiply(_m.makeTranslation(_p));
        node.visible = way < POINT.to;
        engine.position.copy(_p).addScaledVector(engine.axis, NOZZLE);
        engine.axis.negate();
      } else engine.axis.set(0, -1, 0);
    }
    if (star && course) {
      star.object.visible = done && way > POINT.from;
      if (star.object.visible) {
        course.at(way, star.position.value as THREE.Vector3);
        star.show(way);
      }
    }

    // the arms let go with the engine at full thrust
    const open = done ? 1 - Math.exp(-Math.max(flight / 0.02, 0) * 0.35) : 0;
    this.arms.forEach((a, i) => (a.rotation.y = (i ? -1 : 1) * 1.75 * open));

    // Gold leaf for the table: under the dome not before the camera is on its way back from the sky.
    if (done && !this.rained && (course ? way > climb(RIDE.ends - 0.2) : flight > 9)) {
      this.rained = true;
      this.fx.goldRain({ seconds: 5 });
    }
  }

  override onEvent(e: SimEvent): void {
    if (e.type === 'extinguish' && this.fx) this.fx.hiss(this.fire.position, 0.8); // only water puts it out
    if (e.type !== 'launch' || !this.fx) return;
    this.liftOff = e.tick * DT;
    this.ctx.lights.flash({ x: e.pos.x, y: e.pos.y + 0.05, z: e.pos.z }, 0xffc890, 1.6, 0.35, 3);
  }

  override dispose(): void {
    this.fire?.release();
    this.engine?.release();
    this.lampLight?.release();
    this.star?.dispose();
    super.dispose();
  }
}

/** What is left of the rocket far out: a point of light with a halo, always a few pixels wide, that ends as one more star. */
class Star {
  readonly object: THREE.Sprite;
  readonly position = T.uniform(new THREE.Vector3());
  private strength = T.uniform(0);
  /** Radians. */
  private size = T.uniform(0.02);
  private tint = T.uniform(new THREE.Color());

  constructor(time: ViewTime) {
    // Beyond the painted sky only the direction counts.
    const to = this.position.sub(T.cameraPosition);
    const far = to.length().min(FAR);
    const r = T.uv().sub(0.5).length().mul(2);
    const core = r.mul(-26).exp().mul(9);
    const halo = r.mul(-7).exp().mul(0.5);
    const twinkle = T.sin(time.mul(23)).mul(0.5).add(T.sin(time.mul(37.7))).mul(0.07).add(1);
    const mat = effectSprite({
      color: T.mix(T.vec3(1, 0.93, 0.84), this.tint, r.mul(4).clamp(0, 1)).mul(core.add(halo)).mul(r.smoothstep(1, 0.6)).mul(this.strength).mul(twinkle), soft: 0,
      position: T.cameraPosition.add(to.normalize().mul(far)), scale: far.mul(this.size),
    });
    mat.name = 'Lichtpunkt';
    this.object = new THREE.Sprite(mat);
    this.object.name = 'Lichtpunkt';
    this.object.frustumCulled = false;
    this.object.renderOrder = ORDER.sparks;
    this.object.visible = false;
    markEffect(this.object);
  }

  /** `way`: metres flown. */
  show(way: number): void {
    const { smootherstep, lerp } = THREE.MathUtils;
    const k = smootherstep(way, POINT.from, POINT.to);
    const gone = smootherstep(way, 40, 190);
    this.strength.value = k * lerp(6, 3.2, gone);
    this.size.value = lerp(0.08, 0.045, gone);
    (this.tint.value as THREE.Color).setRGB(1, lerp(0.42, 0.78, gone), lerp(0.10, 0.62, gone));
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.material.dispose();
  }
}
type ViewTime = ReturnType<typeof T.uniform>;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
