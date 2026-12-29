import * as THREE from 'three/webgpu';
import { CAN } from '../../sim/parts/giesskanne.ts';
import { PUDDLE } from '../../sim/water.ts';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { Puddle, Shower } from '../vfx/water.ts';
import { MechanikView } from './mechanik.ts';

/** Same numbers as in pipeline/parts/d_giesskanne.py: how far below its joint the rod of the plate meets the latch … */
const ARM = 0.025;
/** … inner radius of the can, and height of its floor and of the water in the full can, from the pivot. */
const WALL = 0.038;
const FLOOR = -0.046;
const FULL = 0.018;

/** Watering can: latch, water level, threads of water, puddle. */
export class GiesskanneView extends MechanikView {
  private latch!: THREE.Group;
  private level!: THREE.Group;
  private plate = 0;
  private water = new THREE.Group();
  private shower?: Shower;
  private puddle?: Puddle;

  protected override build(part: PartInstance): void {
    this.latch = this.joint('klinke');
    this.level = this.joint('wasser');
    this.plate = this.onBody(part, 'platte', 1, 0, 0, 0).x;
    if (!this.ctx.preview) {
      this.shower = new Shower(this.fx, this.ctx.detail(), 0.0135);
      this.puddle = new Puddle(this.ctx.time, PUDDLE.r);
      this.water.name = 'Wasser';
      this.water.add(this.shower.mesh, this.puddle.mesh);
      this.ctx.scene.add(this.water);
    }
  }

  protected override animate(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    const pushed = this.onBody(part, 'platte', alpha, 0, 0, 0).x - this.plate;
    this.latch.rotation.z = Math.asin(THREE.MathUtils.clamp(pushed / ARM, 0, 0.9));
    this.pour(part, (part.state['rest'] as number) / CAN.time);
    const jet = world.jets.find((j) => j.part === part);
    if (!jet || !this.shower || !this.puddle) return;
    this.shower.update(jet, alpha, dt);
    this.puddle.update(jet, world, jet.active() ? 1 : 0, dt);
  }

  /** The water in the can stays level while the can tips, and gathers in its lower corner as it runs out. */
  private pour(part: PartInstance, left: number): void {
    const { level } = this;
    level.visible = left > 0.02;
    if (!level.visible) return;
    const a = (part.state['kipp'] as number) * THREE.MathUtils.degToRad(CAN.tilt);
    const h = FLOOR + 0.004 + (FULL - FLOOR - 0.004) * left ** 0.8;
    // across the can, in its own axes: from the front wall back to the other wall or to the floor
    const back = a > 0.01 ? Math.max(-WALL, (FLOOR - h) / Math.tan(a)) : -WALL;
    const x = (WALL + back) / 2;
    const y = h + x * Math.tan(a);
    level.position.set(CAN.pivot[0] + x * Math.cos(a) + y * Math.sin(a), CAN.pivot[1] - x * Math.sin(a) + y * Math.cos(a), 0);
    level.scale.set((WALL - back) / (2 * WALL * Math.cos(a)), 1, back > 0 ? Math.sqrt(Math.max(0, 1 - (back / WALL) ** 2)) : 1);
  }

  override objects(): THREE.Object3D[] {
    return this.water.parent ? [...super.objects(), this.water] : super.objects();
  }

  override dispose(): void {
    this.water.removeFromParent();
    this.shower?.dispose();
    this.puddle?.dispose();
    super.dispose();
  }
}
