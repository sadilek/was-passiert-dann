import { BANG } from '../constants.ts';
import { cos, deg, dot, qAxis, scale, sin, sub, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import { ballMoved } from './bahn.ts';
import { CORD_Y, douse, IGNITE_R, IGNITE_TIME } from './_feuer.ts';

export const CANNON = { pivotX: -0.02, pivotY: 0.09, muzzle: 0.14, back: 0.09, r: 0.04, ball: 0.03, speed: 4, delay: 0.5 };

/** The ball leaves through its own barrel: these two collision groups ignore each other and nothing else. */
const BARREL = 0x0001fffd;
const SHOT = 0x0002ffff;
const ALL = 0xffffffff;
/** The ball starts this far behind the muzzle, so nothing standing in front of the cannon can overlap it. */
const LOAD = 0.035;

/** Muzzle centre in part-local coordinates; the ball flies through it. */
export const muzzleAt = (winkel: number) =>
  v3(CANNON.pivotX + CANNON.muzzle * cos(deg(winkel)), CANNON.pivotY + CANNON.muzzle * sin(deg(winkel)), 0);

/**
 * Toy cannon. The ball is a body of its own from the start, but switched off inside the barrel until the shot.
 * The recoil is purely visual. Water on the fuse puts it out for good.
 * state: lit · rest seconds until the shot · fired · nass
 */
registerPart({
  id: 'kanone', name: 'Kanone', blurb: 'Kurze Lunte, gerade Meinung.', category: 'feuer', yawStep: 45,
  defaultParams: { winkel: 30 },
  paramSpecs: [{ key: 'winkel', label: 'Rohrwinkel', values: [0, 15, 30, 45].map((w) => ({ value: w, label: `${w}°` })) }],
  bounds: (p) => {
    const w = deg(p['winkel'] as number);
    const s = sin(w);
    const c = cos(w);
    const front = CANNON.pivotX + CANNON.muzzle * c + CANNON.r * s;
    const back = CANNON.pivotX - CANNON.back * c - CANNON.r * s;
    const top = CANNON.pivotY + CANNON.muzzle * s + CANNON.r * c;
    return [
      { c: [-0.03, 0.05, 0], h: [0.09, 0.05, 0.06] }, // carriage and breech
      { c: [(front + back) / 2, (top + 0.05) / 2, 0], h: [(front - back) / 2, (top - 0.05) / 2, CANNON.r] }, // barrel
      { c: [-0.13, 0.005, 0], h: [0.01, 0.005, 0.01] }, // cord
    ];
  },
  build(b, p) {
    const C = b.R.ColliderDesc;
    const st = b.part.state;
    const w = p['winkel'] as number;
    const rot = qAxis(v3(0, 0, 1), deg(w));
    st['lit'] = false;
    st['rest'] = CANNON.delay;
    st['fired'] = false;
    st['nass'] = false;
    b.collider(b.root, C.cuboid(0.085, 0.025, 0.055), { material: 'holz', at: [-0.03, 0.025, 0] });
    const mid = (CANNON.muzzle - CANNON.back) / 2;
    b.collider(b.root, C.cuboid((CANNON.muzzle + CANNON.back) / 2, CANNON.r * 0.9, CANNON.r * 0.9), {
      material: 'metall', rot, groups: BARREL,
      at: [CANNON.pivotX + mid * cos(deg(w)), CANNON.pivotY + mid * sin(deg(w)), 0],
    });

    const ball = b.body('kugel', { at: [CANNON.pivotX, CANNON.pivotY, 0], ccd: true, linearDamping: 0.02, angularDamping: 0.15, ferrous: true });
    const shot = b.collider(ball, C.ball(CANNON.ball), { material: 'stahl', groups: SHOT });
    ball.rb.setEnabled(false);

    const fuse = b.toWorld([-0.15, CORD_Y, 0]);
    const muzzle = b.toWorld(muzzleAt(w));
    b.ignitable({
      pos: () => fuse, radius: IGNITE_R, time: IGNITE_TIME, active: () => !st['lit'] && !st['fired'],
      onIgnite: () => {
        st['lit'] = true;
        b.emit('ignite', { pos: fuse });
      },
    });
    b.wettable({ pos: () => fuse, onWet: () => douse(b, fuse) });
    const dir = b.dirToWorld([cos(deg(w)), sin(deg(w)), 0]);
    let inBarrel = true;
    return {
      tick(dt) {
        if (st['fired'] && inBarrel) {
          const out = dot(sub(ball.rb.translation(), muzzle), dir);
          if (out > CANNON.ball + 0.002) {
            inBarrel = false;
            shot.setCollisionGroups(ALL);
          } else if (out < -2 * LOAD) {
            // Bounced back from something right in front of the muzzle: the breech is closed.
            ball.rb.setLinvel(scale(dir, 0.3), true);
          }
        }
        if (!st['lit']) return;
        st['rest'] = Math.max(0, (st['rest'] as number) - dt);
        if (st['rest'] > 1e-9) return;
        st['lit'] = false;
        st['fired'] = true;
        ball.rb.setEnabled(true);
        ball.rb.setTranslation(sub(muzzle, scale(dir, LOAD)), true);
        ballMoved(b, ball);
        ball.rb.setLinvel(scale(dir, CANNON.speed), true);
        ball.rb.setAngvel(v3(), true);
        b.emit('launch', { pos: muzzle, strength: CANNON.speed });
        b.noise(BANG);
      },
    };
  },
});
