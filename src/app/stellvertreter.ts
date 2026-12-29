/*
 * What a page gets that asks for a program part of another version: a page that is caught between two of them. The service
 * worker answers with it, and tools/ipad/stellvertreter.ts puts it on the server for pages that no worker answers any more.
 */

/** Three times a minute at most, then it says what helps. The page of the old version need not know any of this. */
export const STELLVERTRETER = `// Stellvertreter für einen Teil einer alten Fassung, siehe src/app/stellvertreter.ts
if (typeof document !== 'undefined' && !globalThis.wpdStellvertreter) {
  globalThis.wpdStellvertreter = true;
  let n = 0, seit = Date.now();
  try {
    const m = JSON.parse(sessionStorage.getItem('wpd.stellvertreter') ?? 'null');
    if (m && Date.now() - m[1] < 60000) [n, seit] = m;
    sessionStorage.setItem('wpd.stellvertreter', JSON.stringify([n + 1, seit]));
  } catch {
    n = 9;
  }
  if (n < 3) setTimeout(() => location.reload(), 200 + 1000 * n);
  else document.querySelector('#laden .schritt')?.replaceChildren('Schließ das Spiel ganz und öffne es noch einmal.');
}
`;

/** Parts that are not loaded as a module of the page cannot load it again. */
export const TEIL = /^(?!.*(worker|transcoder)).*\.js$/i;
