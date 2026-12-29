import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { add, clamp, cross, dot, len, qAxis, qMul, scale, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import type { BodyRef, ColliderInfo, ContactInfo, PartBuilder, ParamSpec, ParamValue } from '../types.ts';
import type { SimWorld } from '../world.ts';
import { STRIKE_MASS, STRIKE_SPEED } from './mechanik.ts';

/** Shared building blocks of the electric parts: channel options, hit detection, surfaces that hold rolling balls. */

const CHANNELS = [
  { value: 'rot', label: 'Rot' }, { value: 'blau', label: 'Blau' }, { value: 'gruen', label: 'Grün' }, { value: 'gelb', label: 'Gelb' },
];
export const KANAL: ParamSpec = { key: 'channel', label: 'Farbe', values: CHANNELS };
export const AUSGANG: ParamSpec = { key: 'ausgang', label: 'Ausgang', values: CHANNELS };

export const spec = (key: string, label: string, ...values: [ParamValue, string][]): ParamSpec => ({
  key, label, values: values.map(([value, l]) => ({ value, label: l })),
});

export const Z = v3(0, 0, 1);
export const X = v3(1, 0, 0);

/** Same rule as the strike plates of the mechanics family: at least 0.1 kg arriving with at least 0.08 m/s. */
export const isHit = (c: ContactInfo): boolean =>
  c.started && c.speed >= STRIKE_SPEED && c.other.body.rb.isDynamic() && c.other.body.rb.mass() >= STRIKE_MASS;

/** Velocity of the point `pos` of a body before the step, from its current spin and its previous linear velocity. */
export const velocityAt = (b: BodyRef, pos: V3): V3 => add(b.prevVel, cross(b.rb.angvel(), sub(pos, b.rb.translation())));

/** Keeps track of the dynamic bodies that currently touch a collider. Pass `onContact` to the collider's options. */
export class Touching {
  private set = new Map<number, ColliderInfo>();
  onContact = (c: ContactInfo): void => {
    if (!c.started) this.set.delete(c.other.collider.handle);
    else if (c.other.body.rb.isDynamic()) this.set.set(c.other.collider.handle, c.other);
  };
  get size(): number {
    return this.set.size;
  }
  colliders(): ColliderInfo[] {
    for (const [h, o] of this.set) if (!o.body.alive) this.set.delete(h);
    return [...this.set.values()];
  }
  bodies(): BodyRef[] {
    return [...new Set(this.colliders().map((c) => c.body))];
  }
}

/**
 * Rolling resistance. A ball on a moving or felt-covered surface would otherwise roll on for ever (or run backwards on a
 * conveyor belt). Damping only the spin lets contact friction do the rest: the ball takes on the speed of the surface
 * with a rate of 2/7·`rate` per second. `brake` (m/s²) additionally slows the horizontal motion, or only
 * the part of it along `axis`.
 */
export function holdBalls(on: ColliderInfo[], rate: number, dt: number, brake = 0, axis?: V3): void {
  for (const c of on) {
    if (c.collider.shapeType() !== RAPIER.ShapeType.Ball) continue;
    const w = c.body.rb.angvel();
    if (dot(w, w) > 1e-8) c.body.rb.setAngvel(scale(w, 1 - rate * dt), false);
    if (brake === 0) continue;
    const v = c.body.rb.linvel();
    const slide = axis ? scale(axis, dot(v, axis)) : v3(v.x, 0, v.z);
    const h = len(slide);
    if (h > 1e-4) c.body.rb.setLinvel(sub(v, scale(slide, Math.min(1, (brake * dt) / h))), false);
  }
}

/** Felt, rubber mats, toast: nothing bounces on it except the rubber ball, which bounces on everything. */
export const dead = (c: RAPIER.Collider): RAPIER.Collider => {
  c.setRestitution(0);
  c.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);
  return c;
};

/** The given bodies plus everything that stands on them. */
export function stackOn(world: SimWorld, bodies: BodyRef[]): BodyRef[] {
  const seen = new Set(bodies);
  for (const b of seen) {
    const y = b.rb.translation().y;
    for (let i = 0; i < b.rb.numColliders(); i++) {
      const col = b.rb.collider(i);
      const near: RAPIER.Collider[] = [];
      world.rapier.contactPairsWith(col, (o) => near.push(o));
      for (const o of near) {
        const body = world.colliderInfo(o)?.body;
        if (!body?.alive || seen.has(body) || !body.rb.isDynamic() || body.rb.translation().y < y + 0.005) continue;
        let touches = false;
        world.rapier.contactPair(col, o, (m) => (touches ||= m.numSolverContacts() > 0));
        if (touches) seen.add(body);
      }
    }
  }
  return [...seen];
}

/** Moves `v` towards `to` by at most `step`. */
export const approach = (v: number, to: number, step: number): number => v + clamp(to - v, -step, step);

/**
 * Moving decoration (rotor, record, clock hand): a kinematic body without colliders, so it never influences the physics
 * and the generic view animates the GLB node of the same name. The returned function turns it about a local axis to an
 * angle in revolutions.
 */
export function spinner(b: PartBuilder, name: string, at: [number, number, number], axis: V3, start = 0): (revolutions: number) => void {
  const pose = (rev: number) => qAxis(axis, (rev % 1) * 2 * Math.PI);
  const body = b.body(name, { kind: 'kinematic', at, rot: pose(start) });
  return (rev) => body.rb.setNextKinematicRotation(qMul(b.part.rot, pose(rev)));
}
