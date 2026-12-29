import * as THREE from 'three/webgpu';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';

export interface Vec {
  x: number;
  y: number;
  z: number;
}

const ROWS = 5;
const STRIDE = ROWS * 4;

/**
 * Ring buffer of particles that live on the graphics card. A particle is written once, when it is born; its whole path is
 * a function of its age, evaluated in the vertex shader. Nothing is simulated or uploaded per frame.
 *
 * Five vec4 per particle; row 0 is always position + birth time, row 1 velocity + life time, the rest is up to the effect.
 */
export class Pool {
  readonly data: Float32Array;
  readonly buffer: THREE.InstancedInterleavedBuffer;
  private next = 0;
  private from = Infinity;
  private to = -1;

  constructor(readonly capacity: number) {
    this.data = new Float32Array(capacity * STRIDE);
    for (let i = 0; i < capacity; i++) this.data[i * STRIDE + 3] = -1e6;
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
  }

  /** TSL vec4 of the current instance. */
  row(i: number): N {
    return T.instancedBufferAttribute(this.buffer, 'vec4', STRIDE, i * 4);
  }

  write(at: Vec, born: number, vel: Vec, life: number, ...rest: number[]): void {
    const { data } = this;
    const o = this.next * STRIDE;
    data[o] = at.x;
    data[o + 1] = at.y;
    data[o + 2] = at.z;
    data[o + 3] = born;
    data[o + 4] = vel.x;
    data[o + 5] = vel.y;
    data[o + 6] = vel.z;
    data[o + 7] = life;
    for (let i = 0; i < 12; i++) data[o + 8 + i] = rest[i] ?? 0;
    this.from = Math.min(this.from, this.next);
    this.to = Math.max(this.to, this.next);
    this.next = (this.next + 1) % this.capacity;
  }

  /** Hands the newly written particles to the renderer. Call once per frame. */
  flush(): void {
    if (this.to < 0) return;
    // What has not been uploaded yet, because nothing was drawn in the meantime, must not get lost.
    for (const r of this.buffer.updateRanges) {
      this.from = Math.min(this.from, r.start / STRIDE);
      this.to = Math.max(this.to, (r.start + r.count) / STRIDE - 1);
    }
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(this.from * STRIDE, (this.to - this.from + 1) * STRIDE);
    this.buffer.needsUpdate = true;
    this.from = Infinity;
    this.to = -1;
  }

  /** Ends every particle at once. */
  clear(): void {
    for (let i = 0; i < this.capacity; i++) this.data[i * STRIDE + 3] = -1e6;
    this.from = 0;
    this.to = this.capacity - 1;
  }
}

/** Reproducible random numbers: the same event always throws the same sparks. */
export class Dice {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  /** Seed from an event's place. */
  static at(p: Vec, salt = 0): Dice {
    return new Dice(Math.imul(Math.round(p.x * 997) ^ 0x9e3779b9, 2654435761) ^ Math.imul(Math.round(p.z * 991) + 17, 1597334677) ^ Math.imul(Math.round(p.y * 983) + salt, 3812015801));
  }
  /** 0…1 */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  /** Bell-shaped around 0, within −1…1. */
  soft(): number {
    return (this.next() + this.next() + this.next()) / 1.5 - 1;
  }
  /** Direction inside a cone around `axis` (unit vector); spread 0 = straight, 1 = half sphere, 2 = everywhere. */
  cone(axis: Vec, spread: number, out = new THREE.Vector3()): THREE.Vector3 {
    const cos = 1 - this.next() * spread;
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    const a = this.next() * Math.PI * 2;
    _a.set(axis.x, axis.y, axis.z);
    _b.set(Math.abs(axis.y) < 0.9 ? 0 : 1, Math.abs(axis.y) < 0.9 ? 1 : 0, 0).cross(_a).normalize();
    _c.crossVectors(_a, _b);
    return out.copy(_a).multiplyScalar(cos).addScaledVector(_b, sin * Math.cos(a)).addScaledVector(_c, sin * Math.sin(a));
  }
}
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
