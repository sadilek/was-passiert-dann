import { BAND1, GELIEFERT } from '../levels/index.ts';
import { allParts } from '../sim/index.ts';
import { etappeVon, stufeVon } from './zimmer.ts';

/** Part → stage of the second notebook that brings it along. */
export const neueTeile = (): Map<string, number> => new Map(allParts().flatMap((p) => (p.etappe ? [[p.id, p.etappe] as const] : [])));

/**
 * Belongs to a stage of the second notebook that is not part of the game yet: drawings, sentences, parts and icons lie in
 * public/ long before. A build leaves them out (build.ts), so that nobody loads what is not finished, and then once more
 * when it is.
 */
export function nochNicht(): (pfad: string) => boolean {
  const stufe = stufeVon(BAND1, neueTeile());
  return (pfad) => etappeVon(stufe(pfad)) > GELIEFERT;
}
