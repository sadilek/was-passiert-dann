/**
 * Writes public/lizenzen.txt: what the built game contains from others, with the licence texts they ask to be passed on.
 * Run it again after updating a library: npx tsx tools/lizenzen.ts
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const text = (...p: string[]) => readFileSync(join(root, ...p), 'utf8').trim();
const paket = (name: string, datei = 'LICENSE') => {
  const { version } = JSON.parse(text('node_modules', name, 'package.json')) as { version: string };
  return { titel: `${name} ${version}`, lizenz: text('node_modules', name, datei) };
};
/** The licence file of Rapier is the plain Apache License 2.0; the Basis transcoder is under the same one. */
const apache = paket('@dimforge/rapier3d-deterministic-compat');
if (!/Apache License\s+Version 2\.0/.test(apache.lizenz)) throw new Error('Rapier: nicht mehr Apache 2.0?');
const mit = (wer: string) => text('node_modules/three/LICENSE').replace(/^Copyright .*$/m, `Copyright ${wer}`);

const schriften = 'src/ui/fonts';
const teile = [
  paket('three'),
  { titel: 'KTX-Parse (in three.js), © Don McCurdy', lizenz: text('node_modules/ktx-parse/LICENSE') },
  { titel: 'zstddec (in three.js), © Don McCurdy; darin Zstandard, © Meta Platforms, BSD-3-Clause', lizenz: `${mit('(c) Don McCurdy')}\n\n${bsd()}` },
  { titel: 'fflate (in three.js), © Arjun Barrett', lizenz: text('node_modules/fflate/LICENSE') },
  paket('meshoptimizer', 'LICENSE.md'),
  { titel: `${apache.titel}, © Dimforge; Basis Universal Transcoder (public/basis), © Binomial LLC`, lizenz: apache.lizenz },
  ...readdirSync(join(root, schriften)).filter((f) => f.endsWith('-OFL.txt')).sort().map((f) => ({ titel: `Schrift ${f.replace('-OFL.txt', '')}`, lizenz: text(schriften, f) })),
];

function bsd(): string {
  return `Copyright (c) Meta Platforms, Inc. and affiliates. All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following
conditions are met:

 * Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
 * Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following
   disclaimer in the documentation and/or other materials provided with the distribution.
 * Neither the name Facebook, nor Meta, nor the names of its contributors may be used to endorse or promote products derived
   from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING,
BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT
SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;
}

const strich = '='.repeat(100);
writeFileSync(join(root, 'public/lizenzen.txt'), `WAS PASSIERT DANN? – Quellen und Lizenzen

Quelltext: https://github.com/sadilek/was-passiert-dann
Code: MIT. Texte, Levels, Bilder, 3D-Modelle, Musik und Stimme: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/deed.de
Namensnennung: „Was passiert dann?“ von Daniel Sadilek

Viele Modelle und Texturen in den Räumen kommen von Poly Haven (polyhaven.com) und sind gemeinfrei (CC0). Zeichnungen, Musik
und Adeles Stimme sind KI-erzeugt. Genaue Liste: https://github.com/sadilek/was-passiert-dann/blob/main/docs/CREDITS.md

Das Spiel enthält außerdem die folgende Software und diese Schriften.

${teile.map((t) => `${strich}\n${t.titel}\n${strich}\n\n${t.lizenz}\n`).join('\n')}`);
