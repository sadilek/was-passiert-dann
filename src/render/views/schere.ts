import type * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent } from '../../sim/index.ts';
import { Springs } from '../moving.ts';
import { MechanikView } from './mechanik.ts';

/** Same numbers as in pipeline/parts/b_schere.py. */
const PIN = { x: -0.054, y: 0.0868 - 0.1, z: 0.0108 };
const LINK = 0.036;
const RAIL = 0.0868;

/** Shears: a spring pushes the slide back along its rail, two links pull the handles together. */
export class SchereView extends MechanikView {
  private slide!: THREE.Object3D;
  private links: THREE.Object3D[] = [];
  private spring!: Springs;

  protected override build(part: PartInstance): void {
    this.slide = this.joint('schieber');
    this.links = [this.joint('lenker1'), this.joint('lenker2')];
    this.spring = new Springs({ count: 1, r: 0.0050, wire: 0.0006, turns: 9 });
    this.group.add(this.spring.mesh);
    this.animate(part, 1);
  }

  protected override event(e: SimEvent): void {
    if (e.type === 'impact' && e.data?.['a'] === 'stahl') this.fx.sparks(e.pos, { count: 9, speed: 0.7, life: 0.3, size: 0.0007, spread: 1.4 });
  }

  protected override animate(part: PartInstance, alpha: number): void {
    const pins = [this.onBody(part, 'klinge1', alpha, PIN.x, PIN.y, -PIN.z), this.onBody(part, 'klinge2', alpha, PIN.x, PIN.y, PIN.z)];
    const x = pins[0]!.x - Math.sqrt(Math.max(0, LINK ** 2 - pins[0]!.z ** 2));
    this.slide.position.x = x;
    this.links.forEach((l, i) => {
      l.position.x = x;
      l.rotation.y = Math.atan2(-pins[i]!.z, pins[i]!.x - x);
    });
    this.spring.set(0, [x + 0.0062, RAIL, 0], [-0.0418, RAIL, 0]);
    this.spring.commit();
  }

  override dispose(): void {
    this.spring?.dispose();
    super.dispose();
  }
}
