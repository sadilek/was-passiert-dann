import * as THREE from 'three/webgpu';
import { TABLE } from '../../sim/constants.ts';
import { add, qInv, qRot, sub, v3 } from '../../sim/math.ts';
import type { PartInstance, SimWorld, V3 } from '../../sim/index.ts';
import type { ViewContext } from '../view.ts';

/**
 * Posts under floating tracks. Decoration only: the simulation knows nothing about them. A post stands on the table or on a
 * top that is meant to carry things, never in or through another part; if a spot is taken, the next one is tried.
 */
export interface Spot {
  /** Part-local. `unter`: point on the underside of the track. `muffe`: axis and height of a sleeve in the model. */
  at: V3;
  kind: 'unter' | 'muffe' | 'ausleger';
  /** Normal of the track at `unter`/`ausleger`; up if missing. */
  n?: V3;
  /** `ausleger`: the post stands this far beside the track (part-local direction). */
  arm?: V3;
  /** `muffe`: the post ends inside the model instead of showing a knob above the sleeve. */
  blind?: boolean;
}
/** Spots in order of preference; the first free one is used. */
export type Need = Spot[];

const FOOT = 0.0225;
const SHAFT = 0.006;
/** Height of the track above the joint of the head. */
const HEAD = 0.011;
/** Below this gap the track simply rests on what is there. */
const REST = 0.005;
/** Below this gap a turned spacer replaces the post. */
const LOW = 0.044;

interface Bar { x: number; z: number; y: number }

function boxesOf(p: PartInstance): { c: V3; h: V3; inv: ReturnType<typeof qInv> }[] {
  const inv = qInv(p.rot);
  return p.def.bounds(p.params).map((b) => ({ c: add(p.pos, qRot(p.rot, v3(...b.c))), h: v3(...b.h), inv }));
}

/** Everything a post of radius r at (x, z) would meet, as height ranges. */
function meets(world: SimWorld, self: string, at: Bar, r: number): { part: PartInstance; y0: number; y1: number }[] {
  const out: { part: PartInstance; y0: number; y1: number }[] = [];
  for (const part of world.parts.values()) {
    if (part.id === self) continue;
    for (const { c, h, inv } of boxesOf(part)) {
      const d = qRot(inv, v3(at.x - c.x, 0, at.z - c.z));
      const dx = Math.max(0, Math.abs(d.x) - h.x);
      const dz = Math.max(0, Math.abs(d.z) - h.z);
      if (dx * dx + dz * dz < r * r) out.push({ part, y0: c.y - h.y, y1: c.y + h.y });
    }
  }
  return out;
}

/** Height of the surface on which a post below `at` can stand; null if something is in the way. */
export function ground(world: SimWorld, self: string, at: Bar): number | null {
  const hit = meets(world, self, at, SHAFT).filter((m) => m.y0 < at.y - 0.002);
  let y = 0;
  let on: PartInstance | null = null;
  for (const m of hit) if (m.y1 > y) [y, on] = [m.y1, m.part];
  if (y > at.y - REST && on) return Math.abs(y - at.y) < 0.02 && carries(on, at, y) ? y : null;
  // Only blocks and cabinets carry posts, not the belt of a conveyor or the slots of a toaster.
  if (on && (!carries(on, at, y) || on.def.category !== 'bau')) return null;
  if (!on && (Math.abs(at.x) > TABLE.hx - FOOT || Math.abs(at.z) > TABLE.hz - FOOT)) return null;
  // The foot is wider than the post: nothing else may stand where it goes.
  const wide = meets(world, self, at, at.y - y < LOW ? 0.016 : FOOT);
  return wide.some((m) => m.part !== on && m.y1 > y + 0.001 && m.y0 < Math.min(at.y, y + 0.02)) ? null : y;
}

function carries(p: PartInstance, at: Bar, y: number): boolean {
  const q = qRot(qInv(p.rot), sub(v3(at.x, y, at.z), p.pos));
  return (p.def.supports?.(p.params) ?? []).some((s) => !s.only && Math.abs(s.y - q.y) < 0.003
    && Math.abs(q.x - s.x) < s.hx - FOOT + 0.004 && Math.abs(q.z - s.z) < s.hz - FOOT + 0.004);
}

/** True if a track of another part continues at this part-local point, so that the end needs no post of its own. */
export function continues(world: SimWorld, part: PartInstance, end: V3): boolean {
  const p = add(part.pos, qRot(part.rot, end));
  return meets(world, part.id, p, 0.001).some((m) => m.part.def.category === 'bahn' && m.y0 < p.y + 0.02 && m.y1 > p.y - 0.02);
}

/** Pieces of stuetze.glb in the order in which they lie side by side in the file, 0.1 apart. */
const PIECES = ['fuss', 'schaft', 'huelse', 'muffe', 'kopf', 'pfanne', 'spule', 'knauf', 'ausleger'] as const;
type Kit = Record<string, THREE.BufferGeometry>;
/** Per material of the loaded file: after a lost graphics device the engine loads the file anew, and the old textures are gone. */
const kits = new WeakMap<THREE.Material, { parts: Kit; material: THREE.Material }>();

/** The kit is one GLB whose meshes are copied into one mesh per view; plain floats, because quantised ones cannot be moved. */
function loadKit(ctx: ViewContext): Promise<{ parts: Kit; material: THREE.Material } | null> {
  return ctx.loadModel('stuetze').then((g) => {
    if (!g) return null;
    let first: THREE.Material | undefined;
    g.traverse((o) => { first ??= (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).material as THREE.Material : undefined; });
    const known = first && kits.get(first);
    if (known) return known;
    g.updateMatrixWorld(true);
    const parts: Kit = {};
    let material: THREE.Material | null = null;
    PIECES.forEach((name, i) => {
      g.getObjectByName(name)?.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || parts[name]) return;
        material = m.material as THREE.Material;
        const geo = new THREE.BufferGeometry();
        for (const [key, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
          const a = m.geometry.getAttribute(key);
          const f = new Float32Array(a.count * size);
          for (let j = 0; j < a.count; j++) for (let k = 0; k < size; k++) f[j * size + k] = a.getComponent(j, k);
          geo.setAttribute(key, new THREE.BufferAttribute(f, size));
        }
        geo.setIndex(m.geometry.index);
        parts[name] = geo.applyMatrix4(m.matrixWorld).translate(-0.1 * i, 0, 0);
      });
    });
    if (!material || !first) return null;
    const kit = { parts, material };
    kits.set(first, kit);
    return kit;
  });
}

interface Piece { name: string; m: THREE.Matrix4 }
const M = (x: number, y: number, z: number, sy = 1, q?: THREE.Quaternion): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q ?? new THREE.Quaternion(), new THREE.Vector3(1, sy, 1));
const Y = new THREE.Vector3(0, 1, 0);

/** Pieces of one post, part-local; `floor` is the part-local height of the surface it stands on. */
export function pieces(s: Spot, floor: number): Piece[] {
  const { x, y, z } = s.at;
  const out: Piece[] = [];
  const pole = (px: number, pz: number, top: number) => {
    const h = top - floor;
    out.push({ name: 'fuss', m: M(px, floor, pz) });
    out.push({ name: 'schaft', m: M(px, floor + 0.012, pz, (h - 0.012) / 0.2) });
    if (h > 0.12) {
      const sleeve = Math.min(h * 0.55, h - 0.06);
      out.push({ name: 'huelse', m: M(px, floor + 0.012, pz, (sleeve - 0.012) / 0.2) }, { name: 'muffe', m: M(px, floor + sleeve, pz) });
    }
  };
  if (s.kind === 'muffe') {
    pole(x, z, s.blind ? y : y + 0.016);
    if (!s.blind) out.push({ name: 'knauf', m: M(x, y + 0.016, z) });
    return out;
  }
  const gap = y - floor;
  if (gap < REST) return out;
  if (gap < LOW && s.kind === 'unter') return [{ name: 'spule', m: M(x, floor, z, (gap + 0.0012) / 0.02) }];
  const n = new THREE.Vector3(s.n?.x ?? 0, s.n?.y ?? 1, s.n?.z ?? 0).normalize();
  const tilt = new THREE.Quaternion().setFromUnitVectors(Y, n);
  const j = new THREE.Vector3(x, y, z).addScaledVector(n, -HEAD);
  if (s.kind === 'ausleger') {
    const arm = new THREE.Vector3(s.arm!.x, 0, s.arm!.z);
    const turn = new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(arm.x, arm.z));
    j.add(arm);
    pole(j.x, j.z, j.y + 0.012);
    out.push({ name: 'ausleger', m: M(j.x, j.y, j.z, 1, tilt.clone().multiply(turn)) }, { name: 'knauf', m: M(j.x, j.y + 0.012, j.z) });
    return out;
  }
  pole(j.x, j.z, j.y - 0.004);
  out.push({ name: 'pfanne', m: M(j.x, j.y, j.z) }, { name: 'kopf', m: M(j.x, j.y, j.z, 1, tilt) });
  return out;
}

/** The posts of one view as a single mesh. */
export class Posts {
  readonly mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>();
  private kit: Awaited<ReturnType<typeof loadKit>> = null;
  private key = '';
  private seen: SimWorld | null = null;

  constructor(private needs: (part: PartInstance, world: SimWorld) => Need[]) {
    this.mesh.name = 'Stützen';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  async load(ctx: ViewContext): Promise<void> {
    this.kit = await loadKit(ctx);
    if (!this.kit) return;
    this.mesh.material = this.kit.material;
    this.mesh.geometry = merge(this.kit.parts, [{ name: 'fuss', m: new THREE.Matrix4() }]);
  }

  /** Cheap to call every frame: works only when the layout has changed. */
  update(part: PartInstance, world: SimWorld): void {
    if (world === this.seen || !this.kit) return;
    this.seen = world;
    const list: Piece[] = [];
    for (const need of this.needs(part, world)) {
      for (const s of need) {
        const top = s.arm ? add(s.at, s.arm) : s.at;
        const w = add(part.pos, qRot(part.rot, top));
        const y = ground(world, part.id, w);
        if (y === null) continue;
        // An arm needs room for its foot and joint; right above the table the track does without.
        if (s.kind === 'ausleger' && w.y - y < 0.05) continue;
        list.push(...pieces(s, y - part.pos.y));
        break;
      }
    }
    const key = list.map((p) => `${p.name}:${p.m.elements.map((e) => e.toFixed(4)).join()}`).join('|');
    if (key === this.key) return;
    this.key = key;
    this.mesh.visible = list.length > 0;
    if (!list.length) return;
    this.mesh.geometry.dispose();
    this.mesh.geometry = merge(this.kit.parts, list);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

function merge(kit: Kit, list: Piece[]): THREE.BufferGeometry {
  const used = list.filter((p) => kit[p.name]);
  const nv = used.reduce((n, p) => n + kit[p.name]!.getAttribute('position').count, 0);
  const ni = used.reduce((n, p) => n + kit[p.name]!.index!.count, 0);
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  const index = new Uint32Array(ni);
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let o = 0;
  let k = 0;
  for (const p of used) {
    const g = kit[p.name]!;
    const [gp, gn, gu] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')];
    nm.getNormalMatrix(p.m);
    for (let i = 0; i < gp.count; i++) {
      v.fromBufferAttribute(gp, i).applyMatrix4(p.m).toArray(pos, (o + i) * 3);
      v.fromBufferAttribute(gn, i).applyMatrix3(nm).normalize().toArray(nor, (o + i) * 3);
      uv[(o + i) * 2] = gu.getX(i);
      uv[(o + i) * 2 + 1] = gu.getY(i);
    }
    for (let i = 0; i < g.index!.count; i++) index[k++] = g.index!.getX(i) + o;
    o += gp.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}
