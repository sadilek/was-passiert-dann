# Design

## Idee

Die Erfinderin **Adele Zwirbel** ist auf Reisen und hat in ihrem Haus zwanzig halbfertige Maschinen zurückgelassen. Du
findest ihr Tagebuch und baust sie fertig. Raum für Raum: Werkstatt, Dachboden, Küche, Labor, Sternwarte. Am Ende startet
die Rakete. Ton: trocken-humorvoll, knapp, nie kindisch, nie albern.

## Spielablauf

1. Level öffnet mit kurzer Kamerafahrt vom Ziel zurück zum Anfang der Maschine. Ein Tagebuchzettel nennt das Ziel.
2. **Bauen**: Teile aus der Leiste auf den Tisch ziehen, drehen, in der Höhe verstellen. Raster 5 cm. Die Physik steht.
   Bahnteile rasten an offenen Bahnenden ein, schräg und von oben gleich weit (`joints()` in `src/game/editor.ts`). Der
   Paternoster rastet auch eine Stufe unter einem Bahnende ein und vor einem Podest, auf das die Bahn zuläuft. Passt ein
   Bahnteil nach dem Drehen an eine Bahn, die bis zu 10 cm höher oder tiefer liegt, rückt es auf deren Höhe.
   Klotz, Podest und Eis kommen genau mittig auf einen höchstens gleich großen Block, wenn man auf seine Vorderseite oder
   bis 7 cm neben die Mitte seiner Oberseite zeigt; versetzt geht es am Rand. Auf größeren Flächen gilt das Raster.
   Ist der Platz besetzt, rückt ein Teil auf den nächsten freien. Die Druckplatte sucht zuerst in der Spur vor und hinter
   dem Teil, auf dem man sie loslässt, bis 40 cm weit, denn neben der Spur nützt sie nichts.
3. **Start**: Die Zeit läuft, die Kamera achtet darauf, dass alles im Bild bleibt (siehe „Kamera im Lauf“). Zeitlupe und
   Schnelldurchlauf möglich.
4. Klappt es nicht: zurück zum Aufbau, alles steht noch da. Beliebig viele Versuche. Das Schild „Bis hierher“ zeigt, wo die
   Kette abriss, oder die Kugel, die kurz danach auf dem Tisch liegen blieb. Weckt ein Ziel das nächste und hat das nichts
   gemerkt, steht es am letzten erreichten Ziel. Ist bei Ablauf der Zeit (`timeout`) noch etwas unterwegs, wartet das Spiel
   bis zu 3 s und sagt dann, dass es zu lange dauert oder dass das Ziel nur zu spät kam (`zeit-1`, `zeit-2`), ohne Schild.
5. Geschafft: Finale mit Effekt und Ton, Sterne, weiter.

**Sterne**: ★ gelöst · ★ ohne Tipp · ★ mit höchstens `parParts` Teilen. Drei Tipps je Level, vom Wink bis zur
Geisterbild-Anzeige eines Teils der Lösung.

- Nach dem dritten Tipp rechnet das Spiel den Aufbau auf dem Tisch still durch (`src/game/hint.ts`). Gewinnt er, sagt es das.
  Sonst gilt ein Teil als richtig, wenn die Musterlösung mit ihm an dieser Stelle auch gewinnt, und angedeutet wird das
  nächste fehlende. Solange es rechnet, steht „Moment …“ da. Nach 4 s nennt es, was es bis dahin weiß.
  Test: `tests/andeutung.test.ts`.
- Tipps nennen links, rechts, vorn und hinten von `camera.azimuth` aus. Schaut man mehr als 40° daneben, dreht sich der Blick
  beim Öffnen und Lesen eines Tipps dorthin und bleibt danach dort.
- Ist der Zettel mit den Tipps offen, rückt die Kamera so weit zur Seite und zurück, dass Ziele und leere Plätze frei
  bleiben (`homePose()`, Test in `tests/kamera.test.ts`). Hochkant ist der Zettel breit und flach, der Tisch liegt darunter.
- „Auf Anhieb“ heißt: allererster Lauf eines ungelösten Levels, ohne Tipp. Die Läufe stehen mit dem Aufbau im Spielstand.

**Freies Bauen**: alle Teile unbegrenzt, jede Welt, ohne Ziel. Wird nach Level 4 freigeschaltet.

### Blick beim Öffnen

Jedes Level nennt seine Kamera (`camera` in den Leveldaten). `homePose()` in `src/ui/stage.ts` rückt sie nur so weit, dass
nichts Wichtiges unter Zettel, Knöpfen oder Leiste liegt. Hochkant sucht sie den nächsten Blick, notfalls von der kurzen
Tischseite.

- Ist ein Ziel oder der Platz eines fehlenden Teils zu mehr als 60 % hinter einem festen Teil verdeckt, dreht sie sich
  ein wenig oder schaut etwas steiler, um den kleinsten Winkel, der hilft: quer höchstens 20°, hochkant höchstens 36°.
  Hochkant zählt auch, was die Kette startet oder schaltet. Hilft kein Winkel, bleibt der Blick.
- Ist quer nichts verdeckt, ändert diese Regel nichts am gestalteten Blick.
- `npm run shot -- --level …` zeigt diesen Blick, quer und hochkant; `--roh` zeigt die Kamera aus den Leveldaten.

### Kamera im Lauf

Die Kamera ist ein ruhiger Zuschauer. Sie bleibt in dem Blick, den Du beim Start hast, und läuft nichts hinterher.

- Sie rechnet den Lauf voraus. Reicht der Blick für alles, was noch kommt, steht sie still. Sonst gleitet sie einmal
  langsam zur Seite oder ein Stück zurück, bevor es gebraucht wird. Lieber zu weit als zu nah: An nichts fährt sie heran.
- Alle Ziele des Levels bleiben den ganzen Lauf über frei sichtbar, auch die unerreichten: nicht vom Rand beschnitten,
  nicht unter Lupen, Tempo, Knopf oder Zielschildern. Was seine Aufgabe erfüllt hat und nur noch ausrollt oder
  hinunterfällt, zählt nicht mehr fürs Bild, es sei denn, es rollt gerade auf ein offenes Ziel zu.
- Nach dem Lauf rührt sie sich nur, wenn ein Ziel nicht frei zu sehen ist oder die Marke „Bis hierher“ am Rand läge.
- Höchstens ein Wechsel zwischen Heran und Zurück je Lauf, keine andere Brennweite, keine Drehung. Nur wenn Dein Blick die
  Maschine nicht zeigt (ganz nah, sehr weit weg, manchmal von oben), fährt sie einmal zum Blick des Levels.
- Drehst oder zoomst Du im Lauf, gehört die Kamera bis zu seinem Ende Dir. Ein Tippen auf den Tisch ändert nichts.
- Das Bild zittert nur bei Explosionen, und nur wenig.
- Ausnahme ist der Raketenstart in der Sternwarte: Die Kamera gleitet zur Rampe, schaut der Rakete durch den Spalt nach
  und kehrt langsam zurück. Hast Du die Kamera, bleibt sie bei Dir; „Noch einmal ansehen“ zeigt den Flug.

Die Grenzen stehen in `tests/kamera.test.ts`, für alle Musterlösungen und fünf typische Fehlversuche in drei Fensterformen.

## Was ein gutes Level ausmacht

- Genau **ein** neuer Gedanke pro Level. Das Aha kommt aus dem Verhalten der Teile, nicht aus Pixelschieberei.
- Der Spieler sieht Anfang und Ziel sofort und erkennt die Lücke dazwischen.
- Kein Teil im Inventar ist beliebig. Ab Welt 2 gibt es Teile, die auf den ersten Blick falsch wirken; ab Welt 3 höchstens
  ein echtes Köderteil pro Level.
- Lösungen dürfen vom Plan abweichen, aber nicht durch bloßes Glück: Zufallstreffer in `--cheese 1000` unter 1 %.
- Verzeihend: Eine Rasterzelle daneben soll oft noch klappen (Toleranz über 30 %, in Welt 1 über 50 %).
- Die gelöste Maschine ist eine Schau. Sie läuft 5–25 Sekunden, nutzt die Tiefe des Tisches (nicht nur eine Linie), und
  jedes Glied der Kette ist aus der Startkamera lesbar.

## Welten und Levelbogen

| Welt | Licht und Stimmung | Neue Teile | Level | Teile je Lösung |
|---|---|---|---|---|
| Werkstatt | Morgensonne durch Sprossenfenster, Sägestaub, Holz, Messing | Kugeln, Rampe, Schiene, Kurve, Trichter, Bande, Domino, Korb, Glocke | 1–4 | 2–4 |
| Dachboden | Später Nachmittag, harte Lichtbahnen aus Dachluke, Staub, Kisten, Koffer | Wippe, Trampolin, Boxhandschuh, Flaschenzug, Hängegewicht, Schere, Aufziehauto, Katapult | 5–8 | 3–6 |
| Küche | Helles Nordlicht, Emaille, Kacheln, Kupfer, Kräuter | Schalter, Druckplatte, Ventilator, Förderband, Magnet, Toaster, Wecker, Lampe, Ballon, Kaktus | 9–12 | 4–7 |
| Labor | Nacht, Teal/Bernstein, Glaskolben, Kupferspulen, Instrumente | Laser, Spiegel, Fotozelle, Kerze, Streichholz, Zündschnur, Eisblock, Kanone, Roboter | 13–16 | 5–8 |
| Sternwarte | Blaue Stunde bis Nacht, offene Kuppel, Teleskop, Sterne, warme Lampen | Rakete, Knallfrosch, alles kombiniert | 17–20 | 6–10 |

Level 20 ist die große Maschine: alle Familien kommen vor, am Ende startet die Rakete durch die offene Kuppel.

## Grafik

Maßstab ist ein aktueller AAA-Titel in einer Nahaufnahme, nicht „gut für einen Browser“.

- Räume: in Blender gebaut, mit gescannten Modellen und Materialien (Poly Haven), Licht mit Cycles vorberechnet
  (Lightmaps, Reflexions-Panorama vom Tisch aus). Das Hauptlicht bleibt in Echtzeit, damit bewegte Teile echte Schatten
  werfen: gebackene Lightmap = Gesamtlicht minus Direktanteil des Hauptlichts.
- Teile: PBR mit Gebrauchsspuren, Fasen an jeder Kante, Schrauben, Gravuren, Lackabplatzer. Nichts sieht nach
  Grundkörper aus. Material-Sprache: Nussbaum, Messing, Emaille, Leder, Gusseisen, mundgeblasenes Glas.
- Nachbearbeitung: GTAO/SSGI, SSR, TRAA/TAAU, Kontaktschatten, Bloom, Schärfentiefe, Lichtstrahlen, dezentes Filmkorn,
  Farbabstimmung je Welt. Ruhiges, rauschfreies Bild geht vor Effektmenge.
- 60 fps auf einem Apple M4 Pro in der Voreinstellung „Hoch“ bei 1440p interner Auflösung; dynamische Auflösung darunter.

## Ton

Jeder Aufprall klingt nach seinen beiden Materialien und seiner Wucht. Rollgeräusche hängen an der Geschwindigkeit. Je Welt
ein Raumklang und ein ruhiges, eigenes Musikstück mit einer Steigerung während des Laufs. Räumliche Ortung.

## Oberfläche

Gehört zu Adeles Welt (Tagebuch, Zeichentinte, Messingschilder), bleibt aber zurückhaltend: Die Szene ist der Star.
Bedienung mit Maus, Trackpad und Touch; Tastenkürzel für alles; barrierearm (Kontrast, Untertitel für Töne, reduzierte
Bewegung).
