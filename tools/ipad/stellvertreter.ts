/**
 * Small files under the names of old program parts, for a page that is caught between two versions: its index.html came from
 * the old service worker, which is replaced right after that. Then the browser asks the server for the old program, and
 * nothing of the game runs that could notice. What it gets here loads the page again, and by then the new version answers.
 *
 * tools/heimnetz.ts adds them when a version is delivered. They are not in dateien.json, so no service worker keeps them.
 */
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STELLVERTRETER, TEIL } from '../../src/app/stellvertreter.ts';

/** Every part that `davor` has and `jetzt` does not, including the ones that were already small files there. */
export function stellvertreter(davor: string, jetzt: string): number {
  if (!existsSync(join(davor, 'assets'))) return 0;
  const neu = new Set(readdirSync(join(jetzt, 'assets'))), alte = readdirSync(join(davor, 'assets')).filter((f) => TEIL.test(f) && !neu.has(f));
  for (const f of alte) writeFileSync(join(jetzt, 'assets', f), STELLVERTRETER);
  return alte.length;
}
