import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { BANG } from '../constants.ts';
import { add, clamp, cross, dot, len, norm, qRot, scale, sub, v3 } from '../math.ts';
import type { Quat, V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { Box } from '../types.ts';
import { BALLOON_BLAST, blast, CORD_Y, GHOST, IGNITE_R, IGNITE_R_ROUND, IGNITE_TIME } from './_feuer.ts';

export const BALLOON = {
  r: 0.11,
  /** Knot below the centre; the string starts here. */
  knot: 0.115,
  /** Height of the little brass weight that holds the string. */
  anchor: 0.02,
  mass: 0.03,
  climb: 0.4,
  /** Height at which a free balloon stays (centre). */
  ceiling: 1.4,
  /** Seconds until a released balloon reaches full climbing speed. */
  ease: 0.4,
};
/** Vertical speed servo in 1/s. A blocked balloon pushes up with mass · SERVO · climb = 0.72 N (lifts about 70 g). */
const SERVO = 60;
/** Sideways air drag in 1/s; keeps drifting in the wind slow enough to follow. */
const DRAG = 5;

const stringLength = (faden: unknown) => (typeof faden === 'number' ? faden : 0);
/** Height of the balloon's centre above the part's base at the start. */
export const balloonY = (faden: unknown) => {
  const l = stringLength(faden);
  return l > 0 ? BALLOON.anchor + l + BALLOON.knot : BALLOON.knot;
};

/** Shortest rotation that turns +Y into the unit vector d. */
const fromUp = (d: V3): Quat => {
  const c = cross(v3(0, 1, 0), d);
  const w = 1 + d.y;
  if (w < 1e-6) return { x: 1, y: 0, z: 0, w: 0 };
  const l = Math.sqrt(dot(c, c) + w * w);
  return { x: c.x / l, y: c.y / l, z: c.z / l, w: w / l };
};

/**
 * Balloon, tied to a small brass weight or free. Body `faden` is the straight string (origin in its middle, along Y).
 * state: frei no string holds it · popped · schnitt 0…1 where the string parted, measured from the weight
 */
registerPart({
  id: 'ballon', name: 'Luftballon', blurb: 'Will nach oben. Nur der Faden ist dagegen.', category: 'luft', yawStep: 360,
  defaultParams: { faden: 0.2 },
  paramSpecs: [{
    key: 'faden', label: 'Faden', values: [{ value: 0.2, label: 'Kurz' }, { value: 0.4, label: 'Lang' }, { value: 'ohne', label: 'Ohne' }],
  }],
  bounds: (p) => {
    const y = balloonY(p['faden']);
    const l = stringLength(p['faden']);
    const out: Box[] = [
      { c: [0, y, 0], h: [0.08, 0.11, 0.08] },
      { c: [0, y, 0], h: [0.11, 0.05, 0.06] },
      { c: [0, y, 0], h: [0.06, 0.05, 0.11] },
    ];
    if (l > 0) {
      out.push({ c: [0, BALLOON.anchor / 2, 0], h: [0.02, BALLOON.anchor / 2, 0.02] });
      out.push({ c: [0, BALLOON.anchor + l / 2, 0], h: [0.004, l / 2, 0.004] });
    }
    return out;
  },
  build(b, p) {
    const C = b.R.ColliderDesc;
    const st = b.part.state;
    const l = stringLength(p['faden']);
    const m = BALLOON.mass;
    st['frei'] = l === 0;
    st['popped'] = false;
    st['schnitt'] = 0;

    const body = b.body('ballon', {
      at: [0, balloonY(p['faden']), 0], gravityScale: 0, windArea: 0.006, angularDamping: 6, ccd: true,
    });
    b.collider(body, C.ball(BALLOON.r), { material: 'gummi', mass: m, friction: 0.2, restitution: 0.2 });
    const knot = () => b.pointOn(body, [0, -BALLOON.knot, 0]);

    let released = 0;
    let release: ((at: number, burnt: boolean) => void) | undefined;
    let follow: (() => void) | undefined;

    if (l > 0) {
      b.collider(b.root, C.cylinder(BALLOON.anchor / 2, 0.02), { material: 'metall', at: [0, BALLOON.anchor / 2, 0] });
      const anchor = b.toWorld([0, BALLOON.anchor, 0]);
      const joint = b.world.rapier.createImpulseJoint(
        b.R.JointData.rope(l, { x: 0, y: BALLOON.anchor, z: 0 }, { x: 0, y: -BALLOON.knot, z: 0 }), b.root.rb, body.rb, true,
      );
      // Follows the balloon so that laser beams and views see the string where it really is.
      const string = b.body('faden', { at: [0, BALLOON.anchor + l / 2, 0], kind: 'kinematic' });
      b.collider(string, C.cylinder(l / 2, 0.0025), { material: 'stoff', groups: GHOST });
      follow = () => {
        const d = sub(knot(), anchor);
        string.rb.setNextKinematicTranslation(add(anchor, scale(d, 0.5)));
        string.rb.setNextKinematicRotation(fromUp(norm(d)) as RAPIER.Rotation);
      };
      const tied = () => !st['frei'] && !st['popped'];
      release = (at, burnt) => {
        if (!tied()) return;
        st['frei'] = true;
        st['schnitt'] = at;
        b.emit('cut', { pos: add(anchor, scale(sub(knot(), anchor), at)), data: { verbrannt: burnt } });
        b.remove(string);
        b.defer(() => {
          // Popping in the same tick may already have removed the joint together with the body.
          if (body.alive) b.world.rapier.removeImpulseJoint(joint, true);
        });
      };
      b.cuttable({ a: () => anchor, b: knot, active: tied, onCut: () => release!(0.5, false) });
      const foot = b.toWorld([0, CORD_Y, 0]);
      const n = Math.round(l / 0.05);
      for (let i = 0; i <= n; i++) {
        b.ignitable({
          pos: () => (i === 0 ? foot : add(anchor, scale(sub(knot(), anchor), i / n))),
          radius: i === 0 ? IGNITE_R_ROUND : IGNITE_R, time: IGNITE_TIME, active: tied,
          onIgnite: () => release!(i / n, true),
        });
      }
    }

    b.poppable({
      body, pos: () => body.rb.translation(), radius: BALLOON.r, active: () => !st['popped'],
      onPop: () => {
        const at = body.rb.translation();
        st['popped'] = true;
        b.emit('pop', { pos: at });
        b.noise(BANG, at);
        blast(b.world, at, BALLOON_BLAST, 1, body);
        b.remove(body);
        const string = b.part.bodies.get('faden');
        if (string?.alive) b.remove(string);
      },
    });

    return {
      tick(dt) {
        if (st['popped']) return;
        const pos = body.rb.translation();
        const v = body.rb.linvel();
        if (st['frei']) released += dt;
        const ease = st['frei'] ? Math.min(1, released / BALLOON.ease) : 1;
        const want = BALLOON.climb * ease * clamp((BALLOON.ceiling - pos.y) / 0.12, -1, 1);
        const max = SERVO * BALLOON.climb;
        body.rb.applyImpulse({
          x: -v.x * DRAG * m * dt, y: clamp(SERVO * (want - v.y), -max, max) * m * dt, z: -v.z * DRAG * m * dt,
        }, true);
        // The knot is the heaviest spot: keep it at the bottom.
        const tilt = cross(qRot(body.rb.rotation(), v3(0, 1, 0)), v3(0, 1, 0));
        if (len(tilt) > 1e-6) body.rb.applyTorqueImpulse(scale(tilt, 0.004 * dt), true);
        if (!st['frei']) follow?.();
      },
    };
  },
});
