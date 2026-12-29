import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { StromView } from './strom.ts';
import type { Port } from './strom.ts';

/** How far the gate opens: almost upright, its tips stay below the bounds of the part. */
const OPEN = (80 * Math.PI) / 180;

/** Two lamps at the inputs, one at the output, and a gate of two arms that lift while the relay lets the current through. */
export class RelaisView extends StromView {
  private back = new THREE.Group();
  private front = new THREE.Group();
  private at = 0;
  private speed = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.find(part.params['art'] === 'und' ? 'art_nicht' : 'art_und')?.removeFromParent();
    [this.back, this.front] = [this.joint('schranke_h'), this.joint('schranke_v')];
    this.at = part.state['on'] ? 1 : 0;
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const h = Math.min(dt, 0.03);
    this.speed += (((part.state['on'] ? 1 : 0) - this.at) * 520 - this.speed * 26) * h;
    this.at += this.speed * h;
    // The arms fall on their stop and jump back a little.
    if (this.at < 0) [this.at, this.speed] = [0, -0.3 * this.speed];
    this.back.rotation.x = -OPEN * this.at;
    this.front.rotation.x = OPEN * this.at;
  }

  protected override lit(key: Port, part: PartInstance, world: SimWorld): boolean {
    return key === 'ausgang' ? part.state['on'] === true : super.lit(key, part, world);
  }
}
