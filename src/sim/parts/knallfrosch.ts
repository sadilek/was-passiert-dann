import { BANG } from '../constants.ts';
import { registerPart } from '../registry.ts';
import { blast, CRACKER_BLAST, douse, IGNITE_R_ROUND, IGNITE_TIME, igniteAround } from './_feuer.ts';

const HX = 0.04;
const HY = 0.03;
export const CRACKER_FUSE = 1;

/**
 * Firecracker folded from red paper. Light enough to be pushed, dropped or carried on a belt; catches fire from any side.
 * Once wet it is a dud, wherever it goes. state: lit · rest seconds until the bang · exploded · nass
 */
registerPart({
  id: 'knallfrosch', name: 'Knallfrosch', blurb: 'Eine Sekunde Vorfreude, dann fliegt alles.', category: 'feuer', yawStep: 360, loose: true,
  bounds: () => [{ c: [0, HY, 0], h: [HX, HY, HX] }],
  build(b) {
    const st = b.part.state;
    st['lit'] = false;
    st['rest'] = CRACKER_FUSE;
    st['exploded'] = false;
    st['nass'] = false;
    const body = b.body('frosch', { at: [0, HY, 0], linearDamping: 0.2, angularDamping: 1 });
    b.collider(body, b.R.ColliderDesc.roundCuboid(HX - 0.004, HY - 0.004, HX - 0.004, 0.004), {
      material: 'papier', mass: 0.12, friction: 0.7,
    });
    b.ignitable({
      pos: () => body.rb.translation(), radius: IGNITE_R_ROUND, time: IGNITE_TIME,
      active: () => body.alive && !st['lit'] && !st['exploded'],
      onIgnite: () => {
        st['lit'] = true;
        b.emit('ignite', { pos: body.rb.translation() });
      },
    });
    b.wettable({
      pos: () => (body.alive ? body.rb.translation() : body.prevPos),
      onWet: () => body.alive && douse(b, body.rb.translation()),
    });
    return {
      tick(dt) {
        if (!st['lit'] || st['exploded']) return;
        st['rest'] = Math.max(0, (st['rest'] as number) - dt);
        if (st['rest'] > 1e-9) return;
        st['exploded'] = true;
        st['lit'] = false;
        const bang = body.rb.translation();
        b.emit('explode', { pos: bang });
        b.noise(BANG, bang);
        igniteAround(b.world, bang, b.part);
        blast(b.world, bang, CRACKER_BLAST, 1, body);
        b.remove(body);
      },
    };
  },
});
