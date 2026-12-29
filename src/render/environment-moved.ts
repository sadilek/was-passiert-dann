import * as THREE from 'three/webgpu';
import type { N } from './engine-tsl.ts';
import { BEFORE } from './moving.ts';

/** Static room geometry lives on this layer, everything that moves on layer 0. */
export const ROOM_LAYER = 1;

interface Seen { mark: number; boxes: THREE.Box3[]; turn: number }

const _s = new THREE.Sphere();
const _v = new THREE.Vector3();
const _b = new THREE.Box3();
const _m = new THREE.Matrix4();
const EVERYWHERE = new THREE.Box3(new THREE.Vector3().setScalar(-50), new THREE.Vector3().setScalar(50));

/**
 * Notices as soon as anything that casts a shadow moves, appears or vanishes, and where: in a chain reaction most of the
 * table stands still, and only the shadows of what does not have to be worked out again.
 */
export class Watch {
  /** Boxes in world space around everything that has changed since the last look, before and after. */
  readonly changed: THREE.Box3[] = [];
  private seen = new Map<number, Seen>();
  private turn = 0;

  /**
   * @param time advances while shapes may change in shaders
   * @param step smaller movements do not show in a shadow (metres): a trembling needle must not cost a millisecond
   */
  look(scene: THREE.Scene, time: number, step: number): readonly THREE.Box3[] {
    const { changed, seen } = this;
    changed.length = 0;
    this.turn++;
    this.visit(scene, time, step);
    for (const [id, s] of seen) if (s.turn !== this.turn) {
      changed.push(...s.boxes);
      seen.delete(id);
    }
    return changed;
  }

  private visit(o: THREE.Object3D, time: number, step: number): void {
    if (!o.visible) return;
    const m = o as THREE.InstancedMesh;
    if (m.isMesh && (m.castShadow || m.userData['glassShadow'])) {
      const mark = markOf(m, time, step), old = this.seen.get(m.id);
      if (old) old.turn = this.turn;
      if (old?.mark !== mark) this.note(m, mark, old);
    }
    const { children } = o;
    for (let i = 0; i < children.length; i++) if (children[i]!.layers.mask !== 1 << ROOM_LAYER) this.visit(children[i]!, time, step);
  }

  private note(m: THREE.InstancedMesh, mark: number, old: Seen | undefined): void {
    const { changed } = this, boxes = m.isInstancedMesh ? boxesOf(m) : [boxOf(m)];
    // Of many scraps most have come to rest.
    const many = m.isInstancedMesh && old;
    boxes.forEach((b, i) => { if (!many || !old.boxes[i]?.equals(b)) changed.push(b); });
    old?.boxes.forEach((b, i) => { if (!many || !boxes[i]?.equals(b)) changed.push(b); });
    this.seen.set(m.id, { mark, boxes, turn: this.turn });
  }
}

const mix = (h: number, v: number): number => (h * 1.000931 + v * 7.31) % 1e9;

/** A number that stays the same as long as the shadow does. */
function markOf(m: THREE.InstancedMesh, time: number, step: number): number {
  let h = 1;
  const e = m.matrixWorld.elements;
  for (let i = 0; i < 15; i++) h = mix(h, Math.round(e[i]! / step) * (i + 1));
  if (m.isInstancedMesh) h = mix(h, m.instanceMatrix.version + m.count * 0.37);
  // Compressed files interleave their attributes, and then the version belongs to the shared buffer.
  const at = m.geometry.attributes['position'] as N;
  h = mix(h, at?.version ?? at?.data?.version ?? 0);
  if (m.morphTargetInfluences) for (const v of m.morphTargetInfluences) h = mix(h, v);
  // If the vertices come from the CPU all the same (moving.ts), their version has told already.
  if (shaped(m) && !m.geometry.attributes[BEFORE]) h = mix(h, time);
  return h;
}

/** Bent, shrunk or thrown about by its shader. */
function shaped(m: THREE.Mesh): boolean {
  const { positionNode, castShadowPositionNode } = m.material as N;
  return !!(positionNode || castShadowPositionNode);
}

function boxesOf(m: THREE.InstancedMesh): THREE.Box3[] {
  if (shaped(m)) return [EVERYWHERE.clone()]; // only the shader knows where
  if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
  const boxes: THREE.Box3[] = [];
  for (let i = 0; i < m.count; i++) {
    m.getMatrixAt(i, _m);
    _s.copy(m.geometry.boundingSphere!).applyMatrix4(_m.premultiply(m.matrixWorld));
    boxes.push(_s.getBoundingBox(new THREE.Box3()));
  }
  return boxes;
}

function boxOf(m: THREE.Mesh): THREE.Box3 {
  const g = m.geometry;
  const box = new THREE.Box3();
  if (g.attributes[BEFORE]) {
    // New vertices in every frame, and nobody keeps a sphere around them.
    const p = g.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0, by = Math.max(1, p.count >> 8); i < p.count; i += by) box.expandByPoint(_v.fromBufferAttribute(p, i));
    return box.applyMatrix4(m.matrixWorld).expandByScalar(0.015);
  }
  if (!g.boundingSphere) g.computeBoundingSphere();
  _s.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
  if (shaped(m)) {
    _s.radius = _s.radius * 1.15 + 0.01;
    return _s.getBoundingBox(box);
  }
  // A long thing lies tightly in its box as long as it is straight, a turned one in its sphere.
  if (!g.boundingBox) g.computeBoundingBox();
  return box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld).intersect(_s.getBoundingBox(_b));
}

/** What the textures of the table shadow cover, metres. A little more than the top so that its edges are inside. */
export const TABLE = new THREE.Vector2(2.72, 1.5);
const COLS = 34;
const ROWS = 19;
/** For the texels of the maps and the blur, metres. */
const SPARE = 0.012;

/** Squares of the table top (8 cm) on which the shadow has to be worked out again. */
export class Squares {
  readonly on = new Uint8Array(COLS * ROWS);
  private left = new Uint8Array(COLS * ROWS);
  empty = true;

  clear(): this {
    this.on.fill(0);
    this.empty = true;
    return this;
  }

  fill(): this {
    this.on.fill(1);
    this.empty = false;
    return this;
  }

  add(other: Squares): this {
    if (other.empty) return this;
    for (let i = 0; i < this.on.length; i++) this.on[i]! |= other.on[i]!;
    this.empty = false;
    return this;
  }

  /** Everything that a rectangle in metres touches: x → columns, z → rows. */
  mark(x0: number, z0: number, x1: number, z1: number): void {
    const c0 = cell(x0, TABLE.x, COLS), c1 = cell(x1, TABLE.x, COLS), r0 = cell(z0, TABLE.y, ROWS), r1 = cell(z1, TABLE.y, ROWS);
    if (c1 < 0 || r1 < 0 || c0 >= COLS || r0 >= ROWS) return;
    for (let r = Math.max(0, r0); r <= Math.min(ROWS - 1, r1); r++) this.on.fill(1, r * COLS + Math.max(0, c0), r * COLS + Math.min(COLS - 1, c1) + 1);
    this.empty = false;
  }

  /**
   * Marks where the shadow of a box may fall.
   * @param light direction in which it shines, or where the lamp hangs
   * @param radius of the filter around the light ray, metres. Always all of it: in the soft shadow of something tall a
   *   low thing also shows further away than its own shadow reaches.
   */
  cast(box: THREE.Box3, light: THREE.Vector3, lamp: boolean, radius: number): void {
    const { min, max } = box;
    const top = Math.max(0, max.y);
    const low = Math.max(0, min.y);
    /** From the lamp to the furthest corner. */
    const far = lamp ? Math.hypot(Math.max(Math.abs(min.x - light.x), Math.abs(max.x - light.x)), Math.max(Math.abs(min.z - light.z), Math.abs(max.z - light.z))) : 0;
    /** How far along the shadow of something at this height lies, per metre to the side of the lamp. */
    const along = (y: number): number => y / Math.max(0.05, lamp ? light.y - y : -light.y);
    const reach = lamp ? far : Math.hypot(light.x, light.z);
    // A disc across the ray becomes an ellipse on the table.
    const slant = radius / Math.max(0.2, lamp ? light.y / Math.hypot(far * (1 + along(top)), light.y) : -light.y);
    const [hx, hz] = lamp || reach < 1e-3 ? [1, 1] : [light.x / reach, light.z / reach];
    const mx = Math.hypot(slant * hx, radius * hz) + SPARE;
    const mz = Math.hypot(slant * hz, radius * hx) + SPARE;
    // Slice by slice, because a tall thing casts a long narrow shadow across many squares.
    const n = Math.min(40, Math.max(1, Math.ceil(((along(top) - along(low)) * reach) / 0.06)));
    for (let i = 0; i < n; i++) {
      const [a, b] = [along(low + ((top - low) * i) / n), along(low + ((top - low) * (i + 1)) / n)];
      const on = (v: number, k: number, from: number): number => v + (lamp ? v - from : from) * k;
      this.mark(
        Math.min(on(min.x, a, light.x), on(min.x, b, light.x)) - mx, Math.min(on(min.z, a, light.z), on(min.z, b, light.z)) - mz,
        Math.max(on(max.x, a, light.x), on(max.x, b, light.x)) + mx, Math.max(on(max.z, a, light.z), on(max.z, b, light.z)) + mz,
      );
    }
  }

  /** Hands out the marked squares as few rectangles, in parts of the table (0…1). */
  rects(give: (u0: number, v0: number, u1: number, v1: number) => void): void {
    const left = this.left;
    left.set(this.on);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!left[r * COLS + c]) continue;
      let c1 = c + 1;
      while (c1 < COLS && left[r * COLS + c1]) c1++;
      let r1 = r + 1;
      while (r1 < ROWS && full(left, r1 * COLS + c, r1 * COLS + c1)) r1++;
      for (let k = r; k < r1; k++) left.fill(0, k * COLS + c, k * COLS + c1);
      give(c / COLS, r / ROWS, c1 / COLS, r1 / ROWS);
    }
  }

  /** Part of the table that is marked, 0…1. */
  get share(): number {
    let n = 0;
    for (const v of this.on) n += v;
    return n / this.on.length;
  }
}

function full(left: Uint8Array, from: number, to: number): boolean {
  for (let i = from; i < to; i++) if (!left[i]) return false;
  return true;
}

const cell = (v: number, size: number, n: number): number => Math.floor((v / size + 0.5) * n);
