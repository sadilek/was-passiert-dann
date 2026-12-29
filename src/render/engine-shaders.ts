import * as THREE from 'three/webgpu';
import { settled } from './engine-device.ts';
import type { N } from './engine-tsl.ts';

const books = new WeakMap<object, Shaders>();

/** So many shaders that are not on display stay ready. The parts of a level need about 60. */
const SPARE = 80;

/**
 * Left to itself, three compiles a shader when something is drawn for the first time, one after the other, and the
 * picture waits; and it throws a shader away with the last object that used it, only to compile it again in the next
 * level. On a tablet each one takes a tenth of a second. So here
 *
 * - everything is compiled asynchronously, also what turns up in the middle of a frame. three leaves an object out until
 *   its shader is ready; nothing ever stutters, a new thing just appears a moment later.
 * - no shader is thrown away while the graphics device lives. All rooms and parts together have a few hundred.
 * - what three has worked out in order to write a shader (half of the loading time) is kept as long as the room stays,
 *   for as many shaders as a level could need.
 */
export class Shaders {
  /** Goes up whenever something can be drawn that has been left out so far. */
  arrived = 0;
  private open = new Set<Promise<unknown>>();
  private wait = true;
  /** See compileObject(). */
  only: THREE.Object3D | null = null;
  private jobs: { done: number; all: number }[] = [];

  constructor(private readonly renderer: THREE.WebGPURenderer) {
    books.set(renderer, this);
    const p = (renderer as N)._pipelines;
    p._releasePipeline = p._releaseProgram = () => {};
    const get = p.getForRender, fresh: Promise<unknown>[] = [];
    p.getForRender = (object: unknown, promises: Promise<unknown>[] | null = null) => {
      // For every object of every pass, and almost always there is nothing to follow: no new list each time.
      const list = promises ?? (this.wait ? fresh : null), before = list?.length ?? 0;
      const pipeline = get.call(p, object, list);
      if (!list || list.length === before) return pipeline;
      const added = list.slice(before);
      if (list === fresh) fresh.length = 0;
      for (const x of added) this.follow(x);
      return pipeline;
    };
    const nodes = (renderer as N)._nodes;
    const forget = nodes.delete;
    nodes.delete = (object: N) => {
      const state = object.isRenderObject && nodes.has(object) ? nodes.get(object).nodeBuilderState : undefined;
      if (state) state.usedTimes++; // it never sees zero ...
      const gone = forget.call(nodes, object);
      if (state && --state.usedTimes === 0) this.shelve(object.initialCacheKey, state); // ... but the count stays right
      return gone;
    };
    const compile = THREE.WebGPURenderer.prototype.compileAsync;
    (renderer as N).compileAsync = (scene: THREE.Object3D, camera: THREE.Camera, target: THREE.Scene | null = null) => {
      if (this.only) return compile.call(renderer, this.only, camera, scene as THREE.Scene);
      const job = this.job(1);
      return compile.call(renderer, scene, camera, target as never, (e: ProgressEvent) => { [job.done, job.all] = [e.loaded, e.total]; });
    };
  }

  /**
   * What nobody uses any more waits here for the next part of its kind. But a part with a material of its own brings a new
   * shader every time, which fits nothing that comes later: whoever builds for an hour would pile up thousands of them.
   */
  private shelve(key: number, state: { usedTimes: number }): void {
    const cache = (this.renderer as N)._nodes.nodeBuilderCache as Map<number, { usedTimes: number }>;
    if (cache.get(key) !== state) return;
    cache.delete(key);
    cache.set(key, state); // the last to be thrown out
    let unused = -SPARE;
    for (const s of cache.values()) if (s.usedTimes <= 0) unused++;
    for (const [k, s] of cache) {
      if (unused <= 0) break;
      if (s.usedTimes > 0) continue;
      cache.delete(k);
      unused--;
    }
  }

  /** The light of a room is written into its shaders, so nothing of what is not on display any more fits again. */
  leaveRoom(): void {
    const cache = (this.renderer as N)._nodes.nodeBuilderCache as Map<number, { usedTimes: number }>;
    for (const [key, state] of cache) if (state.usedTimes <= 0) cache.delete(key);
  }

  /** Announces work that counts for the progress; add to `done` when it is finished. */
  job(all: number): { done: number; all: number } {
    const j = { done: 0, all };
    this.jobs.push(j);
    return j;
  }

  /** The bar starts at zero again. */
  restart(): void {
    this.jobs = [];
  }

  get progress(): { fertig: number; gesamt: number } {
    return { fertig: this.jobs.reduce((n, j) => n + j.done, 0), gesamt: this.jobs.reduce((n, j) => n + j.all, 0) };
  }

  private follow(p: Promise<unknown>): void {
    this.open.add(p);
    const done = (): void => {
      this.open.delete(p);
      this.arrived++;
    };
    p.then(done, done);
  }

  get busy(): boolean {
    return this.open.size > 0;
  }

  /** Resolves when nothing is being compiled any more. */
  async idle(): Promise<void> {
    while (this.open.size) await Promise.allSettled(this.open);
  }

  now<R>(draw: () => R): R {
    const before = this.wait;
    this.wait = false;
    try {
      return draw();
    } finally {
      this.wait = before;
    }
  }
}

/** For pictures that are read back or drawn only once: compiles what is missing on the spot, nothing is left out. */
export function drawNow<R>(renderer: THREE.WebGPURenderer, draw: () => R): R {
  return books.get(renderer)?.now(draw) ?? draw();
}

/** For what is drawn only once but may take its time: draws again until nothing has been left out. */
export async function drawComplete(renderer: THREE.WebGPURenderer, draw: () => void): Promise<void> {
  const shaders = books.get(renderer);
  for (let i = 0; i < 4; i++) {
    draw();
    if (!shaders?.busy) return;
    await shaders.idle();
  }
}

/**
 * A picture of the surroundings for reflections, one level of roughness after the other: the 42 pictures that three draws for
 * it at once are too much for a tablet, see settled().
 * @param from calls the method of the generator that fits the source
 */
export async function blurred(renderer: THREE.WebGPURenderer, from: (gen: THREE.PMREMGenerator, to: THREE.CubeRenderTarget | null) => THREE.CubeRenderTarget): Promise<THREE.CubeRenderTarget> {
  const gen = new THREE.PMREMGenerator(renderer as never) as N;
  const cubes = gen._cubeMapGenerator, all = gen._applyPMREM, { render } = cubes;
  gen._applyPMREM = () => {};
  let target: THREE.CubeRenderTarget | null = null;
  try {
    await drawComplete(renderer, () => { target = from(gen, target); });
    for (let level = 0; level < target!.texture.mipmaps!.length; level++) {
      await settled(renderer);
      cubes.render = (to: unknown, lod: number, material: unknown) => { if (lod === level) render.call(cubes, to, lod, material); };
      await drawComplete(renderer, () => all.call(gen, target));
    }
    return target!;
  } finally {
    gen.dispose();
  }
}

/** For compileObject(): several objects of the scene as one, without moving them. */
export function together(objects: THREE.Object3D[]): THREE.Object3D {
  const group = new THREE.Object3D();
  group.children = [...new Set(objects)];
  return group;
}

/** Does something with an object while nothing of it is culled and, with `hidden`, all of it is visible. */
export function exposed<R>(object: THREE.Object3D, hidden: boolean, act: () => R): R {
  // What several parts share, like the effects, may hang on the object more than once. Only the first look tells how it was.
  const seen = new Map<THREE.Object3D, [boolean, boolean]>();
  object.traverse((o) => {
    if (seen.has(o)) return;
    seen.set(o, [o.visible, o.frustumCulled]);
    if (hidden) o.visible = true;
    o.frustumCulled = false;
  });
  try {
    return act();
  } finally {
    for (const [o, [visible, culled]] of seen) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
  }
}

/** Like PassNode.compileAsync(), but only for one object of the scene and what hangs on it, with `hidden` also what is not visible. */
export function compileObject(pass: N, renderer: THREE.WebGPURenderer, object: THREE.Object3D, hidden: boolean): Promise<void> {
  const shaders = books.get(renderer)!;
  // compileAsync() reads the lists before it returns, so the detour is over by then.
  shaders.only = object;
  try {
    return exposed(object, hidden, () => pass.compileAsync(renderer) as Promise<void>);
  } finally {
    shaders.only = null;
  }
}

/** Counts the functions of a shader from zero, in the order in which they turn up. */
export function countedNames(code: string): string {
  const names = new Map<string, string>();
  return code.replace(/\bfn\d+\b/g, (name) => {
    let short = names.get(name);
    if (!short) names.set(name, (short = `fn${names.size}`));
    return short;
  });
}

/**
 * three numbers the functions in its shaders and never starts again. The reflections, the occlusion and the denoiser are
 * built anew for every room and bring functions of their own, so the same shader came with other names every time: 16 new
 * programs for each way there and back, and none of them ever fitted again. With names that depend on the shader alone
 * the one from last time fits. Not for the tablet, whose recorded shaders have the numbers in them.
 */
export function sameNames(renderer: THREE.WebGPURenderer): void {
  const nodes = (renderer as N)._nodes, create = nodes._createNodeBuilderState;
  nodes._createNodeBuilderState = (builder: N) => {
    const state = create.call(nodes, builder);
    for (const stage of ['vertexShader', 'fragmentShader', 'computeShader']) if (state[stage]) state[stage] = countedNames(state[stage]);
    return state;
  };
}
