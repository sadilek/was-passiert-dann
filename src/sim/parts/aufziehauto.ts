import { add, clamp, cross, dot, norm, qRot, scale, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { ContactInfo } from '../types.ts';
import { STRIKE_MASS, STRIKE_SPEED, toLocal } from './mechanik.ts';

/**
 * Clockwork car. Any push from behind, or simply starting to roll forwards, releases the spring: 6 s at 0.5 m/s.
 * The wheels are nearly frictionless spheres; drive, side grip and steering are forces of limited strength, so the car
 * keeps its course, pushes light things and stalls at heavy ones. In the air it turns back upright and on course, so it
 * lands on its wheels after driving off a step.
 * state: running · rest (share of the spring left) · rad (wheel angle in radians)
 */
export const CAR = { l: 0.16, h: 0.08, w: 0.08, kg: 0.4, speed: 0.5, range: 3, force: 3.2, wheel: 0.018 };

registerPart({
  id: 'aufziehauto', name: 'Aufziehauto', blurb: 'Ein Schubs, und es kennt nur noch geradeaus.', category: 'mechanik', yawStep: 45, loose: true,
  bounds: () => [{ c: [0, CAR.h / 2, 0], h: [CAR.l / 2, CAR.h / 2, CAR.w / 2] }],
  build(b) {
    const { l, h, w, kg, speed, range, force, wheel } = CAR;
    const C = b.R.ColliderDesc;
    const st = b.part.state;
    st['running'] = false;
    st['rest'] = 1;
    st['rad'] = 0;
    const car = b.body('karosserie', { angularDamping: 0.5 });
    const wheels = new Set<number>();
    let left = range / speed;

    const start = (v: number, pos: V3) => {
      if (st['running'] || left <= 0) return;
      st['running'] = true;
      car.rb.wakeUp();
      b.emit('trigger', { pos, strength: v });
    };
    const forward = () => qRot(car.rb.rotation(), v3(1, 0, 0));
    const onContact = (c: ContactInfo) => {
      if (!c.started || st['running'] || !c.other.body.rb.isDynamic() || c.other.body.rb.mass() < STRIKE_MASS) return;
      const v = dot(c.other.body.prevVel, forward());
      if (v >= STRIKE_SPEED && dot(forward(), add(c.pos, scale(car.rb.translation(), -1))) < 0) start(v, c.pos);
    };
    const y0 = 0.014;
    b.collider(car, C.roundCuboid(l / 2 - 0.01, (h - y0) / 2 - 0.006, w / 2 - 0.006, 0.006), {
      material: 'metall', at: [-0.004, (h + y0) / 2, 0], mass: kg * 0.18, friction: 0.2, restitution: 0.1, onContact,
    });
    // The front bumper sits high, so that dominoes are tipped over instead of being shoved along upright.
    b.collider(car, C.roundCuboid(0.004, 0.004, w / 2 - 0.012, 0.004), {
      material: 'metall', at: [l / 2 - 0.008, 0.058, 0], mass: kg * 0.02, friction: 0.2, restitution: 0.1,
    });
    for (const x of [-0.052, 0.052]) {
      for (const z of [-0.026, 0.026]) {
        const col = b.collider(car, C.ball(wheel), {
          material: 'gummi', at: [x, wheel, z], mass: kg * 0.2, friction: 0.06, restitution: 0,
          onContact: (c) => {
            if (c.started) wheels.add(c.other.collider.handle);
            else wheels.delete(c.other.collider.handle);
          },
        });
        col.setFrictionCombineRule(b.R.CoefficientCombineRule.Min);
        col.setRestitutionCombineRule(b.R.CoefficientCombineRule.Min);
      }
    }

    let course: V3 | null = null;
    return {
      tick(dt) {
        if (!st['running'] && car.rb.isSleeping()) return;
        const rb = car.rb;
        const up = qRot(rb.rotation(), v3(0, 1, 0));
        const f = forward();
        const fwd = norm(v3(f.x, 0, f.z));
        const side = cross(v3(0, 1, 0), fwd);
        const v = rb.linvel();
        const vf = dot(v, fwd);
        const grounded = wheels.size > 0 && up.y > 0.8;
        if (!st['running']) {
          // Rolling off by itself counts as a push, being knocked sideways does not.
          const straight = Math.abs(dot(v, side)) < 0.5 * vf && Math.abs(rb.angvel().y) < 1;
          if (grounded && vf >= STRIKE_SPEED && straight) start(vf, rb.translation());
          return;
        }
        left = Math.max(0, left - dt);
        st['rest'] = left / (range / speed);
        if (left <= 0) {
          st['running'] = false;
          b.emit('custom', { pos: rb.translation(), data: { art: 'feder-leer' } });
          return;
        }
        st['rad'] = (st['rad'] as number) + ((grounded ? vf : speed) / wheel) * dt;
        if (!grounded) {
          if (course && wheels.size === 0 && up.y > 0.3) {
            const tilt = cross(up, v3(0, 1, 0));
            const yaw = dot(cross(fwd, course), v3(0, 1, 0));
            const w = rb.angvel();
            const k = 150 * dt;
            rb.setAngvel({
              x: w.x + clamp(tilt.x * 20 - w.x, -k, k), y: w.y + clamp(yaw * 20 - w.y, -k, k), z: w.z + clamp(tilt.z * 20 - w.z, -k, k),
            }, true);
          }
          return;
        }
        const a = (force / kg) * dt;
        const drive = clamp(speed - vf, -a, a);
        const grip = clamp(-dot(v, side), -0.75 * a, 0.75 * a);
        rb.setLinvel(add(v, add(scale(fwd, drive), scale(side, grip))), true);
        // Holds its course like on rails until something turns it by more than 20°; then that is the new course.
        if (!course || dot(course, fwd) < 0.94) course = fwd;
        const err = dot(cross(fwd, course), v3(0, 1, 0));
        const w = rb.angvel();
        rb.setAngvel({ x: w.x, y: w.y + clamp(err * 8 - w.y, -30 * dt, 30 * dt), z: w.z }, true);
      },
    };
  },
});
