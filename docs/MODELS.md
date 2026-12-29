# Bauteil-Modelle

Ziel: Jedes Teil hält einer Nahaufnahme stand, in der es ein Drittel des Bildes füllt. Vorbild sind liebevoll gebaute
Blechspielzeuge, Messgeräte und Holzspielzeug von 1900–1960 aus Adeles Werkstatt, benutzt, aber gepflegt.

## Material-Sprache (alle Familien gleich)

| Rolle | Material |
|---|---|
| tragende Holzteile, Bahnen | geöltes Nussbaum- oder Buchenholz mit echter Maserung längs zur Form |
| Beschläge, Schrauben, Achsen, Lager | Messing, an Kanten blank, in Vertiefungen dunkel angelaufen |
| Gestelle, Stützen | brünierter Stahl oder schwarz lackiertes Gusseisen |
| Akzentflächen | Emaille/Autolack in Dunkelrot `#8E2A22`, Petrol `#1F5A5E`, Creme `#E9DDC4`, Senf `#C9962E`; abgeplatzt an Kanten |
| Kanalfarben (Strom) | rot `#C8372D`, blau `#2C6FB0`, gruen `#3C8C4A`, gelb `#E0A526`: Stoffkabel, Glaslinsen, Ringe |

Auslöseflächen (wo etwas anstoßen muss) sind immer **cremefarben emailliert mit dunkelrotem Ring**, damit man die Sprache
der Teile lesen lernt. Zielteile tragen ein kleines Messingschild mit Stern.

## Technik

- Skript je Teil oder Gruppe in `pipeline/parts/<familie>_<name>.py`, Export über `lib/blend.export_part`. Reproduzierbar.
- Blender ist Z-oben: modelliere +X vorwärts, +Z oben, Ursprung Mitte der Standfläche. Sichtbare Form = Kollider ± 2 mm an
  allen Flächen, die Kugeln oder Steine berühren.
- Knoten, die einem Sim-Körper folgen, heißen wie dieser. Alles übrige ist statisch. Zusammengehörige statische Meshes nach
  Material zusammenfassen (Ziel ≤ 6 Draw Calls je Teil).
- Fasen an jeder sichtbaren Kante (Bevel mit Harden Normals), echte Details statt nur Textur: Schrauben, Nieten,
  Gravur, Nähte, Kabelauslässe, Filzfüße. 5–40 Tsd. Dreiecke; Kleinteile, die es oft gibt (Domino, Schiene), ≤ 5 Tsd.
- Texturen: Poly-Haven-Scans als Basis, Abnutzung (Kantenabrieb, Schmutz in Fugen, Fingerabdrücke in der Rauheit) mit
  Cycles in 1K–2K-Texturen backen (BaseColor, Normal, ORM). Gleichmäßige Texeldichte ≈ 30 px/cm. Häufige Oberflächen in
  einem gemeinsamen Atlas je Familie. Zielgröße je GLB ≤ 1,5 MB, Kugeln/Dominos ≤ 0,5 MB.
- glTF-Erweiterungen, die der Renderer versteht: Clearcoat, Transmission+Volume+IOR, Sheen, Anisotropy, Emissive Strength,
  Iridescence. Farbe je Kanal: Material `kanal` (Lack/Stoff) bzw. `kanal_glas` (Linse) neutral hell exportieren, die
  Ansicht färbt es ein. Farben und Helligkeiten für an und aus stehen für Lampen, Linsen und Kabel gemeinsam in
  `src/render/kanalfarben.ts`; heller als dort darf nichts leuchten, sonst bleicht die Tonkurve es aus (Rot wird rosa).
- Gescannte Poly-Haven-Modelle dürfen Vorlage oder Bestandteil sein, wenn sie in Maß und Stil passen.
- Sonderansichten in `src/render/views/<id>.ts` (Klasse erweitert `PartView`), Eintrag in `views/index.ts` unter der eigenen
  Familie. Was der Renderer bereitstellt (Effekt-Ebene, Licht-Pool, Zeit), steht in `src/render/README.md`.

## Prüfen

1. Cycles-Vorschau aus zwei Winkeln (Studio-Licht), hart beurteilen: Sieht das aus wie ein Foto eines echten Gegenstands?
2. Im Spiel: `npm run shot -- --parts '[…]' --world werkstatt --cam …`, nah (0,5 m) und aus Spieldistanz (2 m): Liest man
   auf den ersten Blick, was es tut und wo vorne ist?
3. In Bewegung (`--t 0,0.5,1`): Folgen die Knoten der Physik, durchdringt nichts?
