/**
 * Draws random articles from the German Wikipedia as sparks for level ideas, a fixed lot per stage.
 * A lot is drawn once and never redrawn: picking until something fits would lead straight back to the obvious ideas.
 * Only fixed rules sort out what cannot help a children's puzzle: people's lives, league tables, elections, crime and war.
 *
 *   npx tsx tools/zufall.ts            # draws every lot that is still missing in docs/ZUFALL2.md
 *
 * Only titles and the first sentences are kept, with a link. Levels take a thought from an article, never its text.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FILE = 'docs/ZUFALL2.md';
const STAGES = 10;
const PER_STAGE = 16;
const HEAD = `# Zündfunken für Band 2

Zufällige Artikel der deutschen Wikipedia, je Etappe ein Los von ${PER_STAGE} Stück, einmal gezogen mit \`tools/zufall.ts\`.
Wie die Leveldesigner damit arbeiten, steht in \`docs/BAND2.md\` unter „Zündfunken“. Auszüge: Wikipedia, CC BY-SA 4.0,
Autoren jeweils unter dem Link. Ins Spiel kommt daraus kein Text.
`;

/** "(* 12. März 1923 in …" or "(geboren …" or "(† …" right behind the name: a biography. */
const PERSON = /^[^.]{0,160}\([^)]*(?:\*|†|geboren|gestorben)|^[^.]{0,120} (?:ist|war) (?:ein|eine|einer) [^.]*(?:schauspieler|politiker|spieler|sänger|musiker|sportler|künstler|jurist|autor)/i;
const TABLE = /fußball|basketball|eishockey|handball|hockey|meisterschaft|liga\b|gauliga|olympi|leichtathletik|tournee|\bpokal|wahl\b|partei\b|sportverein|teilnehmer/i;
const DARK = /mord|tötung|killer|horror|\bss\b|\bns-|nationalsozial|rechtsrock|konzentrationslager|porno|erotik|krieg|infanterie|division\b|terror|anschlag|hinricht|vergewalt|missbrauch/i;
const useful = (p: Page): boolean => {
  const text = `${p.title} ${p.extract ?? ''}`;
  return !!p.extract && p.extract.length > 80 && !/^Liste |steht für:/.test(text) && !PERSON.test(p.extract) && !TABLE.test(text)
    && !DARK.test(text);
};

interface Page { title: string; extract?: string; fullurl: string }

async function draw(n: number): Promise<Page[]> {
  const found = new Map<string, Page>();
  while (found.size < n) {
    const q = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', generator: 'random', grnnamespace: '0', grnlimit: '20',
      grnminsize: '5000', prop: 'extracts|info', inprop: 'url', exintro: '1', explaintext: '1', exlimit: '20', exchars: '420',
    });
    const answer = await fetch(`https://de.wikipedia.org/w/api.php?${q}`, { headers: { 'User-Agent': 'asset-fetcher' } });
    if (answer.status === 429) { // asked to slow down: do so, for as long as the server says
      const pause = Math.max(60, Number(answer.headers.get('retry-after')) || 0);
      console.log(`Wikipedia bittet um Pause, ${pause} s`);
      await new Promise(done => setTimeout(done, pause * 1000));
      continue;
    }
    if (!answer.ok) throw new Error(`Wikipedia antwortet ${answer.status}`);
    const pages = ((await answer.json()) as { query: { pages: Page[] } }).query.pages;
    for (const p of pages) if (useful(p) && found.size < n) found.set(p.title, p);
    await new Promise(done => setTimeout(done, 10_000));
  }
  return [...found.values()];
}

let text = existsSync(FILE) ? readFileSync(FILE, 'utf8') : HEAD;
for (let stage = 1; stage <= STAGES; stage++) {
  if (text.includes(`\n## Etappe ${stage}\n`)) continue;
  const lot = await draw(PER_STAGE);
  text += `\n## Etappe ${stage}\n\n${lot.map((p, i) =>
    `${i + 1}. [${p.title}](${p.fullurl}): ${p.extract!.replace(/\s+/g, ' ').trim()}`).join('\n')}\n`;
  writeFileSync(FILE, text);
  console.log(`Etappe ${stage}: ${lot.length} Artikel`);
}
