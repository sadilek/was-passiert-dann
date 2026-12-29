import * as THREE from 'three/webgpu';

/** A small moving light for flames, lamps, sparks and explosions. Shaded on parts and on the room alike. */
export interface EffectLight {
  readonly position: THREE.Vector3;
  readonly color: THREE.Color;
  /** Candela. A candle is about 0.15, the light bulb about 1.2, an explosion 20–60 for a few hundredths of a second. */
  intensity: number;
  /** Metres after which the light is cut off. Keep it small. */
  range: number;
  /** 0 = steady, 1 = lively flame. */
  flicker: number;
  release(): void;
}

class Handle implements EffectLight {
  readonly position = new THREE.Vector3();
  readonly color = new THREE.Color(0xffc169);
  intensity = 0;
  range = 1.6;
  flicker = 0;
  seed = Math.random() * 100;
  /** Fades handles in and out when they gain or lose a real light. */
  weight = 0;
  slot = -1;
  /** One-shot flashes: remaining and total life in seconds. */
  life = -1;
  total = 0;
  constructor(private owner: LightPool) {}
  release(): void {
    this.owner.handles.delete(this);
  }
}

/**
 * Views may hold as many lights as they like; the pool shades the strongest `max` of them. The number of real lights
 * is a uniform in the shaders, so switching lights never compiles anything.
 */
export class LightPool {
  readonly group = new THREE.Group();
  readonly lights: THREE.PointLight[] = [];
  readonly handles = new Set<Handle>();
  max = 6;

  constructor(readonly capacity = 8) {
    this.group.name = 'Effektlichter';
    for (let i = 0; i < capacity; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 2, 2);
      l.name = `Effektlicht ${i}`;
      l.layers.enableAll();
      l.visible = i === 0; // see setShadow()
      if (i === 0) {
        const { shadow } = l;
        shadow.camera.near = 0.018; // any closer and the depth precision is gone at arm's length
        shadow.camera.layers.set(0);
        shadow.camera.layers.enable(30); // an unused layer: with layer 0 alone three would add the whole room
        shadow.bias = -0.0003;
        shadow.normalBias = 0.0015;
        shadow.radius = 4;
        shadow.autoUpdate = false;
      }
      this.lights.push(l);
      this.group.add(l);
    }
  }

  /**
   * Edge length of the shadow cube of the strongest light; 0 = no shadows. A light with a shadow has its own place in the
   * shaders, so it stays in the list for good; the others come and go in a loop.
   */
  setShadow(size: number): void {
    const l = this.lights[0];
    if (!l) return;
    l.castShadow = size > 0;
    if (size > 0) l.shadow.mapSize.set(size, size);
  }

  acquire(opt: Partial<Pick<EffectLight, 'intensity' | 'range' | 'flicker'>> & { color?: THREE.ColorRepresentation } = {}): EffectLight {
    const h = new Handle(this);
    if (opt.color !== undefined) h.color.set(opt.color);
    h.intensity = opt.intensity ?? 0;
    h.range = opt.range ?? 1.6;
    h.flicker = opt.flicker ?? 0;
    this.handles.add(h);
    return h;
  }

  /** Fire-and-forget flash that decays quadratically. */
  flash(pos: { x: number; y: number; z: number }, color: THREE.ColorRepresentation, intensity: number, seconds: number, range = 2.5): void {
    const h = this.acquire({ color, intensity, range }) as Handle;
    h.position.set(pos.x, pos.y, pos.z);
    h.life = h.total = seconds;
    h.weight = 1;
  }

  /** @param time flame time in seconds (follows slow motion). */
  update(dt: number, time: number): void {
    const strength = (h: Handle): number => {
      if (h.life >= 0) return h.intensity * (h.life / h.total) ** 2;
      if (!h.flicker) return h.intensity;
      const t = time * 9 + h.seed;
      const n = Math.sin(t) * 0.5 + Math.sin(t * 2.3 + 1.3) * 0.3 + Math.sin(t * 5.1 + 0.7) * 0.2;
      return h.intensity * (1 + 0.22 * h.flicker * n);
    };
    for (const h of this.handles) {
      if (h.life < 0) continue;
      h.life -= dt;
      if (h.life <= 0) h.release();
    }
    const ranked = [...this.handles].filter((h) => h.intensity > 0).sort((a, b) => strength(b) * (b.slot >= 0 ? 1.3 : 1) - strength(a) * (a.slot >= 0 ? 1.3 : 1));
    const active = ranked.slice(0, Math.min(this.max, this.capacity));
    for (const h of this.handles) if (!active.includes(h)) h.slot = -1;
    const used = new Set(active.filter((h) => h.slot >= 0).map((h) => h.slot));
    for (const h of active) {
      if (h.slot >= 0) continue;
      h.slot = this.lights.findIndex((_, i) => !used.has(i));
      used.add(h.slot);
      if (h.life < 0) h.weight = 0;
    }
    // The strongest light gets the shadow. A short flash only takes it over if it outshines everything.
    const holder = active.find((h) => h.slot === 0);
    const best = active[0];
    if (best && holder !== best && (!holder || strength(best) > strength(holder) * (best.life >= 0 ? 8 : 1.6))) {
      if (holder) holder.slot = best.slot;
      else used.delete(best.slot);
      best.slot = 0;
      used.add(0);
    }
    this.lights.forEach((l, i) => {
      l.visible = used.has(i) || l.castShadow;
      if (!used.has(i)) l.intensity = 0;
    });
    if (this.lights[0]) this.lights[0].shadow.autoUpdate = used.has(0);
    for (const h of active) {
      const l = this.lights[h.slot]!;
      h.weight = Math.min(1, h.weight + dt * 8);
      l.position.copy(h.position);
      l.color.copy(h.color);
      l.intensity = strength(h) * h.weight;
      l.distance = h.range;
    }
  }

  /** The real lights that are currently on, for light lists of the room. */
  active(): THREE.PointLight[] {
    return this.lights.filter((l) => l.visible);
  }
}
