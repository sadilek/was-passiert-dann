import type { Browser } from 'playwright-core';
import type { CameraPose } from '../src/render/engine.ts';
import type { Cover } from '../src/ui/stage.ts';

/** `covers`: where the interface lies while building, CSS pixels. */
export interface Spielblick { pose: CameraPose; covers: Cover[] }

/**
 * The view with which the game opens a level in a window of this size. The level itself only says how it wants to be
 * seen; the game moves that until nothing lies under the interface, and upright it often looks along the table instead
 * (`homePose` in src/ui/stage.ts). So the real interface is asked, in a page of its own and without graphics.
 *
 * @param url of the dev server
 */
export async function spielblick(browser: Browser, url: string, levels: number[], { width, height, geraet = '' }: { width: number; height: number; geraet?: string }): Promise<Spielblick[]> {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: geraet === 'tablet' });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(/\/src\/main\.ts/, (r) => r.fulfill({ contentType: 'text/javascript', body: "import '/tools/spielblick-seite.ts';" }));
    // Nobody plays the levels without having seen the first ones: the lesson with its slip is only in level 1.
    await page.addInitScript((first) => localStorage.setItem('was-passiert-dann', JSON.stringify({ version: 2, seen: first ? ['vorspann'] : ['vorspann', 'erste:nehmen'] })), levels[0] === 1);
    await page.goto(new URL(`?dev&ui=1&entwurf${geraet ? `&geraet=${geraet}` : ''}`, url).href);
    await page.waitForFunction('window.blick', undefined, { timeout: 60_000 }).catch(() => {
      throw new Error(`Die Oberfläche startet nicht: ${errors.join('; ') || 'keine Antwort'}`);
    });
    const all: Spielblick[] = [];
    for (const n of levels) all.push(await page.evaluate(`window.blick(${n})`) as Spielblick);
    return all;
  } finally {
    await context.close();
  }
}
