import * as THREE from 'three/webgpu';
import { climb } from '../sim/parts/rakete.ts';
import type { WorldId } from '../sim/index.ts';

/** Rooms whose roof is open above the whole table. Only there the rocket has somewhere to go. */
export const openSky = (w: WorldId | null): boolean => w === 'sternwarte';

const rad = THREE.MathUtils.degToRad;
const { lerp, clamp, smoothstep, smootherstep } = THREE.MathUtils;

/**
 * Metres of the way between which the rocket leans over. Early and quickly: seen from below, a rocket that turns only
 * after a long vertical climb seems to fall back again.
 */
const LEAN = { from: 0.5, to: 5 };
/**
 * Free piece of sky to the right above the moon (which stands at −10° / 46°, see pipeline/envs/sternwarte_himmel.py).
 * From the right side of the table the way leads to the left instead, or it would end at the edge of the slit.
 */
const HEADING = { left: rad(40), right: rad(-15), pitch: rad(68) };
/** Half the free width between the girders of the slit. */
const SLIT = 1.2;
/** Where the camera finally looks. */
const SKY = { yaw: rad(-2), pitch: rad(57), fov: 48 };
/** Seconds after lift-off between which the camera tilts up, and its lens until then: so wide that the rocket cannot get away. */
const TILT = { from: -0.1, to: 2.7 };
const LENS = 58;
/** The painted sky is 30 m away. Nothing may be shown behind it. */
export const FAR = 26;
const STEP = 0.2;

/**
 * The rocket's way as it is shown. In the simulation it flies straight up through everything; under the open dome the
 * picture follows it out through the slit and then lets it lean over towards the moon.
 */
export class Course {
  private table: THREE.Vector3[] = [new THREE.Vector3()];
  private last = new THREE.Vector3();
  private yaw: number;

  constructor(private base: { x: number; y: number; z: number }) {
    this.yaw = lerp(HEADING.left, HEADING.right, smootherstep(base.x, -0.3, 1));
    for (let s = STEP; s <= LEAN.to + STEP; s += STEP) {
      this.heading(s - STEP / 2, this.last);
      this.table.push(this.table.at(-1)!.clone().addScaledVector(this.last, STEP));
    }
  }

  /** Unit vector in which the rocket points after `s` metres. */
  heading(s: number, out: THREE.Vector3): THREE.Vector3 {
    const a = (Math.PI / 2 - HEADING.pitch) * smootherstep(s, LEAN.from, LEAN.to);
    return out.set(Math.sin(a) * Math.sin(this.yaw), Math.cos(a), -Math.sin(a) * Math.cos(this.yaw));
  }

  /** Foot of the rocket after `s` metres. */
  at(s: number, out: THREE.Vector3): THREE.Vector3 {
    const { base, table } = this;
    const i = Math.max(0, s) / STEP;
    const n = Math.min(Math.floor(i), table.length - 2);
    out.copy(table[n]!).lerp(_a.copy(table[n + 1]!), i - n); // beyond the table straight on
    out.x += lerp(base.x, clamp(base.x, -SLIT, SLIT), smootherstep(s, 0.8, 3.8));
    out.y += base.y;
    out.z += base.z;
    return out;
  }
}

/** A camera without roll. Angles in radians, yaw 0 looks to −Z; fov in degrees. */
export interface Shot { at: THREE.Vector3; yaw: number; pitch: number; fov: number }

export function shotOf(camera: THREE.PerspectiveCamera): Shot {
  camera.getWorldDirection(_a);
  return { at: camera.position.clone(), yaw: Math.atan2(_a.x, -_a.z), pitch: Math.asin(clamp(_a.y, -1, 1)), fov: camera.fov };
}

/** `k` = 0: a, 1: b. The short way round. */
export function mixShots(a: Shot, b: Shot, k: number, out: Shot): Shot {
  const turn = THREE.MathUtils.euclideanModulo(b.yaw - a.yaw + Math.PI, 2 * Math.PI) - Math.PI;
  out.at.lerpVectors(a.at, b.at, k);
  out.yaw = a.yaw + turn * k;
  out.pitch = lerp(a.pitch, b.pitch, k);
  out.fov = lerp(a.fov, b.fov, k);
  return out;
}

export function useShot(s: Shot, camera: THREE.PerspectiveCamera): void {
  camera.position.copy(s.at);
  camera.quaternion.setFromEuler(_e.set(s.pitch, -s.yaw, 0, 'YXZ'));
  if (Math.abs(camera.fov - s.fov) < 1e-3) return;
  camera.fov = s.fov;
  camera.updateProjectionMatrix();
}

/** Seconds after lift-off at which the camera turns back to the table, and how long that takes. */
export const RIDE = { ends: 6, back: 3.6 };
/** The rocket shrinks to a point of light on this stretch, metres. */
export const POINT = { from: 9, to: 26 };

/**
 * The finale: while the fuse burns the camera glides towards the launch pad, sees the ignition from a step away, then
 * tilts up in one long move and looks after the rocket through the slit until it is one more star beside the moon. The
 * rocket may run ahead of it up to the edge of the picture; chasing it would tear the whole room past the eye. Everything
 * is a function of the seconds since lift-off, so it runs the same at any frame rate and in slow motion.
 */
export class LaunchRide {
  readonly shot: Shot;
  /** The rocket: what the lens focuses on, but never beyond the sky. */
  readonly subject = new THREE.Vector3();
  private course: Course;
  private near: THREE.Vector3;
  private high: THREE.Vector3;

  /** `side`: where the camera waits for the ignition, degrees around the rocket as seen from above; 0 = in front. */
  constructor(private from: Shot, private base: { x: number; y: number; z: number }, private begins: number, side: number, reach: number, height: number) {
    this.course = new Course(base);
    this.near = new THREE.Vector3(base.x + Math.sin(rad(side)) * reach, base.y + height, base.z + Math.cos(rad(side)) * reach);
    this.high = new THREE.Vector3(0.1, Math.max(0.95, base.y + 0.5), 1.25);
    this.shot = { at: from.at.clone(), yaw: from.yaw, pitch: from.pitch, fov: from.fov };
  }

  /** `t`: seconds since lift-off, negative while the fuse is burning. */
  update(t: number, aspect: number): Shot {
    const { shot, course, from } = this;
    const come = smoothstep(t, this.begins, Math.max(1.4, this.begins + 2.9));
    const { at } = shot;
    // waiting: a slow push towards the nozzle
    at.copy(this.near).lerp(_a.set(this.base.x, this.near.y, this.base.z), 0.08 * smootherstep(t, -1.2, 1.4));
    at.lerp(this.high, smootherstep(t, 0.4, 4.2));
    at.y += 0.05 * Math.max(0, t - 3.4); // never quite still
    // the rocket, from its foot to its nose
    const s = climb(Math.max(0, t));
    course.at(s, this.subject).addScaledVector(course.heading(s, _b), 0.25);
    _a.copy(this.subject).sub(at);
    this.subject.copy(at).addScaledVector(_a, Math.min(1, FAR / _a.length()));
    // From the launch pad to the moon, the Milky Way and the new star.
    _a.set(this.base.x, this.base.y + 0.3, this.base.z).sub(this.near).normalize();
    const tilt = smoothstep(t, TILT.from, TILT.to);
    shot.yaw = lerp(Math.atan2(_a.x, -_a.z), SKY.yaw, tilt);
    shot.pitch = lerp(Math.asin(_a.y), SKY.pitch, tilt);
    shot.fov = lerp(LENS, aspect < 1 ? 56 : SKY.fov, smootherstep(t, 3, RIDE.ends));
    if (come < 1) mixShots(from, { ...shot, at: at.clone() }, come, shot);
    return shot;
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _e = new THREE.Euler();
