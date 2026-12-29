import type { Variante } from '../game/variante.ts';
import type { WorldId } from '../sim/types.ts';

/**
 * Everything Adele writes outside the levels. Dry, short, never cute. Plain data without runtime imports: other tools
 * (recordings, drawings) read this file directly.
 *
 * The ids are fixed and name the recording and the drawing that belong to a text:
 *   level-01 … level-20   note of a level, text = `story` in src/levels/levelNN.ts
 *   raum-<welt>           opening page of a room in the notebook
 *   brief-04, -08, …      letter after the last level of a room
 *   abspann               letter after level 20
 *   band-2                letter that brings the second notebook, after the one above
 *   etappe-01 … -10       opening page of a stage in the second notebook
 *   post-01 … -10         letter at the end of a stage
 *   titel                 loading screen (drawing only)
 *   vorspann              opening film, see VORSPANN (neither drawing nor recording, the film brings its own sound)
 *   haende, ruecken, …    drawings that accompany the letters, see `bild`
 *   erste-…, ruhe-…, …    short remarks of the interface, see ANSAGEN (recording only)
 *   teil-<part>           name and description of a part (recording only)
 *   teil-<part>-<card>    the same for a certain setting, see `cardOf`
 */
export interface Eintrag {
  id: string;
  titel: string;
  /** Paragraphs. */
  text: string[];
  unterschrift?: string;
  /** Drawing, if it does not have the same id. */
  bild?: string;
}

export const levelId = (n: number): string => `level-${String(n).padStart(2, '0')}`;

export const RAEUME: (Eintrag & { welt: WorldId })[] = [
  {
    id: 'raum-werkstatt', welt: 'werkstatt', titel: 'Werkstatt',
    text: ['Hier riecht es nach Leim und guten Vorsätzen. Die einfachen Sachen zuerst: Kugel rollt, Stein fällt, Glocke läutet. Wer das für Spielerei hält, hat noch nie versucht, eine Glocke zu läuten, ohne aufzustehen.'],
  },
  {
    id: 'raum-dachboden', welt: 'dachboden', titel: 'Dachboden',
    text: ['Unterm Dach liegt alles, was ich einmal für eine gute Idee hielt. Das meiste davon funktioniert. Vorsicht beim Boxhandschuh, er ist nachtragend.'],
  },
  {
    id: 'raum-kueche', welt: 'kueche', titel: 'Küche',
    text: ['Der Strom ist jetzt gelegt. Rot gehört zu Rot, Blau zu Blau, und der Toaster gehört niemandem. Gekocht wird hier seit Jahren nicht mehr.'],
  },
  {
    id: 'raum-labor', welt: 'labor', titel: 'Labor',
    text: ['Nachts arbeitet es sich ruhiger. Der Laser tut, was man ihm sagt. Das Feuer tut, was es will. Löschsand steht links neben der Tür.'],
  },
  {
    id: 'raum-sternwarte', welt: 'sternwarte', titel: 'Sternwarte',
    text: ['Das Dach geht auf, wenn man lange genug kurbelt. Darüber ist Platz. Das Ziel habe ich notiert, der Weg dorthin ist wie immer eine Kettenreaktion.'],
  },
];
export const raum = (w: WorldId) => RAEUME.find((r) => r.welt === w)!;

/** Shown when a room is finished, by the last level of that room. `weiter` = button into the next room. */
export const BRIEFE: Record<number, Eintrag & { weiter: string }> = {
  4: {
    id: 'brief-04', bild: 'haende', titel: 'Vier Maschinen laufen wieder',
    text: [
      'Die Leiter zum Dachboden klemmt, aber nur, wenn man zieht. Also drücken.',
      'Den Werktisch darfst du behalten. Wer will, baut dort ab jetzt, was ihm einfällt. Ich habe es auch so gemacht.',
    ],
    weiter: 'Hinauf zum Dachboden',
  },
  8: {
    id: 'brief-08', bild: 'handschuhe', titel: 'Der Dachboden ist wieder in Bewegung',
    text: ['Man hört es bis auf die Straße. Die Nachbarn haben sich daran gewöhnt, zuletzt 1987.', 'In der Küche brennt noch Licht. Das war ich nicht.'],
    weiter: 'Hinunter in die Küche',
  },
  12: {
    id: 'brief-12', bild: 'ruecken', titel: 'Es riecht nach Toast',
    text: ['Das ist ein gutes Zeichen. Meistens.', 'Hinter dem Herd ist eine Tür, die auf keinem Plan steht. Unten summt etwas in Bernstein.'],
    weiter: 'Durch die Tür ins Labor',
  },
  16: {
    id: 'brief-16', bild: 'raum-sternwarte', titel: 'Das Labor steht noch',
    text: ['Das ist mehr, als ich erwartet habe.', 'Die Wendeltreppe hat 112 Stufen. Oben steht etwas unter einem Tuch, einen halben Meter hoch, mit Lunte. Du ahnst es.'],
    weiter: 'Hinauf zur Sternwarte',
  },
};

export const ABSPANN: Eintrag = {
  id: 'abspann', titel: 'Post von Adele',
  text: [
    'Heute Morgen ist mir eine Rakete in den Garten gefallen. Einen halben Meter lang, noch warm. Also hat jemand meine zwanzig Maschinen zu Ende gebaut.',
    'Ich komme noch nicht zurück. Es gibt hier sehr viele Gegenstände.',
    'Das Haus gehört so lange dir. Gieß den Kaktus. Nicht zu nah an die Ballons.',
  ],
  unterschrift: 'Adele Zwirbel',
};

/** Letter that brings the second notebook. Its button opens it. */
export const BAND2: Eintrag & { weiter: string } = {
  id: 'band-2', titel: 'Ein Paket von Adele',
  text: [
    'Ich habe unterwegs gezeichnet. Hundert Maschinen, zehn von jeder Haltestelle. Bauen musst du sie, der Tisch im Zug ist zu klein.',
    'Im Paket sind auch ein paar neue Gegenstände. Ich konnte wieder nicht widerstehen.',
  ],
  unterschrift: 'Adele Zwirbel', weiter: 'Auspacken',
};

const nn = (i: number): string => String(i + 1).padStart(2, '0');

/** The ten stages of the second notebook in the order of her journey: opening page, and the room in which is built (docs/BAND2.md). */
export const ETAPPENSEITEN: (Eintrag & { welt: WorldId })[] = ([
  ['Hamburg', 'werkstatt', 'Ich habe einen halben Tag lang Güterwagen beim Abbiegen zugesehen. Eine Weiche fragt nicht, wer kommt. Einen schickt sie nach links, den nächsten nach rechts. So etwas gehört in jeden Haushalt.'],
  ['An der Nordsee', 'dachboden', 'Der Wind hat mir den Hut genommen und nach einer Stunde zurückgebracht. Für zu Hause reicht ein Blasebalg. Einmal fest drücken, und alles, was leicht ist, geht.'],
  ['Lissabon', 'kueche', 'Hier gießt jeder etwas, Blumen, Kaffee oder Fundamente. Ich habe eine Gießkanne gekauft, die umkippt, wenn man sie schubst. Der Händler nannte es einen Fehler.'],
  ['Paris', 'labor', 'In meinem Hotelzimmer hängt ein Spiegel, der sich dreht, wenn man an die Wand klopft. Mein Nachbar klopft oft. Seitdem kenne ich das Zimmer aus jeder Richtung.'],
  ['Wien', 'sternwarte', 'Neben mir in der Oper saß eine Dame mit Hörrohr. Bei den leisen Stellen hat sie geschlafen, beim Paukenschlag war sie sofort wach. Ein sehr brauchbares Prinzip.'],
  ['Prag', 'werkstatt', 'Der Aufzug im Rathaus hält nie an. Man steigt ein, wenn man sich traut. Ich bin elfmal gefahren, dann kam der Pförtner. Er wollte auch.'],
  ['Amsterdam', 'dachboden', 'Kommt ein Schiff, geht die Brücke hoch, und alle warten. Niemand schimpft. Ein Herr hat in der Zeit einen Apfel gegessen, eine Dame ein Buch.'],
  ['Im Schwarzwald', 'kueche', 'In meinem Zimmer wohnt ein Kuckuck. Er ist sehr pünktlich und hat kein Mitleid. Um drei Uhr nachts habe ich ihm die Tür zugehalten. Er ist stärker, als er aussieht.'],
  ['London', 'labor', 'An der Tür stand: Einlass nur mit Karte und Schirm. Ich hatte beides. Der Herr vor mir hatte nur die Karte. Er steht vermutlich noch da.'],
  ['Am Nordkap', 'sternwarte', 'Hier hört die Straße auf. Abends ist der Himmel grün, und niemand hat einen Schalter dafür gefunden. Alles, was ich unterwegs gelernt habe, passt auf einen Tisch. Man muss nur stapeln.'],
] as const).map(([titel, welt, text], i) => ({ id: `etappe-${nn(i)}`, welt, titel, text: [text] }));

/** Letter at the end of a stage. `weiter` = button that turns to the page of the next one; the last stage has none. */
export const POST: (Eintrag & { weiter?: string })[] = ([
  { titel: 'Gut rangiert', text: ['Der Rangiermeister lässt grüßen. Er fragt, ob man damit auch Verwandte sortieren kann.', 'Ich fahre weiter nach Norden. Dort weht etwas.'], weiter: 'Weiter ans Meer' },
  { titel: 'Windstille', text: ['Der Hut ist jetzt endgültig weg. Er hat es weiter geschafft als ich.', 'Mir ist nach Sonne. Im Süden gießen sie schon die Blumen.'], weiter: 'Weiter in die Sonne' },
  { titel: 'Es blüht', text: ['Die Blumen in der Küche sind also versorgt. Der Kaktus tut, als hätte er nichts gemerkt.', 'In Paris soll abends das Licht so schön sein. Ich messe nach.'], weiter: 'Weiter nach Paris' },
  { titel: 'Licht aus', text: ['Der Nachbar ist abgereist. Es war zu hell für ihn.', 'In Wien spielt man heute Abend etwas Lautes. Ich habe eine Karte.'], weiter: 'Weiter nach Wien' },
  { titel: 'Applaus', text: ['Man hat dich bis nach Wien gehört. Die Dame hat zugegeben.', 'Jetzt geht es aufwärts. In Prag fährt ein Aufzug, der nie anhält.'], weiter: 'Weiter nach Prag' },
  { titel: 'Oben angekommen', text: ['Wer oben ankommt, darf wieder hinunter. Kugeln verstehen das sofort.', 'In Amsterdam muss man auf Brücken warten. Ich übe das.'], weiter: 'Weiter nach Amsterdam' },
  { titel: 'Freie Fahrt', text: ['Gelesen hat sie es, natürlich. Ich habe nachgefragt.', 'Ich brauche Tannen und etwas Pünktliches. Beides gibt es im Schwarzwald.'], weiter: 'Weiter in den Schwarzwald' },
  { titel: 'Punkt zwölf', text: ['Der Wirt hat mir die Uhr geschenkt. Er wirkte erleichtert.', 'In London gibt es für alles eine Regel. Manche haben zwei.'], weiter: 'Weiter nach London' },
  { titel: 'Beide Bedingungen erfüllt', text: ['Ich habe dem Herrn meinen Schirm gebracht. Er durfte hinein, ich nicht mehr.', 'Dann eben ans Ende der Straße. Es heißt Nordkap.'], weiter: 'Weiter zum Nordkap' },
  { titel: 'Ich komme nach Hause', text: ['Hundertzwanzig Maschinen. Ich habe nachgezählt, du vermutlich auch.', 'Morgen nehme ich den Zug. Stell bitte Wasser auf. Die Kettenreaktion dazu traue ich dir zu.'], unterschrift: 'Adele Zwirbel' },
] as Omit<Eintrag & { weiter?: string }, 'id'>[]).map((e, i) => ({ id: `post-${nn(i)}`, ...e }));

/** A line of the opening film, in seconds from its start (docs/VORSPANN.md). */
export interface Zeile {
  von: number; bis: number; text: string;
  /** A noise, not something Adele says: only with "Untertitel für Geräusche". */
  geraeusch?: true;
  /** The picture shows the same words in her handwriting meanwhile, so there is no subtitle. */
  imBild?: true;
}
const vorspann = (saetze: Pick<Zeile, 'imBild'>): Zeile[] => [
  { von: 0.4, bis: 3.2, text: 'Wind. In der Ferne ein Zug', geraeusch: true },
  { von: 3.8, bis: 6.3, text: 'Ich bin dann mal weg.', ...saetze },
  { von: 6.5, bis: 7.6, text: 'Die Tür fällt ins Schloss', geraeusch: true },
  { von: 7.8, bis: 9.5, text: 'Eine Murmel rollt', geraeusch: true },
  { von: 9.5, bis: 12, text: 'Musik setzt ein', geraeusch: true },
  { von: 13.2, bis: 15.2, text: 'Der Toaster schnappt hoch', geraeusch: true },
  { von: 18.3, bis: 21.5, text: 'Eine Zündschnur zischt', geraeusch: true },
  { von: 23.5, bis: 25.2, text: 'Steine fallen, einer nach dem anderen', geraeusch: true },
  { von: 25.7, bis: 28.5, text: 'Fast fertig. Den Rest schaffst du.', ...saetze },
];
/** Lines of each film. Every sentence that is spoken but not written in the picture gets a subtitle, whatever the settings say. */
export const VORSPANN: Record<Variante, Zeile[]> = {
  mix: [
    { von: 0.4, bis: 3.2, text: 'Wind. In der Ferne ein Zug', geraeusch: true },
    { von: 4.5, bis: 6.4, text: 'Ich bin dann mal weg.', imBild: true },
    { von: 7.3, bis: 8.4, text: 'Die Tür fällt ins Schloss', geraeusch: true },
    { von: 8.4, bis: 9.5, text: 'Eine Murmel rollt', geraeusch: true },
    { von: 9.5, bis: 12, text: 'Musik setzt ein', geraeusch: true },
    { von: 15.6, bis: 16.9, text: 'Der Toaster schnappt hoch', geraeusch: true },
    { von: 18.6, bis: 22.4, text: 'Eine Zündschnur zischt', geraeusch: true },
    { von: 23.5, bis: 25.3, text: 'Steine fallen, einer nach dem anderen', geraeusch: true },
    { von: 25.6, bis: 28.5, text: 'Fast fertig. Den Rest schaffst du.', imBild: true },
  ],
  pur: vorspann({ imBild: true }),
  plus: vorspann({}),
};

/** Remarks of the interface that she reads aloud, too. They are print, not her handwriting: no drawing, no pen. */
export const ANSAGEN = {
  'erste-nehmen': 'Zieh ein Teil auf den Tisch.',
  'erste-luecke': 'Hier fehlt etwas.',
  'erste-drehen-finger': 'Zieh am Ring, dann dreht sich das Teil.',
  'erste-drehen-maus': 'Am Ring ziehen dreht das Teil. Oder die Taste R.',
  'erste-starten-finger': 'Fertig gebaut? Dann tippe hier.',
  'erste-starten-maus': 'Fertig gebaut? Dann los. Die Leertaste geht auch.',
  'erste-blick-finger': 'Wisch neben den Teilen, dann dreht sich der Blick.',
  'erste-blick-maus': 'Neben die Teile greifen und ziehen dreht den Blick.',
  'erste-hoehe': 'Dieses Teil steht auf Stützen. Hier ziehst du es höher.',
  // The chain has come to its end; one after the other. The first two only if really nothing moves any more.
  'ruhe-1': 'Da bewegt sich nichts mehr.',
  'ruhe-2': 'Stille. Auch ein Ergebnis.',
  'ruhe-3': 'Weiter kam sie diesmal nicht.',
  'ruhe-4': 'Fast. Oder jedenfalls: unterwegs.',
  'ruhe-5': 'Die Maschine denkt nach. Vermutlich vergeblich.',
  // The time is up while something is still on its way: it gets there no more, or only a little late.
  'zeit-1': 'So viel Zeit hat hier niemand. Es geht auch schneller.',
  'zeit-2': 'Geschafft, nur zu spät. Es geht auch schneller.',
  'geschafft-1': 'Geschafft! Dafür gibt es einen Stern.',
  'geschafft-2': 'Geschafft! Dafür gibt es zwei Sterne.',
  'geschafft-3': 'Geschafft! Dafür gibt es drei Sterne.',
  // Pages of the second notebook that are still empty: not delivered yet, or not reached yet.
  'noch-unterwegs': 'Die Post ist noch unterwegs.',
  'noch-zu': 'Der nächste Brief kommt, sobald auf der Seite davor sieben Maschinen laufen.',
};
export type Ansage = keyof typeof ANSAGEN;

/** All texts of this file by id, one paragraph per line. The notes of the levels are in src/levels. */
export const STIMMEN: Record<string, string> = Object.fromEntries(
  [...RAEUME, ...Object.values(BRIEFE), ABSPANN, BAND2, ...ETAPPENSEITEN, ...POST].map((e) => [e.id, [...e.text, ...(e.unterschrift ? [e.unterschrift] : [])].join('\n')]),
);
