import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { StromView } from './strom.ts';

/** Needle of the light meter, and the symbol for "light" or "shadow". */
export class FotozelleView extends StromView {
  private needle = new THREE.Group();
  private at = 0;
  private speed = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.find(part.params['bei'] === 'schatten' ? 'symbol_licht' : 'symbol_schatten')?.removeFromParent();
    this.needle = this.joint('nadel');
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    // A damped needle that overshoots a little. Zero is on the left, 100° of scale.
    const h = Math.min(dt, 0.03);
    this.speed += (((part.state['hell'] ? 0.94 : 0.03) - this.at) * 170 - this.speed * 13) * h;
    this.at += this.speed * h;
    this.needle.rotation.z = ((50 - 100 * this.at) * Math.PI) / 180;
  }

  protected override lit(_key: 'channel' | 'ausgang', part: PartInstance): boolean {
    return part.state['on'] === true;
  }
}
