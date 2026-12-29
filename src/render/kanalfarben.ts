import * as THREE from 'three/webgpu';

/**
 * Colours of the four circuits. `paint`: lacquer and cloth. `light`: what a live lamp sends out, linear and already as bright as it has
 * to be. The tone curve bleaches whatever is brighter: twice this light has half the saturation, and red turns into pink.
 */
export interface ChannelColor { paint: number; light: readonly [number, number, number] }
export const CHANNEL: Record<string, ChannelColor> = {
  rot: { paint: 0xc8372d, light: [0.8, 0.002, 0.012] }, blau: { paint: 0x2c6fb0, light: [0.002, 0.11, 0.95] },
  gruen: { paint: 0x3c8c4a, light: [0.002, 0.5, 0.05] }, gelb: { paint: 0xe0a526, light: [0.52, 0.26, 0] },
};
export const channelOf = (name: unknown): ChannelColor => CHANNEL[String(name)] ?? CHANNEL['rot']!;
export const lightOf = (c: ChannelColor): THREE.Color => new THREE.Color().setRGB(...c.light);

/** The paint, scaled so that its strongest colour reflects `peak`, by `most` at the utmost. */
const dye = (target: THREE.Color, c: ChannelColor, peak: number, most: number): THREE.Color =>
  target.set(c.paint).multiplyScalar(Math.min(most, peak / Math.max(target.r, target.g, target.b)));

/** Lamp glass on its own: dark, so that nobody takes a dead lamp in the sun for a live one. */
export const glassColor = (target: THREE.Color, c: ChannelColor): THREE.Color => dye(target, c, 0.055, 0.14);
/** Rest of light in a dead lamp, so that its colour can still be told. */
export const EMBER = 0.03;

/**
 * Cloth of a cable, dull without current and bright with it. `level` 0…1. All live cloth reflects the same share of its strongest
 * colour: more of it would go pale under the lamp of the laboratory, yellow and red first.
 */
const DULL = 0.48;
export const clothColor = (target: THREE.Color, c: ChannelColor, level: number): THREE.Color =>
  dye(target, c, 0.5, 1.35).multiplyScalar(DULL + (1 - DULL) * level);
