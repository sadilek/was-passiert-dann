/** After so many frames a view of a texture is replaced, and up to as many later, so that not all of them are due at once. */
const LIFE = 1024;
/** The first one goes sooner: three holds on to it for good, with everything that WebKit has noted down by then. */
const FIRST = 256;
/** GPUBufferUsage.COPY_SRC, COPY_DST and UNIFORM: what is only that is read through bind groups alone and never written by the card. */
const PLAIN = 0x4 | 0x8 | 0x40;

/** So many bind groups at most follow a new view in one command buffer. The shadow map and the light of the room are part of almost all. */
const FOLLOW = 12;

interface View { make: () => GPUTextureView; now: GPUTextureView; /** Command buffers that have used `now`. */ uses: number; last: number; limit: number }
interface Twins { now: GPUBuffer; all: GPUBuffer[]; at: number; /** How often they have changed places in this command buffer. */ turns: number; last: number }
type Resource = GPUBindingResource | GPUTextureView;
interface Group {
  now: GPUBindGroup;
  label: string | undefined; layout: GPUBindGroupLayout; entries: GPUBindGroupEntry[];
  /** Behind each entry: a view that is replaced from time to time, a buffer that may have twins, or neither. */
  parts: (View | GPUBuffer | null)[];
  used: Resource[];
  /** For a buffer that keeps changing places with its twin. */
  made: Map<GPUBuffer, GPUBindGroup> | null;
  last: number;
  /** The buffers among the parts, and the command buffer in which that was noted at them. */
  buffers: GPUBuffer[]; read: number;
}

/**
 * What is known here of three's objects is kept at these themselves and goes with them. They are asked for two thousand times
 * a frame: in weak maps that would be as many look-ups, and work for every garbage collection.
 */
const NOTE = Symbol('note'), READ = Symbol('read');
type Noted<T> = { [NOTE]?: T; /** The command buffer that reads this buffer. */ [READ]?: number };
const note = <T>(x: object): T | undefined => (x as Noted<T>)[NOTE];

/**
 * three goes on using its own objects, and what the graphics card gets are these in their place. For two reasons, both to be
 * found in the graphics process of WebKit, which iPadOS ends at 300 MB:
 *
 * - For every view of a texture, WebKit notes down each command buffer that has used it, and it never crosses one out
 *   (measured with 22625.1.29 on macOS 27). With 150 views in every frame that was 10 MB a minute. The notes go with the view, as
 *   soon as JavaScript has cleared it away; a new bind group for the old view is no help. So a view is replaced from time to
 *   time, and with it the bind groups it is part of.
 * - A buffer that is written twice for one frame would tear it apart, see Submitter. So the second time it is a twin that is written.
 */
export class Doubles {
  /** How many views have been replaced. */
  renewed = 0;
  private buffer: GPUDevice['createBuffer'];
  private bind: GPUDevice['createBindGroup'];
  /** Counts the command buffers, and `state` everything that may change a bind group. */
  private serial = 1;
  private state = 1;
  private spread = 0;
  private follow = FOLLOW;

  /** From now on everything that this device makes is known here. */
  constructor(device: GPUDevice) {
    const { createTexture } = device;
    this.buffer = device.createBuffer.bind(device);
    this.bind = device.createBindGroup.bind(device);
    device.createTexture = (d) => {
      const t = createTexture.call(device, d), { createView } = t;
      t.createView = (v) => {
        const copy = { ...v }; // three uses its descriptors again
        const make = (): GPUTextureView => createView.call(t, copy), now = make();
        (now as Noted<View>)[NOTE] = { make, now, uses: 0, last: 0, limit: FIRST + this.next() % FIRST };
        return now;
      };
      return t;
    };
    device.createBindGroup = (d) => {
      const now = this.bind(d), entries = [...d.entries], used = entries.map((e) => e.resource as Resource);
      const parts = used.map((r) => note<View>(r) ?? ('buffer' in r ? r.buffer : null)), buffers = parts.filter((p): p is GPUBuffer => !!p && !('make' in p));
      (now as Noted<Group>)[NOTE] = { now, label: d.label, layout: d.layout as GPUBindGroupLayout, entries, parts, used, made: null, last: 0, buffers, read: 0 };
      return now;
    };
  }

  /** What follows goes into another command buffer. */
  begin(): void {
    this.serial++;
    this.state++;
    this.follow = FOLLOW;
  }

  view(v: GPUTextureView): GPUTextureView {
    const e = note<View>(v);
    return e ? this.current(e) : v;
  }

  /** Where the content of this buffer is at the moment. */
  place(b: GPUBuffer): GPUBuffer {
    return note<Twins>(b)?.now ?? b;
  }

  /** The command buffer reads this buffer, as three knows it. */
  reads(b: GPUBuffer): void {
    (b as Noted<Twins>)[READ] = this.serial;
  }

  /** The same for everything in this group. */
  readsAll(g: GPUBindGroup): void {
    const e = note<Group>(g);
    if (!e || e.read === this.serial) return;
    e.read = this.serial;
    for (let i = 0; i < e.buffers.length; i++) this.reads(e.buffers[i]!);
  }

  /** Whether what has been noted down so far needs the present content of this buffer. */
  isRead(b: GPUBuffer): boolean {
    return (b as Noted<Twins>)[READ] === this.serial;
  }

  /**
   * From here on another buffer takes the place of this one; what has been handed out before still means the old one.
   * @returns false if that is not possible
   */
  swap(b: GPUBuffer): boolean {
    if (b.usage & ~PLAIN) return false;
    let t = note<Twins>(b);
    if (!t) (b as Noted<Twins>)[NOTE] = t = { now: b, all: [b], at: 0, turns: 0, last: 0 };
    if (t.last !== this.serial) {
      t.last = this.serial;
      t.turns = 0;
    }
    if (++t.turns >= t.all.length) t.all.splice(t.at + 1, 0, this.buffer({ label: b.label, size: b.size, usage: b.usage }));
    t.at = (t.at + 1) % t.all.length;
    t.now = t.all[t.at]!;
    (b as Noted<Twins>)[READ] = 0;
    this.state++;
    return true;
  }

  /** The twins go with the buffer. */
  drop(b: GPUBuffer): void {
    for (const x of note<Twins>(b)?.all ?? []) if (x !== b) x.destroy();
    (b as Noted<Twins>)[NOTE] = undefined;
  }

  group(g: GPUBindGroup): GPUBindGroup {
    const e = note<Group>(g);
    if (!e || e.last === this.state) return e?.now ?? g;
    e.last = this.state;
    let fresh = false, moved = false, twins = 0, before: GPUBuffer | null = null, after: GPUBuffer | null = null;
    for (let i = 0; i < e.parts.length; i++) {
      const p = e.parts[i];
      if (!p) continue;
      if ('make' in p) {
        const v = this.current(p);
        // The old view stays good as well, so a group may just as well follow in one of the next frames.
        if (v === e.used[i] || (!fresh && this.follow <= 0)) continue;
        e.used[i] = v;
        e.made = null;
        fresh = true;
      } else {
        const t = note<Twins>(p);
        if (!t) continue;
        const r = e.used[i] as GPUBufferBinding;
        twins++;
        [before, after] = [r.buffer, t.now];
        if (before === after) continue;
        e.used[i] = { ...r, buffer: after };
        moved = true;
      }
    }
    if (fresh) this.follow--;
    else if (!moved) return e.now;
    if (twins !== 1) return e.now = this.make(e);
    const made = e.made ??= new Map();
    if (!fresh && !made.has(before!)) made.set(before!, e.now);
    const known = fresh ? undefined : made.get(after!);
    e.now = known ?? this.make(e);
    made.set(after!, e.now);
    return e.now;
  }

  private make({ label, layout, entries, used }: Group): GPUBindGroup {
    return this.bind({ ...(label === undefined ? {} : { label }), layout, entries: entries.map((e, i) => ({ ...e, resource: used[i]! as GPUBindingResource })) });
  }

  private current(e: View): GPUTextureView {
    if (e.last === this.serial) return e.now;
    e.last = this.serial;
    if (++e.uses > e.limit) {
      e.now = e.make();
      e.uses = 1;
      e.limit = LIFE + this.next() % LIFE;
      this.renewed++;
    }
    return e.now;
  }

  private next(): number {
    return (this.spread += 397);
  }
}
