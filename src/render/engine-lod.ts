import * as THREE from 'three/webgpu';
import { keepShapes } from './engine-device.ts';

/** What the worker gets: one mesh of a model, in metres. */
export interface Fine { id: number; index: Uint32Array; pos: Float32Array; attr: Float32Array; shiny: boolean }
export interface Coarse { id: number; near: Uint16Array | Uint32Array; far: Uint16Array | Uint32Array; shadow: Uint16Array | Uint32Array }

/** The same vertices with fewer triangles. */
interface Family { full: THREE.BufferGeometry; near?: THREE.BufferGeometry; far?: THREE.BufferGeometry; shadow?: THREE.BufferGeometry }

/** Deviation in pixels from which on one could see it. */
const SEEN = 0.75;
const OFF = { near: 0.0004, far: 0.0008 };
/** Cords, wicks and the like are bent and burnt vertex by vertex (see pipeline/tablet/modell.ts). */
const WHOLE = /^(schnur|lunte|docht|zuendholz|seil|haut)/;

const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

/**
 * Triangles are what a tablet runs out of first: half a million in the picture, and the same parts once more in each of
 * the two shadow maps. A model is made to be looked at from up close. From the usual distance half of its triangles do,
 * and a sixth for a shadow. A worker thins them out while the game already runs; until then the full model is drawn.
 */
export class Coarser {
  private families = new WeakMap<THREE.BufferGeometry, Family>();
  private waiting = new Map<number, Family>();
  private worker: Worker | null = null;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private next = 0;
  /** The meshes of this frame that have something to choose from. */
  private list: { mesh: THREE.Mesh; family: Family }[] = [];

  /** Starts with a model that has just been loaded. */
  add(model: THREE.Object3D): void {
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const g = m.geometry;
      const { position, normal, uv } = g.attributes;
      if (!g.index || !position || g.index.count < 900 || g.groups.length || this.families.has(g)) return;
      for (let p: THREE.Object3D | null = m; p; p = p.parent) if (WHOLE.test(p.name)) return;
      const n = position.count;
      const pos = new Float32Array(n * 3);
      const attr = new Float32Array(n * 5);
      for (let i = 0; i < n; i++) {
        _v.fromBufferAttribute(position as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3);
        if (normal) _v.fromBufferAttribute(normal as THREE.BufferAttribute, i).toArray(attr, i * 5);
        if (uv) attr.set([uv.getX(i), uv.getY(i)], i * 5 + 3);
      }
      const s = m.material as THREE.MeshStandardMaterial;
      const family: Family = { full: g };
      const id = this.next++;
      this.families.set(g, family);
      this.waiting.set(id, family);
      const index = Uint32Array.from(g.index.array);
      this.start().postMessage({ id, index, pos, attr, shiny: s.metalness > 0.5 || s.roughness < 0.35 } satisfies Fine, [index.buffer, pos.buffer, attr.buffer]);
    });
  }

  private start(): Worker {
    clearTimeout(this.idle);
    if (this.worker) return this.worker;
    const w = (this.worker = new Worker(new URL('./engine-lod.worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = ({ data }: MessageEvent<Coarse>) => {
      const f = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (f) for (const k of ['near', 'far', 'shadow'] as const) {
        const g = new THREE.BufferGeometry();
        g.attributes = f.full.attributes; // the very same object: whatever is added there later belongs to this one as well
        g.setIndex(new THREE.BufferAttribute(data[k], 1));
        if (!f.full.boundingSphere) f.full.computeBoundingSphere();
        g.boundingSphere = f.full.boundingSphere;
        g.boundingBox = f.full.boundingBox;
        f[k] = g;
        this.families.set(g, f);
        keepShapes(g);
      }
      if (!this.waiting.size) this.idle = setTimeout(() => this.stop(), 5000);
    };
    // Without it the game only needs a little more of the graphics card.
    w.onerror = () => this.stop();
    return w;
  }

  private stop(): void {
    this.worker?.terminate();
    this.worker = null;
    this.waiting.clear();
  }

  get busy(): boolean {
    return this.waiting.size > 0;
  }

  /** Before each frame: chooses by distance. @param height of the picture in pixels */
  choose(roots: Iterable<THREE.Object3D>, camera: THREE.PerspectiveCamera, height: number): void {
    this.list.length = 0;
    const eye = _s.setFromMatrixPosition(camera.matrixWorld);
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height; // metres, one metre away
    for (const root of roots) root.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      const family = m.isMesh ? this.families.get(m.geometry) : undefined;
      if (!family?.far || !family.near) return;
      // Shaped by a shader: what is flat now may bend in a moment.
      const { positionNode } = m.material as THREE.MeshStandardNodeMaterial;
      if (positionNode) return void (m.geometry = family.full);
      this.list.push({ mesh: m, family });
      const sphere = family.full.boundingSphere!;
      const e = m.matrixWorld;
      const d = Math.max(0.05, _v.copy(sphere.center).applyMatrix4(e).distanceTo(eye) - sphere.radius * e.getMaxScaleOnAxis());
      // Coming closer it changes at once, going away a little later, so that it never flips back and forth.
      const seen = (off: number, g: THREE.BufferGeometry): boolean => off / (d * pixel) < SEEN * (m.geometry === g ? 1.1 : 0.95);
      m.geometry = seen(OFF.far, family.far) ? family.far : seen(OFF.near, family.near) || m.geometry === family.far ? family.near : family.full;
    });
  }

  /** Draws something with the triangles for shadows. */
  forShadows<R>(draw: () => R): R {
    const { list } = this;
    const before = list.map(({ mesh }) => mesh.geometry);
    for (const { mesh, family } of list) mesh.geometry = family.shadow!;
    try {
      return draw();
    } finally {
      list.forEach(({ mesh }, i) => { mesh.geometry = before[i]!; });
    }
  }

  dispose(): void {
    this.stop();
    this.list.length = 0;
    this.families = new WeakMap();
  }
}
