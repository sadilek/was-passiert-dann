import * as THREE from 'three/webgpu';
import type { N } from './engine-tsl.ts';

/** Has three write its usual shaders for shadows on Android as well, see engine-compare.ts. Call it before anything is drawn. */
export function trustCompare(renderer: THREE.WebGPURenderer): void {
  const known = (renderer.backend as N)._compatibility;
  if (known) known[THREE.Compatibility.TEXTURE_COMPARE] = true;
}

/** What every WebGPU device has to offer. The tablet offers no more (docs/IPAD.md), so nobody may ask for more. */
const LIMIT = 16;
/** From here on the next feature of a material could be the one that breaks it. */
const TIGHT = 14;

export interface Usage { textures: number; samplers: number; name: string }

/**
 * Development only: counts textures and samplers of every shader that is built, and warns before a material gets close
 * to the limit. Beyond it the pipeline fails with a validation error, on every device.
 */
export function watchLimits(renderer: THREE.WebGPURenderer): () => Usage {
  const { device } = renderer.backend as N;
  const most: Usage = { textures: 0, samplers: 0, name: '' };
  if (!device) return () => most;
  const groups = new WeakMap<object, { textures: number[]; samplers: number[] }>();
  const layouts = new WeakMap<object, { textures: number; samplers: number }>();
  const { createBindGroupLayout, createPipelineLayout, createRenderPipeline, createRenderPipelineAsync } = device;
  device.createBindGroupLayout = (d: { entries: Iterable<{ visibility: number; texture?: unknown; sampler?: unknown }> }) => {
    const layout = createBindGroupLayout.call(device, d);
    const stages = [1, 2]; // GPUShaderStage.VERTEX, FRAGMENT
    const count = (kind: 'texture' | 'sampler'): number[] => stages.map((s) => [...d.entries].filter((e) => e[kind] && e.visibility & s).length);
    groups.set(layout, { textures: count('texture'), samplers: count('sampler') });
    return layout;
  };
  device.createPipelineLayout = (d: { bindGroupLayouts: Iterable<object> }) => {
    const layout = createPipelineLayout.call(device, d);
    const all = [...d.bindGroupLayouts].map((g) => groups.get(g)).filter((g) => g !== undefined);
    const sum = (kind: 'textures' | 'samplers'): number => Math.max(...[0, 1].map((s) => all.reduce((a, g) => a + g[kind][s]!, 0)));
    layouts.set(layout, { textures: sum('textures'), samplers: sum('samplers') });
    return layout;
  };
  const seen = new Set<string>();
  const check = (d: { label?: string; layout: object }): void => {
    const u = layouts.get(d.layout);
    if (!u) return;
    const name = (d.label ?? '?').replace(/^renderPipeline_|_\d+$/g, '');
    if (Math.max(u.textures, u.samplers) > Math.max(most.textures, most.samplers)) Object.assign(most, u, { name });
    if (Math.max(u.textures, u.samplers) > TIGHT && !seen.has(name)) {
      seen.add(name);
      console.warn(`[render] „${name}“ braucht ${u.textures} Texturen und ${u.samplers} Sampler, erlaubt sind je ${LIMIT}`);
    }
  };
  device.createRenderPipeline = (d: { layout: object }) => {
    check(d);
    return createRenderPipeline.call(device, d);
  };
  device.createRenderPipelineAsync = (d: { layout: object }) => {
    check(d);
    return createRenderPipelineAsync.call(device, d);
  };
  return () => ({ ...most });
}

/**
 * Resolves when the graphics card has caught up. WebKit keeps about a megabyte in the graphics process for every submit()
 * that is not finished yet, and for some seconds after that, and iPadOS ends the process at 300 MB. So whoever draws many
 * things in a row, as loading a room does, waits in between.
 */
export async function settled(renderer: THREE.WebGPURenderer): Promise<void> {
  await ((renderer.backend as N).device as GPUDevice | undefined)?.queue.onSubmittedWorkDone();
}

/** Bytes per pixel, or per 4×4 block for compressed formats. */
function bytesOf(format: string): { size: number; block: number } {
  if (/^bc[14]-|^etc2-rgb8|^eac-r11/.test(format)) return { size: 8, block: 4 };
  if (/^(bc|etc2|eac|astc-4x4)/.test(format)) return { size: 16, block: 4 };
  const astc = /^astc-(\d+)x/.exec(format);
  if (astc) return { size: 16, block: Number(astc[1]) };
  if (/^(rgb9e5|rg11b10|rgb10a2|depth24|depth32float$)/.test(format)) return { size: 4, block: 1 };
  if (format === 'depth32float-stencil8') return { size: 8, block: 1 };
  if (format === 'depth16unorm') return { size: 2, block: 1 };
  const m = /^(rgba|bgra|rg|r)(8|16|32)/.exec(format);
  return { size: m ? (m[1]!.length * Number(m[2])) / 8 : 4, block: 1 };
}

export interface Speicher {
  /** Megabytes on the graphics card. */
  gesamt: number;
  texturen: number;
  /** Pictures that are rendered into: passes, shadow maps, multisampling. Part of `texturen`. */
  zwischenbilder: number;
  puffer: number;
  /** Megabytes of JavaScript heap; 0 where the browser does not tell (Safari). */
  js: number;
}

/** Adds up every texture and buffer between its creation and its destruction. */
export class MemoryMeter {
  private textures = new Map<object, { bytes: number; target: boolean; label: string }>();
  private buffers = new Map<object, number>();

  constructor(renderer: THREE.WebGPURenderer) {
    const { device } = renderer.backend as N;
    if (!device) return;
    const { createTexture, createBuffer } = device;
    const RENDER = 16; // GPUTextureUsage.RENDER_ATTACHMENT
    device.createTexture = (d: N) => {
      const t = createTexture.call(device, d);
      const { size, block } = bytesOf(d.format);
      const [w, h, l] = Array.isArray(d.size) ? d.size : [d.size.width, d.size.height ?? 1, d.size.depthOrArrayLayers ?? 1];
      let bytes = 0;
      for (let m = 0; m < (d.mipLevelCount ?? 1); m++) {
        bytes += Math.ceil(Math.max(1, w >> m) / block) * Math.ceil(Math.max(1, h >> m) / block) * size * (d.dimension === '3d' ? Math.max(1, l >> m) : l);
      }
      bytes *= d.sampleCount ?? 1;
      const transient = (globalThis as N).GPUTextureUsage?.TRANSIENT_ATTACHMENT;
      if (transient && d.usage & transient) bytes = 0;
      // Pictures with mipmaps are render targets as well: the levels are drawn one from the other.
      const target = (d.usage & RENDER) !== 0 && (d.mipLevelCount ?? 1) === 1;
      this.textures.set(t, { bytes, target, label: `${d.label ?? ''} ${w}x${h}${l > 1 ? `x${l}` : ''} ${d.format}${(d.sampleCount ?? 1) > 1 ? ' ×4' : ''}` });
      const { destroy } = t;
      t.destroy = () => {
        this.textures.delete(t);
        destroy.call(t);
      };
      return t;
    };
    device.createBuffer = (d: N) => {
      const b = createBuffer.call(device, d);
      this.buffers.set(b, d.size);
      const { destroy } = b;
      b.destroy = () => {
        this.buffers.delete(b);
        destroy.call(b);
      };
      return b;
    };
  }

  /** Frees everything that is still there. Nothing can be drawn afterwards. */
  destroyAll(): void {
    for (const r of [...this.textures.keys(), ...this.buffers.keys()] as { destroy(): void }[]) r.destroy();
  }

  read(): Speicher {
    const mb = (n: number): number => Math.round(n / 1e5) / 10;
    let all = 0;
    let targets = 0;
    for (const t of this.textures.values()) {
      all += t.bytes;
      if (t.target) targets += t.bytes;
    }
    const puffer = [...this.buffers.values()].reduce((a, b) => a + b, 0);
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
    return { gesamt: mb(all + puffer), texturen: mb(all), zwischenbilder: mb(targets), puffer: mb(puffer), js: mb(heap) };
  }

  /** The biggest textures, for hunting. */
  list(n = 30): string[] {
    return [...this.textures.values()].sort((a, b) => b.bytes - a.bytes).slice(0, n).map((t) => `${(t.bytes / 1e6).toFixed(1)} MB ${t.label}`);
  }

  /** Label → count, for finding what is never freed. */
  census(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const t of this.textures.values()) out[t.label] = (out[t.label] ?? 0) + 1;
    return out;
  }
}

/** Textures that still have to be uploaded, per shared image. */
const waiting = new WeakMap<object, number>();
const watched = new WeakSet<THREE.Texture>();

/**
 * Lets go of the unpacked picture once the graphics card has its copy: a room is several hundred megabytes, twice. A
 * texture treated like this cannot be uploaded again; after a lost device its file is loaded anew.
 */
export function freeAfterUpload(textures: Iterable<THREE.Texture>): void {
  for (const t of textures) {
    if (watched.has(t)) continue;
    watched.add(t);
    const { source } = t;
    waiting.set(source, (waiting.get(source) ?? 0) + 1);
    t.onUpdate = () => {
      t.onUpdate = null;
      const left = waiting.get(source)! - 1;
      waiting.set(source, left);
      // The renderer still asks for sizes at the end of this upload.
      if (!left) setTimeout(() => release(t));
    };
  }
}

function release(t: THREE.Texture): void {
  const { source } = t;
  const image = source.data as { width: number; height: number; depth?: number; close?(): void } | null;
  if (!image) return;
  const { width, height, depth = 1 } = image;
  source.dataReady = false; // should somebody upload it again after all, it stays black instead of failing
  image.close?.();
  source.data = { width, height, depth, data: null };
  for (const m of (t.mipmaps ?? []) as { data: unknown }[]) m.data = null;
}

/**
 * three keeps everything it has prepared for an object (shaders, uniform buffers, and through them whole rooms) until
 * the object says that it is gone. Taking it out of the scene is not enough. Should it be drawn again after all, three
 * prepares it anew.
 */
export function forget(...roots: THREE.Object3D[]): void {
  for (const root of roots) root.traverse(gone);
}
function gone(o: THREE.Object3D): void {
  if ((o as THREE.Mesh).material) o.dispatchEvent({ type: 'dispose' } as never);
}

/**
 * three frees the buffers of a geometry together with it. A buffer that only a shader reads belongs to no geometry, and an
 * interleaved one has no way to say that it is gone, so somebody has to say it instead. Only once nothing draws it any more.
 */
export function freeBuffers(renderer: THREE.WebGPURenderer, buffers: THREE.InterleavedBuffer[]): void {
  for (const b of buffers) (renderer as N)._attributes.delete(b);
}

const lasting = new WeakSet<THREE.BufferGeometry>();
/** Shapes of the loaded models: every view of a part draws the same ones, so they stay when a view goes. */
export function keepShapes(...shapes: THREE.BufferGeometry[]): void {
  for (const g of shapes) lasting.add(g);
}

/**
 * Removes a view and everything the renderer knows about it, with the shapes it has made itself. What is still in the scene after dispose() belongs to
 * others as well (the effects that all parts share) and stays as it is.
 */
export function discard(view: { objects(): THREE.Object3D[]; dispose(): void }): void {
  // All of them beforehand: ropes, springs and posts take themselves out in dispose(), and nobody would find them any more.
  const all = new Set<THREE.Object3D>();
  for (const root of view.objects()) root.traverse((o) => all.add(o));
  view.dispose();
  for (const o of all) {
    if (inScene(o)) continue;
    gone(o);
    const { isMesh, geometry } = o as THREE.Mesh;
    if (isMesh && !lasting.has(geometry)) geometry.dispose();
  }
}

function inScene(o: THREE.Object3D): boolean {
  let top = o;
  while (top.parent) top = top.parent;
  return (top as THREE.Scene).isScene === true;
}
