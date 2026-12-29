import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import type { EffectLight } from '../engine-lights.ts';
import { ownMaterial } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import type { Flame } from '../vfx/index.ts';
import { breeze, FireView, Twin } from './_feuer.ts';

const BURN = 6;
/** The flame starts at the head and eats this many metres of wood. */
const HEAD = 0.1045;
const EATEN = 0.034;

/** Matchbox: the match flares up, burns down, curls and goes out in a thread of smoke. */
export class StreichholzView extends FireView {
  private flame!: Flame;
  private light!: EffectLight;
  private front = T.uniform(1);
  private hot = T.uniform(0);
  private made: THREE.Material[] = [];
  private match?: Twin;
  private lean = new THREE.Vector3();
  private level = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.flame = this.fx.flame({ height: 0.036, width: 0.36, rough: 0.35 });
    this.light = this.ctx.lights.acquire({ color: 0xffc169, intensity: 0, range: 1.1, flicker: 1.2 });
    const match = this.node('zuendholz') as THREE.Mesh | undefined;
    if (!match?.isMesh) return;
    // Vertices are compressed: part-local metres = matrix · positionLocal
    match.updateMatrix();
    const [sx, tx] = [match.matrix.elements[0]!, match.matrix.elements[12]!];
    this.match = new Twin(match);
    const m = ownMaterial(this.match.changed) as N;
    const x = T.positionGeometry.x.mul(sx).add(tx);
    const past = x.sub(this.front); // metres behind the flame front, positive where it has burnt
    const vPast = T.varying(past);
    const grain = T.mx_noise_float(T.positionWorld.mul(900));
    const edge = vPast.add(grain.mul(0.0014));
    const char = edge.smoothstep(-0.0008, 0.0014);
    const brown = edge.smoothstep(-0.009, 0);
    m.colorNode = T.mix(T.materialColor.rgb.mul(T.mix(T.vec3(1), T.vec3(0.24, 0.12, 0.06), brown)), T.vec3(0.011, 0.010, 0.0095).mul(grain.mul(0.5).add(1.1)), char);
    m.roughnessNode = T.mix(T.materialRoughness, T.float(0.9), char);
    const cracks = grain.smoothstep(0.05, 0.6);
    m.emissiveNode = T.vec3(1, 0.22, 0.03).mul(char).mul(this.hot).mul(T.exp(vPast.max(0).mul(-300))).mul(cracks.mul(14).add(2));
    // charcoal is thinner and bends upwards
    const bend = past.max(0);
    m.positionNode = T.positionLocal.add(T.vec3(bend.mul(bend).mul(-6), bend.mul(bend).mul(9), 0).div(match.matrix.elements[5]!))
      .sub(T.normalLocal.mul(past.smoothstep(0, 0.006).mul(0.00055 / match.matrix.elements[5]!)));
    m.needsUpdate = true;
    this.made.push(m);
  }

  protected override reset(): void {
    this.level = 0;
  }

  protected show(part: PartInstance, _alpha: number, dt: number, world: SimWorld): void {
    const st = part.state;
    const lit = st['lit'] === true;
    const age = BURN - (st['rest'] as number);
    const p = age / BURN;
    const x = age > 0 ? HEAD - 0.004 - EATEN * p : 1;
    this.front.value = x;
    this.match?.swap(age > 0);
    const { flame, light } = this;
    // flares up, burns, gutters at the end
    const flare = 1 + 0.45 * Math.exp(-age * 5);
    const goal = lit ? flare * Math.min(1, (BURN - age) / 0.9 + 0.25) : 0;
    this.level += (goal - this.level) * (1 - Math.exp(-dt * (lit ? 26 : 14)));
    if (!lit && this.level < 0.02) this.level = 0;
    this.hot.value += ((lit ? 1 : 0) - (this.hot.value as number)) * (1 - Math.exp(-dt * (lit ? 12 : 1.2)));
    this.toWorld(Math.min(x, HEAD) + 0.003, 0.0215, 0, flame.position);
    breeze(world, flame.position, part.bodies.get('root'), _v);
    this.lean.lerp(_v, Math.min(1, dt * 7));
    flame.lean.copy(this.lean);
    flame.strength = Math.min(1.2, this.level);
    flame.height = 0.036 * Math.max(1, this.level);
    light.position.copy(flame.position);
    light.position.y += 0.022;
    light.intensity = 0.105 * this.level;
  }

  override onEvent(e: SimEvent): void {
    if (!this.fx) return;
    if (e.type === 'ignite') {
      const at = this.toWorld(0.102, 0.021, 0);
      this.fx.sparks(at, { count: 36, speed: 0.9, life: 0.35, size: 0.0008, spread: 1.4, glitter: 0.7 });
      this.fx.wisp(at, { count: 12, seconds: 0.4, size: 0.07, opacity: 0.3, color: [0.72, 0.71, 0.69] });
    } else if (e.type === 'extinguish') {
      const at = this.toWorld(HEAD - EATEN, 0.026, 0);
      if (e.data?.['nass']) this.fx.hiss(at, 0.9);
      else this.fx.wisp(at, { count: 22, seconds: 1.6, size: 0.055, opacity: 0.4 });
    }
  }

  override dispose(): void {
    this.flame?.release();
    this.light?.release();
    for (const m of this.made) m.dispose();
    super.dispose();
  }
}
const _v = new THREE.Vector3();
