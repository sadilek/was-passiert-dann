/**
 * How finely does the player get to see a surface? Asks a few hundred camera positions that the game allows and answers in
 * screen pixels per metre. Texture sizes and the permitted error of the simplified meshes both follow from it, so new
 * rooms need no hand-written list of what is important.
 */

/** Height of the picture in the quality level `tablet` (src/render/quality.ts). */
const LINES = 1536;
const TAN = Math.tan((20 * Math.PI) / 180); // half of FOV 40 in src/render/camera.ts
const ASPECT = 4 / 3;

export const pixelsPerMetre = (distance: number): number => LINES / (2 * TAN * distance);

export type V3 = [number, number, number];
interface Pose { eye: V3; f: V3; r: V3; u: V3; weight: number; tan: number }

const halton = (i: number, base: number): number => {
  let f = 1, r = 0;
  for (let n = i; n > 0; n = Math.floor(n / base)) r += (f /= base) * (n % base);
  return r;
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export class Sicht {
  private poses: Pose[] = [];

  /** @param bounds `cameraBounds` of the room */
  constructor(bounds: { min: V3; max: V3 }, count = 220) {
    for (let i = 1; i <= count; i++) {
      const [a, b, c, d, e, g] = [2, 3, 5, 7, 11, 13].map((p) => halton(i, p)) as [number, number, number, number, number, number];
      const az = ((a * 2 - 1) * 80 * Math.PI) / 180, pol = ((25 + b * 60) * Math.PI) / 180;
      // Mostly the usual distance, now and then a close look.
      const dist = 0.7 + 2.5 * Math.sqrt(c);
      const target: V3 = [(d * 2 - 1) * 1, g * 0.3, (e * 2 - 1) * 0.5];
      const eye = target.map((t, k) => Math.min(bounds.max[k]!, Math.max(bounds.min[k]!,
        t + dist * [Math.sin(az) * Math.sin(pol), Math.cos(pol), Math.cos(az) * Math.sin(pol)][k]!))) as V3;
      const f = norm([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
      const r = norm(cross(f, [0, 1, 0]));
      this.poses.push({ eye, f, r, u: cross(r, f), weight: 1 - Math.abs(a - 0.5), tan: TAN });
    }
  }

  /** The finale in the observatory looks up through the slit of the dome while the rocket climbs. */
  finale(count = 70): this {
    for (let i = 1; i <= count; i++) {
      const [a, b, c, d, e, g] = [2, 3, 5, 7, 11, 13].map((p) => halton(i, p)) as [number, number, number, number, number, number];
      const eye: V3 = [(a * 2 - 1) * 1.3, 0.1 + b * 0.4, 0.7 + c * 0.9];
      const side = ((d * 2 - 1) * 15 * Math.PI) / 180, up = ((5 + e * 75) * Math.PI) / 180;
      const f: V3 = [Math.sin(side) * Math.cos(up), Math.sin(up), -Math.cos(side) * Math.cos(up)];
      const r = norm(cross(f, [0, 1, 0]));
      this.poses.push({ eye, f, r, u: cross(r, f), weight: 0.75, tan: Math.tan(((40 + g * 22) * Math.PI) / 360) });
    }
    return this;
  }

  /**
   * @param points centres of small pieces of the surface, `normals` null if both sides count
   * @returns pixels per metre that 80 % of all views stay below, and how often a point is in the picture at all
   */
  need(points: V3[], normals: V3[] | null): { density: number; share: number } {
    const seen: [number, number][] = [];
    let hit = 0, all = 0;
    for (const { eye, f, r, u, weight, tan } of this.poses) for (let i = 0; i < points.length; i++) {
      all += weight;
      const p = points[i]!, x = p[0] - eye[0], y = p[1] - eye[1], z = p[2] - eye[2];
      const depth = x * f[0] + y * f[1] + z * f[2];
      if (depth < 0.15) continue;
      if (Math.abs(x * r[0] + y * r[1] + z * r[2]) > depth * tan * ASPECT * 1.05 || Math.abs(x * u[0] + y * u[1] + z * u[2]) > depth * tan * 1.05) continue;
      const n = normals?.[i];
      if (n && n[0] * x + n[1] * y + n[2] * z > 0) continue;
      seen.push([(pixelsPerMetre(depth) * TAN) / tan, weight]);
      hit += weight;
    }
    if (!seen.length) return { density: 0, share: 0 };
    seen.sort((a, b) => a[0] - b[0]);
    let w = 0;
    for (const [d, weight] of seen) if ((w += weight) >= hit * 0.8) return { density: d, share: hit / all };
    return { density: seen.at(-1)![0], share: hit / all };
  }
}
