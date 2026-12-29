import type { Placement } from '../../src/sim/index.ts';

type V3 = [number, number, number];
export interface Kamera {
  t: number; pos: V3; look: V3;
  /** Vertical angle in degrees, focus point (default: look), aperture (0.002 sharp … 0.02 shallow), roll in degrees. */
  fov?: number; focus?: V3; blende?: number; roll?: number;
}
export interface Szene {
  welt: 'werkstatt' | 'dachboden' | 'kueche' | 'labor' | 'sternwarte';
  teile: Placement[];
  cam: Kamera[];
  /** Soft start and stop of every camera move. */
  ease?: boolean;
  /** The clock never starts. */
  steht?: boolean;
  /** Seconds that run before the first picture; length of the shot; simulated seconds per second. */
  vorlauf?: number; dauer: number; zeitlupe?: number;
  /** Times of the stills. */
  bilder: number[];
  /** Runs in the page once the parts are there (g = window.__game, e = engine). */
  js?: string;
}

const p = (id: string, part: string, x: number, y: number, z: number, yaw = 0, params: Record<string, unknown> = {}): Placement =>
  ({ id, part, x, y, z, yaw, params }) as Placement;

/** The last machine of the film, seen in two shots. */
const MASCHINE = (): Placement[] => [
  p('kerze', 'kerze', -1.2, 0, 0), p('l1', 'zuendschnur', -1.0, 0, 0), p('l2', 'zuendschnur', -0.7, 0, 0), p('frosch', 'knallfrosch', -0.5, 0, 0),
  p('d1', 'dominoreihe', -0.3, 0, 0), p('d2', 'dominoreihe', 0, 0, 0),
  p('e1', 'domino', 0.35, 0, 0), p('e2', 'domino', 0.4, 0, 0), p('e3', 'domino', 0.45, 0, 0),
  p('holz', 'streichholz', 0.55, 0, 0), p('rakete', 'rakete', 0.75, 0, 0),
];

/** Cuts the balloon loose for the film: no weight, the string hangs in the air. */
const BALLON_FREI = `
  for (const o of e.views.get('ballon').view.objects()) o.traverse((x) => { if (x.name === 'gewicht') x.visible = false; });
`;

const LABOR = (an: boolean): Placement[] => [
  p('laser', 'laser', -0.4, 0, 0.35, 90, { channel: 'rot', dauer: an }),
  p('sp1', 'spiegel', -0.4, 0, -0.3, 315), p('sp2', 'spiegel', -0.02, 0, -0.3, 225), p('sp3', 'spiegel', -0.02, 0, 0, 45), p('sp4', 'spiegel', 0.36, 0, 0, 225),
  p('kerze', 'kerze', 0.36, 0, 0.27, 0, { an: false }), p('l1', 'zuendschnur', 0.16, 0, 0.27, 180), p('l2', 'zuendschnur', -0.14, 0, 0.27, 180),
];

export const SZENEN: Record<string, Szene> = {
  // Table by the window, empty: background for the diary, the gloves and the suitcase
  tisch: {
    welt: 'werkstatt', steht: true, dauer: 3, bilder: [0], teile: [],
    cam: [{ t: 0, pos: [0.25, 0.5, 0.95], look: [-0.05, 0.1, -0.2], fov: 38, blende: 0.004 }],
  },
  // Marble on top of the ramp, the door behind it
  murmel: {
    welt: 'werkstatt', dauer: 3, bilder: [0],
    teile: [p('rampe', 'rampe', 0.02, 0, 0.1, 180, { groesse: 'gross' }), p('kugel', 'murmel', 0.22, 0.25, 0.1)],
    cam: [{ t: 0, pos: [-0.1, 0.335, -0.36], look: [0.3, 0.255, 0.5], fov: 34, focus: [0.22, 0.27, 0.1], blende: 0.005 }],
  },
  // Rail through the shafts of light, seesaw, clockwork car
  dachboden: {
    welt: 'dachboden', dauer: 3.5, vorlauf: 0.8, bilder: [0],
    teile: [
      p('s0', 'schiene', 0.75, 0.35, 0, 180), p('s1', 'schiene', 0.45, 0.3, 0, 180), p('s2', 'schiene', 0.15, 0.25, 0, 180),
      p('kugel', 'murmel', 0.75, 0.4, 0),
      p('wippe', 'wippe', -0.3, 0, 0, 180), p('auto', 'aufziehauto', 0.18, 0, 0.12, 0),
    ],
    js: 'e.look.rayDensity.value *= 2.2;',
    cam: [{ t: 0, pos: [0.3, 0.2, 0.86], look: [0.02, 0.215, -0.1], fov: 40, blende: 0.0018 }],
  },
  // Same place, long lens: the lettering on the van, which the video model cannot spell (schild.py)
  schild: {
    welt: 'dachboden', dauer: 3.5, vorlauf: 0.8, bilder: [0],
    teile: [
      p('s0', 'schiene', 0.75, 0.35, 0, 180), p('s1', 'schiene', 0.45, 0.3, 0, 180), p('s2', 'schiene', 0.15, 0.25, 0, 180),
      p('kugel', 'murmel', 0.75, 0.4, 0),
      p('wippe', 'wippe', -0.3, 0, 0, 180), p('auto', 'aufziehauto', 0.18, 0, 0.12, 0),
    ],
    js: 'e.look.rayDensity.value *= 2.2;',
    cam: [{ t: 0, pos: [0.3, 0.2, 0.86], look: [0.165, 0.062, 0.1], fov: 9, blende: 0.0002 }],
  },
  // Toaster, fan and a red balloon on its way through
  kueche: {
    welt: 'kueche', dauer: 3.5, steht: true, bilder: [0],
    teile: [
      p('toaster', 'toaster', -0.28, 0, 0.12, 315, { channel: 'rot', wurf: 'hoch' }),
      p('ventilator', 'ventilator', 0.3, 0, -0.3, 235, { channel: 'rot' }),
      p('schalter', 'schalter', -0.95, 0, -0.35, 0, { channel: 'rot' }),
      p('ballon', 'ballon', 0.6, 0, 0.05, 0, { faden: 0.2 }),
    ],
    js: BALLON_FREI,
    cam: [{ t: 0, pos: [0.1, 0.36, 1.12], look: [0.06, 0.2, -0.1], fov: 38, blende: 0.0018 }],
  },
  // The beam goes away from the camera, across and back again over four mirrors, lights the candle, and the candle the fuse
  labor: {
    welt: 'labor', dauer: 3.5, bilder: [0, 2.2],
    teile: LABOR(false),
    cam: [{ t: 0, pos: [0.0, 0.27, 0.92], look: [0, 0.09, 0], fov: 42, blende: 0.0015 }],
  },
  laboran: {
    welt: 'labor', dauer: 3.5, bilder: [2.4],
    teile: LABOR(true),
    // Where the camera of `labor` has arrived when the spark runs
    cam: [{ t: 0, pos: [0.03, 0.225, 0.8], look: [0.02, 0.08, 0], fov: 42, blende: 0.0015 }],
  },
  // The spark on its way: fuse, firecracker, dominoes, gap, three more stones, matchbox, rocket
  funke: {
    welt: 'sternwarte', dauer: 3.5, vorlauf: 2.75, bilder: [0],
    teile: MASCHINE(),
    cam: [{ t: 0, pos: [-0.94, 0.095, 0.52], look: [-0.1, 0.215, -0.15], fov: 46, focus: [-0.7, 0.02, 0], blende: 0.0018 }],
  },
  // The stones fall as far as the gap
  luecke: {
    welt: 'sternwarte', dauer: 4.5, vorlauf: 5, bilder: [0, 0.2, 0.4, 0.6, 0.8, 4],
    teile: MASCHINE(),
    cam: [{ t: 0, pos: [0.3, 0.17, 0.85], look: [0.3, 0.145, 0], fov: 38, focus: [0.12, 0.06, 0], blende: 0.0015 }],
  },
  // The same four seconds later, the camera a little closer: the last picture of the film
  luecke2: {
    welt: 'sternwarte', dauer: 4.5, vorlauf: 5, bilder: [4],
    teile: MASCHINE(),
    cam: [{ t: 0, pos: [0.352, 0.165, 0.78], look: [0.352, 0.147, 0], fov: 38, focus: [0.2, 0.05, 0], blende: 0.0015 }],
  },
  // The same for the names on toaster and firecrackers
  schildtoaster: {
    welt: 'kueche', dauer: 3.5, steht: true, bilder: [0],
    teile: [
      p('toaster', 'toaster', -0.28, 0, 0.12, 315, { channel: 'rot', wurf: 'hoch' }),
      p('ventilator', 'ventilator', 0.3, 0, -0.3, 235, { channel: 'rot' }),
      p('schalter', 'schalter', -0.95, 0, -0.35, 0, { channel: 'rot' }),
      p('ballon', 'ballon', 0.6, 0, 0.05, 0, { faden: 0.2 }),
    ],
    js: BALLON_FREI,
    cam: [{ t: 0, pos: [0.1, 0.36, 1.12], look: [-0.3621, 0.1004, 0.1601], fov: 9, blende: 0.0002 }],
  },
  schildfrosch: {
    welt: 'sternwarte', dauer: 3.5, vorlauf: 2.75, bilder: [0],
    teile: MASCHINE(),
    cam: [{ t: 0, pos: [-0.94, 0.095, 0.52], look: [-0.2584, -0.0049, -0.257], fov: 9, blende: 0.0002 }],
  },
  schildrakete: {
    welt: 'sternwarte', dauer: 4.5, vorlauf: 5, bilder: [0],
    teile: MASCHINE(),
    cam: [{ t: 0, pos: [0.3, 0.17, 0.85], look: [0.8643, 0.249, -0.1528], fov: 9, blende: 0.0002 }],
  },
};
