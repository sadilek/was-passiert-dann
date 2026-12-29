import * as THREE from 'three/webgpu';
import { effectSprite, markEffect } from '../render/engine-materials.ts';
import { T } from '../render/engine-tsl.ts';
import type { N } from '../render/engine-tsl.ts';
import { ROOM_LAYER } from '../render/environment-moved.ts';
import type { Buehne, Einstellung } from './buehne.ts';
import { bahn, bahn3, klemme, mische, stoss, weich } from './kurve.ts';
import type { V3 } from './kurve.ts';
import { abschied, leinwand, schriften, skizze } from './schrift.ts';

/** Shots 2 and 3: Adele packs, leaves, and the door sets something going. Props come from pipeline/film/requisiten.py. */

const REQ = 'pipeline/work/film/requisiten';
const grad = THREE.MathUtils.degToRad;
const knoten = (g: THREE.Object3D, name: string): THREE.Object3D => {
  const o = g.getObjectByName(name);
  if (!o) throw new Error(`Knoten ${name} fehlt`);
  return o;
};

/** Seen only as a shadow on the table. */
function nurSchatten(g: THREE.Object3D): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const leer = new THREE.MeshBasicNodeMaterial();
    leer.colorWrite = leer.depthWrite = false;
    m.material = leer;
    m.receiveShadow = false;
  });
}

// ------------------------------------------------------------------------------------------------- 2: the farewell

/** The lid slams, the gloves land beside the diary, she takes the case. The sound goes by the same times (pipeline/film/ton.py). */
const DECKEL_ZU = 0.40;
const WIRFT = 0.65;
const HANDSCHUH = 0.95;
const NIMMT = 1.95;

/** Hinge of the case, the diary, the place where the gloves come to rest. */
const KOFFER: V3 = [-0.25, 0, -0.22];
const BUCH: V3 = [0.40, 0, -0.10];
const LIEGEN: V3 = [0.655, 0, -0.27];
/**
 * Adele stands between the window and the table, beside the camera: only her shadow falls into the picture. The low sun draws
 * shadows out to twice their length; she is pressed flat to make up for part of that (GEDRUNGEN), with her shoulders at
 * their real height.
 */
const GEDRUNGEN = 0.72;
const STEHT: V3 = [-0.31, 0.445 - 1.345 * GEDRUNGEN, -1.01];

const lidWinkel = (t: number): number => {
  const u = t / DECKEL_ZU;
  return u < 1 ? 74 * (1 - 0.5 * u - 0.5 * u * u) : 2.2 * Math.max(0, Math.sin((t - DECKEL_ZU) * 24)) * Math.exp(-(t - DECKEL_ZU) * 14);
};
/** Middle of the front edge of the lid. */
const lidKante = (t: number): V3 => {
  const w = grad(lidWinkel(t));
  return [KOFFER[0] - 0.10, 0.11 + 0.41 * Math.sin(w), KOFFER[2] - 0.41 * Math.cos(w)];
};

/** Arm of two pieces and a hand: turns them so that the wrist gets to `ziel` (world) or as far as it can. */
function greife(figur: THREE.Object3D, seite: 'L' | 'R', ziel: V3, hand: number): void {
  const [ober, unter, faust] = ['oberarm', 'unterarm', 'hand'].map((n) => knoten(figur, n + seite)) as [THREE.Object3D, THREE.Object3D, THREE.Object3D];
  const [A, B] = [0.28, 0.26];
  const von = ober.position;
  const weg = figur.worldToLocal(new THREE.Vector3(...ziel)).sub(von);
  const d = klemme(weg.length(), 0.15, A + B - 0.004);
  const u = weg.normalize();
  const a = (A * A - B * B + d * d) / (2 * d);
  // the elbow hangs down and a little to the outside
  const n = new THREE.Vector3(seite === 'R' ? -0.55 : 0.55, -0.8, -0.35);
  n.addScaledVector(u, -n.dot(u)).normalize();
  const ell = von.clone().addScaledVector(u, a).addScaledVector(n, Math.sqrt(Math.max(0, A * A - a * a)));
  const gelenk = von.clone().addScaledVector(u, d);
  const zeige = (o: THREE.Object3D, r: THREE.Vector3): void => void o.quaternion.setFromUnitVectors(UNTEN, r.normalize());
  zeige(ober, ell.clone().sub(von));
  unter.position.copy(ell);
  zeige(unter, gelenk.clone().sub(ell));
  faust.position.copy(gelenk);
  zeige(faust, gelenk.clone().sub(ell).normalize().add(new THREE.Vector3(0, hand, 0)));
}
const UNTEN = new THREE.Vector3(0, -1, 0);

/**
 * The sun comes from where it always stands in the workshop. Only the window is another one for this shot (it is behind the
 * camera): higher and with one wing open, so that the sun patch on the table has room for a whole head and shoulders.
 */
function fensterAuf(b: Buehne): void {
  const { environment } = b.engine;
  const waende: THREE.Object3D[] = [];
  environment.room.traverse((o) => { if (o.castShadow) waende.push(o); });
  for (const o of waende) o.castShadow = false;
  b.zurueck.push(() => { for (const o of waende) o.castShadow = true; });
  const leer = new THREE.MeshBasicNodeMaterial();
  leer.colorWrite = leer.depthWrite = false;
  const z = -2.1;
  const [x0, x1, oben, pfosten] = [-2.62, -0.55, 1.98, -1.02];
  const holz = (vx: number, bx: number, vy: number, by: number, tief = 0.06): void => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bx - vx, by - vy, tief), leer);
    m.position.set((vx + bx) / 2, (vy + by) / 2, z);
    m.castShadow = true;
    m.layers.set(ROOM_LAYER);
    b.gruppe.add(m);
  };
  holz(-6, x0, -1.2, 4);
  holz(x1, 6, -1.2, 4);
  holz(x0, x1, oben, 4);
  holz(x0, x1, -1.2, 0.18);
  holz(pfosten - 0.05, pfosten + 0.05, 0.18, oben);
  for (const y of [0.63, 1.08, 1.53]) holz(pfosten, x1, y - 0.011, y + 0.011, 0.03);
  holz((pfosten + x1) / 2 - 0.011, (pfosten + x1) / 2 + 0.011, 0.18, oben, 0.03);
}

const GEHT = NIMMT + 0.06;
/** How far she has walked to the left. */
const strecke = (t: number): number => 1.45 * klemme((t - GEHT) / 1.0, 0, 1.2) ** 1.6;
/** Left hand: holds the gloves ready, throws them, sinks. */
const wirft = bahn3([[0, [-0.01, 0.18, -0.87]], [0.36, [-0.05, 0.26, -0.96]], [WIRFT, [0.06, 0.31, -0.74]], [0.82, [0.16, 0.27, -0.72]], [1.45, [-0.05, -0.08, -1.03]]]);

export const e2: Einstellung = {
  name: 'e2', dauer: 3, welt: 'werkstatt', lauf: false, teile: [],
  async aufbau(b) {
    await schriften();
    const koffer = await b.requisit(`${REQ}/koffer.glb`);
    const innen = await b.requisit(`${REQ}/waesche.glb`);
    for (const g of [koffer, innen]) {
      g.position.set(...KOFFER);
      g.rotation.set(0, 0, 0, 'YXZ');
    }
    koffer.name = 'koffer';
    innen.name = 'waesche';
    const buch = await b.requisit(`${REQ}/buch.glb`);
    buch.position.set(...BUCH);
    buch.rotation.y = grad(180 + 6);
    for (const [name, male] of [['seiteL', await skizze()], ['seiteR', abschied]] as const) {
      const map = leinwand(1500, 2100, male);
      map.flipY = false; // UVs from a GLB
      const m = new THREE.MeshStandardNodeMaterial({ map, roughness: 0.82 });
      (knoten(buch, name) as THREE.Mesh).material = m;
    }
    const hand = await b.requisit(`${REQ}/handschuhe.glb`);
    hand.name = 'handschuhe';
    const figur = await b.requisit(`${REQ}/schatten.glb`);
    figur.name = 'figur';
    nurSchatten(figur);
    // The sun looks down on her from behind and would hide neck and bun: a little higher they are in the outline again.
    for (const [n, y] of [['kopf', 0.045], ['haar', 0.055], ['stifte', 0.06]] as const) knoten(figur, n).position.y += y;
    fensterAuf(b);
    const sonne = b.engine.environment.key!.light;
    const { intensity } = sonne;
    sonne.intensity = intensity * 2.1;
    b.zurueck.push(() => { sonne.intensity = intensity; });
  },
  bild(t, _dt, b) {
    // The lid is already on its way when the shot begins, her hand on its edge. It settles with one small bounce.
    knoten(b.gruppe, 'deckel').rotation.x = grad(lidWinkel(t));
    knoten(b.gruppe, 'waesche').visible = t < DECKEL_ZU;
    const x = STEHT[0] - strecke(t);
    // Taken by the handle: the front comes up first, then the case hangs from her hand and goes with her.
    const koffer = knoten(b.gruppe, 'koffer');
    const hebt = weich(t, NIMMT, NIMMT + 0.42);
    koffer.position.set(KOFFER[0] - strecke(t), 0.10 * weich(t, NIMMT + 0.15, NIMMT + 0.5), KOFFER[2] - 0.10 * hebt);
    koffer.rotation.x = grad(62) * hebt;
    // Adele: bends over the case, throws, stands up, bends down for the handle, turns and walks off.
    const figur = knoten(b.gruppe, 'figur');
    const beugt = 0.13 * (1 - weich(t, 0.35, 1.0)) + 0.08 * weich(t, 1.30, 1.70) * (1 - weich(t, 1.75, 2.05));
    const dreht = weich(t, 1.80, 2.40);
    const schritt = ((t - NIMMT - 0.22) / 0.33) * Math.PI;
    const geht = weich(t, GEHT, GEHT + 0.3);
    figur.scale.y = GEDRUNGEN;
    figur.position.set(x + 0.012 * Math.sin(t * 2.4), STEHT[1] + 0.018 * geht * Math.abs(Math.sin(schritt)), STEHT[2]);
    // While she packs, the sun shines on her back: the same outline as in the next shot, where she walks away.
    figur.rotation.set(beugt, mische(grad(36), -Math.PI / 2, dreht), 0.03 * Math.sin(t * 5) * (1 - geht), 'YXZ');
    figur.updateWorldMatrix(true, true);
    for (const [bein, s] of [['beinL', 1], ['beinR', -1]] as const) knoten(figur, bein).rotation.x = 0.42 * geht * s * Math.sin(schritt);
    // Right hand: on the lid, stays there for a moment, hangs, takes the handle, carries the case.
    const amDeckel = 1 - weich(t, 0.46, 0.95);
    const griff = weich(t, 1.40, 1.88);
    const traegt = weich(t, NIMMT, NIMMT + 0.45);
    const kante = lidKante(t);
    const haengt: V3 = [x - 0.24, -0.02, STEHT[2] + 0.12];
    const nimmt: V3 = [KOFFER[0], 0.12, KOFFER[2] - 0.45];
    const mit: V3 = [x - 0.02, -0.02, STEHT[2] + 0.24];
    greife(figur, 'R', [0, 1, 2].map((i) => mische(mische(mische(haengt[i]!, kante[i]! + (i === 1 ? 0.02 : 0), amDeckel), nimmt[i]!, griff), mit[i]!, traegt)) as V3, -0.2);
    const w = wirft(t);
    const schwingt: V3 = [x + 0.10 * Math.sin(schritt), -0.08, STEHT[2] - 0.20];
    greife(figur, 'L', [0, 1, 2].map((i) => mische(w[i]!, schwingt[i]!, dreht)) as V3, t < 0.9 ? 0.2 : -0.4);
    // Gloves: in her left hand until she lets go of them, then they fly, land softly and slide a little.
    const hand = knoten(b.gruppe, 'handschuhe');
    const land = HANDSCHUH;
    const ab = wirft(WIRFT);
    const rutsch = 0.045 * Math.exp(-Math.max(0, t - land) * 16);
    const [dx, dz] = [LIEGEN[0] - ab[0], LIEGEN[2] - ab[2]];
    const q = klemme((t - WIRFT) / (land - WIRFT));
    const vor = q - (rutsch / Math.hypot(dx, dz)) * q;
    if (q > 0) hand.position.set(ab[0] + dx * vor, Math.max(0, ab[1] * (1 - q * q)), ab[2] + dz * vor);
    else hand.position.copy(knoten(figur, 'handL').getWorldPosition(new THREE.Vector3()));
    const satt = t > land ? 0.16 * Math.exp(-(t - land) * 13) * Math.cos((t - land) * 34) : 0;
    hand.scale.set(0.92 + satt * 0.3, 0.92 * (1 - satt), 0.92 + satt * 0.3);
    hand.rotation.set(0.7 * (1 - q), grad(180 + 20) + 1.5 * (1 - q), 0.6 * (1 - q));
  },
  look: (_t, l) => { l.exposure.value *= 0.72; },
  kamera: (() => {
    // Waits until she takes the case, then moves in on what she leaves behind.
    const pos = bahn3([[0, [0.22, 0.84, -0.86]], [1.9, [0.25, 0.77, -0.80]], [3, [0.46, 0.49, -0.53]]], true);
    const ziel = bahn3([[0, [0.40, 0, -0.13]], [1.9, [0.385, 0, -0.145]], [3, [0.505, 0, -0.165]]], true);
    return (t) => {
      const r = stoss(t, DECKEL_ZU, 0.35, 13) * 0.0016;
      const [p, z] = [pos(t), ziel(t)];
      return { pos: [p[0], p[1] + r, p[2]], ziel: [z[0], z[1] - r, z[2]], fov: 36, blende: 0.010, fokus: [BUCH[0], 0.015, BUCH[2]], hand: 0.35 };
    };
  })(),
};

// -------------------------------------------------------------------------------------- 3: the door, and the marble

const ZU = 0.8;
const STOSS: [number, number, number] = [0, 0.2, -0.075];
const TUER = { x0: 0.35, x1: 1.30, y0: -0.895, y1: 1.18, z: 3.04 };

/**
 * What the slam shakes loose: motes that hang in the air all over the room, thin trickles from the seams of the ceiling, and
 * a cloud out of the door frame.
 */
function staub(anzahl: number): { mesh: THREE.Object3D; setze(t: number): void } {
  const zeit = T.uniform(0);
  const zufall = (k: number): N => T.hash(T.float(T.instanceIndex).mul(7.31).add(k * 191.7));
  const art = zufall(4);
  const [wolken, rinnsal] = [art.lessThan(0.05), art.lessThan(0.22)];
  const alter = zeit.sub(zufall(1).mul(wolken.select(0.05, rinnsal.select(0.7, 0.35)))).max(0);
  const ruck = alter.mul(-5).exp().oneMinus(); // the jolt, then hardly any speed
  const naht = zufall(3).mul(5).floor();
  const kante = zufall(3).lessThan(0.5).select(TUER.x0 - 0.02, TUER.x1 + 0.02);
  const x = wolken.select(kante.add(zufall(5).sub(0.5).mul(0.10)), rinnsal.select(naht.mul(0.23).sub(0.38).add(zufall(5).sub(0.5).mul(0.03)), zufall(5).mul(2.2).sub(0.8)));
  const z = wolken.select(TUER.z - 0.10, rinnsal.select(naht.mul(2.7).sin().mul(0.35).add(0.9), zufall(6).mul(2.6).sub(0.15))).sub(wolken.select(ruck.mul(zufall(6)).mul(0.45), 0));
  const hoehe = wolken.select(zufall(7).mul(1.5).sub(0.35), rinnsal.select(1.15, zufall(7).mul(1.25).sub(0.05)));
  const sinkt = wolken.select(0.02, rinnsal.select(zufall(8).mul(0.10).add(0.22), zufall(8).mul(0.07).add(0.02)));
  const y = hoehe.sub(alter.mul(sinkt)).sub(ruck.mul(wolken.select(0, 0.05)));
  const wehen = alter.mul(zufall(9).mul(1.5).add(0.6)).add(zufall(8).mul(6.28)).sin().mul(0.03).mul(alter.min(1));
  const r = wolken.select(ruck.mul(zufall(10).mul(0.14).add(0.06)).add(0.11), rinnsal.select(0.0007, zufall(10).pow(3).mul(0.0016).add(0.0006)));
  const d = T.uv().sub(0.5).length().mul(2);
  const dichte = wolken.select(alter.mul(-1.1).exp().mul(alter.mul(7).clamp(0, 1)).mul(0.055), rinnsal.select(0.35, zufall(11).mul(0.55).add(0.15)).mul(alter.mul(4).clamp(0, 1)));
  const m = effectSprite({
    color: T.vec3(1.0, 0.86, 0.66).mul(wolken.select(0.55, 1.5)), opacity: d.oneMinus().clamp(0, 1).pow(1.5).mul(dichte), soft: 0,
    scale: T.vec2(r.mul(2)),
  });
  (m as N).positionNode = T.vec3(x.add(wehen), y, z);
  const s = markEffect(new THREE.Sprite(m as never) as unknown as THREE.Sprite & { count: number });
  s.count = anzahl;
  s.frustumCulled = false;
  s.renderOrder = 6;
  return { mesh: s, setze: (t) => { zeit.value = t; s.visible = t > 0; } };
}

let wolke: ReturnType<typeof staub>;
let gestossen = false;

export const e3: Einstellung = {
  name: 'e3', dauer: 3, welt: 'werkstatt',
  // The marble lies on level wood, one hand's breadth from the edge where the ramp begins. The slam gives it a small knock.
  vorlauf: 0.3,
  tempo: (t) => mische(1, 0.62, weich(t, 1.9, 2.3)),
  teile: [
    { part: 'rampe', x: 0.3, y: 0.05, z: 0.1, yaw: 90, params: { groesse: 'gross' } },
    { part: 'podest', x: 0.3, y: 0, z: 0.5, yaw: 90, params: { hoehe: 0.3 } },
    { part: 'murmel', x: 0.3, y: 0.3, z: 0.4, yaw: 0, params: {} },
  ],
  async aufbau(b) {
    // The door of the room is closed and its knob would stick out of the bright opening.
    if (!b.entferne([0.38, 0.03, 2.85], [0.51, 0.17, TUER.z - 0.002])) throw new Error('Türknauf nicht gefunden');
    const blatt = await b.requisit(`${REQ}/tuer.glb`);
    blatt.name = 'tuer';
    blatt.position.set(TUER.x1, TUER.y0, TUER.z - 0.03);
    // What the open door lets in: a bright morning, far too bright for this room.
    const hell = new THREE.MeshBasicNodeMaterial();
    const uv: N = T.uv();
    const huegel = uv.x.mul(5).sin().mul(0.03).add(0.40);
    const himmel = T.mix(T.vec3(1.0, 0.90, 0.72), T.vec3(0.78, 0.90, 1.0), uv.y.smoothstep(0.45, 1));
    const wiese = T.mix(T.vec3(0.42, 0.44, 0.22), T.vec3(0.75, 0.70, 0.45), uv.y.smoothstep(0.1, 0.42));
    hell.colorNode = T.mix(wiese, himmel, uv.y.smoothstep(huegel.sub(0.02), huegel.add(0.02))).mul(2.6);
    const licht = markEffect(new THREE.Mesh(new THREE.PlaneGeometry(TUER.x1 - TUER.x0, TUER.y1 - TUER.y0), hell));
    licht.position.set((TUER.x0 + TUER.x1) / 2, (TUER.y0 + TUER.y1) / 2, TUER.z);
    licht.rotation.y = Math.PI;
    licht.name = 'draussen';
    b.gruppe.add(licht);
    // The one who leaves: a flat silhouette in the doorway, moved as if she walked away behind it.
    const figur = await b.requisit(`${REQ}/figur.glb`);
    figur.name = 'figur';
    const dunkel = new THREE.MeshBasicNodeMaterial({ color: 0x0a0706 });
    figur.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).material = dunkel; o.castShadow = false; } });
    b.lichter['tuer'] = b.engine.lights.acquire({ color: 0xffe2b8, range: 6 });
    wolke = staub(2000);
    b.gruppe.add(wolke.mesh);
    gestossen = false;
  },
  bild(t, _dt, b) {
    const offen = t < ZU ? 1 - klemme((t + 0.35) / (ZU + 0.35)) ** 2.3 : 0;
    const prall = t > ZU ? 0.9 * Math.max(0, Math.sin((t - ZU) * 30)) * Math.exp(-(t - ZU) * 16) : 0;
    knoten(b.gruppe, 'tuer').rotation.y = -grad(78 * offen + prall);
    const l = b.lichter['tuer']!;
    l.position.set(mische(TUER.x0 + 0.05, 0.75, offen), 0.35, 2.75);
    l.intensity = 9 * offen * weich(offen, 0.18, 0.55); // no hot spot on the leaf when it is almost shut
    // Walking away outside, projected onto the doorway from where the camera stands.
    const figur = knoten(b.gruppe, 'figur');
    const c = b.engine.camera.position;
    const weg = mische(3.25, 4.6, klemme(t / ZU));
    const k = (TUER.z - 0.012 - c.z) / (weg - c.z);
    const schritt = weg * 4.4;
    const p = [0.92 - 0.05 * t, -0.9 + 0.02 * Math.abs(Math.sin(schritt)), weg];
    figur.position.set(c.x + (p[0]! - c.x) * k, c.y + (p[1]! - c.y) * k, TUER.z - 0.012);
    figur.scale.set(-k, k, k * 0.02); // mirrored: the suitcase hangs on the side that the marble does not cover
    figur.rotation.set(0, 0, 0.02 * Math.sin(schritt));
    figur.visible = knoten(b.gruppe, 'draussen').visible = t < ZU;
    knoten(figur, 'beinL').rotation.x = 0.4 * Math.sin(schritt);
    knoten(figur, 'beinR').rotation.x = -0.4 * Math.sin(schritt);
    wolke.setze(t - ZU);
    // The knock that goes through the house. From here on physics decides.
    if (t >= ZU && !gestossen && b.session.world) {
      gestossen = true;
      b.stoss('murmel2', 'kugel', STOSS);
    }
  },
  kamera: (() => {
    const pos = bahn3([[0, [0.47, 0.33, -0.46]], [0.8, [0.46, 0.35, -0.42]], [1.4, [0.42, 0.40, -0.37]], [2.0, [0.37, 0.37, -0.39]], [2.6, [0.32, 0.17, -0.50]], [3, [0.306, 0.058, -0.56]]], true);
    const ziel = bahn3([[0, [0.50, 0.27, 1]], [0.9, [0.47, 0.27, 0.8]], [1.7, [0.345, 0.285, 0.4]]], true);
    const scharf = bahn([[0, 3.5], [0.85, 3.4], [1.35, 0.78], [1.95, 0.78]]);
    return (t, b) => {
      const r = 0.006 * stoss(t, ZU, 0.5, 12) + 0.002 * stoss(t, ZU, 0.8, 23, 1);
      const q = 0.35 * stoss(t, ZU, 0.5, 9, 2);
      const p = pos(t);
      const m = b.session.world ? b.ort('murmel2', 'kugel') : ([0.3, 0.33, 0.4] as const);
      // Once it is on its way the camera goes down with it and lets it come, until it fills the picture.
      const k = weich(t, 1.75, 2.35);
      const [z0, z1] = [ziel(t), [m[0], m[1] + 0.012, m[2]]];
      const z = [0, 1, 2].map((i) => mische(z0[i]!, z1[i]!, k)) as [number, number, number];
      const tief = mische(p[2] + scharf(t), m[2], weich(t, 1.35, 1.6));
      return { pos: [p[0], p[1] + r, p[2]], ziel: [z[0], z[1] - r * 0.6, z[2]], fov: 30, blende: 0.018, fokus: [p[0], p[1], Math.max(p[2] + 0.10, tief)], neigung: q, hand: 0.25 };
    };
  })(),
};
