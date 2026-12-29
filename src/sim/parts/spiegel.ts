import { registerPart } from '../registry.ts';
import { BEAM_Y } from './laser.ts';

/**
 * The reflecting plane passes exactly through the part's origin and faces +X, so a beam that runs along grid lines stays
 * on grid lines. At yaw Y it connects the directions Y-45° and Y+45°. The back is opaque.
 * The glass is wide enough (0.075·cos 45° > one grid cell) that a beam one cell beside the centre is still reflected.
 */
registerPart({
  id: 'spiegel', name: 'Spiegel', blurb: 'Lenkt den Strahl um die Ecke. Die Rückseite ist blind.', category: 'licht', yawStep: 45,
  bounds: () => [
    { c: [-0.01, 0.08, 0], h: [0.01, 0.08, 0.08] },
    { c: [0, 0.005, 0], h: [0.035, 0.005, 0.045] },
  ],
  build(b) {
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cuboid(0.035, 0.005, 0.045), { material: 'holz', at: [0, 0.005, 0] });
    b.collider(b.root, C.cuboid(0.0075, 0.0775, 0.08), { material: 'holz', at: [-0.0125, 0.0825, 0] });
    b.collider(b.root, C.cuboid(0.0025, 0.055, 0.075), { material: 'glas', at: [-0.0025, BEAM_Y, 0], optics: 'mirror' });
  },
});
