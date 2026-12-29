import { registerPart } from '../registry.ts';
import { GHOST } from './mechanik.ts';

/** Pot: rim at `rim`, plant up to `top` once it stands. */
export const FLOWER = { r: 0.045, rim: 0.07, head: 0.21, top: 0.27 };
/** Seconds from the first water until the stem stands, and from then until the bud opens. */
export const RISE = 1.2;
export const SWELL = 1.5;
/** Seconds that the petals take to unfold. */
export const UNFOLD = 1.2;
/**
 * From this `wuchs` on (0.48 s after the first water) the bud stands at its full height, in the way of a beam one podest
 * step above the pot (0.195). Hanging, the plant ends at 0.142. Same place as in src/render/views/blume.ts.
 */
export const UPRIGHT = 0.2;
export const BUD = { y: 0.2, r: 0.015 };

/**
 * Goal: a flower that hangs its head. Water lets it rise (wuchs up to 0.5), then the bud swells (up to 1) and opens. With
 * `licht` the bud swells only while a lamp nearby or a laser shines on the plant, and shrinks again in the dark.
 * state: nass · hell · wuchs 0…1 · done the moment the bud opens · bluete 0…1 how far the petals have unfolded since
 */
registerPart({
  id: 'blume', name: 'Blume', blurb: 'Lässt den Kopf hängen. Ein Schluck Wasser, und alles ist vergessen.', category: 'ziel',
  yawStep: 45, etappe: 3,
  defaultParams: { licht: false },
  paramSpecs: [{ key: 'licht', label: 'Braucht Licht', values: [{ value: false, label: 'Nein' }, { value: true, label: 'Ja' }] }],
  bounds: () => [
    { c: [0, FLOWER.rim / 2, 0], h: [FLOWER.r, FLOWER.rim / 2, FLOWER.r] },
    { c: [0, (FLOWER.rim + FLOWER.top) / 2, 0], h: [FLOWER.r, (FLOWER.top - FLOWER.rim) / 2, FLOWER.r] },
  ],
  build(b, p) {
    const s = b.part.state;
    s['nass'] = false;
    s['hell'] = false;
    s['wuchs'] = 0;
    s['done'] = false;
    s['bluete'] = 0;
    const C = b.R.ColliderDesc;
    let beam = false;
    const onBeam = (): void => {
      beam = true;
    };
    b.collider(b.root, C.cylinder(FLOWER.rim / 2, FLOWER.r), { material: 'stein', at: [0, FLOWER.rim / 2, 0] });
    b.collider(b.root, C.capsule(0.04, 0.025), { material: 'stoff', at: [0, 0.125, 0], onBeam });
    // Only beams notice the bud. As long as the flower hangs its head it is a sensor, and those let them through.
    const bud = b.collider(b.root, C.ball(BUD.r), { material: 'stoff', at: [0, BUD.y, 0], groups: GHOST, sensor: true, onBeam });
    const head = b.toWorld([0, FLOWER.head, 0]);
    b.wettable({
      pos: () => b.part.pos, rim: FLOWER.rim + 0.01,
      onWet: () => {
        s['nass'] = true;
      },
    });
    return {
      tick(dt) {
        s['hell'] = beam || b.world.litAt(head);
        beam = false;
        if (s['done']) {
          s['bluete'] = Math.min(1, (s['bluete'] as number) + dt / UNFOLD);
          return;
        }
        if (!s['nass']) return;
        const w = s['wuchs'] as number;
        if (w < 0.5) {
          s['wuchs'] = Math.min(0.5, w + dt / (2 * RISE));
          if (w < UPRIGHT && (s['wuchs'] as number) >= UPRIGHT) bud.setSensor(false);
          return;
        }
        s['wuchs'] = p['licht'] === true && !s['hell'] ? Math.max(0.5, w - dt / (2 * SWELL)) : w + dt / (2 * SWELL);
        if ((s['wuchs'] as number) < 1 - 1e-9) return;
        s['wuchs'] = 1;
        s['done'] = true;
        b.emit('done', { pos: head });
      },
    };
  },
});
