import * as THREE from 'three/webgpu';
import { DT } from '../../sim/index.ts';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { makeGlow } from '../engine-materials.ts';
import type { Glow } from '../engine-materials.ts';
import type { EffectLight } from '../engine-lights.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { clamp01, ramp, spring, StromView } from './strom.ts';

const deg = THREE.MathUtils.degToRad;
/** Lid angles: the domes stand upwards at 0, turned back they vanish in the head, turned forward they cover the eyes. */
const SHUT = deg(76), OPEN = deg(-50);
const TAU = 2 * Math.PI;

/** Bump 0 → 1 → 0 around `at`. */
const bump = (t: number, at: number, half: number): number => ramp(t, at - half, at) * ramp(t, at + half, at);

/**
 * HUGO, the wind-up robot. Asleep he hangs his head, breathes and twitches now and then. Woken up he starts: eyes flicker
 * on, he looks around, throws up his arms, waves and then keeps an eye on what happens. Everything is a function of the
 * time since waking, so it looks the same in every replay and in slow motion.
 */
export class RoboterView extends StromView {
  private head = new THREE.Group();
  private lids = new THREE.Group();
  private arms: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  private key = new THREE.Group();
  private eyes: Glow[] = [];
  private antenna: Glow[] = [];
  private light: EffectLight | null = null;
  private look = T.uniform(new THREE.Vector2());
  private pupil = T.uniform(0.3);
  private headY = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.head = this.joint('kopf');
    this.lids = this.joint('lider');
    this.arms = [this.joint('arm_l'), this.joint('arm_r')];
    this.key = this.joint('schluessel');
    this.headY = this.head.position.y;
    this.eyes = this.meshes('auge').map((mesh) => this.makeEye(mesh));
    this.antenna = this.meshes('antenne').map((m) => {
      const g = makeGlow(m, 0xff3a16);
      this.own(m);
      return g;
    });
    if (!this.ctx.preview) this.light = this.ctx.lights.acquire({ color: 0xffa040, intensity: 0, range: 0.5 });
  }

  /** Glass eye: amber iris with fine spokes and a dark pupil that can wander. */
  private makeEye(mesh: THREE.Mesh): Glow {
    const p = T.uv().sub(0.5).mul(2).sub(this.look);
    const r = p.length();
    const spokes = T.cos(T.atan(p.y, p.x).mul(22)).mul(0.5).add(0.5);
    const iris = r.smoothstep(0.72, 0.6).mul(r.smoothstep(this.pupil, this.pupil.add(0.05)));
    const bright = T.mix(T.float(1), T.float(0.42), r.smoothstep(this.pupil, 0.7)).mul(spokes.mul(0.35).add(0.75));
    const rim = r.smoothstep(0.98, 0.8).mul(r.smoothstep(0.6, 0.75)).mul(0.1);
    const g = makeGlow(mesh, 0xffa033, iris.mul(bright).add(rim));
    const m = this.own<THREE.MeshPhysicalNodeMaterial>(mesh) as N;
    m.colorNode = T.mix(T.vec3(0.012, 0.008, 0.006), T.vec3(0.32, 0.15, 0.045), iris.mul(0.8));
    return g;
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const now = this.ctx.preview ? 0 : this.ctx.now();
    const awake = part.state['done'] === true;
    if (awake) this.wake(Math.max(0, (part.state['wach'] as number) - (1 - alpha) * DT));
    else this.sleep(now);
  }

  private pose(o: { nod: number; turn: number; tilt: number; lift: number; lid: number; left: number; right: number; out: number; wave: number; eyes: number }): void {
    this.head.rotation.set(o.nod, o.turn, o.tilt, 'YXZ');
    this.head.position.y = this.headY + o.lift;
    this.lids.rotation.x = o.lid;
    this.arms[0].rotation.set(-o.left, 0, -o.out, 'ZXY');
    this.arms[1].rotation.set(-o.right, 0, o.out + o.wave, 'ZXY');
    for (const e of this.eyes) e.strength = 0.02 + 5.5 * o.eyes;
    if (!this.light) return;
    this.light.intensity = 0.035 * o.eyes;
    this.light.position.set(0, 0.245, 0.085).applyQuaternion(this.group.quaternion).add(this.group.position);
  }

  private sleep(now: number): void {
    const breath = Math.sin(now * TAU * 0.23);
    // A dream now and then: the head jerks, one lid opens a crack.
    const dream = bump(now % 11, 7.2, 0.25) + 0.6 * bump(now % 11, 7.75, 0.2);
    this.look.value.set(0, -0.1);
    this.pupil.value = 0.3;
    this.key.rotation.z = 0;
    for (const a of this.antenna) a.strength = 0.02;
    this.pose({ nod: deg(15) + breath * deg(1.6) - dream * deg(5), turn: deg(5) * dream, tilt: deg(5) + breath * deg(0.7), lift: -0.0025 + 0.0009 * breath, lid: SHUT - dream * deg(9), left: 0, right: 0, out: 0, wave: 0, eyes: 0 });
  }

  private wake(t: number): void {
    // Lamps of an old set: two false starts, then steady.
    const flicker = t < 0.09 ? 0 : t < 0.15 ? 0.7 : t < 0.24 ? 0.08 : t < 0.3 ? 0.9 : t < 0.36 ? 0.3 : 1;
    const up = spring(t - 0.12, 2.4, 6);
    const open = spring(t - 0.3, 3, 9);
    // Blinks: twice right after waking, then every few seconds.
    let blink = bump(t, 0.78, 0.07) + bump(t, 0.98, 0.07);
    if (t > 3) blink = bump((t - 3) % 3.7, 1.6, 0.08) + ((t - 3) % 7.4 > 3.7 ? bump((t - 3) % 3.7, 1.85, 0.08) : 0);
    // Look left, right, then to the front.
    const glance = -bump(t, 1.35, 0.42) + bump(t, 2.05, 0.42);
    const idle = ramp(t, 6.2, 7.5);
    const roam = idle * (Math.sin(t * 0.61) * 0.6 + Math.sin(t * 0.37 + 1) * 0.5);
    // Hooray: both arms go up, the right one waves, then they come down one after the other.
    const [ra, la] = [spring(t - 2.35, 2, 5.5) * ramp(t, 6.4, 5.7), spring(t - 2.5, 2, 5.5) * ramp(t, 4.6, 3.9)];
    const cheer = ramp(t, 2.4, 2.8) * ramp(t, 6.2, 5.6);
    const beat = Math.sin((t - 2.4) * TAU * 1.9);
    const swing = idle * Math.sin(t * 1.7) * deg(4);
    this.look.value.set(0.17 * glance + 0.16 * roam, 0.05 * bump(t, 0.6, 0.3) + 0.04 * cheer);
    this.pupil.value = 0.3 - 0.07 * bump(t, 0.6, 0.5) + 0.05 * cheer;
    this.key.rotation.z = -t * TAU * 0.55;
    for (const a of this.antenna) a.strength = (t < 0.12 ? 0 : 1.2 + 9 * clamp01(Math.sin(t * TAU * 1.4) * 3)) * (0.35 + 0.65 * ramp(t, 9, 6));
    this.pose({
      nod: deg(15) * (1 - up) - deg(3) * cheer + deg(1.2) * roam, turn: deg(22) * glance + deg(13) * roam, tilt: deg(5) * (1 - up) + deg(5) * beat * cheer,
      lift: -0.0025 * (1 - up) + 0.0022 * up, lid: SHUT + (OPEN - SHUT) * Math.min(open - 0.08 * idle + 0.1 * cheer, 1.12 - 1.12 * clamp01(blink)),
      left: deg(150) * la + deg(14) * ra * (1 - la) - swing, right: deg(158) * ra + swing, out: deg(10) * cheer, wave: deg(13) * beat * cheer, eyes: flicker * (1 - 0.15 * clamp01(blink)),
    });
    // Tin feet drumming on the table.
    const joy = cheer * 0.02;
    this.group.rotateZ(joy * beat);
    this.group.translateY(joy * 0.035 * Math.abs(beat));
  }

  override dispose(): void {
    this.light?.release();
    super.dispose();
  }
}
