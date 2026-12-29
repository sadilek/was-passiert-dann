import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent } from '../../sim/index.ts';
import { ownMaterial } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { Springs, subdivide } from '../moving.ts';
import { MechanikView, Wobble } from './mechanik.ts';

/** Same numbers as in pipeline/parts/b_wippe.py. */
const H = 0.1;
const SKIN = 0.0815;
const BELLOWS = [0.02, 0.0885] as const;
const SPRINGS = 20;
/** Share of the dent that reaches the hem and stretches the springs. */
const HEM = 0.12;

/** Trampoline: the hoop is tilted by `neigung`, the bellows follow; a hit dents the skin, which rings out on its springs. */
export class TrampolinView extends MechanikView {
  private springs!: Springs;
  private dent = new Wobble(6.5, 4.5);
  private tilt = 0;
  /** Middle of the dent on the skin, its depth now and in the previous frame. */
  private u = { at: T.uniform(new THREE.Vector2()), depth: T.uniform(0), before: T.uniform(0) };
  private owned: (THREE.Material | THREE.BufferGeometry)[] = [];

  protected override build(part: PartInstance): void {
    this.tilt = ((part.params['neigung'] as number) * Math.PI) / 180;
    const hoop = this.joint('rahmen');
    const skin = this.joint('haut');
    hoop.rotation.z = skin.rotation.z = -this.tilt;
    this.springs = new Springs({ count: SPRINGS, r: 0.0026, wire: 0.00042, turns: 8, per: 9, sides: 5 });
    hoop.add(this.springs.mesh);
    skin.traverse((o) => (o as THREE.Mesh).isMesh && this.stretch(o as THREE.Mesh, skin));
    this.find('balg')?.traverse((o) => (o as THREE.Mesh).isMesh && this.bend(o as THREE.Mesh));
    this.animate(part, 1, 0);
  }

  protected override event(e: SimEvent): void {
    if (e.type !== 'bounce') return;
    const p = this.local(e.pos);
    const c = Math.cos(this.tilt);
    const s = Math.sin(this.tilt);
    this.u.at.value.set(p.x * c - (p.y - H) * s, p.z).clampLength(0, SKIN * 0.7);
    this.dent.reset();
    // The ball has just left again: the skin starts at its deepest point and swings up behind it.
    this.dent.x = Math.min(0.028, 0.004 + 0.0085 * e.strength);
  }

  protected override animate(part: PartInstance, _alpha: number, dt: number): void {
    if (part.state['hits'] === 0) this.dent.reset();
    this.u.before.value = this.u.depth.value;
    const d = (this.u.depth.value = this.dent.x);
    this.dent.step(dt);
    for (let i = 0; i < SPRINGS; i++) {
      const a = (2 * Math.PI * (i + 0.5)) / SPRINGS;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      this.springs.set(i, [0.1095 * c, -0.003, 0.1095 * s], [0.0885 * c, 0.0004 - HEM * d, 0.0885 * s], 0.0012, 0.0012);
    }
    this.springs.commit();
  }

  /** Dent in the vertex shader. The file is quantized, so vertices are first brought to metres around the joint. */
  private stretch(mesh: THREE.Mesh, joint: THREE.Object3D): void {
    joint.updateWorldMatrix(true, true);
    const m = joint.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    const scale = new THREE.Vector3().setFromMatrixScale(m);
    const move = new THREE.Vector3().setFromMatrixPosition(m);
    const fine = subdivide(mesh.geometry, scale, 0.015);
    if (fine !== mesh.geometry) this.owned.push((mesh.geometry = fine));
    const mat = ownMaterial(mesh);
    const { at, depth, before } = this.u;
    /** Depth 0…1 at a point (metres) of the skin. */
    const shape = (p: N): N => {
      const edge = T.float(1).sub(p.dot(p).div(SKIN * SKIN)).max(0);
      const near = p.sub(at);
      return near.dot(near).div(-2 * 0.026 ** 2).exp().mul(edge.sqrt()).mul(0.62).add(edge.mul(1 - 0.62 - HEM)).add(HEM);
    };
    mat.positionNode = T.Fn(() => {
      const p = T.positionGeometry.mul(T.vec3(...scale.toArray())).add(T.vec3(...move.toArray())).xz;
      const d = shape(p);
      const e = 0.002;
      const slope = T.vec2(shape(p.add(T.vec2(e, 0))).sub(d), shape(p.add(T.vec2(0, e))).sub(d)).mul(depth.div(e));
      const n = T.normalLocal;
      n.assign(T.vec3(n.x.add(n.y.mul(slope.x)), n.y, n.z.add(n.y.mul(slope.y))).normalize());
      T.positionPrevious.assign(T.positionGeometry.sub(T.vec3(0, d.mul(before).div(scale.y), 0)));
      return T.positionGeometry.sub(T.vec3(0, d.mul(depth).div(scale.y), 0));
    })();
    this.owned.push(mat);
  }

  /** The bellows are modelled upright; every fold turns by its share of the tilt. */
  private bend(mesh: THREE.Mesh): void {
    if (!this.tilt) return;
    const geo = mesh.geometry.clone();
    this.group.updateMatrixWorld(true);
    const m = this.group.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    const back = m.clone().invert();
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const nb = new THREE.Matrix3().getNormalMatrix(back);
    const { position, normal } = geo.attributes as { position: THREE.BufferAttribute; normal: THREE.BufferAttribute };
    const pos = new Float32Array(position.count * 3);
    const nor = new Float32Array(position.count * 3);
    const v = new THREE.Vector3();
    const [y0, y1] = BELLOWS;
    const axis = new THREE.Vector3(0, 0, 1);
    const top = new THREE.Vector3(0, y1 - H, 0).applyAxisAngle(axis, -this.tilt);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(m);
      const t = (v.y - y0) / (y1 - y0);
      v.y = 0;
      v.applyAxisAngle(axis, -this.tilt * t);
      v.x += top.x * t;
      v.y += y0 + (top.y + H - y0) * t;
      v.applyMatrix4(back).toArray(pos, i * 3);
      v.fromBufferAttribute(normal, i).applyMatrix3(nm).applyAxisAngle(axis, -this.tilt * t).applyMatrix3(nb).normalize().toArray(nor, i * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    mesh.geometry = geo;
    this.owned.push(geo);
  }

  override dispose(): void {
    this.springs?.dispose();
    for (const x of this.owned) x.dispose();
    super.dispose();
  }
}
