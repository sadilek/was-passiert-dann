import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import * as THREE from 'three/webgpu';
import type { LightPool } from './engine-lights.ts';
import type { BodyRef, Params, PartInstance, SimEvent, SimWorld } from '../sim/index.ts';

/** What a view may use from the engine. See src/render/README.md. */
export interface ViewContext {
  /**
   * Parent for everything that moves on its own. Usually the scene; for the ghost and for icons it is a group that is
   * moved as a whole, so use `add()`/`attach()` and nothing scene-specific.
   */
  scene: THREE.Scene;
  /** Loads public/models/parts/<file>.glb once and returns a clone; null if the file does not exist. */
  loadModel(file: string): Promise<THREE.Group | null>;
  /** Effect clock in seconds, for idle animation. Slows down with slow motion and stops with the simulation. */
  now(): number;
  /** The same clock as a TSL uniform (float), for animated materials. */
  time: Uniform<number>;
  /** Small moving lights for flames, lamps and explosions. */
  lights: Pick<LightPool, 'acquire' | 'flash'>;
  /** Camera shake. strength 1 = a firecracker next to the camera. Explosions already shake by themselves. */
  shake(at: { x: number; y: number; z: number }, strength: number): void;
  /** True for the ghost under the pointer and for icons: no sound, no lights, no running effects. */
  preview: boolean;
  /** Multiply particle counts by this (0.35 on low quality … 1.4 on ultra). Ask again whenever you emit. */
  detail(): number;
  /** True under the open dome, where things may leave the room upwards. */
  openSky?(): boolean;
}

export type Uniform<X> = any & { value: X };

/**
 * Visual counterpart of one PartInstance. The default implementation loads `<partId>.glb` and drives every node whose
 * name equals a sim body name. Everything else in the GLB is static and moves with the part.
 * Override hooks in src/render/views/<id>.ts for flames, belts, ropes and so on, and register the class there.
 */
export class PartView {
  /** In world space; children are positioned relative to the part pose. */
  readonly group = new THREE.Group();
  /** The player has selected this part while building. Set by the engine before every `update()`. */
  chosen = false;
  protected nodes = new Map<string, THREE.Object3D>();
  /** Body pose → node pose offset, captured once so that the GLB can use any pivot. */
  protected offsets = new Map<string, THREE.Matrix4>();

  constructor(protected ctx: ViewContext, public partId: string, public params: Params) {}

  /** Turn of the part in its inventory picture, degrees: for parts whose good side is not in front. */
  readonly iconYaw: number = 0;

  /** GLB file name without extension. Override when a param selects a variant. */
  modelFile(): string {
    return this.partId;
  }

  async load(part: PartInstance): Promise<void> {
    const model = await this.ctx.loadModel(this.modelFile());
    this.placeRoot(part);
    if (model) this.group.add(model);
    else this.group.add(...fallbackMeshes(part));
    this.group.traverse((o) => {
      if (part.bodies.has(o.name) && o.name !== 'root') this.nodes.set(o.name, o);
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
    });
    this.group.updateMatrixWorld(true);
    for (const [name, node] of this.nodes) {
      const b = part.bodies.get(name)!;
      const inv = poseMatrix(b, 1).clone().invert();
      this.offsets.set(name, inv.multiply(node.matrixWorld));
      this.ctx.scene.attach(node);
      node.matrixAutoUpdate = false;
    }
  }

  /**
   * Called every rendered frame. alpha interpolates between the previous and the current tick; dt is effect time in
   * seconds (0 while the simulation stands still, a quarter in quarter speed).
   */
  update(part: PartInstance, alpha: number, _dt: number, _world: SimWorld): void {
    this.placeRoot(part);
    for (const [name, node] of this.nodes) {
      const b = part.bodies.get(name)!;
      node.visible = b.alive;
      if (!b.alive) continue;
      node.matrix.copy(poseMatrix(b, alpha)).multiply(this.offsets.get(name)!);
      node.matrixWorldNeedsUpdate = true;
    }
  }

  /** Sim events of this part (impact, ignite, ring …) for one-shot effects. */
  onEvent(_e: SimEvent, _part: PartInstance): void {}

  /** All top-level objects of this view (static group and simulated nodes), e.g. for picking and outlines. */
  objects(): THREE.Object3D[] {
    return [this.group, ...this.nodes.values()];
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const n of this.nodes.values()) n.removeFromParent();
  }

  private placeRoot(part: PartInstance): void {
    this.group.position.set(part.pos.x, part.pos.y, part.pos.z);
    this.group.quaternion.set(part.rot.x, part.rot.y, part.rot.z, part.rot.w);
  }
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);

/** Interpolated world matrix of a sim body. Returns a shared matrix: clone it if you keep it. */
export function poseMatrix(b: BodyRef, alpha: number): THREE.Matrix4 {
  const t = b.alive ? b.rb.translation() : b.prevPos;
  const r = b.alive ? b.rb.rotation() : b.prevRot;
  _p.set(b.prevPos.x, b.prevPos.y, b.prevPos.z).lerp(_p2.set(t.x, t.y, t.z), alpha);
  _q.set(b.prevRot.x, b.prevRot.y, b.prevRot.z, b.prevRot.w).slerp(_q2.set(r.x, r.y, r.z, r.w), alpha);
  return _m.compose(_p, _q, _one);
}

const COLORS: Record<string, number> = {
  holz: 0xb98552, metall: 0xc9a24a, stahl: 0x9aa3ab, glas: 0x88c8e8, gummi: 0xc8443a, stein: 0x8a8a86, stoff: 0x5a78a8,
  papier: 0xe8e0cc, plastik: 0xe8e4da, eis: 0xb8e4f4,
};

/** Placeholder geometry straight from the colliders, so that a part is playable before its model exists. */
function fallbackMeshes(part: PartInstance): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const base = new THREE.Matrix4().compose(
    new THREE.Vector3(part.pos.x, part.pos.y, part.pos.z),
    new THREE.Quaternion(part.rot.x, part.rot.y, part.rot.z, part.rot.w), _one,
  ).invert();
  for (const b of part.bodies.values()) {
    const g = new THREE.Group();
    g.name = b.name;
    poseMatrix(b, 1).clone().premultiply(base).decompose(g.position, g.quaternion, g.scale);
    for (let i = 0; i < b.rb.numColliders(); i++) {
      const c = b.rb.collider(i);
      const info = part.bodies && c;
      if (!info || c.isSensor()) continue;
      const geo = shapeGeometry(c);
      if (!geo) continue;
      const mat = new THREE.MeshStandardMaterial({ color: COLORS['holz'], roughness: 0.6 });
      const m = new THREE.Mesh(geo, mat);
      const t = c.translationWrtParent();
      const r = c.rotationWrtParent();
      if (t) m.position.set(t.x, t.y, t.z);
      if (r) m.quaternion.set(r.x, r.y, r.z, r.w);
      g.add(m);
    }
    out.push(g);
  }
  return out;
}

function shapeGeometry(c: ReturnType<BodyRef['rb']['collider']>): THREE.BufferGeometry | null {
  const kind = c.shapeType();
  const s = c.shape as unknown as Record<string, unknown>;
  const he = s['halfExtents'] as { x: number; y: number; z: number } | undefined;
  const r = (s['radius'] as number | undefined) ?? 0;
  const br = (s['borderRadius'] as number | undefined) ?? 0;
  const hh = s['halfHeight'] as number | undefined;
  if (he) return new THREE.BoxGeometry(2 * (he.x + br), 2 * (he.y + br), 2 * (he.z + br));
  if (kind === RAPIER.ShapeType.ConvexPolyhedron || kind === RAPIER.ShapeType.RoundConvexPolyhedron) {
    const v = s['vertices'] as Float32Array;
    return new ConvexGeometry(Array.from({ length: v.length / 3 }, (_, i) => new THREE.Vector3(v[3 * i], v[3 * i + 1], v[3 * i + 2])));
  }
  if (s['vertices']) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s['vertices'] as Float32Array), 3));
    if (s['indices']) g.setIndex(new THREE.BufferAttribute(new Uint32Array(s['indices'] as Uint32Array), 1));
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    return flat;
  }
  if (hh !== undefined && (kind === RAPIER.ShapeType.Cone || kind === RAPIER.ShapeType.RoundCone)) return new THREE.ConeGeometry(r + br, 2 * (hh + br), 32);
  if (hh !== undefined && kind === RAPIER.ShapeType.Capsule) return new THREE.CapsuleGeometry(r, 2 * hh, 12, 32);
  if (hh !== undefined) return new THREE.CylinderGeometry(r + br, r + br, 2 * (hh + br), 32);
  if (r) return new THREE.SphereGeometry(r, 32, 24);
  return null;
}
