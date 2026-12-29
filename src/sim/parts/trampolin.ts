import { cos, deg, qAxis, sin, sq, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';

/**
 * Trampoline. Everything bounces with the same factor, whatever it is made of, and keeps its sideways speed: the skin is
 * frictionless. The centre of the skin is 0.10 above the base for every tilt.
 */
export const TRAMPOLINE = { r: 0.12, h: 0.1, bounce: 0.93 };

registerPart({
  id: 'trampolin', name: 'Trampolin', blurb: 'Gibt fast alles zurück, was man ihm antut.', category: 'mechanik', yawStep: 45,
  defaultParams: { neigung: 0 },
  paramSpecs: [{ key: 'neigung', label: 'Neigung', values: [0, 15, 30].map((v) => ({ value: v, label: `${v}°` })) }],
  bounds: (p) => {
    const a = deg(p['neigung'] as number);
    const { r, h } = TRAMPOLINE;
    // Four strips follow the tilted disc; in plan they stay inside its circle well enough for tight placement.
    return [-0.75, -0.25, 0.25, 0.75].map((u) => {
      const top = h - u * r * sin(a) + (r / 4) * sin(a);
      return { c: [u * r * cos(a), top / 2, 0], h: [(r / 4) * cos(a), top / 2, r * Math.sqrt(1 - sq(Math.abs(u) - 0.25))] };
    });
  },
  build(b, p) {
    const { r, h, bounce } = TRAMPOLINE;
    const a = deg(p['neigung'] as number);
    const s = b.part.state;
    s['hits'] = 0;
    const C = b.R.ColliderDesc;
    const n: [number, number] = [sin(a), cos(a)];
    const skin = b.collider(b.root, C.cylinder(0.008, r), {
      material: 'gummi', at: [-n[0] * 0.008, h - n[1] * 0.008, 0], rot: qAxis(v3(0, 0, 1), -a), friction: 0, restitution: bounce,
      onContact: (c) => {
        if (!c.started || c.speed < 0.25 || !c.other.body.rb.isDynamic()) return;
        s['hits'] = (s['hits'] as number) + 1;
        b.emit('bounce', { pos: c.pos, strength: c.speed });
      },
    });
    skin.setRestitutionCombineRule(b.R.CoefficientCombineRule.Max);
    skin.setFrictionCombineRule(b.R.CoefficientCombineRule.Min);
    // Solid body below the skin, so that nothing rolls underneath.
    for (const u of [-0.6, 0, 0.6]) {
      const top = h - u * r * sin(a) - 0.025;
      b.collider(b.root, C.cuboid(r * 0.3 * cos(a), top / 2, r * (u === 0 ? 0.9 : 0.6)), {
        material: 'metall', at: [u * r * cos(a), top / 2, 0],
      });
    }
  },
});
