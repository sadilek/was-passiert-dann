import * as THREE from 'three/webgpu';
import type { BodyRef, PartInstance, SimWorld, V3 } from '../../sim/index.ts';
import { qInv, qRot, sub } from '../../sim/math.ts';
import { PartView } from '../view.ts';

/** Where the medallions hang on the plate, and where the model keeps them (pipeline/parts/a_bau.py). */
const PLATE = { y: 0.0738, z: 0.1232, step: 0.0215 };
const STORE = { x: 0.2, step: 0.06, y: 0.03 };
/** Spring of the wicker: stiffness (1/s²) and damping (1/s) for a lively but short wobble. */
const STIFF = 900;
const DAMP = 11;

/** Goal basket: gives way when a ball drops in, and turns one medallion for every ball that has come to stay. */
export class KorbView extends PartView {
  private medals: { pivot: THREE.Group; angle: number; speed: number }[] = [];
  private body = new THREE.Group();
  private speeds = new Map<BodyRef, V3>();
  /** Lean around x and z (rad) and compression, each with its speed. */
  private lean = { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0 };

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.body.add(...this.group.children);
    this.group.add(this.body);
    const n = Number(part.params['anzahl'] ?? 1);
    for (let i = 0; i < 3; i++) {
      const node = this.body.getObjectByName(`stern${i + 1}`);
      if (!node) continue;
      // Move the medallion from its place in the file to the plate, turning about its own pin.
      const pivot = new THREE.Group();
      const inner = new THREE.Group();
      inner.position.set(-STORE.x - STORE.step * i, -STORE.y, 0);
      node.removeFromParent();
      inner.add(node);
      pivot.add(inner);
      pivot.position.set((i - (n - 1) / 2) * PLATE.step, PLATE.y, PLATE.z);
      pivot.visible = i < n;
      this.body.add(pivot);
      this.medals.push({ pivot, angle: 0, speed: 0 });
    }
  }

  /**
   * The simulation books an impact on the ball, not on the basket. So watch the balls: a sudden change of velocity of one
   * that is at the basket must have come from it.
   */
  private feel(part: PartInstance, world: SimWorld): void {
    for (const b of world.bodies) {
      if (!b.alive || !b.rb.isDynamic()) continue;
      const p = sub(b.rb.translation(), part.pos);
      if (p.y < 0 || p.y > 0.3 || p.x * p.x + p.z * p.z > 0.05) {
        this.speeds.delete(b);
        continue;
      }
      const v = { ...b.rb.linvel() };
      const last = this.speeds.get(b);
      this.speeds.set(b, v);
      if (!last) continue;
      const d = sub(v, last);
      const jump = Math.hypot(d.x, d.y, d.z);
      if (jump < 0.35) continue;
      const k = Math.min(1.5, jump * Math.sqrt(b.rb.mass())) * 0.5;
      // A push against the wall tips the basket that way, a drop onto the pad squeezes it.
      const q = qRot(qInv(part.rot), d);
      this.lean.vx -= (q.z / jump) * k;
      this.lean.vz += (q.x / jump) * k;
      this.lean.vy -= Math.max(0, q.y / jump) * k;
    }
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const l = this.lean;
    const count = Number(part.state['count'] ?? 0);
    const reset = world.tick === 0;
    if (dt > 0) this.feel(part, world);
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.004) {
      const h = Math.min(left, 0.004);
      for (const a of ['x', 'y', 'z'] as const) {
        const v = `v${a}` as const;
        l[v] += (-STIFF * l[a] - DAMP * l[v]) * h;
        l[a] += l[v] * h;
      }
      this.medals.forEach((m, i) => {
        const goal = i < count ? Math.PI : 0;
        m.speed += ((goal - m.angle) * 70 - m.speed * 7) * h;
        m.angle += m.speed * h;
      });
    }
    if (reset) {
      Object.assign(l, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
      for (const m of this.medals) m.angle = m.speed = 0;
      this.speeds.clear();
    }
    this.body.rotation.set(l.x, 0, l.z);
    this.body.scale.set(1 - l.y * 0.4, 1 + l.y, 1 - l.y * 0.4);
    for (const m of this.medals) m.pivot.rotation.y = m.angle;
  }
}
