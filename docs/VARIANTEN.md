# Die Fassung `mix` und woraus sie besteht

Ausgeliefert wird **eine** Fassung: `mix`. Sie nimmt Bilder und Ton aus `plus` („Opus + OpenRouter“) und einen Vorspann,
der mit dem Spiel selbst gerendert ist. Bis Dezember 2026 standen `plus` und `pur` („Nur Opus“) als zwei vollständige
Fassungen zum Umschalten nebeneinander; der Nutzer hat beide verglichen. Videos aus einem Videomodell will er nicht.

| | `mix` nimmt | und das ist |
|---|---|---|
| Illustrationen (Tagebuch, Räume, Briefe, Titel, Abspann) | `plus` | Bildmodell |
| Wandbilder in den Räumen | `plus` | Zeichnungen vom Bildmodell, Schrift und Rahmen aus eigenem Code |
| Vorspann (`docs/VORSPANN.md`) | `mix` | mit den Räumen des Spiels selbst gerendert; fehlt die Datei, springt der Film aus `pur` ein |
| Musik | `plus` | Musikmodell |
| Tagebuch, Ziele, Tipps | `plus` | Adele spricht; was nicht aufgenommen ist, liest auf Wunsch die Systemstimme des Geräts |
| Geräusche, Raumklang | `plus`, sonst `pur` | von Astra gehört, überarbeitet und auf diese Musik abgemischt |

Physik, Levels, 3D-Teile, Räume und Oberfläche waren in beiden Dateisätzen immer gleich.

**Geräusche:** `plus` enthält nur die 39 Klänge, die Astra ersetzt hat. Die übrigen 203 kommen einzeln aus `pur`, deshalb
gehören `audio/pur/klang.json`, `effekte.pak` und `raum.pak` zu `mix`. Nur die Musik aus `pur` braucht es nicht, `plus` hat
alle 17 Stücke (`tests/variante.test.ts` prüft beides). Dazu kommen dort die Reisestücke `reise-NN`, eins je Etappe von Band 2.
`pur` hat keine; ohne sie spielt das Stück des Raums.

**Zeichnungen:** Die aus `plus` sind auf Papier um ein Drittel blasser als Tinte. Die Oberfläche zeigt sie deshalb mit
1,45-facher Tinte (`.tusche.zart` in `src/ui/ui.css`), außer Titel und Abspann, die voll ausgemalt sind. In den
Tablet-Dateien steckt die Verstärkung schon im Bild (`zeichnung()` in `pipeline/tablet.ts`), weil der Filter dort zu viel
Grafikspeicher kostet. Wer die Stärke ändert, ändert beide Stellen und rechnet die Tablet-Zeichnungen neu.

**Wandbilder:** Der Renderer lädt sie, bevor der Raum aufblendet. Vor den Augen des Spielers wechselt nichts, auch wenn sie
langsam kommen (Oberflächentest `wand`). Damit sie ohne Netz da sind, gehört jedes im Vorrat zu seinem Raum (`BILDER` in
`src/app/zimmer.ts`). Im room.glb der Tablet-Fassung steckt nur ein etwa 100 Pixel großer Platzhalter.

## Im Code

- `src/game/variante.ts`: `bildfassung()` und `tonfassung()` sagen, ob Bild oder Ton aus `pur` oder `plus` kommt.
  `variante()` (`mix`, `pur`, `plus`) braucht nur, wer wirklich nach der ganzen Fassung fragt, zurzeit der Vorspann.
- Umschalten im Spiel gibt es nicht mehr. Eine früher gespeicherte Wahl (`wpd.variante`) wird beim Start gelöscht.
- `src/game/fassung-dateien.ts`: welche Dateien aus `public/` in die Ausgabe kommen. Es löscht nur in der Ausgabe.
- Zum Vergleichen beim Entwickeln: `?variante=pur|plus|mix`. Das gilt nur, wenn die Dateien da sind; eine Ausgabe
  enthält immer genau eine Fassung, dort ändert der Schalter nichts.

| Befehl | Ausgabe | ohne |
|---|---|---|
| `npm run build` | `mix` | `illustrationen/pur`, `film/plus`, `film/pur`, Musik aus `pur` |
| `npm run build:pur` | `pur`, nach `dist-pur/` | alles in Ordnern namens `plus`, `film/mix` |

## Regeln

- Die Dateien von `pur` und `plus` bleiben im Projekt, auch was `mix` nicht braucht.
- In `pur` darf keine Datei stecken, die über OpenRouter entstanden ist, auch nicht als Vorlage oder Zwischenschritt.
  `pur` stammt allein von Claude Opus. Das hält ihren Abspann richtig („Bilder, Räume, Film: Claude Opus“).
- `plus` liegt nur in Ordnern namens `plus/`. Fehlen sie, läuft das Spiel ohne Fehler als `pur`.
- Gleiche Ids und gleiche Seitenverhältnisse in beiden Dateisätzen.
- Neue Musik, Stimme, Geräusche und Bilder gehören nach `plus/`. Ein neuer Klang, den es in `plus` nicht gibt, darf in `pur`
  liegen. Bilder nie mischen: ein Satz, eine Hand.
- Ein neues Wandbild oder eine neue Zeichnung für einen Brief kommt auch in `BILDER` in `src/app/zimmer.ts`
  (`tests/zimmer.test.ts` prüft es).

## Ablage

```
public/audio/plus/{musik/…,stimme/<id>.webm,effekte.pak,raum.pak,klang.json}
public/audio/pur/{musik/…,effekte.pak,etappe-NN.pak,raum.pak,klang.json}     (gleiche Klang-Ids; fehlt einer in plus, gilt der aus pur)
public/film/{mix,pur,plus}/vorspann.mp4
public/illustrationen/{pur,plus}/index.json + Bilder           (gleiche Ids)
public/illustrationen/plus/wand/<bild-id>.webp                 (ersetzt Bild <bild-id> im Raum)
```

**Illustrations-Ids:** `level-01` … `level-20`, `raum-werkstatt`, `raum-dachboden`, `raum-kueche`, `raum-labor`,
`raum-sternwarte`, `titel`, `abspann`, `haende`, `ruecken`, `handschuhe`.
Seitenverhältnisse: Level 4:3 freigestellt, Raum 2:1, Titel und Abspann 16:9, übrige 1:1 freigestellt.
Nur in `plus`, für das zweite Tagebuch: `level-21` … `level-120` (4:3), `etappe-01` … `etappe-10` (2:1), `band-2` und `post-01` …
`post-10` (1:1), `einband-1` und `einband-2` (3:4). Die beiden Einbände liegen auf dunklem Grund: deckend mit Alphakanal, in
`index.json` mit `"alpha": true`, ohne `multiply` und ohne Verstärkung.

**Wandbilder:** Ein austauschbares Bild ist im Raum ein eigenes Mesh mit `extras.bild = "<bild-id>"` und eigener Textur
(nicht im Atlas). Der Renderer tauscht nur dessen `map`. Je Raum 2–4 gut sichtbare Bilder.

## Vorspannfilm `plus` (wird nicht mehr ausgeliefert)

28,5 s, acht Einstellungen nach `docs/VORSPANN.md`. Modelle über OpenRouter:

| # | Einstellung | Bild |
|---|---|---|
| 1 | Haus außen | HappyWan, Startbild Nano Banana 3 |
| 2 | Hände und Koffer | HappyWan, Startbild Nano Banana 3 |
| 3 | Tür und Murmel | HappyWan Prime, Startbild Nano Banana 3 nach einem Bild aus dem Spiel |
| 4 | Dachboden | HappyWan, Startbild aus dem Spiel, Murmel von Nano Banana 3 |
| 5 | Küche | HappyWan, Startbild aus dem Spiel |
| 6 | Labor | HappyWan, Start- und Endbild aus dem Spiel |
| 7 | Sternwarte, Funke | HappyWan, Startbild aus dem Spiel |
| 8 | Sternwarte, Lücke | HappyWan, Start- und Endbild aus dem Spiel; das stehende letzte Bild kommt aus dem Spiel |

Musik Lyria 4, Stimme Gemini 3.8 Flash TTS „Vindemiatrix“, Geräusche aus dem Spiel. Schrift setzt immer eigener Code.

```bash
pipeline/.venv/bin/python pipeline/film_plus/schnitt.py            # Film neu bauen, kostenlos, aus pipeline/cache/film_plus/
pipeline/.venv/bin/python pipeline/film_plus/schnitt.py --ton      # nur den Ton neu mischen (--bild: nur das Bild)
tools/cpu.sh npx tsx pipeline/film_plus/kamera.ts luecke --t 0     # Startbilder aus dem Spiel (Szenen: szenen.ts)
pipeline/.venv/bin/python pipeline/film_plus/bezahlt.py            # was der Film gekostet hat
pipeline/.venv/bin/python pipeline/film_plus/clips.py <name>       # KOSTET GELD: bestellt eine Einstellung, wenn Prompt oder Bild neu sind
```
