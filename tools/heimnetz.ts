/**
 * Serves the built game inside the home network, for playing and measuring on the iPad (docs/IPAD.md).
 *
 *   npm run heimnetz -- --bauen     build a fresh copy into dist-heimnetz/spiel, then serve it
 *   npm run heimnetz                serve the copy that is there
 *   … --aus pipeline/cache/ipad/mac  instead of building take the build that tools/ipad/mac.ts has just checked
 *   … --nur-bauen                   only replace the copy; a running server serves it from the next request on
 *
 * Safari allows WebGPU and service workers over https only. So this makes a certificate of its own, which the iPad has to
 * trust once (http://<name>.local:8480 explains how). The key of the issuing authority is deleted right after signing: the
 * trust given on the iPad can never be used for any other address. Delete dist-heimnetz/zertifikat to start over.
 *
 *   … --port 9443 --ordner <ordner>  a second one beside it, for trying out changes to this file
 *
 * What compresses well is sent compressed (about a third less to wait for), over HTTP/2 where the browser wants it: many
 * small files together, since every request takes up to 150 ms over a WLAN. The test run leaves its results in
 * dist-heimnetz/messungen.
 *
 * The address must stay the same: the installed app keeps its progress under it. Only private addresses are answered.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer as createHttp } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createSecureServer } from 'node:http2';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';
import { STELLVERTRETER } from '../src/app/stellvertreter.ts';
import { stellvertreter } from './ipad/stellvertreter.ts';

const opt = (k: string) => (process.argv.includes(`--${k}`) ? (process.argv[process.argv.indexOf(`--${k}`) + 1] ?? '') : null);
const HTTPS = Number(opt('port') ?? 8443), HTTP = HTTPS + 37;
const ROOT = resolve(import.meta.dirname, '..');
const DIR = resolve(opt('ordner') ?? join(ROOT, 'dist-heimnetz')), SPIEL = join(DIR, 'spiel'), CERT = join(DIR, 'zertifikat');
const name = `${execFileSync('scutil', ['--get', 'LocalHostName'], { encoding: 'utf8' }).trim().toLowerCase()}.local`;
const ip = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address))?.address;

function certificate(): void {
  if (existsSync(join(CERT, 'server.crt'))) return;
  mkdirSync(CERT, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), 'heimnetz-'));
  const ssl = (...a: string[]) => execFileSync('openssl', a, { cwd: tmp, stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    // 820 days: the most iPadOS accepts from a private authority is 825.
    ssl('req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-nodes', '-days', '820', '-keyout', 'ca.key', '-out', 'ca.crt',
      '-subj', '/CN=Was passiert dann (Heimnetz)', '-addext', 'basicConstraints=critical,CA:TRUE,pathlen:0', '-addext', 'keyUsage=critical,keyCertSign');
    ssl('req', '-newkey', 'rsa:2048', '-sha256', '-nodes', '-keyout', 'server.key', '-out', 'server.csr', '-subj', `/CN=${name}`);
    writeFileSync(join(tmp, 'ext'), `subjectAltName=DNS:${name}${ip ? `,IP:${ip}` : ''}\nextendedKeyUsage=serverAuth\nkeyUsage=critical,digitalSignature,keyEncipherment\nbasicConstraints=critical,CA:FALSE\n`);
    ssl('x509', '-req', '-in', 'server.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '820', '-sha256', '-extfile', 'ext', '-out', 'server.crt');
    ssl('x509', '-in', 'ca.crt', '-outform', 'DER', '-out', 'ca.der');
    for (const f of ['ca.crt', 'ca.der', 'server.key', 'server.crt']) writeFileSync(join(CERT, f), readFileSync(join(tmp, f)), { mode: 0o600 });
    chmodSync(CERT, 0o700);
  } finally {
    rmSync(tmp, { recursive: true, force: true }); // with the authority's key
  }
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif',
  '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webm': 'audio/webm', '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2',
};

/** Compressed copies live next to the files, so that both change at the same moment. */
const BR = '.br', KLEINER = /\.(html|js|css|json|webmanifest|wasm|svg|glb|ktx2|bin|hdr)$/;
async function compress(dir: string): Promise<void> {
  const cache = join(ROOT, 'pipeline/cache/br'), br = promisify(brotliCompress);
  mkdirSync(cache, { recursive: true });
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => KLEINER.test(f) && !f.startsWith(BR) && statSync(join(dir, f)).size > 1000);
  let from = 0, to = 0;
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let f = files.pop(); f; f = files.pop()) {
      const data = readFileSync(join(dir, f)), kept = join(cache, `${createHash('sha256').update(data).digest('hex').slice(0, 24)}.br`);
      if (!existsSync(kept)) writeFileSync(kept, await br(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }));
      from += data.length;
      to += Math.min(data.length, statSync(kept).size);
      if (statSync(kept).size > data.length * 0.93) continue; // not worth unpacking
      const out = join(dir, BR, `${f}.br`);
      mkdirSync(dirname(out), { recursive: true });
      cpSync(kept, out);
    }
  }));
  console.log(`Komprimiert: ${(from / 1e6).toFixed(0)} → ${(to / 1e6).toFixed(0)} MB (${relative(ROOT, dir)})`);
}

/** Results of ?messlauf, so that nobody has to send photographs of a table. */
function result(req: IncomingMessage, res: ServerResponse): void {
  const parts: Buffer[] = [];
  let size = 0;
  req.on('data', (d: Buffer) => {
    size += d.length;
    if (size > 1e6) req.destroy();
    else parts.push(d);
  });
  req.on('end', () => {
    try {
      const text = JSON.stringify(JSON.parse(Buffer.concat(parts).toString()), null, 1);
      const file = `${new Date().toLocaleString('sv-SE').replaceAll(':', '-').replace(' ', '_')}.json`;
      mkdirSync(join(DIR, 'messungen'), { recursive: true });
      writeFileSync(join(DIR, 'messungen', file), text);
      console.log(`Messlauf: ${join(DIR, 'messungen', file)}`);
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ datei: file }));
    } catch {
      res.writeHead(400).end();
    }
  });
}

const isPrivate = (a = '') => /^(::ffff:)?(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)|^::1$|^f[cde]/i.test(a);

function game(req: IncomingMessage, res: ServerResponse): void {
  const end = (code: number, text = '') => void res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }).end(text);
  if (!isPrivate(req.socket.remoteAddress)) return void req.socket.destroy();
  if (req.method === 'POST' && req.url === '/messung') return result(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);
  let path: string;
  try {
    path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'https://x').pathname));
  } catch {
    return end(400);
  }
  // A way out when a device keeps playing an old version. Its service worker answers every page itself, except this one path.
  if (path === '/neu' || (path === '/dateien.json' && req.headers.accept?.includes('text/html'))) {
    return void res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(NEU);
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = join(SPIEL, path);
  if (!file.startsWith(SPIEL + sep) || path.startsWith(`/${BR}`) || !existsSync(file) || !statSync(file).isFile()) return end(404, 'Gibt es hier nicht.');
  const { size, mtimeMs } = statSync(file);
  const etag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
  const head: Record<string, string | number> = {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream', etag, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff',
    // A name in assets/ always means the same contents, except for the small files that stand in for old parts.
    'cache-control': path.startsWith('/assets/') && size !== Buffer.byteLength(STELLVERTRETER) ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (req.headers['if-none-match'] === etag) return void res.writeHead(304, head).end();
  // Safari plays video only from servers that answer ranges.
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let from = 0, to = size - 1;
  if (m && (m[1] || m[2])) {
    from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (from > to) return void res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    head['content-range'] = `bytes ${from}-${to}/${size}`;
  }
  const small = join(SPIEL, BR, `${path}.br`);
  if (!head['content-range'] && /\bbr\b/.test(String(req.headers['accept-encoding'])) && existsSync(small)) {
    // `x-bytes`: what will arrive, for the loading bar
    res.writeHead(200, { ...head, 'content-encoding': 'br', vary: 'accept-encoding', 'x-bytes': size, 'content-length': statSync(small).size });
    if (req.method === 'HEAD') return void res.end();
    return void createReadStream(small, { highWaterMark: 256 * 1024 }).on('error', () => res.destroy()).pipe(res);
  }
  res.writeHead(head['content-range'] ? 206 : 200, { ...head, vary: 'accept-encoding', 'x-bytes': size, 'content-length': size ? to - from + 1 : 0 });
  if (req.method === 'HEAD' || !size) return void res.end();
  createReadStream(file, { start: from, end: to, highWaterMark: 256 * 1024 }).on('error', () => res.destroy()).pipe(res);
}

const STYLE = `<style>body{font:1.15rem/1.6 -apple-system,system-ui,sans-serif;max-width:38rem;margin:2.5rem auto;padding:0 1.5rem;color:#22303f;background:#f6f1e4}
h1{font-size:1.7rem;line-height:1.25}li{margin:.7rem 0}a.k{display:inline-block;margin:0 .6rem .6rem 0;padding:.7rem 1.3rem;border-radius:.6rem;background:#16243a;color:#f3dfa8;text-decoration:none;font-weight:600}small{color:#5d6875}</style>`;

/** Removes the stored files of the game, not the progress (that is in localStorage). */
const NEU = `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Was passiert dann? – Neue Version</title>${STYLE}
<h1 id="t">Die alte Version wird entfernt …</h1><p id="p">Der Spielstand bleibt erhalten.</p>
<p id="k" hidden><a class="k" href="/?messlauf=neu">Messlauf starten</a><a class="k" href="/">Zum Spiel</a></p>
<script type="module">
try {
  for (const r of await navigator.serviceWorker?.getRegistrations() ?? []) await r.unregister();
  for (const k of await caches.keys()) await caches.delete(k);
  const { version } = await (await fetch('/dateien.json', { cache: 'no-store' })).json();
  t.textContent = 'Fertig. Ab jetzt läuft die neue Version.';
  p.textContent = 'Version ' + version + '. Der Spielstand ist erhalten.';
  k.hidden = false;
} catch (e) { t.textContent = 'Das hat nicht geklappt.'; p.textContent = String(e); }
</script></html>`;

const HELP = `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Was passiert dann? – Einrichten</title>
${STYLE}
<h1>„Was passiert dann?“ auf dem iPad einrichten</h1>
<p>Nur einmal nötig. Bitte in Safari öffnen, im selben WLAN wie der Mac.</p>
<ol>
<li><a class="k" href="/heimnetz.crt">Zertifikat laden</a><br>und „Zulassen“ tippen.</li>
<li><b>Einstellungen → Allgemein → VPN und Geräteverwaltung</b>: „Was passiert dann (Heimnetz)“ antippen und installieren.</li>
<li><b>Einstellungen → Allgemein → Info → Zertifikatsvertrauenseinstellungen</b> (ganz unten): „Was passiert dann (Heimnetz)“ einschalten.</li>
<li><a class="k" href="https://${name}:${HTTPS}/">Spiel öffnen</a></li>
<li>In Safari <b>Teilen → Zum Home-Bildschirm</b>. Einmal vom Home-Bildschirm starten und warten, bis „spielt auch ohne Internet“ erscheint.</li>
</ol>
<p><small>Das Zertifikat gilt nur für diesen einen Mac. Der Schlüssel, mit dem man weitere ausstellen könnte, ist gelöscht.</small></p></html>`;

const aus = opt('aus') ? resolve(opt('aus')!) : null;
if (aus || process.argv.includes('--bauen')) {
  const neu = join(DIR, 'neu');
  rmSync(neu, { recursive: true, force: true });
  if (aus) cpSync(aus, neu, { recursive: true });
  else if (spawnSync('npx', ['vite', 'build', '--outDir', neu, '--emptyOutDir'], { cwd: ROOT, stdio: 'inherit' }).status !== 0) process.exit(1);
  if (!existsSync(join(neu, 'index.html')) || !existsSync(join(neu, 'sw.js'))) process.exit(1);
  console.log(`Stellvertreter für alte Programmteile: ${stellvertreter(SPIEL, neu)}`);
  await compress(neu);
  // The old copy keeps serving until the new one is complete.
  rmSync(join(DIR, 'alt'), { recursive: true, force: true });
  if (existsSync(SPIEL)) renameSync(SPIEL, join(DIR, 'alt'));
  renameSync(neu, SPIEL);
  rmSync(join(DIR, 'alt'), { recursive: true, force: true });
  if (process.argv.includes('--nur-bauen')) process.exit(0);
}
if (!existsSync(join(SPIEL, 'index.html'))) {
  console.error('Noch nichts gebaut: npm run heimnetz -- --bauen');
  process.exit(1);
}
certificate();
createSecureServer({ allowHTTP1: true, key: readFileSync(join(CERT, 'server.key')), cert: readFileSync(join(CERT, 'server.crt')) },
  (req, res) => game(req as unknown as IncomingMessage, res as unknown as ServerResponse)).listen(HTTPS);
createHttp((req, res) => {
  if (!isPrivate(req.socket.remoteAddress)) return void req.socket.destroy();
  if (req.url === '/heimnetz.crt') return void res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert' }).end(readFileSync(join(CERT, 'ca.der')));
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(HELP);
}).listen(HTTP);
console.log(`Einrichten: http://${name}:${HTTP}\nSpiel:      https://${name}:${HTTPS}/\nMessen:     https://${name}:${HTTPS}/?messlauf`);
