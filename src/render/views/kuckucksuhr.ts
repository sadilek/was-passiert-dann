import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import { CUCKOO } from '../../sim/parts/kuckucksuhr.ts';
import { makeGlow, ownMaterial } from '../engine-materials.ts';
import type { Glow } from '../engine-materials.ts';
import { Dice } from '../vfx/index.ts';
import { MechanikView, Wobble } from './mechanik.ts';
import { channelOf, EMBER, glassColor, lightOf } from '../kanalfarben.ts';
import { clamp01, ease, ramp } from './strom.ts';

/** The beak stands behind the shut door, 9 mm inside the collider; on its way out the drawn bird catches up. */
const AHEAD = 0.009;
/** Rear end of the spring, the sledge at rest, length of the spring in the model. Same numbers in b_kuckucksuhr.py. */
const SPRING = { x: -0.056, rest: 0.0432, full: 0.203 };
/** The weights sink by this much from being wound up to the first call. */
const FALL = 0.102;
const OPEN = 2.06;

/** Cuckoo clock: doors, spring, hand and weights around the bird, which follows its body. */
export class KuckucksuhrView extends MechanikView {
  override readonly iconYaw = -55;
  private doors: THREE.Group[] = [];
  private weights: { at: THREE.Group; y: number; sway: Wobble }[] = [];
  private hand = new THREE.Group();
  private spring = new THREE.Group();
  private lamp: Glow | null = null;
  private lit = 0;
  private owned: THREE.Material[] = [];
  private world: SimWorld | null = null;
  private door = 0;
  private hour = 0;
  private wound = 0;
  private nod = new Wobble(5.5, 9);

  protected override build(): void {
    this.doors = [this.joint('tuer1'), this.joint('tuer2')];
    this.weights = ['zapfen1', 'zapfen2'].map((n, i) => {
      const at = this.joint(n);
      return { at, y: at.position.y, sway: new Wobble(i ? 1.55 : 1.4, 0.9) };
    });
    this.hand = this.joint('zeiger');
    this.spring = this.joint('feder');
    const c = channelOf(this.params['channel']);
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !(mesh.material as THREE.Material).name.startsWith('kanal')) return;
      const glass = (mesh.material as THREE.Material).name === 'kanal_glas';
      const m = ownMaterial<THREE.MeshPhysicalNodeMaterial>(mesh);
      this.owned.push(m);
      m.color.set(c.paint);
      if (!glass) return;
      glassColor(m.color, c);
      this.lamp = makeGlow(mesh, lightOf(c));
    });
  }

  protected override animate(part: PartInstance, _alpha: number, dt: number, world: SimWorld): void {
    const s = part.state;
    const running = s['running'] === true;
    const rest = s['rest'] as number;
    const total = part.params['sekunden'] as number;
    const node = this.nodes.get('kuckuck');
    // How far the drawn bird is out, from its interpolated pose.
    const out = clamp01(this.outside(part) / CUCKOO.stroke);
    const shift = out * CUCKOO.stroke + AHEAD * ramp(out, 0, 0.5);

    // Everything below follows the state; a new run starts without the way back.
    const fresh = this.world !== world;
    this.world = world;
    const to = (from: number, goal: number, rate: number): number => (fresh ? goal : ease(from, goal, dt, rate));
    if (fresh) for (const w of [this.nod, ...this.weights.map((x) => x.sway)]) w.reset();

    // The bird pushes the doors open; between the calls they stay ajar.
    const pushed = ramp(shift, 0, 0.034);
    this.door = Math.max(pushed, to(this.door, running && (s['rufe'] as number) > 0 ? 0.24 : 0, 11));
    this.doors.forEach((d, i) => (d.rotation.y = (i ? -1 : 1) * OPEN * this.door));
    this.spring.scale.x = (SPRING.rest + shift) / SPRING.full;

    if (node) {
      // Bows on its sledge.
      const tilt = this.nod.step(dt);
      _l.makeTranslation(shift - out * CUCKOO.stroke, 0, 0);
      _l.multiply(_t.makeTranslation(shift - 0.013, 0.02, 0)).multiply(_r.makeRotationZ(tilt)).multiply(_t.makeTranslation(0.013 - shift, -0.02, 0));
      _g.copy(this.group.matrixWorld);
      node.matrix.premultiply(_t.copy(_g).invert()).premultiply(_l).premultiply(_g);
    }

    // Two ticks a second. One figure of the dial is one second, at twelve the bird comes.
    this.hour = to(this.hour, Math.ceil(rest * 2 - 1e-4) / 2, 48);
    this.hand.rotation.x = (this.hour * Math.PI) / 6;

    this.wound = to(this.wound, running ? rest / total : 0, running && rest / total > this.wound + 0.02 ? 13 : 60);
    for (const w of this.weights) {
      w.at.position.y = w.y - FALL * (1 - this.wound);
      w.at.rotation.x = w.sway.step(dt);
    }

    this.lit = to(this.lit, running || world.isOn(String(part.params['channel'])) ? 1 : 0, 22);
    if (this.lamp) this.lamp.strength = EMBER + (1 - EMBER) * this.lit;
  }

  /** Distance of the bird from its place in the house, in metres, as drawn in this frame. */
  private outside(part: PartInstance): number {
    const b = part.bodies.get('kuckuck');
    const node = this.nodes.get('kuckuck');
    if (!b || !node) return 0;
    // `update` has just placed the node; undo its offset to get the pose of the body.
    _p.setFromMatrixPosition(_t.copy(this.offsets.get('kuckuck')!).invert().premultiply(node.matrix));
    return this.local(_p).x;
  }

  protected override event(e: SimEvent, part: PartInstance): void {
    if (e.type === 'trigger') this.weights.forEach((w, i) => w.sway.kick(i ? 0.5 : -0.6));
    if (e.type !== 'ring') return;
    this.nod.kick(-3.2);
    this.weights.forEach((w, i) => w.sway.kick(i ? 0.7 : -0.8));
    // A little dust out of the old house.
    const { fx } = this;
    const d = Dice.at(e.pos, 5);
    const axis = _p.set(1, 0, 0).applyQuaternion(this.group.quaternion).clone();
    const side = new THREE.Vector3(0, 0, 1).applyQuaternion(this.group.quaternion);
    const [v, p] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = fx.many(9); i > 0; i--) {
      const z = d.soft();
      p.set(part.pos.x, part.pos.y + d.range(0.012, 0.03), part.pos.z).addScaledVector(axis, 0.066).addScaledVector(side, 0.032 * z);
      v.copy(axis).multiplyScalar(d.range(0.15, 0.5)).addScaledVector(side, 0.35 * z);
      v.y = d.range(0.01, 0.07);
      fx.puff(p, { velocity: v, drag: 5, life: d.range(0.5, 0.9), size: [0.010, d.range(0.03, 0.05)], opacity: 0.09, color: [0.66, 0.57, 0.45], rise: 0.01, turbulence: 0.008 });
    }
  }

  override dispose(): void {
    for (const m of this.owned) m.dispose();
    super.dispose();
  }
}

const _p = new THREE.Vector3();
const _l = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const _r = new THREE.Matrix4();
const _g = new THREE.Matrix4();
