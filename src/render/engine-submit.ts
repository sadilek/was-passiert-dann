import { Doubles } from './engine-doubles.ts';

/** So many frames may be on their way to the screen if none waits here. Everything beyond that only makes the picture late. */
const AHEAD = 2;
/** If so many frames were left out, each less than so many frames after the one before, waiting is given up for so many. */
const STRIKES = 3, CLOSE = 120, HURRY = 600;
/** For so many frames it is not given up again if that has not helped. */
const VAIN = 1200;
/** Milliseconds between two pictures, and what the way to the card and the news from it may take together. */
const PACE = 1000 / 60, WAY = 3;
/** Milliseconds after drawing in which the rest of the page's work and the news from the card surely find their place. */
const REST = 7;
/** Bytes for what is written in a frame. Whatever is larger than that part of it gets its own copy. */
const ROOM = 512 * 1024, LARGE = ROOM / 4;
/** So many of these stay. */
const ROOMS = 2;
/** Stands in for the picture on the screen, which the browser only hands out for the moment in which it is drawn. */
const SCREEN = {} as GPUTextureView;

/**
 * Sends a whole frame to the graphics card in one go, and only when the card is done with the one before.
 *
 * Both for the sake of WebKit's graphics process, which iPadOS ends at 300 MB:
 *
 * - It pays for every command buffer that the card has not finished yet with one to two and a half megabytes, however little
 *   is in it. three makes one for each pass, a frame has up to seventeen of them, and up to four frames were on their way:
 *   that was 130 MB.
 * - What is written to a buffer while the card is at work takes a detour: the card copies it, and for its first copy the
 *   driver takes 80 MB, which it gives back a second after the last one. When the card has nothing to do, WebKit writes
 *   straight into the buffer. (Measured on a Mac, macOS 27.)
 *
 * So while a frame is drawn, three gets stand-ins that only note down what they are told. In the end everything is written
 * first, and then all passes go into one command buffer. The next frame can already be drawn while the card works, but it
 * waits here until the card is done. The order of everything stays as it was, with one thing to watch: what is written
 * arrives before the whole frame. If a pass that is already noted down still needs the old values, the new ones go into a
 * twin of the buffer, and where that is not possible, the frame is sent up to that point first.
 *
 * Between two frames the card then has nothing to do until the page has heard of it. A card that needs almost the whole time
 * between two pictures cannot afford that. If that is why frames are left out, they are sent at once for ten seconds, as
 * many as two ahead: sixty frames and a sharp picture are worth more than the memory. But only then. A single slow frame
 * is no reason, and neither is a card that needs longer than there is time: it would keep the 80 MB for good and not win
 * one frame. There only a smaller picture helps. So `late()` looks at how long the card took for the frame in question.
 */
export class Submitter {
  /** Command buffers that the card has not finished, now and at most so far. */
  open = 0;
  most = 0;
  /** How often a frame had to be sent in pieces, or before the card was done. */
  early = 0;
  readonly doubles: Doubles;
  /** When the page was done with drawing. */
  private drawnAt = 0;
  private on = false;
  /** A whole frame is noted down and waits for the card. */
  private waiting = false;
  /** Whole frames that the card has not finished. */
  private frames = 0;
  /** Frames drawn so far, and the one until which none waits. */
  private count = 0;
  private hurried = 0;
  /** The frame until which that is known to be of no use. */
  private vain = 0;
  private strikes = 0;
  private struck = 0;
  /** When the card got something to do. */
  private busySince = 0;
  /** A frame was left out while another one waited: how long does the card take for the one it is working on? */
  private asks = false;
  /** The answer was: too long. */
  private heavy = false;
  private passes: Pass[] = [];
  /** Buffer, place in it, memory, place in it, bytes, and so on. Like the tapes of the passes it is used again for every frame. */
  private writes: unknown[] = [];
  private written = 0;
  private rooms: Room[] = [];
  /** The room that is being filled, and up to where. */
  private room = 0;
  private full = 0;
  readonly tapes: unknown[][] = [];
  private doomed: (() => void)[] = [];
  private curious: (() => void)[] = [];
  /** Held on to, because WebKit might otherwise make a new object without the methods below. */
  private queue: GPUQueue;
  private hand: GPUQueue['submit'];
  private write: GPUQueue['writeBuffer'];
  private done: GPUQueue['onSubmittedWorkDone'];
  private make: GPUDevice['createCommandEncoder'];
  private picture: () => GPUTexture;

  /**
   * From now on everything that this device sends goes through here.
   * @param patient false to send a frame as soon as it is drawn, for comparison (?abgabe=sofort)
   */
  constructor(device: GPUDevice, private readonly screen: GPUCanvasContext, private readonly patient = true) {
    this.doubles = new Doubles(device);
    const { queue, createTexture, createBuffer } = device;
    this.queue = queue;
    this.hand = queue.submit.bind(queue);
    this.write = queue.writeBuffer.bind(queue);
    this.done = queue.onSubmittedWorkDone.bind(queue);
    this.make = device.createCommandEncoder.bind(device);
    this.picture = screen.getCurrentTexture.bind(screen);

    screen.getCurrentTexture = () => (this.on ? { createView: () => SCREEN } as unknown as GPUTexture : this.picture());
    device.createCommandEncoder = (d) => (this.on ? new Notes(this, () => this.make(d)) as unknown as GPUCommandEncoder : this.make(d));
    queue.submit = (list) => {
      if (!this.on) this.send();
      for (const c of list as Iterable<GPUCommandBuffer | Notes>) {
        if (c instanceof Notes) this.add(c);
        else {
          this.send();
          this.give(c);
        }
      }
    };
    queue.writeBuffer = (buffer, at, data, from, size) => this.note(buffer, at, data as BufferSource, from, size);
    for (const name of ['writeTexture', 'copyExternalImageToTexture'] as const) {
      const f = queue[name].bind(queue) as (...a: unknown[]) => undefined;
      queue[name] = (...a: unknown[]) => {
        if (!this.on) this.send();
        return f(...a);
      };
    }
    // Whoever asks means the frame that is still waiting here as well.
    queue.onSubmittedWorkDone = () => (this.holds ? new Promise<void>((r) => this.curious.push(r)).then(this.done) : this.done());

    // What is thrown away while a frame is drawn may already be part of it.
    const later = (f: () => void): void => {
      if (this.on || this.holds) this.doomed.push(f);
      else f();
    };
    device.createTexture = (d) => {
      const t = createTexture.call(device, d), { destroy } = t;
      t.destroy = () => later(() => destroy.call(t));
      return t;
    };
    device.createBuffer = (d) => {
      const b = createBuffer.call(device, d), { destroy } = b;
      b.destroy = () => later(() => {
        this.doubles.drop(b);
        destroy.call(b);
      });
      return b;
    };
  }

  /** True as long as the card has enough to do. */
  get behind(): boolean {
    return this.waiting || this.frames >= AHEAD;
  }

  /**
   * Call for every frame that is left out because of that.
   * @returns whether the card is really too slow. While the page is at work it hears nothing, so soon after a frame with much
   *   JavaScript the card may be done with everything, and maybe only the waiting was too much.
   */
  late(): boolean {
    const { count, waiting, heavy } = this;
    if (!waiting) {
      if (performance.now() - this.drawnAt <= REST) return false;
      if (this.patient) {
        this.hurried = count;
        this.vain = count + VAIN;
      }
      return true;
    }
    this.asks = true;
    this.heavy = false;
    return heavy;
  }

  /** @param took milliseconds of the card for a single frame. No other was drawn meanwhile, so the news was not held up. */
  private judge(took: number): void {
    this.asks = false;
    if (took <= PACE) return;
    const { count } = this;
    this.strikes = count - this.struck < CLOSE ? this.strikes + 1 : 1;
    this.struck = count;
    if (this.strikes < STRIKES) return;
    if (took > PACE + WAY || count < this.vain) this.heavy = true;
    else {
      this.strikes = 0;
      this.hurried = count + HURRY;
    }
  }

  /** Whether a frame waits for the card at the moment. */
  private get waits(): boolean {
    return this.patient && this.count >= this.hurried;
  }

  /** @param draw draws one frame without waiting for anything */
  frame(draw: () => void): void {
    if (this.on) return draw();
    if (this.waiting) this.send();
    this.on = true;
    try {
      draw();
    } finally {
      this.on = false;
      this.waiting = true;
      this.drawnAt = performance.now();
      this.count++;
      if (!this.open || !this.waits) this.send();
    }
  }

  /**
   * For what has to be written or drawn between two frames, like the shaders of a part that was just put on the table: it is
   * noted down as well and goes to the card with the next frame, or before that as soon as the card has nothing to do.
   * @param act counts until it returns, not until its promise is fulfilled
   */
  beside<T>(act: () => T): T {
    if (this.on) return act();
    this.on = true;
    try {
      return act();
    } finally {
      this.on = false;
      if (!this.open || !this.waits) this.send();
    }
  }

  /** Something is noted down that the card has not got yet. */
  private get holds(): boolean {
    return this.waiting || this.passes.length > 0 || this.written > 0;
  }

  /** Everything that is noted down goes to the card. */
  private send(): void {
    if (this.written || this.passes.length) {
      if (this.open) this.early++;
      this.sendWrites();
      const passes = this.passes.splice(0);
      this.doubles.begin();
      if (passes.length) {
        const encoder = this.make({ label: 'Bild' });
        for (const p of passes) this.play(p, encoder);
        this.give(encoder.finish());
      }
    }
    if (this.on) return;
    if (this.waiting) {
      this.frames++;
      const done = (): void => { this.frames--; };
      this.done().then(done, done);
    }
    this.waiting = false;
    for (const destroy of this.doomed.splice(0)) destroy();
    for (const tell of this.curious.splice(0)) tell();
  }

  private give(c: GPUCommandBuffer): void {
    if (!this.open) this.busySince = performance.now();
    this.hand([c]);
    this.most = Math.max(this.most, ++this.open);
    const done = (): void => {
      if (--this.open) return;
      if (this.asks) this.judge(performance.now() - this.busySince);
      if (this.holds) this.send();
    };
    this.done().then(done, done);
  }

  private note(buffer: GPUBuffer, at: number, data: BufferSource, from = 0, size?: number): undefined {
    if (!this.on) {
      this.send();
      this.write(this.doubles.place(buffer), at, data, from, size);
      return;
    }
    const unit = 'BYTES_PER_ELEMENT' in data ? data.BYTES_PER_ELEMENT as number : 1, bytes = size === undefined ? data.byteLength - from * unit : size * unit;
    if (this.doubles.isRead(buffer) && !(at === 0 && bytes === buffer.size && this.doubles.swap(buffer))) this.send();
    this.copy(this.doubles.place(buffer), at, data, from * unit, bytes);
  }

  /** three uses its arrays again. */
  private copy(buffer: GPUBuffer, at: number, data: BufferSource, from: number, bytes: number): void {
    const view = ArrayBuffer.isView(data), all = view ? data.buffer as ArrayBuffer : data, start = (view ? data.byteOffset : 0) + from;
    let memory: Uint8Array<ArrayBuffer>, place = 0;
    if (bytes > LARGE) memory = new Uint8Array(all, start, bytes).slice();
    else {
      if (this.full + bytes > ROOM) {
        this.room++;
        this.full = 0;
      }
      const room = this.rooms[this.room] ??= new Room();
      place = this.full;
      this.full += (bytes + 3) & ~3;
      room.fill(place, data, all, start, bytes);
      memory = room.bytes;
    }
    const { writes, written: n } = this;
    writes[n] = buffer;
    writes[n + 1] = at;
    writes[n + 2] = memory;
    writes[n + 3] = place;
    writes[n + 4] = bytes;
    this.written = n + 5;
  }

  private sendWrites(): void {
    const { writes, written: n } = this;
    this.written = this.room = this.full = 0;
    for (let i = 0; i < n; i += 5) this.write(writes[i] as GPUBuffer, writes[i + 1] as number, writes[i + 2] as Uint8Array<ArrayBuffer>, writes[i + 3] as number, writes[i + 4] as number);
    writes.fill(undefined, 0, n);
    if (this.rooms.length > ROOMS) this.rooms.length = ROOMS;
  }

  private add(notes: Notes): void {
    for (const p of notes.passes) {
      p.settle(this.doubles, true);
      this.passes.push(p);
    }
  }

  play(p: Pass, encoder: GPUCommandEncoder): void {
    const t = p.onScreen ? this.picture() : null;
    // While it was waiting the window has changed its size, and what belongs to this pass has not.
    if (!t) p.play(encoder);
    else if (t.width === p.width && t.height === p.height) p.play(encoder, t.createView());
    this.tapes.push(p.erase());
  }

  now(): GPUTextureView {
    return this.picture().createView();
  }

  /** The size of the picture on the screen. */
  get size(): { width: number; height: number } {
    return this.screen.canvas;
  }
}

/** Memory for what is written during a frame, one after the other. */
class Room {
  readonly bytes = new Uint8Array(ROOM);
  private words = new Uint32Array(this.bytes.buffer);

  /** Almost everything are a few numbers from the same small arrays, a hundred times a frame. This way it leaves nothing behind. */
  fill(place: number, data: BufferSource & { [WORDS]?: Uint32Array }, all: ArrayBuffer, start: number, bytes: number): void {
    if (bytes > SMALL || (start | bytes) & 3) return this.bytes.set(new Uint8Array(all, start, bytes), place);
    const from = data[WORDS] ??= new Uint32Array(all, 0, all.byteLength >> 2), { words } = this;
    for (let i = start >> 2, k = place >> 2, end = i + (bytes >> 2); i < end; i++, k++) words[k] = from[i]!;
  }
}

/** The same memory as whole numbers, kept at the array; as fractions some bits could get lost on the way. */
const WORDS = Symbol('words');
/** Bytes up to which copying them one by one is worth it. */
const SMALL = 1024;

/** Stands in for a command encoder and for the command buffer that comes out of it. */
class Notes {
  passes: Pass[] = [];
  private real: GPUCommandEncoder | null = null;

  constructor(private readonly to: Submitter, private readonly make: () => GPUCommandEncoder) {}

  beginRenderPass(d: GPURenderPassDescriptor): GPURenderPassEncoder {
    const p = new Pass(d, this.to.size, this.to.tapes.pop() ?? []);
    if (this.real) return this.real.beginRenderPass(p.real(p.onScreen ? this.to.now() : undefined));
    this.passes.push(p);
    return p as unknown as GPURenderPassEncoder;
  }

  finish(): GPUCommandBuffer {
    return this.real ? this.real.finish() : this as unknown as GPUCommandBuffer;
  }

  /** Copies and computations are rare enough for a command buffer of their own. */
  aside(): GPUCommandEncoder {
    if (!this.real) {
      this.real = this.make();
      for (const p of this.passes.splice(0)) {
        p.settle(this.to.doubles, false);
        this.to.play(p, this.real);
      }
    }
    return this.real;
  }
}

/** What is on a tape: one of these, and then its values, always as many. Anything else is there by its name with a list of values. */
const PIPELINE = 0, GROUP = 1, VERTICES = 2, INDEX = 3, DRAW = 4, DRAW_INDEXED = 5, OTHER = 6;
const STEP = [2, 3, 3, 3, 5, 6, 3];

/** Stands in for a render pass. */
class Pass {
  readonly onScreen: boolean;
  readonly width: number;
  readonly height: number;
  private length = 0;
  private descriptor: GPURenderPassDescriptor & { colorAttachments: (GPURenderPassColorAttachment | null)[] };

  /** @param tape empty; a new one for every pass would have to be cleared away sixty times a second */
  constructor(d: GPURenderPassDescriptor, size: { width: number; height: number }, private readonly tape: unknown[]) {
    // three uses these objects again for the next pass, which may lie inside this one.
    this.descriptor = {
      ...d, colorAttachments: [...d.colorAttachments].map((a) => a && { ...a, ...(a.clearValue ? { clearValue: { ...a.clearValue as GPUColorDict } } : {}) }),
      ...(d.depthStencilAttachment ? { depthStencilAttachment: { ...d.depthStencilAttachment } } : {}),
      ...(d.timestampWrites ? { timestampWrites: { ...d.timestampWrites } } : {}),
    };
    this.onScreen = this.descriptor.colorAttachments.some((a) => a && (a.view === SCREEN || a.resolveTarget === SCREEN));
    ({ width: this.width, height: this.height } = size);
  }

  setPipeline(p: GPURenderPipeline): void {
    const { tape, length: n } = this;
    tape[n] = PIPELINE;
    tape[n + 1] = p;
    this.length = n + 2;
  }

  setBindGroup(i: number, g: GPUBindGroup): void {
    this.two(GROUP, i, g);
  }

  setVertexBuffer(i: number, b: GPUBuffer): void {
    this.two(VERTICES, i, b);
  }

  setIndexBuffer(b: GPUBuffer, format: GPUIndexFormat): void {
    this.two(INDEX, format, b);
  }

  draw(count: number, instances?: number, first?: number, firstInstance?: number): void {
    const { tape, length: n } = this;
    tape[n] = DRAW;
    tape[n + 1] = count;
    tape[n + 2] = instances;
    tape[n + 3] = first;
    tape[n + 4] = firstInstance;
    this.length = n + 5;
  }

  drawIndexed(count: number, instances?: number, first?: number, base?: number, firstInstance?: number): void {
    const { tape, length: n } = this;
    tape[n] = DRAW_INDEXED;
    tape[n + 1] = count;
    tape[n + 2] = instances;
    tape[n + 3] = first;
    tape[n + 4] = base;
    tape[n + 5] = firstInstance;
    this.length = n + 6;
  }

  note(name: string, a: unknown[]): void {
    this.two(OTHER, name, a);
  }

  private two(what: number, a: unknown, b: unknown): void {
    const { tape, length: n } = this;
    tape[n] = what;
    tape[n + 1] = a;
    tape[n + 2] = b;
    this.length = n + 3;
  }

  end(): void {}

  /** From here on it is certain which objects are meant. @param noted whether this pass waits, so that what it reads must not be written before */
  settle(doubles: Doubles, noted: boolean): void {
    const { tape, length, descriptor: d } = this;
    for (let i = 0; i < length; i += STEP[tape[i] as number]!) {
      const what = tape[i], x = tape[i + 2];
      if (what === GROUP && x) {
        if (noted) doubles.readsAll(x as GPUBindGroup);
        tape[i + 2] = doubles.group(x as GPUBindGroup);
      } else if (noted && x && (what === VERTICES || what === INDEX)) doubles.reads(x as GPUBuffer);
    }
    for (const a of d.colorAttachments) {
      if (!a) continue;
      a.view = doubles.view(a.view as GPUTextureView);
      if (a.resolveTarget) a.resolveTarget = doubles.view(a.resolveTarget as GPUTextureView);
    }
    if (d.depthStencilAttachment) d.depthStencilAttachment.view = doubles.view(d.depthStencilAttachment.view as GPUTextureView);
  }

  /** @param screen the picture on the screen, if this pass draws there */
  real(screen?: GPUTextureView): GPURenderPassDescriptor {
    if (screen) for (const a of this.descriptor.colorAttachments) {
      if (a?.view === SCREEN) a.view = screen;
      if (a?.resolveTarget === SCREEN) a.resolveTarget = screen;
    }
    return this.descriptor;
  }

  play(encoder: GPUCommandEncoder, screen?: GPUTextureView): void {
    const pass = encoder.beginRenderPass(this.real(screen)), t = this.tape as never[], { length } = this;
    for (let i = 0; i < length; i += STEP[t[i]!]!) {
      switch (t[i] as number) {
        case PIPELINE: pass.setPipeline(t[i + 1]!); break;
        case GROUP: pass.setBindGroup(t[i + 1]!, t[i + 2]!); break;
        case VERTICES: pass.setVertexBuffer(t[i + 1]!, t[i + 2]!); break;
        case INDEX: pass.setIndexBuffer(t[i + 2]!, t[i + 1]!); break;
        case DRAW: pass.draw(t[i + 1]!, t[i + 2], t[i + 3], t[i + 4]); break;
        case DRAW_INDEXED: pass.drawIndexed(t[i + 1]!, t[i + 2], t[i + 3], t[i + 4], t[i + 5]); break;
        default: (pass as unknown as Record<string, (...a: unknown[]) => void>)[t[i + 1]!]!(...t[i + 2]! as unknown[]);
      }
    }
    pass.end();
  }

  /** @returns the tape, for the next pass */
  erase(): unknown[] {
    this.tape.fill(undefined, 0, this.length);
    this.length = 0;
    return this.tape;
  }
}

// Nobody notes down what a bundle reads. The only ones that three makes on its own are for mipmaps and read nothing that changes.
for (const name of [
  'drawIndirect', 'drawIndexedIndirect', 'executeBundles', 'setViewport', 'setScissorRect', 'setStencilReference', 'setBlendConstant',
]) Object.defineProperty(Pass.prototype, name, { value(this: Pass, ...a: unknown[]) { this.note(name, a); } });

for (const name of ['beginComputePass', 'copyBufferToBuffer', 'copyBufferToTexture', 'copyTextureToBuffer', 'copyTextureToTexture', 'clearBuffer', 'resolveQuerySet']) {
  Object.defineProperty(Notes.prototype, name, {
    value(this: Notes, ...a: unknown[]) { return (this.aside() as unknown as Record<string, (...a: unknown[]) => unknown>)[name]!(...a); },
  });
}
