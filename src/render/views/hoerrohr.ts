import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { StromView, clamp01, ease } from './strom.ts';
import type { Port } from './strom.ts';

/** Degrees between silence and noise on the dial. */
const SCALE = 116;

/** Needle of the noise meter, a trumpet that pricks up and trembles, and the sign that tells how far it hears. */
export class HoerrohrView extends StromView {
  private needle = new THREE.Group();
  private horn = new THREE.Group();
  private at = 0;
  private speed = 0;
  private lift = 0;
  private time = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    const weite = part.params['weite'] as number;
    const waves = weite < 0.5 ? 1 : weite < 0.8 ? 2 : 3;
    for (const n of [1, 2, 3]) if (n !== waves) this.find(`weite_${n}`)?.removeFromParent();
    this.needle = this.joint('nadel');
    this.horn = this.joint('trichter');
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const level = clamp01(part.state['pegel'] as number);
    const h = Math.min(dt, 0.03);
    this.time += dt;
    // While it is loud, the needle does not stand still.
    const flutter = level * 0.07 * (Math.sin(this.time * 47) + Math.sin(this.time * 31));
    this.speed += ((0.02 + 0.84 * level + flutter - this.at) * 420 - this.speed * 22) * h;
    this.at += this.speed * h;
    this.needle.rotation.z = (-SCALE * this.at * Math.PI) / 180;
    this.lift = ease(this.lift, level, dt, 14);
    this.horn.rotation.set(0.022 * level * Math.sin(this.time * 83), 0, -0.13 * this.lift + 0.016 * level * Math.sin(this.time * 71));
  }

  protected override lit(_key: Port, part: PartInstance): boolean {
    return part.state['on'] === true;
  }
}
