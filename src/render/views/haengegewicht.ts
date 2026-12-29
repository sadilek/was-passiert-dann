import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { noose, SoftRope } from '../rope.ts';
import { arc, reversed, SeilView } from './mechanik.ts';

const R = 0.0036;
/** Wheels in the beam: x of the axles, height, radius at which the rope runs. */
const WHEEL = { left: -0.0885, right: 0.1385, y: 0.6785, r: 0.0115 };
const TAIL = 12;
/** Knot at the eyelet on the ground. */
const FOOT = noose([-0.1, 0.0093, 0], [0, 1, 0], [0, 0, 1], R, 0.0054);

/** Weight on a gallows: the rope slides over two wheels, the loose end whips after it. */
export class HaengegewichtView extends SeilView {
  protected radius = R;
  private wheels: THREE.Object3D[] = [];
  private tail: SoftRope | null = null;
  private end = new THREE.Vector3();
  private landed = false;

  protected override build(part: PartInstance): void {
    this.wheels = [this.joint('rolle1'), this.joint('rolle2')];
    this.ropes({ style: 'hanf', radius: R, length: 1.26 }, 0.75);
    this.shape(part, 1, 0);
  }

  protected override animate(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.animate(part, alpha, dt, world);
    if (part.state['gelandet'] === true && !this.landed) {
      this.landed = true;
      const p = this.group.localToWorld(this.onBody(part, 'gewicht', alpha, 0, 0, 0));
      this.fx.dust(p, 0.55, 0.045);
      this.ctx.shake(p, 0.25);
    }
  }

  protected override shape(part: PartInstance, alpha: number, dt: number): void {
    // eye of the weight in part space, from the interpolated pose of the model
    const eye = this.onBody(part, 'gewicht', alpha, 0, 0.092, 0);
    const s = WHEEL;
    const slack = Math.max(0, Math.hypot(eye.x - 0.15, eye.y - s.y, eye.z) - (s.y - 0.592));
    for (const w of this.wheels) w.rotation.z = -slack / s.r;

    // the rope leaves the right wheel at the tangent towards the eye
    const dx = eye.x - s.right;
    const dy = eye.y - s.y;
    const d = Math.hypot(dx, dy);
    const out = Math.atan2(dy, dx) + Math.acos(Math.min(1, s.r / d));
    const [tx, ty] = [s.right + s.r * Math.cos(out), s.y + s.r * Math.sin(out)];
    const l = Math.hypot(tx - eye.x, ty - eye.y, eye.z);
    const dir = [(tx - eye.x) / l, (ty - eye.y) / l, -eye.z / l] as const;
    const line = noose([eye.x, eye.y, eye.z], dir, [0, 0, 1], R, 0.0112);
    line.push(...arc(s.right, s.y, s.r, out, Math.PI / 2), ...arc(s.left, s.y, s.r, Math.PI / 2, Math.PI));

    const x = s.left - s.r;
    if (!this.fallen) {
      this.tail = null;
      line.push(...reversed(FOOT));
    } else {
      const points = part.state['seil'] as number[];
      const free = Math.max(0.012, 0.67 - points[1]!);
      if (!this.tail) {
        this.tail = new SoftRope([x, s.y, 0, x, s.y - free, 0], { stiffness: 0.3, drag: 0.8 }, TAIL);
        this.tail.pin(0, x, s.y, 0);
        this.tail.push(-0.5, 1.1, 0.25, (i) => (i / (TAIL - 1)) ** 2);
      }
      this.tail.spacing = free / (TAIL - 1);
      this.tail.step(dt);
      const p = this.tail.points;
      for (let i = 1; i < TAIL; i++) line.push(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
      this.end.fromArray(p, (TAIL - 1) * 3);
    }
    this.main.set(line);
  }

  protected override stubPoints(at: THREE.Vector3): number[] {
    return [-0.1, 0.026, 0, -0.1, Math.max(0.05, at.y), 0];
  }

  protected override stubShape(p: Float32Array): ArrayLike<number> {
    this.fallen!.pin(0, -0.1, 0.026, 0);
    return [...FOOT, ...p];
  }

  protected override looseEnd(): THREE.Vector3 {
    return this.group.localToWorld(this.end.clone());
  }

  protected override mend(): void {
    super.mend();
    this.tail = null;
    this.landed = false;
  }
}
