import * as THREE from 'three/webgpu';
import { DT } from '../../sim/index.ts';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { cabinAt, LIFT, PITCH } from '../../sim/parts/paternoster.ts';
import { StromView } from './strom.ts';
import type { Port } from './strom.ts';

/** Teeth of the gear in the roof and of its pinion (pipeline/parts/c_paternoster.py). */
const TEETH = 44 / 24;

/** Five cabins on their way round. The model has one of them; the copies share its geometry and its material. */
export class PaternosterView extends StromView {
  private cabins: THREE.Object3D[] = [];
  private rest = { y: 0, z: 0 };
  private wheel = new THREE.Group();
  private pinion = new THREE.Group();

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.wheel = this.joint('rad');
    this.pinion = this.joint('ritzel');
    const first = this.joint('kabine');
    if (!first.parent) return;
    this.rest = { y: first.position.y - LIFT.cabin.floor, z: first.position.z };
    this.cabins = [first];
    for (let i = 1; i < LIFT.cabins; i++) {
      const copy = first.clone();
      first.parent.add(copy);
      this.cabins.push(copy);
    }
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const phase = Math.max(0, (part.state['phase'] as number) - (1 - alpha) * (part.state['speed'] as number) * DT);
    for (const [i, c] of this.cabins.entries()) {
      const at = cabinAt((phase + i) * PITCH);
      c.position.y = this.rest.y + at.y;
      c.position.z = this.rest.z + at.z;
    }
    // One spoke per cabin.
    const turn = (((phase % LIFT.cabins) * 2) / LIFT.cabins) * Math.PI;
    this.wheel.rotation.y = -turn;
    this.pinion.rotation.y = turn * TEETH;
  }

  protected override lit(_key: Port, part: PartInstance): boolean {
    return part.state['on'] === true;
  }
}
