import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import type { Quat, V3 } from './math.ts';

/** Units: metres, kilograms, seconds. Y is up. The table top is the plane y = 0, its centre is the origin. */

export type ParamValue = string | number | boolean;
export type Params = Record<string, ParamValue>;

/** Coloured wiring. Everything on the same channel is connected by a visible cable of that colour. */
export type Channel = 'rot' | 'blau' | 'gruen' | 'gelb';

/** One concrete object in a level. `y` is the height of the part's base, `yaw` in degrees around +Y. */
export interface Placement {
  id: string;
  part: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  params?: Params;
}

/** Oriented box in part-local space (rotates with yaw only). */
export interface Box {
  c: [number, number, number];
  h: [number, number, number];
}

/** Horizontal rectangle in part-local space on which other parts may stand. `y` is relative to the part base. */
export interface SupportRect {
  x: number;
  z: number;
  hx: number;
  hz: number;
  y: number;
  /**
   * Only parts of this category may stand here, and they may dip into this part's bounds (a ball lying in a rail).
   * 'lose': balls and parts marked `loose`, for surfaces that move during the run (seesaw, basket, spoon).
   */
  only?: PartCategory | 'lose';
  /** Radius of the largest ball for which there is room, if not all of them fit. */
  room?: number;
  /** The surface moves away under whatever stands on it (belt): only balls and parts with `loose` may stand here. */
  moving?: boolean;
}

export type MaterialId =
  | 'holz' | 'metall' | 'stahl' | 'glas' | 'gummi' | 'stein' | 'stoff' | 'papier' | 'plastik' | 'eis';

export type PartCategory = 'kugeln' | 'bahn' | 'bau' | 'mechanik' | 'strom' | 'licht' | 'feuer' | 'luft' | 'ziel';

/** A player- or designer-facing option of a part. Only params listed in a level's inventory entry are locked. */
export interface ParamSpec {
  key: string;
  label: string;
  values: { value: ParamValue; label: string }[];
}

export interface PartDef {
  id: string;
  /** German display name, e.g. "Stahlkugel". */
  name: string;
  /** One German sentence telling the player what it does. */
  blurb: string;
  /**
   * Other sentences for certain settings, wherever a level has fixed them: `cardOf` in registry.ts picks the first that
   * fits. Adele's recording is called teil-<part>-<id>.
   */
  cards?: { id: string; when: Params; text: string }[];
  category: PartCategory;
  /** Allowed rotation step in degrees (360 = no rotation). */
  yawStep: 45 | 90 | 180 | 360;
  /** Parts with legs/brackets may hover above a support at any 5-cm height. */
  floating?: boolean;
  /**
   * Consists of freely moving bodies only, so it may also stand on supports reserved for 'lose'. 'reihe': several of them in
   * formation, too long for those, but they ride on a belt.
   */
  loose?: boolean | 'reihe';
  defaultParams?: Params;
  paramSpecs?: ParamSpec[];
  /**
   * Stage of the second notebook that brings this part along (docs/BAND2.md); parts of the first one have none. Until that
   * stage is delivered, the part appears nowhere in the game: see `undelivered` in src/levels/index.ts.
   */
  etappe?: number;
  /** Channels it listens to: `onSignal` is called when one of them changes. Default: `params.channel`. */
  inputs?(params: Params): string[];
  /** Volumes used for the overlap test in the editor. Keep them tight; they must contain all static colliders. */
  bounds(params: Params): Box[];
  /**
   * Points at which it stands on the ground, part-local; there has to be something under each of them, all at one height.
   * Default: its origin. Needed by parts whose foot is not below their origin, such as a gallows.
   */
  feet?(params: Params): { x: number; z: number }[];
  /** Tops on which other parts may stand. Heights must be multiples of 0.05. */
  supports?(params: Params): SupportRect[];
  build(b: PartBuilder, params: Params): PartBehavior | void;
}

/** What a part's `build` returns. All hooks are optional and run on the fixed sim tick. */
export interface PartBehavior {
  /** Called once after all parts are built, before the first step: a chance to adapt the own pose to the surroundings. */
  settle?(): void;
  /** Called before every physics step. */
  tick?(dt: number): void;
  /** The part's channel (params.channel) changed. Also called once at t=0 if the channel starts on. */
  onSignal?(on: boolean): void;
}

/** Values read by views, audio and goals. Must stay JSON-serialisable. */
export type PartState = Record<string, number | boolean | string | number[]>;

export interface ColliderOpts {
  material: MaterialId;
  /** Local position/rotation relative to the body it is attached to. */
  at?: [number, number, number];
  rot?: Quat;
  /** kg/m³ override. */
  density?: number;
  /** kg override (wins over density). */
  mass?: number;
  friction?: number;
  restitution?: number;
  sensor?: boolean;
  groups?: number;
  /** Light handling for laser beams. Default: opaque. */
  optics?: 'opaque' | 'mirror' | 'clear';
  onContact?(c: ContactInfo): void;
  /** Called every tick while a laser beam hits this collider. */
  onBeam?(dt: number): void;
}

export interface ContactInfo {
  started: boolean;
  /** The other side. */
  other: ColliderInfo;
  /** Relative speed of the two bodies right before the step, m/s. */
  speed: number;
  /** Approximate world position of the contact. */
  pos: V3;
}

export interface ColliderInfo {
  collider: RAPIER.Collider;
  body: BodyRef;
  opts: ColliderOpts;
  part: PartInstance;
}

export interface BodyOpts {
  /** Local pose inside the part. Default: part origin. */
  at?: [number, number, number];
  rot?: Quat;
  kind?: 'dynamic' | 'fixed' | 'kinematic';
  ccd?: boolean;
  linearDamping?: number;
  angularDamping?: number;
  gravityScale?: number;
  /** Attracted by magnets. */
  ferrous?: boolean;
  /** Effective wind cross-section in m² (0 = unaffected by fans). */
  windArea?: number;
  /** Cross-section in m² seen along the body's own x, y and z axis, for things that only a gust moves (dominoes). */
  gustArea?: [number, number, number];
}

export interface BodyRef {
  /** Unique inside the part. Equals the node name in the part's GLB. 'root' is the static body. */
  name: string;
  rb: RAPIER.RigidBody;
  opts: BodyOpts;
  part: PartInstance;
  /** false once removed from the simulation (burnt, popped, melted). Views hide the node. */
  alive: boolean;
  /** Pose of the previous tick, for render interpolation. */
  prevPos: V3;
  prevRot: Quat;
  prevVel: V3;
}

export interface PartInstance {
  id: string;
  def: PartDef;
  placement: Placement;
  params: Params;
  pos: V3;
  rot: Quat;
  state: PartState;
  behavior: PartBehavior;
  bodies: Map<string, BodyRef>;
}

export type SimEventType =
  | 'impact' // two things hit; strength = relative speed in m/s, data.a/data.b = materials, data.mass
  | 'trigger' // a mechanical trigger released (glove, scissors, catapult, car …)
  | 'signal' // channel switched; data.channel, data.on
  | 'click' // switch flipped
  | 'ignite' | 'extinguish' | 'explode' | 'launch' | 'pop' | 'cut' | 'melt' | 'ring' | 'bounce' | 'done' | 'custom';

export interface SimEvent {
  tick: number;
  type: SimEventType;
  part: string;
  partType: string;
  pos: V3;
  strength: number;
  data?: Record<string, number | string | boolean>;
}

export interface HeatSource {
  part: PartInstance;
  pos(): V3;
  radius: number;
  active(): boolean;
  /** Heats nothing but this spot, e.g. what is tied to the middle of a cord. */
  only?: Ignitable;
}
export interface Ignitable {
  part: PartInstance;
  pos(): V3;
  radius: number;
  /** Seconds of continuous exposure needed. */
  time: number;
  exposure: number;
  /**
   * Which collider of the part a laser has to hit to light this spot, `false` for none. Default: any of them, as long as
   * the beam ends within `radius` + 1 cm. A beam never lights a part it does not hit.
   */
  beam?: RAPIER.Collider | false;
  /**
   * This spot gives fire as well as catching it, so a cord can be tied on here: across a gap of one grid cell, fire then
   * passes in both directions between it and the nearest spot of the cord (`parts/_knoten.ts`).
   */
  tie?: boolean;
  /** On a cord: where along it the spot lies, 0…1. */
  share?: number;
  /** Does heat from this source, already within reach, count here? Default: yes. */
  accepts?(h: HeatSource): boolean;
  /** Set by the world once the spot lay in a puddle: nothing lights it for the rest of the run (`water.ts`). */
  wet?: boolean;
  /** `false`: water makes no difference here (ice). */
  soaks?: false;
  active(): boolean;
  onIgnite(): void;
}
/** Water pouring out of something. It leaves one puddle, where it lands; the rules are in `water.ts`. */
export interface WaterJet {
  part: PartInstance;
  origin(): V3;
  /** Of a drop that leaves, m/s. */
  velocity(): V3;
  active(): boolean;
  /** Seconds it has poured so far, and seconds since it stopped. */
  since: number;
  over: number;
  /** Written while it pours: the arc in world space, up to the first thing in its way, whatever that is. */
  path: V3[];
  /** Centre and current radius, from the moment the first drop lands. */
  puddle: { at: V3; r: number } | null;
}
/** Something that reacts to getting wet, once per run. Being an `Ignitable` in the puddle is enough not to catch fire. */
export interface Wettable {
  part: PartInstance;
  pos(): V3;
  /** The water has to come from at least this far above `pos`: over the rim of a pot, onto a flame. */
  rim?: number;
  wet: boolean;
  onWet(): void;
}
/** Light for things that need it to grow. Lasers have their own field. */
export interface LightSource {
  part: PartInstance;
  pos(): V3;
  range: number;
  active(): boolean;
}
/** Something that can be cut by scissors (ropes, balloon strings). Segment from a() to b(). */
export interface Cuttable {
  part: PartInstance;
  a(): V3;
  b(): V3;
  active(): boolean;
  onCut(): void;
}
export interface Poppable {
  part: PartInstance;
  /** If set, a laser only pops the thing by hitting this body (default: any collider of the part). */
  body?: BodyRef;
  pos(): V3;
  radius: number;
  active(): boolean;
  onPop(): void;
}
export interface Sharp {
  part: PartInstance;
  pos(): V3;
  radius: number;
}
export interface WindZone {
  part: PartInstance;
  origin(): V3;
  dir(): V3;
  length: number;
  radius: number;
  /** Air speed at the origin in m/s. */
  speed: number;
  /** Bodies heavier than this (kg) stand firm. Rolling resistance is not simulated, so any push would move them. */
  maxMass?: number;
  /** A short, hard blow: also moves bodies that have only a `gustArea`. */
  gust?: boolean;
  active(): boolean;
}
export interface MagnetField {
  part: PartInstance;
  pos(): V3;
  range: number;
  /** Peak acceleration in m/s² applied to ferrous bodies near the pole. */
  strength: number;
  active(): boolean;
}
export interface LaserEmitter {
  part: PartInstance;
  origin(): V3;
  dir(): V3;
  active(): boolean;
  /** Written every tick: polyline of the beam in world space. */
  path: V3[];
  /** Written with `path`: id of the part on which the beam ends, if any. */
  onto?: string | undefined;
}

/** A part that is being loud. Walls do not muffle it. */
export interface Noise {
  part: PartInstance;
  pos: V3;
  /** First tick at which it is quiet again. */
  until: number;
}

/** API handed to PartDef.build. All positions are part-local unless stated otherwise; +X is "forward". */
export interface PartBuilder {
  R: typeof RAPIER;
  world: import('./world.ts').SimWorld;
  part: PartInstance;
  /** Static body at the part pose. */
  root: BodyRef;
  body(name: string, opts?: BodyOpts): BodyRef;
  collider(body: BodyRef, desc: RAPIER.ColliderDesc, opts: ColliderOpts): RAPIER.Collider;
  toWorld(p: V3 | [number, number, number]): V3;
  dirToWorld(d: V3 | [number, number, number]): V3;
  /** World position of a point fixed to a moving body. */
  pointOn(body: BodyRef, local: V3 | [number, number, number]): V3;
  emit(type: SimEventType, opts?: { pos?: V3; strength?: number; data?: SimEvent['data'] }): void;
  /** Drive a channel as a source (ORed with other sources on it). Default: the part's own `params.channel`. */
  setSignal(on: boolean, channel?: string): void;
  /** Remove a body (and its joints) after the current step. */
  remove(body: BodyRef): void;
  /** Run after the current physics step (safe place to add/remove bodies or joints). */
  defer(fn: () => void): void;
  heat(s: Omit<HeatSource, 'part'>): HeatSource;
  ignitable(s: Omit<Ignitable, 'part' | 'exposure'>): Ignitable;
  cuttable(s: Omit<Cuttable, 'part'>): Cuttable;
  poppable(s: Omit<Poppable, 'part'>): Poppable;
  sharp(s: Omit<Sharp, 'part'>): Sharp;
  wind(s: Omit<WindZone, 'part'>): WindZone;
  magnet(s: Omit<MagnetField, 'part'>): MagnetField;
  laser(s: Omit<LaserEmitter, 'part' | 'path'>): LaserEmitter;
  /**
   * Loud from now on for so many seconds (`Infinity`: to the end), at `pos` or at the part's origin. What listens asks
   * `SimWorld.noiseAt`. A single bang or stroke is `BANG` seconds long.
   */
  noise(seconds: number, pos?: V3): void;
  water(s: Pick<WaterJet, 'origin' | 'velocity' | 'active'>): WaterJet;
  wettable(s: Omit<Wettable, 'part' | 'wet'>): Wettable;
  light(s: Omit<LightSource, 'part'>): LightSource;
}

export type WorldId = 'werkstatt' | 'dachboden' | 'kueche' | 'labor' | 'sternwarte';

export interface GoalCondition {
  /** Placement id of a fixed part. */
  part: string;
  /** Key in the part's state; the condition holds when it is truthy, or >= min if given. */
  state: string;
  min?: number;
}

export interface InventoryItem {
  part: string;
  count: number;
  /** Locked params. Anything in paramSpecs not listed here can be changed by the player. */
  params?: Params;
  /** Values a fresh part starts with; the player can change them. For when the part's own defaults would give the answer away. */
  preset?: Params;
}

export interface LevelDef {
  /** 1–20 */
  n: number;
  world: WorldId;
  title: string;
  /** Imperative German sentence: what must happen. */
  goalText: string;
  /** Short note from the inventor's diary shown when the level opens. */
  story: string;
  goal: GoalCondition[];
  /** Pre-placed, immovable parts. Give every one a readable id; goals and wires refer to it. */
  fixed: Placement[];
  inventory: InventoryItem[];
  /** Reference solution. Ids are free, parts must match the inventory. */
  solution: Omit<Placement, 'id'>[];
  /** Hints from vague to concrete, 3 per level. */
  hints: string[];
  /** Maximum number of placed parts for the third star. */
  parParts: number;
  /** Build area half extents on the table (default 1.2 × 0.6). */
  area?: { hx: number; hz: number };
  /** Initial camera: orbit target and spherical position in degrees/metres. */
  camera?: {
    target: [number, number, number]; azimuth: number; polar: number; distance: number;
    /** For windows taller than wide, where the view otherwise mostly looks along the table: when something has to be read from the front. */
    upright?: { azimuth: number; polar: number };
  };
  /** Seconds after which a run counts as finished without success (default 30). */
  timeout?: number;
}
