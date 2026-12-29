import * as TSL from 'three/tsl';

/**
 * Untyped access to the shading language. The published TSL typings are too narrow for custom passes (swizzles on
 * conditional results, context values, loops) and would force a cast on nearly every line.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const T = TSL as any;
/** Any TSL node. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = any;
