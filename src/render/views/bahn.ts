import * as THREE from 'three/webgpu';
import type { Params, PartInstance, SimWorld, V3 } from '../../sim/index.ts';
import { norm, v3 } from '../../sim/math.ts';
import { BRUECKE } from '../../sim/parts/klappbruecke.ts';
import { KURVE } from '../../sim/parts/kurve.ts';
import { LOOPING } from '../../sim/parts/looping.ts';
import { BELT } from '../../sim/parts/foerderband.ts';
import { rampeGeometry } from '../../sim/parts/rampe.ts';
import { SCHIENE } from '../../sim/parts/schiene.ts';
import { STELLWERK, WEICHE, weicheLine, ZUNGE } from '../../sim/parts/weiche.ts';
import { ownMaterial } from '../engine-materials.ts';
import { PartView } from '../view.ts';
import type { ViewContext } from '../view.ts';
import { continues, Posts } from './stuetzen.ts';
import type { Need, Spot } from './stuetzen.ts';

/** Thickness of the troughs under the running line, see pipeline/parts/a_bahn.py. */
const PLANK = 0.012;
/** How far beside a track the post of an outrigger stands. */
const ARM = 0.085;

/** Post under a track at height `y` (running line), direction of travel (tx, tz) and slope dy/ds. */
function under(x: number, y: number, z: number, tx: number, tz: number, slope: number): Spot[] {
  const n = norm(v3(-slope * tx, 1, -slope * tz));
  const at = v3(x + n.x * -PLANK, y - n.y * PLANK, z + n.z * -PLANK);
  return [
    { kind: 'unter', at, n },
    { kind: 'ausleger', at, n, arm: v3(-tz * ARM, 0, tx * ARM) },
    { kind: 'ausleger', at, n, arm: v3(tz * ARM, 0, -tx * ARM) },
  ];
}

/** Straight-down posts first, along the track in the given order; outriggers only if none of them has room. */
const byKind = (spots: Spot[]): Need => [...spots.filter((s) => s.kind === 'unter'), ...spots.filter((s) => s.kind !== 'unter')];

/** Needs of a straight track: posts near `xs`; the last one only if nothing carries the exit. */
function straight(l: number, y: (x: number) => number, xs: number[], step = 0.05): (p: PartInstance, w: SimWorld) => Need[] {
  const spots = (x: number): Spot[] => under(x, y(x), 0, 1, 0, (y(x + 0.002) - y(x - 0.002)) / 0.004);
  return (part, world) => {
    const last = xs.length - 1;
    const end = continues(world, part, v3(l / 2 + 0.012, 0, 0));
    return xs.filter((_, i) => i < last || !end).map((x) => byKind([0, step, -step, step / 2, -step / 2].map((d) => x + d)
      .filter((q) => Math.abs(q) < l / 2 - 0.022).flatMap(spots)));
  };
}

export function needsOf(partId: string, params: Params): (p: PartInstance, w: SimWorld) => Need[] {
  switch (partId) {
    case 'schiene':
      return straight(SCHIENE.l, (x) => SCHIENE.h * (0.5 - x / SCHIENE.l), [-0.1, 0.1]);
    case 'klappbruecke': {
      // One under the fixed piece, and one on which the leaf lands.
      const y = (x: number): number => BRUECKE.h * (0.5 - x / BRUECKE.l);
      const need = (xs: number[]): Need => byKind(xs.flatMap((x) => under(x, y(x), 0, 1, 0, -BRUECKE.h / BRUECKE.l)));
      return (part, world) => [need([-0.115, -0.125, -0.105]), ...(continues(world, part, v3(BRUECKE.l / 2 + 0.012, 0, 0)) ? [] : [need([0.115, 0.095, 0.125, 0.07])])];
    }
    case 'rampe': {
      const g = rampeGeometry(params['groesse'] as string);
      return straight(g.l, (x) => g.y(x / g.l + 0.5), g.l > 0.4 ? [-0.2, 0, 0.2] : [-0.1, 0.1]);
    }
    case 'kurve': {
      const k = params['richtung'] === 'links' ? 1 : -1;
      const spots = (u: number): Spot[] => {
        const a = (u * Math.PI) / 2;
        return under(-KURVE.r + KURVE.r * Math.sin(a), KURVE.h * (1 - u), -k * KURVE.r * (1 - Math.cos(a)), Math.cos(a), -k * Math.sin(a), -KURVE.h / (KURVE.r * Math.PI / 2));
      };
      return (part, world) => {
        const need = (u: number): Need => byKind([0, 0.15, -0.15, 0.3, -0.3].map((d) => u + d).filter((q) => q > 0.1 && q < 0.9).flatMap(spots));
        return continues(world, part, v3(0, 0, -k * (KURVE.r + 0.012))) ? [need(0.2)] : [need(0.2), need(0.8)];
      };
    }
    case 'weiche': {
      const { r } = WEICHE;
      const spots = (k: number, u: number): Spot[] => {
        const a = (u * Math.PI) / 2;
        return under(-r + r * Math.sin(a), weicheLine(a), -k * r * (1 - Math.cos(a)), Math.cos(a), -k * Math.sin(a), -WEICHE.h / ((r * Math.PI) / 2));
      };
      const need = (k: number, us: number[]): Need => byKind(us.flatMap((u) => spots(k, u)));
      // One where the lanes are still together, one for each exit that nothing else carries.
      return (part, world) => [need(0, [0.22, 0.3, 0.14]), ...[1, -1].filter((k) => !continues(world, part, v3(0, 0, -k * (r + 0.012)))).map((k) => need(k, [0.8, 0.7, 0.9, 0.6]))];
    }
    case 'looping': {
      // Sleeves at 3 and 9 o'clock: see clamp() calls in a_bahn.py. Below the two lanes only if the loop hovers.
      const x = LOOPING.r + 0.0157;
      const y = LOOPING.r + 0.001;
      const [z0, z1] = [LOOPING.shift * 0.15625, LOOPING.shift * 0.84375];
      return () => [
        [{ kind: 'muffe', at: v3(x, y, z0) }], [{ kind: 'muffe', at: v3(-x, y, z1) }],
        [{ kind: 'unter', at: v3(-0.17, 0, 0) }], [{ kind: 'unter', at: v3(0.17, 0, LOOPING.shift) }],
      ];
    }
    case 'rohr':
      return () => [
        [1, -1].map((s): Spot => ({ kind: 'muffe', at: v3(0, 0.1445, s * 0.0588) })),
        [{ kind: 'unter', at: v3(0.075, -0.001, 0) }],
      ];
    case 'trichter':
      return () => [45, 135, 225, 315].map((d): Need => {
        const a = (d * Math.PI) / 180;
        return [{ kind: 'muffe', at: v3(0.13 * Math.cos(a), 0.126, 0.13 * Math.sin(a)), blind: true }];
      });
    case 'bande':
      return () => [-0.135, 0.135].map((z): Need => [{ kind: 'unter', at: v3(0, 0, z) }]);
    case 'foerderband':
      // One near every corner, not right at the end where big balls drop. If something runs or stands under the belt, beside it.
      return () => [-1, 1].flatMap((a) => [-1, 1].map((b): Need => (['unter', 'ausleger'] as const)
        .flatMap((kind) => [0.085, 0.045, 0.125, 0.165].map((d): Spot => ({
          kind, at: v3(a * (BELT.l / 2 - d), 0, b * (BELT.w / 2 - 0.015)), arm: kind === 'ausleger' ? v3(0, 0, b * ARM) : undefined,
        })))));
    default:
      return () => [];
  }
}

const VARIANT: Record<string, string> = { rampe: 'groesse', kurve: 'richtung' };

/** Tracks: picks the model for size or direction, puts posts underneath and gives every piece its own shade of wood. */
export class BahnView extends PartView {
  private posts: Posts;
  /** Tongue and arrow of a switch. The model has the tongue in the middle, where it never rests, so it follows no sim body. */
  private turning: { node: THREE.Object3D; by: number }[] = [];

  constructor(ctx: ViewContext, partId: string, params: Params) {
    super(ctx, partId, params);
    this.posts = new Posts(needsOf(partId, params));
  }

  override modelFile(): string {
    const key = VARIANT[this.partId];
    return key ? `${this.partId}_${this.params[key]}` : this.partId;
  }

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    if (this.partId !== 'trichter' && this.partId !== 'rohr') this.group.traverse((o) => tint(o, part));
    if (this.partId === 'weiche') {
      for (const [name, x, by] of [['blatt', ZUNGE.x, ZUNGE.angle], ['pfeil', STELLWERK.x, Math.PI / 2]] as const) {
        // Compressed files do not keep the origins of their nodes.
        const node = new THREE.Group();
        node.position.x = x;
        this.group.add(node);
        node.updateWorldMatrix(true, false);
        const model = this.group.getObjectByName(name);
        if (model) node.attach(model);
        this.turning.push({ node, by });
      }
    }
    await this.posts.load(this.ctx);
    this.group.add(this.posts.mesh);
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    this.posts.update(part, world);
    for (const { node, by } of this.turning) node.rotation.y = -(part.state['winkel'] as number) * by;
  }

  override dispose(): void {
    this.posts.dispose();
    this.group.traverse((o) => {
      if (o.userData['ownMaterial'] === true) ((o as THREE.Mesh).material as THREE.Material).dispose();
    });
    super.dispose();
  }
}

/** No two planks are equally dark: the shade depends on where the part stands, so it never flickers during a run. */
export function tint(o: THREE.Object3D, part: { pos: V3; id: string }): void {
  const m = o as THREE.Mesh;
  if (!m.isMesh) return;
  let h = 7;
  for (const c of part.id) h = (h * 31 + c.charCodeAt(0)) % 1009;
  const t = h / 1008;
  ownMaterial(m).color.setRGB(0.86 + 0.2 * t, 0.84 + 0.2 * t, 0.80 + 0.2 * ((h * 7) % 1009) / 1008);
}
