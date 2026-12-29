import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { makeGlow } from '../engine-materials.ts';
import type { Glow } from '../engine-materials.ts';
import type { EffectLight } from '../engine-lights.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { StromView } from './strom.ts';

/** Carbon filament that heats up and cools down like a real one, and lights the room. */
export class LampeView extends StromView {
  private wire: Glow | null = null;
  private light: EffectLight | null = null;
  /** 0 = cold, 1 = full brightness. Light grows with a high power of it, so the glow starts red and dim. */
  private heat = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    for (const m of this.meshes('wendel')) {
      this.wire = makeGlow(m, 0xffa24a);
      this.own(m);
    }
    for (const n of ['glas', 'stiel']) for (const m of this.meshes(n)) m.castShadow = false;
    // The light sits between the support wires: their shadows would be long black needles.
    this.find('draht')?.traverse((o) => (o.castShadow = false));
    if (!(this.ctx.scene as Partial<THREE.Scene>).isScene) for (const m of this.meshes('glas')) this.frost(m);
    if (!this.ctx.preview) this.light = this.ctx.lights.acquire({ color: 0xffa860, intensity: 0, range: 2.4 });
  }

  /** In an inventory picture there is nothing behind the glass that it could refract: draw its rim instead. */
  private frost(mesh: THREE.Mesh): void {
    const m = this.own<THREE.MeshPhysicalNodeMaterial>(mesh);
    m.transmission = 0;
    m.color.set(0xd8e2e6);
    m.transparent = true;
    m.depthWrite = false;
    (m as N).opacityNode = T.normalView.dot(T.positionViewDirection).abs().oneMinus().pow(2.2).mul(0.75).add(0.1);
    m.needsUpdate = true;
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const on = part.state['on'] === true;
    const rate = on ? 9 : 4.5;
    this.heat += ((on ? 1 : 0) - this.heat) * (1 - Math.exp(-dt * rate));
    const h = this.heat;
    const light = h ** 4;
    if (this.wire) {
      this.wire.strength = 70 * light;
      this.wire.color.setRGB(1, 0.1 + 0.3 * h * h, 0.02 + 0.09 * h ** 4);
    }
    if (!this.light) return;
    this.light.position.set(0, 0.22, 0).applyQuaternion(this.group.quaternion).add(this.group.position);
    this.light.intensity = 1.1 * light;
    this.light.color.setRGB(1, 0.3 + 0.16 * h, 0.06 + 0.12 * h);
  }
}
