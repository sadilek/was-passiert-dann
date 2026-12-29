import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { asin, cos, deg, dot, qAxis, QID, qInv, qMul, qRot, scale, sin, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef, Box } from '../types.ts';
import { bodiesIn, GHOST, hinge, refreshContacts } from './mechanik.ts';
import { holdBalls, Touching } from './strom.ts';

/**
 * Seesaw. At rest the +X end with the spoon is down (floor of the spoon at 0.05), the -X end is up (0.15). The board is
 * light and really hinged, so what a falling weight does to the load follows from momentum. The spoon holds its load
 * until the board hits the stop and lets go 35° forward of vertical, at the speed that physics gave it.
 * state: winkel -1 (rest) … 1 (-X end down)
 */
export const SEESAW = { pivot: 0.1, half: 0.3, sin: 0.2, w: 0.12, t: 0.012, kg: 0.25, end: 0.25, kick: deg(35), minThrow: 0.76 };

/** Where the centre of a load may be, in the frame of the board. */
const SPOON: Box = { c: [SEESAW.end, 0.05, 0], h: [0.05, 0.055, 0.05] };

registerPart({
  id: 'wippe', name: 'Wippe', blurb: 'Was links fällt, steigt rechts.', category: 'mechanik', yawStep: 90,
  bounds: () => {
    const { pivot, sin: rise, w, t } = SEESAW;
    const strips = [-0.25, -0.15, -0.05, 0.05, 0.15, 0.25].map((x): Box => {
      const top = pivot - x * rise;
      return { c: [x, top - (t + 0.01) / 2, 0], h: [0.05, (t + 0.01) / 2, w / 2] };
    });
    return [{ c: [0, 0.006, 0], h: [0.3, 0.006, 0.05] }, { c: [0, 0.045, 0], h: [0.03, 0.045, 0.06] }, ...strips];
  },
  supports: () => [
    { x: SEESAW.end, z: 0, hx: 0.02, hz: 0.02, y: 0.05, only: 'kugeln' },
    { x: -SEESAW.end, z: 0, hx: 0.02, hz: 0.02, y: 0.15, only: 'kugeln' },
  ],
  build(b) {
    const { pivot, half, sin: rise, w, t, kg, end, kick, minThrow } = SEESAW;
    const tilt = asin(rise);
    const C = b.R.ColliderDesc;
    const st = b.part.state;
    st['winkel'] = -1;
    const axis = b.dirToWorld([0, 0, 1]);
    b.collider(b.root, C.cuboid(half, 0.006, 0.05), { material: 'holz', at: [0, 0.006, 0] });
    b.collider(b.root, C.cuboid(0.02, 0.036, 0.05), { material: 'holz', at: [0, 0.048, 0] });

    const board = b.body('brett', { at: [0, pivot, 0], rot: qAxis(v3(0, 0, 1), -tilt), angularDamping: 0.2 });
    // A light board between heavy balls and its stops needs more iterations, otherwise the balls sink in.
    board.rb.setAdditionalSolverIterations(12);
    const front: RAPIER.Collider[] = [];
    const inSpoon = new Touching();
    for (const side of [-1, 1]) {
      const col = b.collider(board, C.cuboid(half / 2, t / 2, w / 2), {
        material: 'holz', at: [(side * half) / 2, -t / 2, 0], mass: kg / 2, friction: 0.5, restitution: side < 0 ? 0.1 : 0,
        ...(side > 0 ? { onContact: inSpoon.onContact } : {}),
      });
      // The spoon does not bounce: the load gets exactly the speed of the board.
      if (side < 0) continue;
      col.setRestitutionCombineRule(b.R.CoefficientCombineRule.Min);
      front.push(col);
    }
    for (const [x, z, hx, hz] of [
      [end - 0.0475, 0, 0.0025, 0.05], [end + 0.0475, 0, 0.0025, 0.05], [end, 0.0475, 0.045, 0.0025], [end, -0.0475, 0.045, 0.0025],
    ] as const) {
      front.push(b.collider(board, C.cuboid(hx, 0.005, hz), { material: 'holz', at: [x, 0.005, z], mass: 0.004, friction: 0.2, restitution: 0 }));
    }
    hinge(b, board, [0, pivot, 0], -tilt, tilt);
    let down = false;
    let load: { body: BodyRef; joint: RAPIER.ImpulseJoint }[] | null = null;
    /** Sum and number of the angular speeds while carrying; the mean is far steadier than the last value before the stop. */
    let sum = 0;
    let ticks = 0;
    let open = 0;
    const letGo = (speed: number) => {
      const dir = b.dirToWorld([sin(kick), cos(kick), 0]);
      for (const { body, joint } of load!) {
        if (!body.alive) continue;
        b.world.rapier.removeImpulseJoint(joint, true);
        if (speed < minThrow) {
          // Merely lifted: it stays in the spoon.
          body.rb.setLinvel(v3(), true);
          continue;
        }
        body.rb.setLinvel(scale(dir, speed), true);
        body.rb.setAngvel(v3(), true);
        b.emit('launch', { pos: body.rb.translation(), strength: speed });
        // For a moment the spoon cannot touch the load again, neither with its rim nor when the board rebounds.
        open = 0.12;
        for (const c of front) c.setCollisionGroups(GHOST);
      }
      load = null;
    };
    return {
      tick(dt) {
        if (open > 0 && (open -= dt) <= 0) for (const c of front) c.setCollisionGroups(0xffff_ffff);
        const k = qRot(board.rb.rotation(), v3(1, 0, 0)).y / rise;
        st['winkel'] = k;
        const spin = dot(board.rb.angvel(), axis);
        refreshContacts(board);
        // Felt lining: a ball stays where it is although the board slopes.
        if (Math.abs(k) > 0.9) holdBalls(inSpoon.colliders().filter((c) => Math.abs(toBody(board, c.collider.translation()).x - end) < 0.06), 40, dt, 4);
        if (!load && k > -0.98 && k < 0.8 && spin > 0.4) {
          sum = ticks = 0;
          // On its way up the board carries its load like a hand; it lets go when it hits the stop.
          load = bodiesIn(b, SPOON, board).map((body) => ({ body, joint: b.world.rapier.createImpulseJoint(
            b.R.JointData.fixed(toBody(board, body.rb.translation()), qMul(qInv(board.rb.rotation()), body.rb.rotation()), v3(), QID),
            board.rb, body.rb, true,
          ) }));
        } else if (load && (k > 0.96 || spin < 0.05)) letGo(k > 0.96 ? (sum / Math.max(1, ticks)) * end : 0);
        if (load && spin > 0) {
          sum += spin;
          ticks++;
        }
        if (k > 0.9 === down) return;
        down = k > 0.9;
        if (down) b.emit('impact', { pos: b.toWorld([-half, 0.03, 0]), strength: 0.6, data: { a: 'holz', b: 'holz', mass: 0.3 } });
      },
    };
  },
});

const toBody = (b: BodyRef, p: V3): V3 => qRot(qInv(b.rb.rotation()), sub(p, b.rb.translation()));
