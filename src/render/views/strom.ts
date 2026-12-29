import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { clothMaterial } from '../cables.ts';
import { channelOf, clothColor, EMBER, glassColor, lightOf } from '../kanalfarben.ts';
import { makeGlow, ownMaterial } from '../engine-materials.ts';
import type { Glow } from '../engine-materials.ts';
import { PartView } from '../view.ts';

/** Exponential approach that does not depend on the frame rate. */
export const ease = (from: number, to: number, dt: number, rate: number): number => to + (from - to) * Math.exp(-dt * rate);
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** 0 → 1 between a and b, soft at both ends. */
export const ramp = (x: number, a: number, b: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A value that jumps from 0 to 1, overshoots and rings out, as a function of the time since the jump. */
export const spring = (t: number, freq: number, damp: number): number => (t <= 0 ? 0 : 1 - Math.exp(-damp * t) * Math.cos(2 * Math.PI * freq * t));

/** Parameters that name a circuit, and the endings of the materials that show them. */
export type Port = 'channel' | 'ausgang' | 'a' | 'b';
const portOf = (material: string): Port => (material.endsWith('_aus') ? 'ausgang' : material.endsWith('_a') ? 'a' : material.endsWith('_b') ? 'b' : 'channel');

/**
 * Basis of all electric parts. Materials named `kanal…` take the colour of the circuit, and the glass jewels
 * (`kanal_glas`, `kanal_glas_aus`, `kanal_glas_a`, `kanal_glas_b`) light up while the circuit is live.
 */
export class StromView extends PartView {
  private lamps: { glow: Glow; key: Port; level: number }[] = [];
  private cloth: { tint: (level: number) => void; key: Port; level: number }[] = [];
  protected owned: THREE.Material[] = [];

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    for (const mesh of this.meshes()) {
      const { name } = mesh.material as THREE.Material;
      if (!name.startsWith('kanal')) continue;
      const key = portOf(name);
      const c = channelOf(part.params[key]);
      if (name === 'kanal_stoff') {
        const { material, paint } = clothMaterial(c);
        mesh.material = material;
        this.owned.push(material);
        this.cloth.push({ tint: (level) => clothColor(paint, c, level), key, level: 0 });
        continue;
      }
      const m = this.own<THREE.MeshPhysicalNodeMaterial>(mesh);
      m.color.set(c.paint);
      if (!name.startsWith('kanal_glas')) continue;
      glassColor(m.color, c);
      this.lamps.push({ glow: makeGlow(mesh, lightOf(c)), key, level: 0 });
    }
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    for (const l of this.lamps) {
      l.level = ease(l.level, this.lit(l.key, part, world) ? 1 : 0, dt, 22);
      l.glow.strength = EMBER + (1 - EMBER) * l.level;
    }
    for (const c of this.cloth) c.tint((c.level = ease(c.level, this.lit(c.key, part, world) ? 1 : 0, dt, 12)));
  }

  /** Whether the jewel of this circuit shines. */
  protected lit(key: Port, part: PartInstance, world: SimWorld): boolean {
    return world.isOn(String(part.params[key]));
  }

  override dispose(): void {
    super.dispose();
    for (const m of this.owned) m.dispose();
  }

  // ------------------------------------------------------------------------------------------------- for subclasses

  protected meshes(material?: string): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const root of new Set(this.objects())) root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData['effect'] && (!material || (m.material as THREE.Material).name === material)) out.push(m);
    });
    return out;
  }

  /** A material of its own for this one copy of the part, freed with the view. */
  protected own<M extends THREE.Material = THREE.MeshStandardNodeMaterial>(mesh: THREE.Mesh): M {
    const m = ownMaterial<M>(mesh);
    if (!this.owned.includes(m)) this.owned.push(m);
    return m;
  }

  protected find(name: string): THREE.Object3D | undefined {
    for (const root of this.objects()) {
      const o = root.name === name ? root : root.getObjectByName(name);
      if (o) return o;
    }
    return undefined;
  }

  /**
   * Joint for a node that no sim body drives: turn or shift the returned group. The pivot comes from the extras of the
   * GLB. For nested joints ask for the parent first. Without a model it returns a dummy.
   */
  protected joint(name: string): THREE.Group {
    const g = new THREE.Group();
    const node = this.find(name);
    const at = (node?.userData['gelenk'] ?? node?.userData['pivot']) as number[] | undefined;
    if (!node?.parent || !at) return g;
    g.name = `${name}_gelenk`;
    node.parent.add(g);
    this.group.updateMatrixWorld(true);
    // Everything stands in its rest pose while loading, so the orientation of the part is that of the joint, too.
    const m = this.group.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(at[0]!, at[1]!, at[2]!));
    m.premultiply(node.parent.matrixWorld.clone().invert()).decompose(g.position, g.quaternion, g.scale);
    g.updateMatrixWorld(true);
    g.attach(node);
    return g;
  }
}
