import { comparedByHand } from './engine-compare.ts';

/**
 * Every pipeline that the levels of one room ever need, written by tools/shader-aufnahme.ts to
 * public/tablet/shader/<room>.json, and what a stage of the second notebook needs beyond that: etappe-<NN>.json.
 *
 * The system keeps what it has compiled, also after a restart, but the first time is slow: a tablet needs ten seconds per
 * room. Building everything once from this file, while the player sees an honest progress bar, takes neither models nor
 * textures.
 */
export interface Recording {
  /** WGSL. */
  modules: string[];
  layouts: GPUBindGroupLayoutEntry[][];
  pipelines: RecordedPipeline[];
  /** Parts that stood on the table meanwhile. tools/ipad/mac.ts fails if one of the game is in no file. */
  teile?: string[];
}

export interface RecordedPipeline {
  name: string;
  /** Indices into `layouts`. */
  groups: number[] | 'auto';
  /** `module`: index into `modules`. */
  vertex: { module: number; entryPoint: string; buffers: (GPUVertexBufferLayout | null)[] };
  fragment?: { module: number; entryPoint: string; targets: (GPUColorTargetState | null)[] };
  primitive: GPUPrimitiveState;
  depthStencil?: GPUDepthStencilState;
  multisample?: GPUMultisampleState;
}

/** One pipeline with everything it is made of, so that it can go to another thread. */
export interface Piece { pipeline: RecordedPipeline; modules: string[]; layouts: GPUBindGroupLayoutEntry[][] }

const FILLER: Record<GPUTextureSampleType, GPUTextureFormat> = {
  float: 'rgba8unorm', 'unfilterable-float': 'r32float', depth: 'depth32float', sint: 'r32sint', uint: 'r32uint',
};
/** GPUTextureUsage and GPUBufferUsage, which do not exist where there is no WebGPU. */
const USE = { sampled: 4 | 16, target: 16, uniform: 0x40, vertex: 0x20, storage: 0x80 };

/** How many pipelines are in the making at the same time. */
const AT_ONCE = 3;
/** So many shader modules may lie around unused before the page has them cleared away. */
const LITTER = 16;

/** Stands in for a shader module until a pipeline is built from it. */
class Draft {
  constructor(readonly label: string, readonly code: string, private make: (d: GPUShaderModuleDescriptor) => GPUShaderModule) {}

  /** The real thing, new every time: see Rehearsal. */
  module(): GPUShaderModule {
    return this.make({ label: this.label, code: this.code });
  }

  /** three asks for this after an error. */
  getCompilationInfo(): Promise<GPUCompilationInfo> {
    return this.module().getCompilationInfo();
  }
}

/**
 * Stands between three and the graphics device while pipelines are built.
 *
 * - A pipeline counts as ready only when the card has drawn with it: part of the work is left for the first time, and nobody
 *   should see that. So every new pipeline draws a triangle without any area into a target of one texel first, with the
 *   formats of the real one and zeros for everything it reads. One after the other: work that takes the card more than a few
 *   seconds in one go makes WebKit give up on the page.
 * - WebKit keeps the whole syntax tree of a shader module, 0.65 MB, until the garbage of the page is collected, and iPadOS
 *   ends the graphics process at 300 MB. three holds on to its modules for good. So what three gets is only the text; the
 *   module is made at the last moment and dropped as soon as the pipeline is there, and never are there many at once.
 * - WebKit (seen in Safari 27.1) finds a pipeline in the cache of the system only if it is the first one that its modules
 *   are used for. So each gets modules of its own. That costs a millisecond, a miss up to a second.
 */
export class Rehearsal {
  private entries = new WeakMap<GPUBindGroupLayout, GPUBindGroupLayoutEntry[]>();
  private groups = new WeakMap<GPUPipelineLayout, GPUBindGroupLayout[]>();
  private bound = new WeakMap<GPUBindGroupLayout, GPUBindGroup>();
  private props = new Map<string, unknown>();
  private line: Promise<unknown> = Promise.resolve();
  private busy = 0;
  private waiting: (() => void)[] = [];
  /** Shader modules that WebKit still holds, now and at most so far. */
  alive = 0;
  most = 0;
  private gone = new FinalizationRegistry<null>(() => { this.alive--; });
  private sweeping: Promise<void> | null = null;

  /** From now on everything that this device creates goes through here. @param tidy see sweep() @param byHand see engine-compare.ts */
  constructor(private device: GPUDevice, private tidy: boolean, readonly byHand: boolean) {
    const {
      createShaderModule, createBindGroupLayout, createPipelineLayout, createRenderPipeline, createRenderPipelineAsync, createComputePipeline, createComputePipelineAsync,
    } = device;
    const make = (d: GPUShaderModuleDescriptor): GPUShaderModule => {
      const m = createShaderModule.call(device, d);
      this.most = Math.max(this.most, ++this.alive);
      this.gone.register(m, null);
      return m;
    };
    // three uses its descriptors again, so everything is copied right away.
    device.createShaderModule = (d) => new Draft(d.label ?? '', byHand ? comparedByHand(exact(d.code)) : exact(d.code), make) as unknown as GPUShaderModule;
    device.createBindGroupLayout = (d) => {
      const l = createBindGroupLayout.call(device, d);
      this.entries.set(l, structuredClone([...d.entries]));
      return l;
    };
    device.createPipelineLayout = (d) => {
      const l = createPipelineLayout.call(device, d);
      this.groups.set(l, [...d.bindGroupLayouts] as GPUBindGroupLayout[]);
      return l;
    };
    device.createRenderPipeline = (d) => createRenderPipeline.call(device, real(d));
    device.createRenderPipelineAsync = (d) => {
      const mine = copy(d);
      const layouts = typeof mine.layout === 'string' ? undefined : this.groups.get(mine.layout);
      return this.turn(async () => {
        const pipeline = await createRenderPipelineAsync.call(device, real(mine));
        if (layouts) await (this.line = this.line.then(() => this.draw(pipeline, mine, layouts)).catch(() => {}));
        return pipeline;
      });
    };
    const compute = (d: GPUComputePipelineDescriptor): GPUComputePipelineDescriptor => ({ ...d, compute: stage(d.compute) });
    device.createComputePipeline = (d) => createComputePipeline.call(device, compute(d));
    device.createComputePipelineAsync = (d) => createComputePipelineAsync.call(device, compute(d));
  }

  /** Waits until fewer than AT_ONCE others are being built. */
  private async turn<V>(job: () => Promise<V>): Promise<V> {
    while (this.busy >= AT_ONCE) await new Promise<void>((r) => this.waiting.push(r));
    this.busy++;
    try {
      if (this.tidy && this.alive > LITTER) await (this.sweeping ??= this.sweep().finally(() => { this.sweeping = null; }));
      return await job();
    } finally {
      this.busy--;
      this.waiting.shift()?.();
    }
  }

  /**
   * WebKit decides by the memory of the page alone when to look for garbage, and what a page makes the graphics process hold
   * does not count. A large buffer does, and as nobody writes to it, it costs nothing.
   */
  private async sweep(): Promise<void> {
    for (let i = 0; i < 20 && this.alive > AT_ONCE * 2; i++) {
      new ArrayBuffer(64 << 20);
      await new Promise((r) => setTimeout(r, 8));
    }
  }

  private async draw(pipeline: GPURenderPipeline, d: GPURenderPipelineDescriptor, layouts: GPUBindGroupLayout[]): Promise<void> {
    const { device } = this;
    const samples = d.multisample?.count ?? 1;
    const target = (format: GPUTextureFormat, slot = 0): GPUTextureView => this.view({ format, usage: USE.target, sampleCount: samples }, '2d', slot);
    const depth = d.depthStencil?.format;
    device.pushErrorScope('validation');
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [...(d.fragment?.targets ?? [])].map((t, i) => (t ? { view: target(t.format, i), loadOp: 'clear', storeOp: 'discard' } : null)),
      ...(depth ? { depthStencilAttachment: {
        view: target(depth), ...(depth.startsWith('depth') ? { depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'discard' } as const : {}),
        ...(depth.includes('stencil') ? { stencilLoadOp: 'clear', stencilStoreOp: 'discard' } as const : {}),
      } } : {}),
    });
    pass.setPipeline(pipeline);
    layouts.forEach((l, i) => pass.setBindGroup(i, this.group(l)));
    [...(d.vertex.buffers ?? [])].forEach((b, i) => { if (b) pass.setVertexBuffer(i, this.zeros('vertex')); });
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    const error = device.popErrorScope();
    await device.queue.onSubmittedWorkDone();
    if (import.meta.env.DEV) void error.then((e) => { if (e) console.warn(`[render] Probe von „${d.label}“: ${e.message}`); }, () => {});
  }

  private group(layout: GPUBindGroupLayout): GPUBindGroup {
    let g = this.bound.get(layout);
    if (!g) {
      const entries = this.entries.get(layout)!.map((e) => ({ binding: e.binding, resource: this.resource(e) }));
      this.bound.set(layout, (g = this.device.createBindGroup({ layout, entries })));
    }
    return g;
  }

  private resource(e: GPUBindGroupLayoutEntry): GPUBindingResource {
    if (e.buffer) return { buffer: this.zeros(e.buffer.type?.includes('storage') ? 'storage' : 'uniform') };
    if (e.sampler) {
      const type = e.sampler.type ?? 'filtering';
      return this.once(`sampler ${type}`, () => this.device.createSampler(type === 'comparison' ? { compare: 'less-equal' } : {}));
    }
    const { sampleType = 'float', viewDimension = '2d', multisampled = false } = e.texture ?? {};
    return this.view({ format: FILLER[sampleType], usage: USE.sampled, sampleCount: multisampled ? 4 : 1 }, viewDimension);
  }

  private zeros(use: 'uniform' | 'vertex' | 'storage'): GPUBuffer {
    return this.once(use, () => this.device.createBuffer({ label: 'Probe', size: 65536, usage: USE[use] }));
  }

  private view(d: Omit<GPUTextureDescriptor, 'size'>, dimension: GPUTextureViewDimension, slot = 0): GPUTextureView {
    return this.once(`${d.format} ${d.usage} ${d.sampleCount} ${dimension} ${slot}`, () => {
      const size = [1, 1, dimension.startsWith('cube') ? 6 : 1];
      return this.device.createTexture({ ...d, label: 'Probe', size, dimension: dimension === '3d' ? '3d' : '2d' }).createView({ dimension });
    });
  }

  private once<V>(key: string, make: () => V): V {
    if (!this.props.has(key)) this.props.set(key, make());
    return this.props.get(key) as V;
  }
}

const stage = <S extends GPUProgrammableStage>(s: S): S => (s.module instanceof Draft ? { ...s, module: s.module.module() } : s);
const real = (d: GPURenderPipelineDescriptor): GPURenderPipelineDescriptor => ({ ...d, vertex: stage(d.vertex), ...(d.fragment ? { fragment: stage(d.fragment) } : {}) });
const copy = (d: GPURenderPipelineDescriptor): GPURenderPipelineDescriptor => ({
  label: d.label ?? '', layout: d.layout, primitive: { ...d.primitive }, vertex: { ...d.vertex }, ...(d.fragment ? { fragment: { ...d.fragment } } : {}),
  ...(d.depthStencil ? { depthStencil: { ...d.depthStencil } } : {}), ...(d.multisample ? { multisample: { ...d.multisample } } : {}),
});

/**
 * Browsers disagree about the last digits of a sine, and three writes numbers into shaders as they are. Nine digits are
 * all that the card can tell apart, and with them a recording from one browser fits the other.
 */
const exact = (code: string): string => code.replace(/\b\d+\.\d{9,}(e[+-]?\d+)?/g, (x) => {
  const short = String(Number(Number(x).toPrecision(9)));
  return /[.e]/.test(short) ? short : `${short}.0`;
});

/** Builds a recorded pipeline on a device that has a Rehearsal. Nobody keeps it: the system does. */
export async function build(device: GPUDevice, { pipeline: p, modules, layouts }: Piece): Promise<void> {
  const module = (i: number): GPUShaderModule => device.createShaderModule({ code: modules[i]! });
  await device.createRenderPipelineAsync({
    label: p.name, layout: p.groups === 'auto' ? 'auto' : device.createPipelineLayout({ bindGroupLayouts: p.groups.map((i) => device.createBindGroupLayout({ entries: layouts[i]! })) }),
    vertex: { ...p.vertex, module: module(p.vertex.module) }, ...(p.fragment ? { fragment: { ...p.fragment, module: module(p.fragment.module) } } : {}),
    primitive: p.primitive, ...(p.depthStencil ? { depthStencil: p.depthStencil } : {}), ...(p.multisample ? { multisample: p.multisample } : {}),
  });
}
