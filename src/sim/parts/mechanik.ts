import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { DT, GRAVITY } from '../constants.ts';
import { add, clamp, dot, qInv, qRot, scale, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import type { BodyRef, Box, ColliderInfo, PartBuilder, PartInstance } from '../types.ts';

/**
 * Shared building blocks of the chain mechanics parts: strike plates (mechanical triggers), ropes that can be cut or
 * burnt, and rails that keep a dynamic body on exactly one degree of freedom.
 */

/** Collision groups for colliders that are only there for raycasts (laser, wind) and never push anything. */
export const GHOST = 0x0001_0000;

export const toLocal = (part: PartInstance, p: V3): V3 => qRot(qInv(part.rot), sub(p, part.pos));
export const dirToLocal = (part: PartInstance, d: V3): V3 => qRot(qInv(part.rot), d);

export const smooth = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

// -------------------------------------------------------------------------------------------------- strike plate

/** A strike plate releases when something of at least MASS kg moves towards it with at least SPEED m/s … */
export const STRIKE_SPEED = 0.08;
export const STRIKE_MASS = 0.1;
/** … or when something it already touches is pressed against it with at least this force (N) for two ticks. */
export const STRIKE_FORCE = 3;
/** Height range and width of every plate: tall enough for a domino's top edge, low enough for a rolling marble. */
export const PLATE = { y0: 0.01, y1: 0.12, w: 0.09, t: 0.012, stroke: 0.012 };

export const plateBox = (x: number): Box => ({
  c: [x + PLATE.t / 2, (PLATE.y0 + PLATE.y1) / 2, 0], h: [PLATE.t / 2, (PLATE.y1 - PLATE.y0) / 2, PLATE.w / 2],
});

/**
 * Red plate at the rear of a part whose front face is at local x. Body name `platte`; it is pushed in by 12 mm once hit.
 * Every trigger part of this family uses the same plate, so that one rule holds for all of them.
 */
export function strikePlate(b: PartBuilder, x: number, onHit: (speed: number, pos: V3) => void): { tick(): void; hit: boolean } {
  const plate = b.body('platte', { kind: 'kinematic', at: [x, 0, 0] });
  const touching = new Map<number, ColliderInfo>();
  const fwd = b.dirToWorld([1, 0, 0]);
  let pressed = 0;
  let travel = 0;
  const box = plateBox(0);
  const self = {
    hit: false,
    tick() {
      if (self.hit) {
        if (travel >= PLATE.stroke) return;
        travel = Math.min(PLATE.stroke, travel + 0.4 * DT);
        plate.rb.setNextKinematicTranslation(b.toWorld([x + travel, 0, 0]));
        return;
      }
      let force = 0;
      for (const [h, o] of touching) {
        if (!o.body.alive) {
          touching.delete(h);
          continue;
        }
        b.world.rapier.contactPair(col, o.collider, (m) => {
          for (let i = 0; i < m.numContacts(); i++) force += m.contactImpulse(i) / DT;
        });
      }
      pressed = force >= STRIKE_FORCE ? pressed + 1 : 0;
      if (pressed >= 2) release(STRIKE_SPEED, b.toWorld([x, 0.06, 0]));
    },
  };
  const release = (speed: number, pos: V3) => {
    if (self.hit) return;
    self.hit = true;
    b.emit('trigger', { pos, strength: speed });
    onHit(speed, pos);
  };
  const col = b.collider(plate, b.R.ColliderDesc.roundCuboid(box.h[0] - 0.002, box.h[1] - 0.002, box.h[2] - 0.002, 0.002), {
    material: 'metall', at: box.c, friction: 0.2, restitution: 0.1,
    onContact: (c) => {
      const h = c.other.collider.handle;
      if (!c.started) {
        touching.delete(h);
        return;
      }
      if (!c.other.body.rb.isDynamic()) return;
      touching.set(h, c.other);
      const speed = dot(c.other.body.prevVel, fwd);
      if (speed >= STRIKE_SPEED && c.other.body.rb.mass() >= STRIKE_MASS) release(speed, c.pos);
    },
  });
  return self;
}

// -------------------------------------------------------------------------------------------------- one-axis bodies

/**
 * Keeps a dynamic body on a straight rail. The body takes part in collisions with its full mass, but after every step
 * everything except the motion along the axis is discarded, so it can neither tilt nor be pushed off course.
 */
export class Rail {
  /** Travel from the start pose in metres. */
  s = 0;
  private readonly dir: V3;
  private readonly base: V3;

  constructor(
    b: PartBuilder, readonly body: BodyRef, axis: [number, number, number], readonly min: number, readonly max: number,
  ) {
    this.dir = b.dirToWorld(axis);
    this.base = body.rb.translation();
    body.rb.setEnabledRotations(false, false, false, false);
  }
  /** Reads back what the solver did. Call at the start of a tick. */
  read(): number {
    this.s = clamp(dot(sub(this.body.rb.translation(), this.base), this.dir), this.min, this.max);
    return dot(this.body.rb.linvel(), this.dir);
  }
  /** Puts the body back on the rail with speed v along the axis; stops at the ends. */
  write(v: number, wake = true): void {
    let u = v;
    if (this.s <= this.min) u = Math.max(0, u);
    if (this.s >= this.max) u = Math.min(0, u);
    // Do not overshoot the end within this step.
    u = clamp(u, (this.min - this.s) / DT, (this.max - this.s) / DT);
    this.body.rb.setTranslation(add(this.base, scale(this.dir, this.s)), wake);
    this.body.rb.setLinvel(scale(this.dir, u), wake);
  }
}

/**
 * Rapier 0.21 keeps the world-space contact normals of two bodies as long as their relative pose does not change. If
 * they turn together (load on a tilting basket), the old normal stays and nothing ever slides. Touching the colliders
 * forces fresh contacts; call it every tick while a body that carries things turns.
 */
export function refreshContacts(body: BodyRef): void {
  for (let i = 0; i < body.rb.numColliders(); i++) {
    const c = body.rb.collider(i);
    const t = c.translationWrtParent();
    if (t) c.setTranslationWrtParent(t);
  }
}

/** Free hinge between the static body and `body` around local +Z, with angle limits in radians (relative to the root). */
export function hinge(b: PartBuilder, body: BodyRef, at: [number, number, number], min: number, max: number): RAPIER.RevoluteImpulseJoint {
  const j = b.world.rapier.createImpulseJoint(
    b.R.JointData.revolute(v3(...at), v3(), v3(0, 0, 1)), b.root.rb, body.rb, true,
  ) as RAPIER.RevoluteImpulseJoint;
  j.setLimits(min, max);
  j.setContactsEnabled(false);
  return j;
}

/** Dynamic bodies of other parts whose centre lies in a box given in the local frame of `frame` (or of the part). */
export function bodiesIn(b: PartBuilder, box: Box, frame?: BodyRef): BodyRef[] {
  const o = frame ? frame.rb.translation() : b.part.pos;
  const q = qInv(frame ? frame.rb.rotation() : b.part.rot);
  return b.world.bodies.filter((x) => {
    if (!x.alive || x.part === b.part || !x.rb.isDynamic()) return false;
    const p = qRot(q, sub(x.rb.translation(), o));
    return Math.abs(p.x - box.c[0]) <= box.h[0] && Math.abs(p.y - box.c[1]) <= box.h[1] && Math.abs(p.z - box.c[2]) <= box.h[2];
  });
}

// -------------------------------------------------------------------------------------------------- ropes

/** Seconds from catching fire until the rope parts. */
export const ROPE_BURN = 0.4;
/** Ignition radius of a rope and spacing of its ignition points; the lowest point follows the fuse rule of family D. */
const ROPE_R = 0.04;

/**
 * Makes the straight rope segment from `foot` (at table height, on the grid) up to `top` cuttable by scissors and
 * burnable by flames and laser beams. `onPart` runs once, with the part-local point where the rope parted.
 * state: cut · brennt
 */
export function breakableRope(b: PartBuilder, foot: V3, top: V3, onPart: (at: V3, how: 'schnitt' | 'feuer' | 'geloest') => void): { tick(): void; release(): void } {
  const st = b.part.state;
  st['cut'] = false;
  st['brennt'] = false;
  let burning = 0;
  let burnAt = foot;
  const intact = () => st['cut'] === false;
  const d = sub(top, foot);
  const l = Math.sqrt(dot(d, d));
  const at = (t: number) => add(foot, scale(d, t));
  const wa = b.toWorld(foot);
  const wb = b.toWorld(top);
  const part = (p: V3, how: 'schnitt' | 'feuer') => {
    if (!intact()) return;
    st['cut'] = true;
    st['brennt'] = false;
    b.emit('cut', { pos: b.toWorld(p), data: { wie: how } });
    onPart(p, how);
  };
  b.cuttable({ a: () => wa, b: () => wb, active: intact, onCut: () => part(at(Math.min(1, 0.1 / l)), 'schnitt') });
  const n = Math.max(1, Math.round(l / 0.05));
  for (let i = 0; i <= n; i++) {
    const p = at(i / n);
    const w = b.toWorld(p);
    b.ignitable({
      pos: () => w, radius: ROPE_R, time: 0.1, active: () => intact() && !st['brennt'],
      onIgnite: () => {
        if (st['brennt']) return;
        st['brennt'] = true;
        burnAt = p;
        b.emit('ignite', { pos: w, strength: 0.5 });
      },
    });
  }
  // Something for laser beams to hit. Not on the root body: a rope does not shield the wind.
  const line = b.body('seil', { kind: 'kinematic' });
  const rot = Math.abs(d.x) + Math.abs(d.z) < 1e-6 ? undefined : between(v3(0, 1, 0), scale(d, 1 / l));
  b.collider(line, b.R.ColliderDesc.cylinder(l / 2, 0.004), {
    material: 'stoff', at: [foot.x + d.x / 2, foot.y + d.y / 2, foot.z + d.z / 2], groups: GHOST, ...(rot ? { rot } : {}),
  });
  return {
    tick() {
      if (st['brennt'] && (burning += DT) >= ROPE_BURN) part(burnAt, 'feuer');
      if (!intact() && line.alive) b.remove(line);
    },
    /** The latch lets go of the undamaged rope: same consequences, but nothing is torn (no `cut` event). */
    release() {
      if (!intact()) return;
      st['cut'] = true;
      st['brennt'] = false;
      onPart(foot, 'geloest');
    },
  };
}

/** Shortest rotation from unit vector a to unit vector c. */
function between(a: V3, c: V3): { x: number; y: number; z: number; w: number } {
  const w = 1 + dot(a, c);
  const q = { x: a.y * c.z - a.z * c.y, y: a.z * c.x - a.x * c.z, z: a.x * c.y - a.y * c.x, w };
  const n = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + w * w);
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

/**
 * Loose thread for display only (Verlet chain in part-local coordinates, never touches the physics world). One end
 * follows `pin`, the rest dangles and lies down on the plane y = floor.
 */
export class Strand {
  private p: V3[];
  private q: V3[];
  private readonly seg: number;
  constructor(from: V3, to: V3, n: number, private pin: () => V3, private floor = 0.002) {
    this.p = Array.from({ length: n + 1 }, (_, i) => add(from, scale(sub(to, from), i / n)));
    this.q = this.p.map((x) => ({ ...x }));
    const d = sub(to, from);
    this.seg = Math.sqrt(dot(d, d)) / n;
  }
  /** Flat list x, y, z, … starting at the pinned end. */
  points(): number[] {
    return this.p.flatMap((v) => [v.x, v.y, v.z]);
  }
  tick(): void {
    const { p, q } = this;
    for (let i = 1; i < p.length; i++) {
      const v = scale(sub(p[i]!, q[i]!), 0.995);
      q[i] = p[i]!;
      p[i] = add(p[i]!, v3(v.x, v.y - GRAVITY * DT * DT, v.z));
    }
    p[0] = this.pin();
    for (let k = 0; k < 8; k++) {
      for (let i = 1; i < p.length; i++) {
        const d = sub(p[i]!, p[i - 1]!);
        const l = Math.sqrt(dot(d, d)) || 1e-9;
        const c = scale(d, (l - this.seg) / l / (i === 1 ? 1 : 2));
        if (i > 1) p[i - 1] = add(p[i - 1]!, c);
        p[i] = sub(p[i]!, c);
      }
    }
    for (let i = 1; i < p.length; i++) {
      if (p[i]!.y >= this.floor) continue;
      p[i]!.y = this.floor;
      q[i] = { ...p[i]! };
    }
  }
}
