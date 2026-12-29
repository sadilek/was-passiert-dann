import { registerPart } from '../registry.ts';

/** Potted cactus. Only balloons care about its spines. */
registerPart({
  id: 'kaktus', name: 'Kaktus', blurb: 'Mag keine Umarmungen. Das weiß jeder Luftballon.', category: 'luft', yawStep: 360,
  bounds: () => [
    { c: [0, 0.035, 0], h: [0.045, 0.035, 0.045] },
    { c: [0, 0.125, 0], h: [0.05, 0.055, 0.05] },
  ],
  build(b) {
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cylinder(0.035, 0.045), { material: 'stein', at: [0, 0.035, 0] });
    b.collider(b.root, C.capsule(0.03, 0.045), { material: 'stoff', at: [0, 0.105, 0] });
    // Spines stand 1.5 cm proud of the body, so a touching balloon is always in reach.
    for (const y of [0.05, 0.085, 0.13]) {
      const p = b.toWorld([0, y, 0]);
      b.sharp({ pos: () => p, radius: 0.06 });
    }
  },
});
