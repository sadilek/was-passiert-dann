/**
 * Shadow maps are asked with textureSampleCompare(): is this point nearer to the light than what the map knows, averaged over
 * four texels. Adreno chips get that wrong on Android (github.com/mrdoob/three.js/pull/32548), and three does without it on
 * every Android device. But what it writes instead is no valid shader as soon as a level is given, as in environment-shadow.ts:
 * the table, the parts and everything else with a shadow was missing.
 *
 * So three is told that all is well (trustCompare() in engine-device.ts) and writes the same shaders everywhere, which are also
 * the ones in the recordings (engine-prepare.ts). On chips that are not known to be good, the comparison is then done by hand.
 *
 * No three.js in here: this file also belongs to the thread that prepares shaders.
 */

/** Whether the comparison has to be done by hand. Mali chips (vendor "arm") do it right. For testing: `?vergleich=hand`. */
export function compareByHand(device: GPUDevice): boolean {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('vergleich') === 'hand') return true;
  return /Android/.test(navigator.userAgent) && device.adapterInfo?.vendor !== 'arm';
}

/** What `less-equal` with linear filtering does, from four plain texels. */
const BY_HAND = `
fn vergleichVonHand( t : texture_depth_2d, s : sampler_comparison, uv : vec2<f32>, z : f32 ) -> f32 {
	let last = vec2<i32>( textureDimensions( t ) ) - 1;
	let p = uv * vec2<f32>( last + 1 ) - 0.5;
	let i = vec2<i32>( floor( p ) );
	let f = p - floor( p );
	let a = clamp( i, vec2<i32>( 0 ), last );
	let b = clamp( i + 1, vec2<i32>( 0 ), last );
	let lit = step( vec4<f32>( z ), vec4<f32>( textureLoad( t, a, 0 ), textureLoad( t, vec2<i32>( b.x, a.y ), 0 ), textureLoad( t, vec2<i32>( a.x, b.y ), 0 ), textureLoad( t, b, 0 ) ) );
	return mix( mix( lit.x, lit.y, f.x ), mix( lit.z, lit.w, f.x ), f.y );
}
`;

export function comparedByHand(code: string): string {
  const own = code.replaceAll('textureSampleCompare(', 'vergleichVonHand(');
  return own === code ? code : own + BY_HAND;
}
