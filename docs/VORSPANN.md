# Vorspann (rund 28 Sekunden)

Ausgeliefert wird `public/film/mix/vorspann.mp4` (`docs/VARIANTEN.md`): Bild für Bild aus der Engine des Spiels gerechnet
(das Haus von außen aus Blender), echte Physik, dazu Musik und Adeles Stimme aus dem Film `plus`. Bau: `pipeline/film/README.md`.
1920×1080, 24 B/s, H.264 + AAC, höchstens 25 MB, das letzte Bild steht still und geht in das Titelbild über. Überspringbar.

Zwei ältere Filme mit gleicher Erzählung und Länge bleiben zum Vergleich liegen: `public/film/plus/vorspann.mp4`
(Videomodelle über OpenRouter, Adele spricht) und `public/film/pur/vorspann.mp4` (nur eigener Code, ohne Stimme).

**Erzählung:** Adele reist ab. Die Tür fällt ins Schloss, und die Erschütterung löst etwas aus. Eine Murmel rollt los und
läuft durch ihr ganzes Haus, bis die Kette an einer Lücke stehen bleibt. Etwas fehlt. Du.

**Regel für jede Einstellung:** Jede Bewegung hat eine sichtbare Ursache, jede Berührung passt zur Wirkung, kein Teil im Bild
ist ohne Aufgabe, und jede Einstellung gibt etwas an die nächste weiter.

**Tageszeit:** Die Kette läuft einmal durch den Tag: Dämmerung vor dem Haus, Morgen in der Werkstatt, Tag auf Dachboden und in
der Küche, Abenddämmerung im Labor, Nacht in der Sternwarte.

**Bilder im Bild:** Wandbilder und die Zeichnungen im Tagebuch sind dieselben wie im Spiel (`public/illustrationen/plus/`).
Fehlt ein Wandbild beim Laden, bricht das Rendern ab.

| # | ab s | Ort | Ursache → Wirkung | Übergabe | Ton |
|---|---|---|---|---|---|
| 1 | 0,0 | außen | Haus auf dem Hügel, Morgendämmerung: Der Horizont wird heller, die letzten Sterne verblassen. Ein Fenster nach dem anderen geht aus, zuletzt die Kuppel | Jemand geht | Wind, ferner Zug |
| 2 | 3,5 | Werkstatt | Adele steht neben der Kamera, ihr Schatten liegt in der Morgensonne auf dem Tisch: Ihre Hand drückt den Kofferdeckel zu, wirft die Handschuhe neben das Tagebuch („Ich bin dann mal weg.“), nimmt den Koffer. Der Schatten zieht mit ihm aus dem Bild, die Sonne fällt auf das Tagebuch | Adele mit Koffer | „Ich bin dann mal weg.“ |
| 3 | 6,5 | Werkstatt | Adele zieht die Tür am Knauf zu → Schlag, Staub → die Murmel auf dem Schränkchen rollt an, kippt über die Kante, läuft die Rampe herunter | Murmel füllt das Bild | Türschlag, Stille, Rollen |
| 4 | 9,5 | Dachboden | Murmel fliegt von der Rampe aufs Zielfeld der Wippe → Wippe wirft den Gummiball → Ball trifft das Aufziehauto am Heck → Auto fährt los | Auto fährt nach rechts hinaus | Musik setzt ein |
| 5 | 13,0 | Küche | Auto legt den Schalter um → Strom im roten Kabel → Toaster glüht und wirft Toast und Murmel hoch | Murmel fliegt nach rechts | Rhythmus |
| 6 | 16,5 | Labor | Murmel fällt auf die Druckplatte → Strom im grünen Kabel → Laser → vier Spiegel → Docht der Kerze → Schnur an der Kerze → Zündschnur | Funke läuft nach rechts | Steigerung |
| 7 | 20,0 | Sternwarte | Funke → Zündschnur → Faden brennt durch → Hammer schlägt (23,5 s) → fünfzehn Steine fallen → der letzte liegt (25,25 s) eine Lücke vor der Streichholzschachtel, die die Rakete zünden würde. Stille. „Was passiert dann?“ | An dich | Höhepunkt bricht ab, „Fast fertig. Den Rest schaffst du.“ |

Einstellung 7 ist eine einzige Aufnahme ohne Schnitt. Ab Einstellung 4 dauert ein Takt der Musik 0,875 s, alle Schnitte und
die wichtigsten Treffer liegen auf der Eins.

Schrift setzen wir selbst, nie das Videomodell. Keine realen Personen, Marken oder erkennbaren Orte.

## Anschluss an die Oberfläche

- Zeilen samt Zeiten stehen je Film in `VORSPANN` in `src/ui/texte.ts`.
- **Untertitel:** Jeder gesprochene Satz bekommt einen, außer derselbe Satz steht gerade im Bild (`imBild: true`). Zweimal
  derselbe Text wäre zu viel, und wer nicht hört, liest ihn in Adeles Schrift. Das gilt unabhängig von den Einstellungen.
  Geräusche (`geraeusch: true`) werden nur beschrieben, wenn „Untertitel für Geräusche“ an ist.
- Ein Satz im Bild zählt nur dann als `imBild`, wenn er wörtlich so gesprochen wird und mindestens so lange steht, wie Adele
  spricht. In `mix` ist das bei beiden Sätzen so.
- Wird eine Aufnahme von Adele getauscht: Datei, Schnittzeiten und Einsatz stehen in `STIMME` in `pipeline/film/ton.py`, die
  Zeiten der Handschrift am Schluss in `schreibe` in `src/film/einstellungen.ts`.
- Das letzte Bild steht ruhig, danach blendet die Oberfläche in 1,8 s ins Titelbild über.
- Testen: `?dev&film=1` (mit `?dev` allein startet der Film nie von selbst).
