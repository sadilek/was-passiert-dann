import { variante } from '../game/variante.ts';
import type { Variante } from '../game/variante.ts';

/** Interface texts that Adele does not say herself. What she writes is in texte.ts. */
const MODELLE = 'mit spezialisierten Modellen über OpenRouter';
/** Who made what in each edition (docs/VARIANTEN.md). */
const MACHER: Record<Variante, [string, string][]> = {
  mix: [
    ['Räume und Maschinen', 'Claude Opus'], ['Vorspann', 'selbst gerendert, mit den Räumen des Spiels'], ['Bilder, Musik und Stimme', MODELLE],
    ['Geräusche', 'mit Astra'],
  ],
  pur: [['Bilder, Räume, Film', 'Claude Opus'], ['Musik und Geräusche', 'Claude Opus']],
  plus: [['Räume und Maschinen', 'Claude Opus'], ['Bilder, Film, Musik und Stimme', MODELLE], ['Geräusche', 'mit Astra']],
};
export const CREDITS: [string, string][] = [
  ['Erfunden von', 'Adele Zwirbel'],
  ['Zu Ende gebaut von', 'dir'],
  ...MACHER[variante()],
  ['Gescannte Vorlagen', 'Poly Haven und ambientCG, CC0'],
  ['Schriften', 'Federo von Cyreal, Alegreya Sans von Juan Pablo del Peral, La Belle Aurore von Kimberly Geswein'],
  ['Technik', 'three.js, Rapier'],
  ['Gestürzt', 'sind nur Dominosteine'],
];

type Help = { title: string; rows: [string, string][] }[];

/** Everything goes with one finger; the second one is a shortcut. */
export const FINGER_HELP: Help = [
  {
    title: 'Bauen', rows: [
      ['Teil ziehen', 'aus der Leiste auf den Tisch, über den Tisch oder zurück in die Leiste'], ['Teil antippen', 'erst das Teil in der Leiste, dann den Platz auf dem Tisch'],
      ['Teil auf dem Tisch antippen', 'zeigt den Ring zum Drehen und die Knöpfe'],
    ],
  },
  {
    title: 'Blick', rows: [
      ['Neben den Teilen wischen', 'dreht den Blick'], ['Lupen am rechten Rand', 'näher heran, weiter weg'], ['Pfeil nach unten darüber', 'von oben auf den Tisch und wieder zurück'], ['Zwei Finger', 'ziehen auf, schieben und drehen das Bild'],
    ],
  },
  {
    title: 'Beim Ziehen', rows: [['Zweiter Finger', 'kreist um das Teil und dreht es']],
  },
];

export const KEY_HELP: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Bauen', rows: [
      ['1 bis 9', 'Teil aus der Leiste nehmen'], ['Pfeiltasten', 'Teil verschieben, mit Umschalt in großen Schritten'], ['Eingabe', 'Teil absetzen'],
      ['R, Umschalt + R', 'drehen, beim Ziehen auch das Mausrad'], ['Alt beim Ziehen', 'Bahnteile nicht einrasten lassen'], ['Q, E', 'tiefer, höher'], ['O', 'nächste Einstellung des Teils'], ['D', 'verdoppeln'],
      ['Entf', 'zurück in die Leiste'], ['N, Umschalt + N', 'nächstes, voriges Teil auf dem Tisch'], ['Esc', 'loslassen, abwählen'],
      ['Strg + Z', 'rückgängig'], ['Strg + Umschalt + Z', 'wiederholen'],
    ],
  },
  {
    title: 'Lauf', rows: [
      ['Leertaste', 'Start, zurück zum Aufbau'], ['Komma, Punkt', 'langsamer, schneller'], ['F', 'Kamera folgt'],
    ],
  },
  {
    title: 'Blick', rows: [
      ['Maus', 'neben den Teilen ziehen dreht, rechte Taste schiebt, das Rad holt näher'],
      ['Pfeiltasten', 'drehen, wenn kein Teil gewählt ist'], ['Bild auf, Bild ab', 'näher, weiter weg'], ['A', 'von oben und zurück'], ['C', 'Ausgangsblick'],
    ],
  },
  {
    title: 'Sonst', rows: [
      ['T', 'Tipp'],
    ],
  },
];
