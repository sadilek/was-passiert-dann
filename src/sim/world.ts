import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { DT, FLOOR_Y, GRAVITY, MATERIALS, TABLE } from './constants.ts';
import { add, clamp, dist, dot, len, norm, QID, qInv, qLerp, qMul, qRot, qYaw, scale, sq, sub, v3 } from './math.ts';
import type { Quat, V3 } from './math.ts';
import { getPart, inputsOf } from './registry.ts';
import type {
  BodyOpts, BodyRef, ColliderInfo, ColliderOpts, Cuttable, HeatSource, Ignitable, LaserEmitter, LightSource, MagnetField, Noise,
  Params, PartBuilder, PartDef, PartInstance, Placement, Poppable, Sharp, SimEvent, SimEventType, WaterJet, Wettable, WindZone,
} from './types.ts';
import { updateWater } from './water.ts';

let ready: Promise<void> | null = null;
/** Must be awaited once before the first SimWorld is created. */
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init());

/** Pseudo part that owns table and floor, so that contact callbacks always see a part. */
const STAGE_DEF: PartDef = {
  id: '_stage', name: 'Tisch', blurb: '', category: 'bau', yawStep: 360, bounds: () => [], build: () => {},
};

const asV3 = (p: V3 | [number, number, number]): V3 => (Array.isArray(p) ? v3(p[0], p[1], p[2]) : p);
const MAX_BEAM = 6;
/** Radians between two rays of a beam that is swept round by a turning mirror: 3 mm at 1.5 m, as thin as a wick. */
const SWEEP_STEP = 0.002;
type BeamHit = Pick<RAPIER.RayColliderIntersection, 'collider' | 'timeOfImpact' | 'normal'>;
type BeamCast = (ray: RAPIER.Ray, max: number, exclude: RAPIER.Collider | undefined, accept: (c: RAPIER.Collider) => boolean) => BeamHit | null;
type BeamStrike = (info: ColliderInfo, at: V3) => void;
interface BeamRay { o: V3; d: V3; left: number; bounces: number }
/** The ray that met a mirror which turned in this step. */
type TurningMirror = BeamRay & { body: BodyRef };
const MAX_REFLECTIONS = 12;

/**
 * One run of the contraption. Fully deterministic: the same placements always give the same result, regardless of the
 * order in which the player put them down (see canonicalOrder).
 */
export class SimWorld {
  readonly R = RAPIER;
  readonly rapier: RAPIER.World;
  readonly parts = new Map<string, PartInstance>();
  readonly bodies: BodyRef[] = [];
  /**
   * All bodies but the roots, and whether they were already asleep at the previous tick. Only a root is fixed for good: ice
   * is built as a fixed body and falls when the ice under it melts.
   */
  private loose: { b: BodyRef; asleep: boolean }[] = [];
  readonly stage: PartInstance;
  tick = 0;
  /** Events since the last drainEvents() call. */
  private events: SimEvent[] = [];
  private queue = new RAPIER.EventQueue(true);
  private gravity = RAPIER.VectorOps.intoRaw({ x: 0, y: -GRAVITY, z: 0 });
  private colliders = new Map<number, ColliderInfo>();
  private deferred: (() => void)[] = [];
  private channelSources = new Map<string, Set<string>>();
  readonly channels = new Map<string, boolean>();

  readonly heatSources: HeatSource[] = [];
  readonly ignitables: Ignitable[] = [];
  readonly cuttables: Cuttable[] = [];
  readonly poppables: Poppable[] = [];
  readonly sharps: Sharp[] = [];
  readonly windZones: WindZone[] = [];
  readonly magnets: MagnetField[] = [];
  readonly lasers: LaserEmitter[] = [];
  /** By part id. What has gone quiet stays in here until it is loud again. */
  readonly noises = new Map<string, Noise>();
  readonly jets: WaterJet[] = [];
  readonly wettables: Wettable[] = [];
  readonly lights: LightSource[] = [];

  constructor(fixed: Placement[], placed: Placement[] = []) {
    this.rapier = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
    this.rapier.timestep = DT;
    // Our objects are centimetre-sized; this scales Rapier's contact tolerances accordingly.
    this.rapier.integrationParameters.lengthUnit = 0.1;
    this.rapier.integrationParameters.numSolverIterations = 6;
    this.rapier.integrationParameters.maxCcdSubsteps = 2;

    this.stage = this.instantiate(STAGE_DEF, { id: '_stage', part: '_stage', x: 0, y: 0, z: 0, yaw: 0 });
    const root = this.stage.bodies.get('root')!;
    this.addCollider(root, RAPIER.ColliderDesc.cuboid(TABLE.hx, TABLE.thickness / 2, TABLE.hz), {
      material: 'holz', at: [0, -TABLE.thickness / 2, 0], friction: 0.5,
    });
    this.addCollider(root, RAPIER.ColliderDesc.cuboid(5, 0.1, 5), { material: 'holz', at: [0, FLOOR_Y - 0.1, 0] });

    for (const p of [...fixed, ...canonicalOrder(placed)]) this.instantiate(getPart(p.part), p);
    // Collider poses follow their bodies from here on. World queries (castRay, castShape) see nothing before the first step.
    this.rapier.propagateModifiedBodyPositionsToColliders();
    for (const p of this.parts.values()) {
      if (!p.behavior.settle) continue;
      p.behavior.settle();
      this.rapier.propagateModifiedBodyPositionsToColliders();
    }
  }

  get time(): number {
    return this.tick * DT;
  }

  part(id: string): PartInstance {
    const p = this.parts.get(id);
    if (!p) throw new Error(`Kein Bauteil mit id ${id}`);
    return p;
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  isOn(channel: string): boolean {
    return this.channels.get(channel) ?? false;
  }

  colliderInfo(c: RAPIER.Collider): ColliderInfo | undefined {
    return this.colliders.get(c.handle);
  }

  free(): void {
    this.queue.free();
    this.gravity.free();
    this.rapier.free();
  }

  step(): void {
    const dt = DT;
    if (this.tick === 0) {
      for (const p of this.parts.values()) {
        if (inputsOf(p).some((ch) => this.isOn(ch))) p.behavior.onSignal?.(true);
      }
    }
    this.readBodies();
    for (const p of this.parts.values()) p.behavior.tick?.(dt);
    this.applyWind(dt);
    this.applyMagnets(dt);
    this.stepRapier();
    this.dispatchContacts();
    updateWater(this);
    this.traceLasers(dt);
    this.updateHeat(dt);
    this.updateSharps();
    this.flushDeferred();
    this.tick++;
  }

  emit(part: PartInstance, type: SimEventType, opts: { pos?: V3; strength?: number; data?: SimEvent['data'] } = {}): void {
    this.events.push({
      tick: this.tick, type, part: part.id, partType: part.def.id, pos: opts.pos ?? part.pos,
      strength: opts.strength ?? 1, ...(opts.data ? { data: opts.data } : {}),
    });
  }

  /** `part` drives `channel` (default: its own `params.channel`). Listeners: see `inputsOf`. */
  setSignal(part: PartInstance, on: boolean, channel?: string): void {
    const ch = channel ?? part.params['channel'];
    if (typeof ch !== 'string') return;
    let src = this.channelSources.get(ch);
    if (!src) this.channelSources.set(ch, (src = new Set()));
    if (on) src.add(part.id);
    else src.delete(part.id);
    const now = src.size > 0;
    if (now === this.isOn(ch)) return;
    this.channels.set(ch, now);
    this.emit(part, 'signal', { data: { channel: ch, on: now } });
    for (const p of this.parts.values()) if (inputsOf(p).includes(ch)) p.behavior.onSignal?.(now);
  }

  /** Pose and speed before the step. Each value is a trip into the physics engine, so whatever sleeps on is left alone. */
  private readBodies(): void {
    for (const l of this.loose) {
      const { b } = l;
      if (!b.alive) continue;
      const asleep = b.rb.isSleeping();
      if (asleep && l.asleep) continue;
      l.asleep = asleep;
      if (b.rb.isFixed()) continue;
      b.prevPos = b.rb.translation();
      b.prevRot = b.rb.rotation();
      b.prevVel = b.rb.linvel();
    }
  }

  /**
   * `rapier.step(queue)` without what it does afterwards: it goes through all bodies, colliders and joints in search of
   * those that a torn soft body has added or taken away. We have no soft bodies, and the search is a tenth of the whole tick.
   */
  private stepRapier(): void {
    const w = this.rapier;
    w.physicsPipeline.raw.stepWithEvents(
      this.gravity, w.integrationParameters.raw, w.islands.raw, w.broadPhase.raw, w.narrowPhase.raw, w.bodies.raw, w.colliders.raw,
      w.softBodies.raw, w.impulseJoints.raw, w.multibodyJoints.raw, w.ccdSolver.raw, this.queue.raw, undefined as never, null as never, null as never,
    );
  }

  // ---------------------------------------------------------------- building

  private instantiate(def: PartDef, placement: Placement): PartInstance {
    if (this.parts.has(placement.id)) throw new Error(`Doppelte Placement-Id: ${placement.id}`);
    const params: Params = { ...def.defaultParams, ...placement.params };
    const part: PartInstance = {
      id: placement.id, def, placement, params, pos: v3(placement.x, placement.y, placement.z),
      rot: qYaw(placement.yaw), state: {}, behavior: {}, bodies: new Map(),
    };
    if (def.id !== '_stage') this.parts.set(part.id, part);
    const root = this.addBody(part, 'root', { kind: 'fixed' });
    const own = <T extends object>(list: { push(x: T & { part: PartInstance }): unknown }, s: T) => {
      const full = Object.assign(s, { part });
      list.push(full);
      return full;
    };
    const world = this;
    const builder: PartBuilder = {
      R: RAPIER, world, part, root,
      body: (name, opts = {}) => this.addBody(part, name, opts),
      collider: (body, desc, opts) => this.addCollider(body, desc, opts),
      toWorld: (p) => add(part.pos, qRot(part.rot, asV3(p))),
      dirToWorld: (d) => qRot(part.rot, asV3(d)),
      pointOn: (body, local) => add(body.rb.translation(), qRot(body.rb.rotation(), asV3(local))),
      emit: (type, opts) => this.emit(part, type, opts),
      setSignal: (on, channel) => this.setSignal(part, on, channel),
      remove: (body) => this.deferred.push(() => this.removeBody(body)),
      defer: (fn) => this.deferred.push(fn),
      heat: (s) => own(this.heatSources, s),
      ignitable: (s) => own(this.ignitables, Object.assign(s, { exposure: 0 })),
      cuttable: (s) => own(this.cuttables, s),
      poppable: (s) => own(this.poppables, s),
      sharp: (s) => own(this.sharps, s),
      wind: (s) => own(this.windZones, s),
      magnet: (s) => own(this.magnets, s),
      laser: (s) => own(this.lasers, Object.assign(s, { path: [] as V3[] })),
      noise: (seconds, pos = part.pos) => {
        const until = Math.max(this.tick + Math.round(seconds / DT), this.noises.get(part.id)?.until ?? 0);
        this.noises.set(part.id, { part, pos, until });
      },
      water: (s) => own(this.jets, Object.assign(s, { since: 0, over: 0, path: [] as V3[], puddle: null })),
      wettable: (s) => own(this.wettables, Object.assign(s, { wet: false })),
      light: (s) => own(this.lights, s),
    };
    part.behavior = def.build(builder, params) ?? {};
    return part;
  }

  private addBody(part: PartInstance, name: string, opts: BodyOpts): BodyRef {
    if (part.bodies.has(name)) throw new Error(`${part.def.id}: Körper ${name} doppelt`);
    const kind = opts.kind ?? 'dynamic';
    const pos = add(part.pos, qRot(part.rot, asV3(opts.at ?? [0, 0, 0])));
    const rot = qMul(part.rot, opts.rot ?? QID);
    const D = RAPIER.RigidBodyDesc;
    const desc = kind === 'fixed' ? D.fixed() : kind === 'kinematic' ? D.kinematicPositionBased() : D.dynamic();
    desc.setTranslation(pos.x, pos.y, pos.z).setRotation(rot);
    if (opts.ccd) desc.setCcdEnabled(true);
    if (opts.linearDamping !== undefined) desc.setLinearDamping(opts.linearDamping);
    if (opts.angularDamping !== undefined) desc.setAngularDamping(opts.angularDamping);
    if (opts.gravityScale !== undefined) desc.setGravityScale(opts.gravityScale);
    const rb = this.rapier.createRigidBody(desc);
    const ref: BodyRef = { name, rb, opts, part, alive: true, prevPos: pos, prevRot: rot, prevVel: v3() };
    part.bodies.set(name, ref);
    this.bodies.push(ref);
    if (name !== 'root') this.loose.push({ b: ref, asleep: false });
    return ref;
  }

  private addCollider(body: BodyRef, desc: RAPIER.ColliderDesc, opts: ColliderOpts): RAPIER.Collider {
    const m = MATERIALS[opts.material];
    desc.setFriction(opts.friction ?? m.friction).setRestitution(opts.restitution ?? m.restitution);
    if (opts.mass !== undefined) desc.setMass(opts.mass);
    else desc.setDensity(opts.sensor ? 0 : (opts.density ?? m.density));
    if (opts.at) desc.setTranslation(...opts.at);
    if (opts.rot) desc.setRotation(opts.rot);
    if (opts.sensor) desc.setSensor(true);
    if (opts.groups !== undefined) desc.setCollisionGroups(opts.groups);
    desc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const T = RAPIER.ActiveCollisionTypes;
    desc.setActiveCollisionTypes(T.DEFAULT | T.KINEMATIC_FIXED);
    const c = this.rapier.createCollider(desc, body.rb);
    this.colliders.set(c.handle, { collider: c, body, opts, part: body.part });
    return c;
  }

  private removeBody(b: BodyRef): void {
    if (!b.alive) return;
    b.alive = false;
    b.prevPos = b.rb.translation();
    b.prevRot = b.rb.rotation();
    for (let i = 0; i < b.rb.numColliders(); i++) this.colliders.delete(b.rb.collider(i).handle);
    this.rapier.removeRigidBody(b.rb);
  }

  // ---------------------------------------------------------------- per-tick systems

  private flushDeferred(): void {
    while (this.deferred.length > 0) {
      const d = this.deferred;
      this.deferred = [];
      for (const f of d) f();
    }
  }

  private dispatchContacts(): void {
    const hits: [ColliderInfo, ColliderInfo, boolean][] = [];
    this.queue.drainCollisionEvents((h1, h2, started) => {
      const a = this.colliders.get(h1);
      const b = this.colliders.get(h2);
      if (a && b) hits.push([a, b, started]);
    });
    for (const [a, b, started] of hits) {
      if (!a.body.alive || !b.body.alive) continue;
      const speed = len(sub(a.body.prevVel, b.body.prevVel));
      const pos = this.contactPoint(a, b);
      a.opts.onContact?.({ started, other: b, speed, pos });
      b.opts.onContact?.({ started, other: a, speed, pos });
      if (started && speed > 0.05 && !a.opts.sensor && !b.opts.sensor) {
        const mass = Math.min(
          a.body.rb.isDynamic() ? a.body.rb.mass() : Infinity, b.body.rb.isDynamic() ? b.body.rb.mass() : Infinity,
        );
        const lead = a.body.rb.isDynamic() ? a : b;
        this.emit(lead.part, 'impact', {
          pos, strength: speed,
          data: { a: a.opts.material, b: b.opts.material, mass: Number.isFinite(mass) ? mass : 1 },
        });
      }
    }
  }

  private contactPoint(a: ColliderInfo, b: ColliderInfo): V3 {
    if (!a.opts.sensor && !b.opts.sensor) {
      const c = a.collider.contactCollider(b.collider, 0.01);
      if (c) return { x: c.point1.x, y: c.point1.y, z: c.point1.z };
    }
    return (a.body.rb.isDynamic() ? a : b).collider.translation();
  }

  private applyWind(dt: number): void {
    for (const w of this.windZones) {
      if (!w.active()) continue;
      const o = w.origin();
      const d = w.dir();
      for (const b of this.bodies) {
        const area = b.opts.windArea ?? (w.gust && b.alive ? facing(b, d) : 0);
        if (!b.alive || area <= 0 || !b.rb.isDynamic() || b.rb.mass() > (w.maxMass ?? Infinity)) continue;
        const air = jetSpeed(w, o, d, b.rb.translation());
        if (air <= 0 || this.occluded(o, b.rb.translation(), b)) continue;
        const v = air - dot(b.rb.linvel(), d);
        const f = 0.5 * 1.2 * area * v * Math.abs(v);
        // Never let one tick push the body faster than the air itself.
        const j = clamp(f * dt, -Math.abs(v) * b.rb.mass(), Math.abs(v) * b.rb.mass());
        b.rb.applyImpulse(scale(d, j), true);
      }
    }
  }

  /** Is anything loud within `range` metres of `p`, measured along the table? `self` does not hear itself. */
  noiseAt(p: V3, range: number, self?: PartInstance): boolean {
    for (const n of this.noises.values()) {
      if (n.until <= this.tick || n.part === self) continue;
      const [x, z] = [n.pos.x - p.x, n.pos.z - p.z];
      if (Math.sqrt(x * x + z * z) <= range + 0.005) return true;
    }
    return false;
  }

  /** Air speed in m/s that active fans produce at a world point; parts in the way shield it. `self` never shields. */
  airSpeedAt(p: V3, self?: BodyRef): number {
    let max = 0;
    for (const w of this.windZones) {
      if (!w.active()) continue;
      const o = w.origin();
      const air = jetSpeed(w, o, w.dir(), p);
      if (air > max && !this.occluded(o, p, self)) max = air;
    }
    return max;
  }

  /** True if something that belongs to a fixed body other than `ignore` blocks the straight line between two points. */
  private occluded(from: V3, to: V3, ignore?: BodyRef): boolean {
    const d = sub(to, from);
    const l = len(d);
    if (l < 1e-6) return false;
    const hit = this.rapier.castRay(
      new RAPIER.Ray(from, scale(d, 1 / l)), l, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined,
      (c) => {
        const info = this.colliders.get(c.handle);
        return !!info && info.body !== ignore && info.body.rb.isFixed();
      },
    );
    return hit !== null;
  }

  /** Does a lamp (or the like) shine on this world point? Nothing casts a shadow here. */
  litAt(p: V3): boolean {
    return this.lights.some((l) => l.active() && dist(l.pos(), p) <= l.range);
  }

  private applyMagnets(dt: number): void {
    for (const m of this.magnets) {
      if (!m.active()) continue;
      const p = m.pos();
      for (const b of this.bodies) {
        if (!b.alive || !b.opts.ferrous || !b.rb.isDynamic()) continue;
        const d = sub(p, b.rb.translation());
        const l = len(d);
        if (l > m.range || l < 1e-5) continue;
        const a = m.strength * sq(1 - l / m.range);
        b.rb.applyImpulse(scale(d, (a * b.rb.mass() * dt) / l), true);
      }
    }
  }

  private traceLasers(dt: number): void {
    if (this.lasers.length === 0) return;
    const cast: BeamCast = (ray, max, exclude, accept) => this.rapier.castRayAndGetNormal(
      ray, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude, undefined, accept,
    );
    /** `passing`: the beam only brushes the thing while a mirror turns. It has no time to heat it, so it lights it at once. */
    const strike = (passing: boolean) => (info: ColliderInfo, at: V3): void => {
      info.opts.onBeam?.(dt);
      for (const g of this.ignitables) {
        if (g.part !== info.part || g.wet || !g.active()) continue;
        if (g.beam === undefined ? dist(g.pos(), at) < g.radius + 0.01 : g.beam === info.collider) this.expose(g, passing ? g.time : dt * 2);
      }
      for (const p of this.poppables) {
        if (p.active() && p.part === info.part && (!p.body || p.body === info.body)) p.onPop();
      }
    };
    for (const l of this.lasers) {
      const turning: TurningMirror[] = [];
      this.followBeam(l, cast, strike(false), turning);
      for (const t of turning) this.sweepBeam(t, cast, strike(true));
    }
  }

  /** Parts that stand somewhere else than where they were built, see displace(). */
  readonly displaced = new Set<string>();
  /**
   * Only for the picture of the build phase: puts a part somewhere else, also between the cells of the grid, without building
   * everything anew. What a part has worked out while it was built still belongs to the old place, so a run must never begin
   * with such a world, and `Session` never lets it.
   */
  displace(part: PartInstance, pos: V3, rot: Quat): void {
    const { pos: from, rot: was } = part;
    if (from.x === pos.x && from.y === pos.y && from.z === pos.z && was.x === rot.x && was.y === rot.y && was.z === rot.z && was.w === rot.w) return;
    const turn = qMul(rot, qInv(was));
    const moved = (p: V3): V3 => add(pos, qRot(turn, sub(p, from)));
    for (const b of part.bodies.values()) {
      b.rb.setTranslation(b.prevPos = moved(b.rb.translation()), false);
      b.rb.setRotation(b.prevRot = qMul(turn, b.rb.rotation()), false);
    }
    for (const l of this.lasers) {
      if (l.part !== part) continue;
      const [o, d] = [moved(l.origin()), qRot(turn, l.dir())];
      l.origin = () => o;
      l.dir = () => d;
    }
    part.pos = pos;
    part.rot = rot;
    this.displaced.add(part.id);
    if (!this.lasers.length) return;
    this.rapier.propagateModifiedBodyPositionsToColliders();
    this.aimed = false;
  }

  private aimed = false;
  /**
   * Fills `path` of all lasers that are on before the first step, for the build phase. Changes nothing else: cells do not
   * see the light, nothing catches fire. World queries need a step first, so this asks every collider itself.
   */
  aimLasers(): void {
    if (this.aimed || this.tick > 0) return;
    this.aimed = true;
    for (const l of this.lasers) this.followBeam(l, this.castStill());
  }

  /**
   * For the build phase as well: where the beams go that meet the mirror `body` once it has turned by `turn` around its
   * origin, together with the bodies in `along`. One piece each, from the mirror to the first obstacle; none if it then
   * shows them its back or its edge (mirrors face +X). Lasers count whether they are on or not. Changes nothing.
   */
  aimTurned(body: BodyRef, turn: Quat, along: BodyRef[] = []): [V3, V3][] {
    const cast = this.castStill([body, ...along], turn);
    const front = qRot(qMul(turn, body.rb.rotation()), v3(1, 0, 0));
    const pieces: [V3, V3][] = [];
    for (const l of this.lasers) {
      const o = l.origin();
      const path = [o];
      let at = -1;
      this.followRay({ o, d: norm(l.dir()), left: MAX_BEAM, bounces: 0, skip: l.part }, cast, (info) => {
        if (at < 0 && info.body === body && info.opts.optics === 'mirror') at = path.length - 1;
      }, path);
      const [a, b] = [path[at], path[at + 1]];
      if (a && b && dot(norm(sub(b, a)), front) > 0.05) pieces.push([a, b]);
    }
    return pieces;
  }

  /** Rays before the first step. The bodies in `moved` answer as if each had been turned around its origin. */
  private castStill(moved: BodyRef[] = [], turn: Quat = QID): BeamCast {
    const back = qInv(turn);
    return (ray, max, exclude, accept) => {
      let best: BeamHit | null = null;
      // Instead of the body, turn the ray the other way.
      const rays = new Map(moved.map((b) => {
        const c = b.rb.translation();
        return [b, new RAPIER.Ray(add(c, qRot(back, sub(asV3(ray.origin), c))), qRot(back, asV3(ray.dir)))];
      }));
      for (const { collider, body } of this.colliders.values()) {
        if (!body.alive || collider === exclude || collider.isSensor() || !accept(collider)) continue;
        const own = rays.get(body);
        const h = collider.castRayAndGetNormal(own ?? ray, best?.timeOfImpact ?? max, true);
        if (!h || (best && h.timeOfImpact >= best.timeOfImpact)) continue;
        best = { collider, timeOfImpact: h.timeOfImpact, normal: own ? qRot(turn, asV3(h.normal)) : h.normal };
      }
      return best;
    };
  }

  /** Follows one beam from mirror to mirror and records its path. */
  private followBeam(l: LaserEmitter, cast: BeamCast, onHit?: BeamStrike, turning?: TurningMirror[]): void {
    l.path = [];
    l.onto = undefined;
    if (!l.active()) return;
    const o = l.origin();
    l.path.push(o);
    l.onto = this.followRay({ o, d: norm(l.dir()), left: MAX_BEAM, bounces: 0, skip: l.part }, cast, onHit, l.path, turning);
  }

  /** Returns the id of the part at which the ray ends, if any. */
  private followRay(
    r: BeamRay & { skip: PartInstance }, cast: BeamCast, onHit?: BeamStrike, path?: V3[], turning?: TurningMirror[],
  ): string | undefined {
    let { o, d, left } = r;
    let exclude: RAPIER.Collider | undefined;
    let onto: string | undefined;
    for (let i = r.bounces; i <= MAX_REFLECTIONS; i++) {
      const hit = cast(new RAPIER.Ray(o, d), left, exclude, (c) => {
        const info = this.colliders.get(c.handle);
        return !!info && info.opts.optics !== 'clear' && !(i === r.bounces && info.part === r.skip);
      });
      if (!hit) {
        path?.push(add(o, scale(d, left)));
        break;
      }
      const at = add(o, scale(d, hit.timeOfImpact));
      path?.push(at);
      const info = this.colliders.get(hit.collider.handle)!;
      if (turning && this.turnsMirror(info.body)) turning.push({ o, d, left, bounces: i, body: info.body });
      onHit?.(info, at);
      onto = info.part.id;
      if (info.opts.optics !== 'mirror') break;
      d = reflect(d, hit.normal);
      o = add(at, scale(d, 1e-4));
      exclude = hit.collider;
      left -= hit.timeOfImpact;
      if (left <= 0) break;
    }
    return onto;
  }

  private turnsMirror(b: BodyRef): boolean {
    if (b.rb.isFixed()) return false;
    const q = b.rb.rotation();
    if (q.x === b.prevRot.x && q.y === b.prevRot.y && q.z === b.prevRot.z && q.w === b.prevRot.w) return false;
    for (let i = 0; i < b.rb.numColliders(); i++) if (this.colliders.get(b.rb.collider(i).handle)?.opts.optics === 'mirror') return true;
    return false;
  }

  /**
   * A mirror turns by up to 2° per tick, so the beam behind it would jump over a thread or a wick. This sends out the
   * rays in between, as if the mirror stood in each of the poses since the previous tick.
   */
  private sweepBeam(t: TurningMirror, cast: BeamCast, onHit: BeamStrike): void {
    const { rb, prevRot, part } = t.body;
    const now = rb.rotation();
    const turn = qMul(now, qInv(prevRot));
    // The beam turns twice as far as the mirror; the vector part of a small rotation is half its angle.
    const n = Math.ceil((4 * Math.sqrt(turn.x * turn.x + turn.y * turn.y + turn.z * turn.z)) / SWEEP_STEP);
    const c = rb.translation();
    for (let k = 1; k < n; k++) {
      // Instead of moving the mirror back, move the ray forward with it.
      const ahead = qMul(now, qInv(qLerp(prevRot, now, k / n)));
      const ray = new RAPIER.Ray(add(c, qRot(ahead, sub(t.o, c))), qRot(ahead, t.d));
      let best: BeamHit | null = null;
      for (let i = 0; i < rb.numColliders(); i++) {
        const collider = rb.collider(i);
        if (collider.isSensor()) continue;
        const h = collider.castRayAndGetNormal(ray, best?.timeOfImpact ?? t.left, true);
        if (h && (!best || h.timeOfImpact < best.timeOfImpact)) best = { collider, timeOfImpact: h.timeOfImpact, normal: h.normal };
      }
      if (!best || this.colliders.get(best.collider.handle)?.opts.optics !== 'mirror') continue;
      const d = reflect(t.d, qRot(qInv(ahead), asV3(best.normal)));
      const o = add(t.o, scale(t.d, best.timeOfImpact));
      this.followRay({ o, d, left: t.left - best.timeOfImpact, bounces: t.bounces + 1, skip: part }, cast, onHit);
    }
  }

  /** Returns whether it has caught fire. */
  private expose(g: Ignitable, dt: number): boolean {
    // `updateHeat` cools by dt every tick, so exposure only grows while something keeps heating it.
    g.exposure += dt * 2;
    if (g.exposure < g.time) return false;
    g.exposure = 0;
    g.onIgnite();
    return true;
  }

  private hotSpots(): { h: HeatSource; at: V3 }[] {
    const out: { h: HeatSource; at: V3 }[] = [];
    for (const h of this.heatSources) if (h.active()) out.push({ h, at: h.pos() });
    return out;
  }

  private updateHeat(dt: number): void {
    // Only something that catches fire or bursts can change what is hot while this goes through the list.
    let hot = this.hotSpots();
    for (const g of this.ignitables) {
      if (g.wet || !g.active()) continue;
      if (hot.length > 0) {
        const p = g.pos();
        for (const { h, at } of hot) {
          if (h.part === g.part || (h.only && h.only !== g) || dist(at, p) > h.radius + g.radius) continue;
          if (g.accepts && !g.accepts(h)) continue;
          if (this.expose(g, dt)) hot = this.hotSpots();
          break;
        }
      }
      g.exposure = Math.max(0, g.exposure - dt);
    }
    for (const p of this.poppables) {
      if (hot.length === 0) break;
      if (!p.active()) continue;
      const near = hot.some(({ h, at }) => !h.only && h.part !== p.part && dist(at, p.pos()) < h.radius + p.radius);
      if (!near) continue;
      p.onPop();
      hot = this.hotSpots();
    }
  }

  private updateSharps(): void {
    for (const p of this.poppables) {
      if (!p.active()) continue;
      for (const s of this.sharps) {
        if (s.part !== p.part && dist(s.pos(), p.pos()) < s.radius + p.radius) {
          p.onPop();
          break;
        }
      }
    }
  }
}

const reflect = (d: V3, n: V3): V3 => norm(sub(d, scale(n, 2 * dot(d, n))));

/** Cross-section that a body with a `gustArea` turns towards a wind from direction d. */
function facing(b: BodyRef, d: V3): number {
  const a = b.opts.gustArea;
  if (!a) return 0;
  const l = qRot(qInv(b.rb.rotation()), d);
  return Math.abs(l.x) * a[0] + Math.abs(l.y) * a[1] + Math.abs(l.z) * a[2];
}

/** Air speed of a fan jet at a world point, 0 outside of it. `o` and `d` are the zone's origin and direction. */
function jetSpeed(w: WindZone, o: V3, d: V3, at: V3): number {
  const rel = sub(at, o);
  const along = dot(rel, d);
  if (along < 0 || along > w.length) return 0;
  const radial = len(sub(rel, scale(d, along)));
  // The jet widens slightly with distance.
  const r = w.radius * (1 + 0.35 * (along / w.length));
  if (radial > r) return 0;
  return w.speed * (1 - 0.75 * (along / w.length)) * (1 - 0.5 * sq(radial / r));
}

/** Placement order must not influence the result, so player parts are inserted in a canonical order. */
export function canonicalOrder(placed: Placement[]): Placement[] {
  const key = (p: Placement) =>
    [p.part, p.x.toFixed(3), p.y.toFixed(3), p.z.toFixed(3), p.yaw, JSON.stringify(p.params ?? {})].join('|');
  return [...placed].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}
