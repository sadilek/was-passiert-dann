import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import type { EffectLight } from '../engine-lights.ts';
import { ownMaterial } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import type { Flame, FuseFire } from '../vfx/index.ts';
import { breeze, Cord, FireView } from './_feuer.ts';

/** Foot of the flame: on the wick right where a laser beam ends (y 0.095). */
const WICK = new THREE.Vector3(0.0006, 0.0940, -0.0002);
/** Mean height of the rim of the wax and of the tip of the wick (TOP and BEAM in pipeline/parts/d_kerze.py). */
const RIM = 0.086;
const TIP = 0.1012;
const HEIGHT = 0.046;
/** Seconds that the spark takes from the wick down to the foot. */
const DOWN = 0.3;

/** Candle: flame, light through the wax, and the fuse cord that winds around it. */
export class KerzeView extends FireView {
  private cord?: Cord;
  private flame!: Flame;
  private spark!: FuseFire;
  private light!: EffectLight;
  private glow = T.uniform(0);
  private made: THREE.Material[] = [];
  private lean = new THREE.Vector3();
  private litAt: number | null = null;
  /** Share of the cord that has burnt from the foot up / that is left when it burns from the top down. */
  private rest: [number, number] = [0, 1];
  private level = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    const cord = this.mesh('schnur');
    if (cord) this.cord = new Cord(cord, this.ctx);
    this.connect(cord);
    this.flame = this.fx.flame({ height: HEIGHT, width: 0.27, rough: 0.12 });
    this.spark = this.fx.fuse();
    this.spark.size = 0.8;
    this.light = this.ctx.lights.acquire({ color: 0xffc169, intensity: 0, range: 1.3, flicker: 0.8 });
    if (this.ctx.preview && part.state['lit'] === true) this.still();
    const wax = this.mesh('wachs');
    if (wax) {
      const m = ownMaterial(wax) as N;
      const p = T.positionWorld.sub(T.uniform(new THREE.Vector3()).onObjectUpdate(() => this.group.position));
      const deep = T.float(RIM + 0.004).sub(p.y).max(0);
      // light seeps down through the wax; the thin rim lights up most
      const seep = T.exp(deep.mul(-62)).mul(0.9).add(T.exp(deep.mul(-22)).mul(0.22));
      const pool = p.xz.length().smoothstep(0.019, 0.004).mul(p.y.smoothstep(RIM - 0.0115, RIM - 0.0055));
      m.emissiveNode = T.mix(T.vec3(1, 0.27, 0.045), T.vec3(1, 0.5, 0.16), T.exp(deep.mul(-90))).mul(seep.add(pool.mul(0.5))).mul(this.glow).mul(1.5);
      m.needsUpdate = true;
      this.made.push(m);
    }
    const wick = this.mesh('docht') ?? this.mesh('farbe');
    if (wick) {
      const m = ownMaterial(wick) as N;
      const y = T.positionWorld.y.sub(T.uniform(0).onObjectUpdate(() => this.group.position.y));
      m.emissiveNode = T.vec3(1, 0.24, 0.03).mul(y.smoothstep(TIP - 0.0031, TIP)).mul(this.glow).mul(16);
      m.needsUpdate = true;
      this.made.push(m);
    }
  }

  /** Icons and ghosts draw no effects: a plain little flame tells the burning candle from the other one. */
  private still(): void {
    const h = 0.042;
    const profile = Array.from({ length: 21 }, (_, i) => {
      const y = i / 20;
      return new THREE.Vector2(0.0074 * Math.sqrt(Math.sin(Math.PI * Math.min(1, y * 1.02) ** 0.62)) * (1 - y) ** 0.55, y * h);
    });
    const m = new THREE.MeshBasicNodeMaterial() as N;
    const y = T.positionGeometry.y.div(h);
    const edge = T.normalView.z.abs().oneMinus().pow(1.6);
    m.colorNode = T.mix(T.vec3(2.4, 1.55, 0.5), T.vec3(1.9, 0.6, 0.05), edge.mul(0.8).add(y.mul(0.25)).clamp(0, 1)).mul(y.smoothstep(-0.12, 0.22));
    const flame = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), m);
    flame.name = 'Flammenbild';
    flame.position.copy(WICK).setY(WICK.y - 0.002);
    this.made.push(m);
    this.group.add(flame);
  }

  protected override reset(): void {
    this.litAt = null;
    this.rest = [0, 1];
    this.level = 0;
  }

  protected show(part: PartInstance, _alpha: number, dt: number, world: SimWorld): void {
    const st = part.state;
    const lit = st['lit'] === true;
    const climbed = st['docht'] as number;
    const { cord, spark, flame, light, rest } = this;
    if (lit && this.litAt === null) this.litAt = world.time;
    if (!lit) this.litAt = null;

    // the spark on the cord: up from the foot, or down from a candle that was lit at the wick
    let at = -1;
    if (!lit && climbed > 0) at = rest[0] = climbed;
    else if (lit) {
      const q = Math.min(1, (world.time - this.litAt!) / DOWN);
      if (rest[1] > rest[0]) {
        rest[1] = Math.min(rest[1], 1 - q);
        if (q < 1 && world.time > 0) at = rest[1];
      }
    }
    if (cord) {
      cord.soak(world);
      cord.set(rest[1] > rest[0] ? rest : []);
      spark.on = at >= 0;
      if (at >= 0) cord.at(at, spark.position);
      cord.glow.value = at >= 0 ? 1 : (cord.glow.value as number) * Math.exp(-dt * 4);
      // the ring around the dish keeps glowing: that is what lights the neighbours
      const hot = lit && rest[1] <= rest[0] + 1e-6 && world.time - this.litAt! >= DOWN * 0.9;
      cord.emberTo.value = 0.385;
      cord.ember.value += ((hot ? 1 : 0) - (cord.ember.value as number)) * Math.min(1, dt * 5);
    }

    const wind = st['wind'] as number;
    const goal = lit ? 1 - 0.55 * wind : 0;
    this.level += (goal - this.level) * (dt > 0 ? 1 - Math.exp(-dt * (lit ? 9 : 30)) : lit && world.time === 0 ? 1 : 0);
    if (!lit && this.level < 0.02) this.level = 0;
    this.toWorld(WICK.x, WICK.y, WICK.z, flame.position);
    breeze(world, flame.position, part.bodies.get('root'), _v);
    this.lean.lerp(_v, Math.min(1, dt * 7));
    flame.lean.copy(this.lean);
    flame.rough = 0.12 + 0.7 * wind;
    flame.strength = this.level;
    this.glow.value = this.level;
    light.position.copy(flame.position);
    // above the flame: from inside it, the rim of the wax would black out half the table
    light.position.y += 0.012 + HEIGHT * Math.max(0.3, this.level);
    light.position.addScaledVector(this.lean, HEIGHT * 0.3);
    light.intensity = 0.17 * this.level;
    light.flicker = 0.8 + 1.5 * wind;
  }

  override onEvent(e: SimEvent): void {
    if (e.type !== 'extinguish' || !this.fx) return;
    const at = this.toWorld(WICK.x, WICK.y + 0.006, WICK.z);
    if (e.data?.['nass']) this.fx.hiss(at);
    else this.fx.wisp(at, { count: 26, seconds: 1.7, size: 0.06, opacity: 0.4 });
  }

  override dispose(): void {
    this.flame?.release();
    this.spark?.release();
    this.light?.release();
    for (const m of this.made) m.dispose();
    super.dispose();
  }
}
const _v = new THREE.Vector3();
