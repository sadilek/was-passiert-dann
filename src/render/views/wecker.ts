import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { ease, StromView } from './strom.ts';

/** Hand on the remaining seconds, hammer and case that shake while it rings. */
export class WeckerView extends StromView {
  private hammer = new THREE.Group();
  private level = 0;
  private clock = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.hammer = this.joint('kloeppel');
    // The back of the watch glass lies on the dial and would flicker through it.
    for (const m of this.meshes('glas')) this.own(m).side = THREE.FrontSide;
    // The model shows 0; the sim body already stands at `sekunden` when the offset is taken.
    const o = this.offsets.get('zeiger');
    o?.premultiply(new THREE.Matrix4().makeRotationZ((-(part.state['rest'] as number) / 10) * 2 * Math.PI));
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    this.clock += dt;
    this.level = ease(this.level, part.state['klingelt'] ? 1 : 0, dt, 25);
    const beat = Math.sin(this.clock * 2 * Math.PI * 13);
    this.hammer.rotation.z = 0.22 * beat * this.level;
    if (this.level < 0.01) return;
    const shake = 0.012 * this.level;
    this.group.rotateZ(shake * Math.sin(this.clock * 163));
    this.group.rotateY(shake * 1.4 * Math.sin(this.clock * 119));
  }

  protected override lit(key: 'channel' | 'ausgang', part: PartInstance, world: SimWorld): boolean {
    return key === 'channel' ? part.state['running'] === true || super.lit(key, part, world) : part.state['done'] === true;
  }
}
