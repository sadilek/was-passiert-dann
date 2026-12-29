import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { ramp, spring, StromView } from './strom.ts';

/**
 * Turn and drop of the tone arm: beside the record, and on its first groove. Needle and bearing positions come from
 * pipeline/parts/c_grammophon.py.
 */
const REST = 0.66;
const START = 0.505;
const END = 0.33;
const LIFT = 0.045;
/** Seconds of music on the record. */
const SIDE = 60;

/** Record with real groove highlights; the arm swings in and sinks when the music starts. */
export class GrammophonView extends StromView {
  private arm = new THREE.Group();
  private clock = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.arm = this.joint('tonarm');
    this.arm.rotation.order = 'YXZ';
    for (const mesh of this.meshes('vinyl')) {
      grooves(mesh.geometry);
      const m = this.own<THREE.MeshPhysicalNodeMaterial>(mesh) as N;
      const r = T.uv().y;
      // Tracks: bands of dense grooves with smooth gaps between them. The grooves stretch every highlight across.
      const gap = T.max(T.max(line(r, 0.02, 0.018), line(r, 0.985, 0.012)), T.max(line(r, 0.33, 0.004), T.max(line(r, 0.58, 0.004), line(r, 0.8, 0.004))));
      const noise = T.mx_noise_float(T.vec2(r.mul(190), 0.5)).mul(0.5).add(0.5);
      m.colorNode = T.vec3(0.011, 0.011, 0.012).mul(noise.mul(0.5).add(0.75));
      m.roughnessNode = T.mix(noise.mul(0.12).add(0.27), T.float(0.12), gap);
      m.anisotropyNode = T.vec2(T.mix(T.float(0.86), T.float(0), gap), 0);
      m.clearcoat = 0;
      m.needsUpdate = true;
    }
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const playing = part.state['done'] === true;
    this.clock = playing ? this.clock + dt : 0;
    const t = this.clock;
    const swing = ramp(t, 0.15, 0.85);
    const down = spring(t - 0.95, 3.2, 14);
    const drift = Math.min(1, Math.max(0, t - 1.1) / SIDE);
    // The arm rides the slight warp of the record.
    const warp = down * 0.0016 * Math.sin((part.state['phase'] as number) * 2 * Math.PI);
    this.arm.rotation.y = REST + (START - REST) * swing + (END - START) * drift;
    this.arm.rotation.x = -LIFT * (1 - down) - warp;
  }
}

/** Tangents along the grooves. Without them the shader derives them from the picture, and the record falls into wedges. */
function grooves(g: THREE.BufferGeometry): void {
  if (g.hasAttribute('tangent')) return;
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new THREE.Vector3());
  const p = g.getAttribute('position');
  const out = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - c.x, z = p.getZ(i) - c.z, r = Math.hypot(x, z) || 1;
    out.set([z / r, 0, -x / r, -1], i * 4);
  }
  g.setAttribute('tangent', new THREE.BufferAttribute(out, 4));
}

const line = (r: N, at: number, half: number): N => r.sub(at).abs().smoothstep(half, half * 0.6);
