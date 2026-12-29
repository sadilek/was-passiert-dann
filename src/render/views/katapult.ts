import type * as THREE from 'three/webgpu';
import type { PartInstance } from '../../sim/index.ts';
import { Springs } from '../moving.ts';
import { ease } from './strom.ts';
import { MechanikView, Wobble } from './mechanik.ts';

/** Same numbers as in pipeline/parts/b_katapult.py. */
const NOTCH: Record<string, number> = { schwach: -0.02, mittel: -0.05, stark: -0.08 };
const DRUM = { x: 0.15, y: 0.0345, z: 0.0235, r: 0.0098 };
/** Wire between spring and drum while the arm is cocked. */
const WIRE = 0.113;
const STOP = (82 * Math.PI) / 180;

/** Catapult: two springs, hooked into one of three notches, pull a wire off the drum on the axle. */
export class KatapultView extends MechanikView {
  private springs!: Springs;
  private latch!: THREE.Object3D;
  private twang = new Wobble(23, 5);
  private open = 0;
  private stopped = false;

  protected override build(part: PartInstance): void {
    this.joint('stift').position.x = this.notch(part);
    this.latch = this.joint('klinke');
    this.springs = new Springs({ count: 2, r: 0.0060, wire: 0.00075, turns: 16, per: 12 });
    this.group.add(this.springs.mesh);
    this.animate(part, 1, 0);
  }

  private notch(part: PartInstance): number {
    return NOTCH[String(part.params['spannung'])] ?? -0.05;
  }

  protected override animate(part: PartInstance, _alpha: number, dt: number): void {
    const phi = (part.state['winkel'] as number) * STOP;
    const fired = part.state['fired'] === true;
    if (!fired) {
      this.stopped = false;
      this.twang.reset();
    } else if (!this.stopped && phi >= STOP * 0.98) {
      this.stopped = true;
      this.twang.kick(0.28);
    }
    this.open = fired ? ease(this.open, 1, dt, 30) : 0;
    this.latch.rotation.z = 0.55 * this.open;
    const x = this.notch(part) + 0.0022;
    const swing = this.twang.step(dt);
    for (const [i, z] of [-DRUM.z, DRUM.z].entries()) this.springs.set(i, [x, DRUM.y, z], [DRUM.x, DRUM.y, z], 0.001, WIRE + DRUM.r * phi + swing);
    this.springs.commit();
  }

  override dispose(): void {
    this.springs?.dispose();
    super.dispose();
  }
}
