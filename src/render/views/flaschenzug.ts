import * as THREE from 'three/webgpu';
import type { PartInstance } from '../../sim/index.ts';
import { Cords } from '../moving.ts';
import { noose, Rope } from '../rope.ts';
import { arc, MechanikView, reversed } from './mechanik.ts';

const R = 0.0034;
/** Same numbers as in pipeline/parts/b_flaschenzug.py. */
const WHEEL = { x: 0.222, y: 0.785, r: 0.028 };
const RING = { up: 0.172, r: 0.0105, rim: 0.0127 };
const X = 0.25;
const HX = 0.092;
const HZ = 0.0864;

/** Rope hoist: one rope from basket to basket over two wheels; the cords of a basket follow when it tips. */
export class FlaschenzugView extends MechanikView {
  private rope!: Rope;
  private cords!: Cords;
  private wheels: THREE.Object3D[] = [];
  private rings: THREE.Object3D[] = [];
  private start = 0;

  protected override build(part: PartInstance): void {
    this.wheels = [this.joint('rolle1'), this.joint('rolle2')];
    this.rings = [this.joint('ring1'), this.joint('ring2')];
    this.rope = new Rope({ style: 'hanf', radius: R, length: 1.5 });
    this.cords = new Cords(8, 0.0011);
    this.group.add(this.rope.mesh, this.cords.mesh);
    this.start = this.onBody(part, 'korb1', 1, 0, 0, 0).y;
    this.animate(part, 1);
  }

  protected override animate(part: PartInstance, alpha: number): void {
    const line: number[] = [];
    let cord = 0;
    const knots: number[][] = [];
    [-1, 1].forEach((side, i) => {
      const body = `korb${i + 1}`;
      const y = this.onBody(part, body, alpha, 0, 0, 0).y + RING.up;
      this.rings[i]!.position.y = y;
      const low = new THREE.Vector3(side * X, y - RING.r - 0.0008, 0);
      // corners: high wall towards the post, low rim on the outside
      for (const [x, h] of [[-side * (HX - 0.0023), 0.0955], [side * (HX - 0.010), 0.0365]] as const) for (const z of [-HZ, HZ]) {
        this.cords.set(cord++, this.onBody(part, body, alpha, x, h, z), low);
      }
      knots.push(noose([side * X, y + RING.r - 0.001, 0], [0, 1, 0], [0, 0, 1], R, 0.0036));
    });
    const { x, y, r } = WHEEL;
    line.push(...knots[0]!, ...arc(-x, y, r, Math.PI, Math.PI / 2), ...arc(x, y, r, Math.PI / 2, 0), ...reversed(knots[1]!));
    this.rope.set(line);
    this.cords.commit();
    // The left basket goes down: both wheels turn counter-clockwise.
    const s = this.start - this.onBody(part, 'korb1', alpha, 0, 0, 0).y;
    for (const w of this.wheels) w.rotation.z = s / r;
  }

  override dispose(): void {
    this.rope?.dispose();
    this.cords?.dispose();
    super.dispose();
  }
}
