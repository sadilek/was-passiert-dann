import type { Placement } from '../sim/index.ts';
import type { Buehne, Einstellung } from './buehne.ts';
import { bahn, bahn3, mische, stoss, weich } from './kurve.ts';
import { schriften, zeile } from './schrift.ts';
import type { Zeile } from './schrift.ts';
import { e2, e3 } from './werkstatt.ts';

/** Second of shot 7 at which the hammer strikes: the first beat of the last block of music. */
const SCHLAG = 3.5;

type Teil = Omit<Placement, 'id'>;
const P = (part: string, x: number, z: number, yaw = 0, params: Teil['params'] = {}, y = 0): Teil => ({ part, x, y, z, yaw, params });

/** Simulated speed as a curve over the shot. */
const tempo = (...p: [number, number][]): ((t: number) => number) => bahn(p);

/** The machine in the observatory: fuse, thread, hammer, stones, gap, matchbox, rocket. */
const STERNWARTE: Teil[] = [
  P('zuendschnur', -1.15, 0.2), P('zuendschnurkurve', -0.85, 0.2, 0, { richtung: 'links' }), P('pendelhammer', -0.45, 0),
  P('dominoreihe', -0.05, 0), P('dominoreihe', 0.25, 0), P('dominoreihe', 0.55, 0), P('streichholz', 1.0, 0), P('rakete', 1.20, 0),
];

/** Lets the beam of `laser` grow: `laenge` metres of it exist t seconds after the shot began; at `ziel` seconds it arrives. */
function strahl(b: Buehne, laser: string, laenge: (t: number) => number, ziel: number): void {
  interface Strahl { path: { x: number; y: number; z: number }[] }
  type Folge = (l: Strahl, cast: unknown, onHit?: (info: unknown, at: Strahl['path'][0]) => void) => void;
  const w = b.session.world as unknown as { followBeam: Folge };
  const echt = w.followBeam;
  let bisher = 0; // length in the last step of the simulation
  w.followBeam = function (this: unknown, l, cast, onHit) {
    let rest = bisher = laenge(b.zeit);
    const treffer: [unknown, Strahl['path'][0]][] = [];
    echt.call(this, l, cast, (info, at) => treffer.push([info, at]));
    const p = l.path;
    for (let i = 1; i < p.length; i++) {
      const [a, e] = [p[i - 1]!, p[i]!];
      const d = Math.hypot(e.x - a.x, e.y - a.y, e.z - a.z);
      if (d > rest) {
        const k = rest / d;
        p[i] = { x: a.x + (e.x - a.x) * k, y: a.y + (e.y - a.y) * k, z: a.z + (e.z - a.z) * k };
        p.length = i + 1;
        return;
      }
      rest -= d;
      if (treffer[i - 1]) onHit?.(...treffer[i - 1]!);
    }
  };
  b.nachAnsicht(laser, (_, v) => {
    // Once the wick burns, the red spot of light disappears in the flame.
    if (b.zeit >= ziel) v.light.intensity *= 1 - 0.85 * weich(b.zeit, ziel, ziel + 0.35);
    else {
      // On its way it lights nothing up yet, and its tip glides.
      const k = v.beams.findLastIndex((x: { visible: boolean }) => x.visible);
      v.light.intensity = 0;
      if (k < 0) return;
      v.spots[k].visible = false;
      v.beams[k].scale.x += Math.max(0, laenge(b.zeit) - bisher);
    }
  });
}

let hand: Zeile[] = [];
/** Lettering in the night sky, behind the rocket: first Adele's hand, then the title. */
async function schlusstext(b: Buehne): Promise<void> {
  await schriften();
  hand = [
    zeile('Was passiert dann?', 'titel', 0.087, [3.0, 2.1, 1.05], 0.5), zeile('Fast fertig.', 'hand', 0.049, [2.2, 1.6, 0.85]), zeile('Den Rest schaffst du.', 'hand', 0.049, [2.2, 1.6, 0.85]),
  ];
  const orte = [[0.52, 0.590], [0.50, 0.498], [0.50, 0.432]] as const; // left of the telescope
  hand.forEach((z, i) => {
    z.mesh.position.set(orte[i]![0], orte[i]![1], -0.22);
    b.gruppe.add(z.mesh);
  });
  b.lichter['luecke'] = b.engine.lights.acquire({ color: 0xffc27a, range: 0.7 });
  b.lichter['luecke'].position.set(0.84, 0.30, 0.10);
}
/** `t`: seconds since the hammer struck. Written while Adele says it (pipeline/film/ton.py, STIMME), then the title. */
function schreibe(t: number, b: Buehne): void {
  hand[1]?.zeige(weich(t, 2.1, 2.85));
  hand[2]?.zeige(weich(t, 3.5, 4.3));
  hand[0]?.zeige(weich(t, 4.2, 4.75));
  // A little light where the stone is missing.
  b.lichter['luecke']!.intensity = 0.55 * weich(t, 1.75, 2.6);
}

export const EINSTELLUNGEN: Einstellung[] = [
  e2, e3,
  {
    // The marble hits the target of the seesaw, the seesaw throws the ball, the ball sets the clockwork car going.
    name: 'e4', dauer: 3.5, welt: 'dachboden', vorlauf: 0.30,
    teile: [P('rampe', -1.0, 0, 0, { groesse: 'gross' }, 0.5), P('murmel', -1.2, 0, 0, {}, 0.75), P('wippe', -0.1, 0), P('gummiball', 0.15, 0, 0, {}, 0.05), P('aufziehauto', 0.55, 0)],
    tempo: tempo([0, 0.63], [0.875, 0.63], [1.458, 0.72], [3.5, 0.62]),
    kamera: (() => {
      const pos = bahn3([[0, [-1.08, 0.92, 0.70]], [0.5, [-0.60, 0.62, 0.78]], [0.875, [-0.30, 0.40, 0.72]], [1.458, [0.16, 0.24, 0.68]], [2.4, [0.76, 0.12, 0.50]], [3.5, [1.24, 0.09, 0.42]]], true);
      const ziel = bahn3([[0, [-0.90, 0.61, 0]], [0.5, [-0.50, 0.41, 0]], [0.875, [-0.17, 0.20, 0]], [1.1, [0.02, 0.17, 0]], [1.458, [0.32, 0.11, 0]], [2.4, [0.71, 0.06, 0]], [3.5, [1.08, 0.06, 0]]], true);
      return (t) => ({ pos: pos(t), ziel: ziel(t), fov: 36, blende: 0.012, hand: 0.3 });
    })(),
  },
  {
    // The car throws the switch, the current runs through the cable, the toaster throws a marble.
    name: 'e5', dauer: 3.5, welt: 'kueche', vorlauf: 0.10,
    teile: [P('schalter', -0.4, 0.1, 0, { channel: 'rot' }), P('aufziehauto', -1.0, 0.1), P('toaster', 0.05, 0, 0, { channel: 'rot', wurf: 'vorn' }), P('murmel', 0.05, 0, 0, {}, 0.2)],
    start: (b) => b.stoss('aufziehauto1', 'karosserie', [0.45, 0, 0]),
    tempo: tempo([0, 1.0], [0.875, 1.0], [1.0, 1.154], [2.625, 1.154], [2.75, 0.50], [3.5, 0.30]),
    kamera: (() => {
      const pos = bahn3([[0, [-0.54, 0.13, 0.84]], [0.875, [-0.42, 0.15, 0.78]], [1.6, [-0.12, 0.17, 0.74]], [2.4, [0.02, 0.17, 0.72]], [3.5, [0.20, 0.24, 0.80]]], true);
      const ziel = bahn3([[0, [-0.52, 0.10, 0.1]], [0.875, [-0.40, 0.10, 0.1]], [1.6, [-0.06, 0.13, 0]], [2.55, [0.05, 0.17, 0]], [2.85, [0.12, 0.33, 0]], [3.5, [0.27, 0.52, 0]]], true);
      return (t) => ({ pos: pos(t), ziel: ziel(t), fov: 38, blende: 0.012, hand: 0.3 });
    })(),
  },
  {
    // The marble falls on the pressure plate, the laser gets its current, the beam lights the candle, the candle the fuse.
    name: 'e6', dauer: 3.5, welt: 'labor', vorlauf: 0.02,
    teile: [
      P('druckplatte', -0.95, -0.2, 0, { channel: 'gruen' }), P('laser', -0.7, -0.5, 0, { channel: 'gruen', dauer: false }), P('murmel', -1.2, 0.6),
      P('spiegel', 0.6, -0.5, 225), P('spiegel', 0.6, -0.2, 135), P('spiegel', -0.5, -0.2, 315), P('spiegel', -0.5, 0.15, 45),
      P('kerze', 0.2, 0.15, 0, { an: false }), P('zuendschnur', 0.4, 0.15), P('zuendschnur', 0.7, 0.15), P('zuendschnur', 1.0, 0.15),
    ],
    start: (b) => {
      b.wirf('murmel2', 'kugel', [-0.95 - 0.25, 0.45, -0.2], [0.85, -0.2, 0]);
      // Light would be there at once; for the film it is slow enough to be watched while it jumps.
      b.glatt('kerze7');
      strahl(b, 'laser1', bahn([[0.42, 0], [0.875, 1.25], [1.05, 1.55], [1.40, 2.65], [1.52, 3.0], [1.75, 3.70]]), 1.72);
    },
    kamera: (() => {
      const pos = bahn3([[0, [-0.86, 0.33, 0.40]], [0.45, [-0.76, 0.36, 0.44]], [1.2, [-0.15, 0.31, 0.72]], [1.9, [0.30, 0.17, 0.72]], [2.6, [0.40, 0.09, 0.62]], [3.5, [0.52, 0.05, 0.50]]], true);
      const ziel = bahn3([[0, [-0.88, 0.09, -0.25]], [0.45, [-0.74, 0.08, -0.35]], [1.0, [0.2, 0.08, -0.35]], [1.45, [-0.1, 0.08, -0.05]], [2.0, [0.2, 0.08, 0.13]], [2.6, [0.30, 0.04, 0.15]], [3.5, [0.44, 0.03, 0.15]]], true);
      return (t) => ({ pos: pos(t), ziel: ziel(t), fov: 38, blende: 0.012, hand: 0.2 });
    })(),
  },
  {
    // One take: the spark burns through the thread, the hammer comes down on the first stone, the wave of stones runs to the
    // gap, and the last one falls short of the matchbox that would light the rocket. Silence.
    name: 'e7', dauer: SCHLAG + 5, welt: 'sternwarte', vorlauf: 1.558, teile: STERNWARTE,
    start: (b) => {
      b.zuende([-1.30, 0.01, 0.2]);
      b.nacheinander('zuendschnur0', 'zuendschnurkurve1');
    },
    aufbau: async (b) => {
      b.verstecke('pendelhammer2', ['platte', 'klinke']); // it is the thread that lets go here, not the trigger
      // The light of a flame that has moved on to the next cord lingers for half a second, and the table mirrors it.
      b.nachAnsicht('zuendschnur0', (_, v) => {
        for (const f of v.fires) if (!f.on) f.light.intensity = 0;
      });
      await schlusstext(b);
    },
    tempo: tempo([0, 1], [2.625, 1], [2.8, 0.50], [SCHLAG, 0.50], [SCHLAG + 0.1, 0.405], [SCHLAG + 1.75, 0.405], [SCHLAG + 3, 0.7]),
    bild: (t, _dt, b) => schreibe(t - SCHLAG, b),
    kamera: (() => {
      const pos = bahn3([
        [-0.1, [-1.21, 0.055, 0.50]], [1.2, [-1.10, 0.09, 0.62]], [2.2, [-0.97, 0.14, 0.76]], [SCHLAG, [-0.42, 0.13, 0.68]],
        [SCHLAG + 0.9, [0.12, 0.11, 0.58]], [SCHLAG + 1.75, [0.60, 0.09, 0.62]], [SCHLAG + 3.1, [0.72, 0.085, 0.80]],
      ]);
      const ziel = bahn3([
        [-0.1, [-1.08, 0.03, 0.2]], [1.2, [-0.92, 0.08, 0.1]], [2.2, [-0.76, 0.18, 0]], [2.7, [-0.70, 0.18, 0]], [SCHLAG, [-0.24, 0.10, 0]],
        [SCHLAG + 0.9, [0.24, 0.07, 0]], [SCHLAG + 1.75, [0.70, 0.08, 0]], [SCHLAG + 3.1, [0.80, 0.255, 0]],
      ]);
      const scharf = bahn3([[0, [-1.0, 0.01, 0.2]], [2.0, [-0.85, 0.02, 0.05]], [2.6, [-0.8, 0.05, 0]]]);
      return (t) => {
        const r = 0.004 * stoss(t, SCHLAG, 0.4, 14);
        const [p, z] = [pos(t), ziel(t)];
        return {
          pos: [p[0], p[1] + r, p[2]], ziel: [z[0], z[1] - r * 0.6, z[2]], fov: mische(38, 42, weich(t, SCHLAG + 1.9, SCHLAG + 3.1)),
          blende: 0.010, fokus: scharf(t), hand: 0.2 * (1 - weich(t, SCHLAG + 2.4, SCHLAG + 3.4)),
        };
      };
    })(),
  },
];
