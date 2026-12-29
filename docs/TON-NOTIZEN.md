# Ton: Notizen für alle, die daran arbeiten

Code `src/audio/`, Bau-Skripte `pipeline/audio/` und die Fassung `pur`: Thread „Ton“. Fassung `plus`: „Tonmeister Astra“
(eigener Abschnitt ganz unten). Beide benutzen dieselben Klang-Ids, Stücke und Formate.

**Zum Vertonen** gehen die Spieltexte (Tagebuch, Ziele, Tipps) über OpenRouter an Google Gemini. Freigegeben am 25.12.2026.

## Ablage

```
public/audio/<fassung>/klang.json        Verzeichnis der Fassung
public/audio/<fassung>/effekte.pak       Geräusche, Oberfläche, Federstriche, Raumhall
public/audio/<fassung>/etappe-NN.pak     Geräusche der neuen Teile von Band 2, je Etappe eins (nur, wo es welche gibt)
public/audio/<fassung>/raum.pak          Raumton und seine Gäste (Vögel, Uhr, Kessel …)
public/audio/<fassung>/musik/*.pak       je Stück und Spur eine Datei
public/audio/plus/stimme/<id>.webm       Aufnahmen, dazu index.json
```

`pur` ist vollständig. In `plus` darf alles fehlen: Das Spiel nimmt dann Klang für Klang und Stück für Stück `pur`.
Alles zusammen höchstens 100 MB (seit den Reisestücken und der Stimme für Band 2; davon liefert das Spiel nicht alles aus, siehe `docs/VARIANTEN.md`).

**`.pak`** ist nichts als WebM/Opus-Dateien (48 kHz) hintereinander. Wo welche liegt, steht in `klang.json`:

```jsonc
{
  "rate": 48000,
  "sounds": {
    "glocke": { "f": "effekte.pak",
                "v": [[Byte-Anfang, Bytes, Sekunden, Lautheit], …],  // je Variante; LUFS der lautesten 200 ms
                "loop": 0.0812 }                                     // nur Schleifen: Anfang der Periode in Sekunden
  },
  "music": {
    "werkstatt": { "beat": 0.625, "bar": 2.5, "length": 100,         // Sekunden
                   "loop": true, "margin": 0.1,
                   "cuts": [0, 282353, …, 4800000],                  // Abschnittsgrenzen in Samples
                   "stems": { "bau": { "f": "musik/werkstatt-bau.pak", "s": [0, 53211, …] } },  // Byte-Grenzen
                   "wechsel": 2.5 }                                  // wahlweise, siehe „lauf“
  },
  "bus":   { "musik": 0, "effekte": 0, "raum": 0, "stimme": 0 },     // wahlweise: Mischung der Fassung in dB
  "pegel": { "domino*": -2 }                                         // wahlweise: dB je Klang-Id, * erlaubt
}
```

- **Lautheit:** Der Code nennt für jeden Klang einen Zielpegel in LUFS und rechnet die Lautheit der Datei heraus. Lauter
  oder leiser wird etwas also nicht durch die Datei, sondern über `pegel` und `bus`.
- **Etappenpakete:** Ein Klang gehört in `etappe-NN.pak`, wenn sein Teil `etappe: NN` hat (`@etappe(NN, …)` in `band2.py`).
  `klang.json` nennt immer alle Pakete. Der Bau der App lässt die nicht ausgelieferten weg; das Spiel holt ein Paket erst,
  wenn eines seiner Teile auf dem Tisch liegt. Fehlt es, schweigt nur dieser Klang.
- **Anfang:** Decoder werfen die ersten Samples einer Datei weg (Chrome 24). `bank.ts` blendet deshalb jeden kurzen Klang
  nach dem Dekodieren 0,5 ms lang ein, sonst knackt er.
- **Schleifen** (Geräusche) haben 80 ms Rand auf beiden Seiten. `build.py` sucht die Sprungstelle, an der beide Kopien am
  besten übereinstimmen.
- **Musik** liegt in Abschnitten von rund 6 s, jeder mit 100 ms Musik davor und 50 ms danach. `src/audio/reel.ts` blendet sie
  20 ms lang ineinander. So sind nur der laufende und der nächste Abschnitt dekodiert (eine Welt am Stück wären 115 MB).
- **Spuren:** `bau` läuft immer. Im Lauf kommen `puls` (nächster Schlag) und `spannung` (über 8 s) dazu. Gibt es `lauf`,
  löst sie `bau` ab dem nächsten Takt ab, `wechsel` Sekunden lang. `mix`: Stück mit einer einzigen Spur.
- **Fassung wechseln:** Die Musik läuft an derselben Stelle weiter (anteilig, falls die Länge abweicht).

**Bauen und prüfen**

```bash
pipeline/.venv/bin/python pipeline/audio/build.py [--all]          # pur
pipeline/.venv/bin/python pipeline/audio/build.py etappen          # nur die Etappenpakete, der Rest bleibt unberührt
pipeline/.venv/bin/python pipeline/audio/build.py plus <ordner>    # plus aus WAV-Dateien, Aufbau siehe Kopf des Skripts
#   oder im eigenen Skript: from build import pack_sounds, pack_music, write_index
pipeline/.venv/bin/python pipeline/audio/check_loops.py [pur|plus] # Nähte, Lautheit, Spitzen der fertigen Dateien
pipeline/.venv/bin/python pipeline/audio/tablet_test.py            # was auf kleinen Lautsprechern übrig bleibt
pipeline/.venv/bin/python pipeline/audio/stimme.py                 # Aufnahmen gegen die Texte prüfen, index.json schreiben
npx tsx pipeline/audio/mix.ts --datei pipeline/audio/mix/maschinen.json   # ganze Läufe offline mischen, FASSUNG=plus für plus
pipeline/.venv/bin/python pipeline/audio/show_mix.py <name …>      # Mischung messen und zeichnen
npx tsx pipeline/audio/speicher.ts                                 # dekodierte Geräusche je Level in MB
npx tsx pipeline/audio/game_test.ts                                # das echte Spiel in Chrome, mit Ton
```

Im Browser: `/pipeline/audio/dekodieren/` auf dem Entwicklungsserver dekodiert alles und misst die Nähte. Für WebKit ohne
Fenster: `swift pipeline/audio/dekodieren/webkit.swift <adresse>`.

## Was im Speicher liegt

`src/audio/stock.ts` dekodiert Geräusche nur für den Tisch, der gerade da ist: 35 Klänge immer (Oberfläche, Klacken, Holz auf
Holz …), dazu die der Teile, die liegen (vorgegeben oder hingestellt, nicht im Regal), und Aufpralle nur für die Materialien
auf dem Tisch. Beim Levelwechsel fliegt der Rest raus. **Ein neues Teil mit eigenem Klang braucht dort eine Zeile in `PARTS`**,
sonst bleibt sein Klang immer im Speicher (`tests/audio.test.ts` prüft das für Band 2).

| Dekodierte Geräusche | Tablet | Rechner |
|---|---|---|
| früher, alle auf einmal | 34,2 MB | 51,2 MB |
| immer da | 4,4 MB | 6,6 MB |
| Levels 1–20 | 6,7 bis 16,1 MB | 10,0 bis 24,1 MB |

Eigene Klänge der neuen Teile, zusätzlich auf dem Tablet: `weiche` 0,06, `blasebalg` 0,6, `giesskanne` 1,1, `blume` 0,8,
`drehspiegel` 0,2, `hoerrohr` 0,3, `kuckucksuhr` 0,6 MB, `paternoster`, `klappbruecke` und `relais` je höchstens 0,5 MB. Alle
zusammen 4,5 MB, sie liegen aber nie gleichzeitig auf einem Tisch.

## Tablet

`geraet() === 'tablet'` (Test: `?geraet=tablet`): dieselben Dateien, aber Geräusche mit 32 kHz und Raumton mit 24 kHz im
Speicher, 20 statt 32 Stimmen, Nachhall 1,1 s, unter 85 Hz abgeschnitten. Dekodiert sind das höchstens rund 62 MB (Rechner 80 MB):
Geräusche bis 16, ein Raum bis 14, Musik mit Erfolg und Fehlschlag 27, Stimme 5.

WebKit dekodiert alle Dateien (25.12.2026, Safari im Simulator mit iOS 27.1, `/pipeline/audio/dekodieren/`), die Nähte messen
sich dort genauso wie in WebKit auf dem Mac. Einen AAC-Satz braucht es nicht. Offen ist nur, was allein das Gerät zeigt: Ton nach
Sperre, Anruf und App-Wechsel.

Kleine Lautsprecher geben unter etwa 180 Hz nichts wieder. `sfx.py` gibt dumpfen Klängen deshalb Obertöne (`speak_up`), bis
höchstens 3 LU verloren gehen. Neue Klänge und Musik mit `tablet_test.py` prüfen.

## Musikstücke

Alle Schleifen beginnen auf dem ersten Schlag und dauern genau die angegebene Zeit.

| Stück | Tonart | Takt | Tempo | Takte | Länge |
|---|---|---|---|---|---|
| `werkstatt` | F-Dur | 4/4 geswingt | 96 | 40 | 100,000 s |
| `dachboden` | a-Moll | 3/4 | 102 | 56 | 98,824 s |
| `kueche` | G-Dur | 4/4 geswingt | 116 | 48 | 99,310 s |
| `labor` | e-Moll | 5/4 (3+2) | 112 | 40 | 107,143 s |
| `sternwarte` | Des-Dur | 6/8 | 168 Achtel | 48 | 102,857 s |
| `titel` | d-Moll | 3/4 | 132 | 88 | 120,000 s |
| `abspann` | F-Dur, zuletzt G-Dur | 3/4 | 112 | 96 | 154,286 s |
| `erfolg-<welt>` | Tonart der Welt, endet in Dur | | 126 | | 8,314 s, einmal |
| `fehlschlag-<welt>` | Tonart der Welt | | | | 4,476 s, einmal |

**Reisestücke** (nur `plus`): `reise-NN` gehört zur Etappe NN von Band 2 und ersetzt dort das Stück des Raums. Erfolg und
Fehlschlag kommen weiter vom Raum (`"raum"` im Eintrag), deshalb steht jedes Stück in dessen Tonart oder ihrer Parallele. Gibt es
das Stück nicht oder fehlt seine Datei, spielt der Raum. Höchstens 2,5 MB je Etappe.

| Stück | Aufnahme | Tonart | Takt | Tempo | Takte | Länge |
|---|---|---|---|---|---|---|
| `reise-01` Hamburg | `reise-01-a1` | F-Dur | 4/4 | 92,94 | 48 | 123,95 s |
| `reise-02` Nordsee | `reise-02-a1` | a-Moll, später D-Dur | 3/4 | 95,00 | 60 | 113,69 s |
| `reise-03` Lissabon | `reise-03-a1` | G-Dur | 4/4 | 84,00 | 40 | 114,28 s |
| `reise-04` Paris | `reise-04-a1` | e-Moll, wandert | 3/4 | 120,00 | 76 | 114,00 s |
| `reise-05` Wien | `reise-05-a1`, Halbton tiefer | cis-Moll | 3/4 | 103,83 | 72 | 124,82 s |
| `reise-06` Prag | `reise-06-a1` | d-Moll | 4/4 | 98,00 | 47 | 115,10 s |
| `reise-07` Amsterdam | `reise-07-a2` | C-Dur, Mitte a-Moll | 3/4 | 100,00 | 48 | 86,40 s |
| `reise-08` Schwarzwald | `reise-08-a1` | G-Dur | 3/4 | 100,00 | 60 | 108,00 s |
| `reise-09` London | `reise-09-a1`, 0,165 s herausgeschnitten | e-Moll | 4/4 | 87,98 | 40 | 109,12 s |
| `reise-10` Nordkap | `reise-10-a1`, Halbton tiefer | Des-Dur | 3/4 | 79,29 | 56 | 127,13 s |

So entsteht eins: Auftragstext in `reisen.py` → `lyria.py reise-NN:a1` (**kostet 0,10 $**, prüft vorher den Anteil des Tons) →
`reise.py --lesen reise-NN-a1` druckt Tempo, erste Eins und den Bass Takt für Takt; daran sieht man, wo sich die Schleife schließt →
Eintrag in `CUTS` → `reise.py reise-NN` schneidet, baut `puls` und `spannung` wie bei den Räumen (Besen 2 dB leiser) und packt.
Drei Dinge gehen dabei leicht schief:

- **Das Tempo schwankt** um bis zu ±25 ms, am Schluss werden die Spieler auch mal 0,1 s langsamer. Dann eilt der Puls dem Bass
  voraus. `straighten` zieht die Aufnahme deshalb auf das gerade Raster, die Tonhöhe ändert sich dabei um höchstens 14 Cent.
- **Die Tonart stimmt nicht immer.** Des-Dur spielt Lyria als D. `--lesen` druckt die wahrscheinlichsten Tonarten, `SHIFT` rückt um
  Halbtöne, das Tempo geht mit.
- **Die Taktart stimmt nicht immer** (die erste Aufnahme für Amsterdam stand im Vierer statt im Dreier): Wechselt der Bass in der Tabelle alle zwei Schläge, ist es
  kein Dreiertakt. Ausnahmen stehen in `METER`, ein zu spät einsetzender Abschnitt in `SPLICE`.

Was beim Anhören an einzelnen Stellen störte (eine hohe Flöte, trockene Klopfer), senkt `RIDES` mit Sekunde, Pegel und Frequenz ab.

**Abendklang:** Hat eine Etappe kein Reisestück (in `pur` nie), spielt der Raum sein eigenes. Beim zweiten Besuch, in den Etappen
6 bis 10, heißt es dann `<welt>/abend`: einen Halbton tiefer und 6 % langsamer, etwas dunkler, ab der zweiten Hälfte, und der Puls
läuft beim Bauen schon leise mit. Das rechnet `bank.ts` beim Laden um, eigene Dateien gibt es dafür nicht.

Pegel in `pur`: Welten, Titel, Abspann −17,5 LUFS (`bau` allein rund −21), Erfolg −16,5, Fehlschlag −20.

## Klang-Ids

`_l` = leise oder leicht getroffen, `_s` = stark. Varianten sind gleichwertig, das Spiel wählt zufällig, außer wo es
unten steht. „Schleife“ läuft, solange ein Zustand anhält; Tonhöhe und Pegel folgen der Geschwindigkeit.

**Aufprall:** `<material>_<material>_l` und `_s` für jedes Paar aus `eis glas gummi holz metall papier plastik stahl stein
stoff`, Namen alphabetisch. Jeweils ein kurzer, trockener Treffer.

| Id | Bedeutung |
|---|---|
| `domino_klick` | Stein trifft Stein, jeder mit eigener Tonhöhe |
| `domino_fall` | Stein klatscht flach auf den Tisch |
| `wumm` | Schweres Gewicht kommt auf dem Tisch an, die Schublade rappelt |
| `riese_fall` | Der große Dominostein schlägt auf |
| `roll_<glas, stahl, gummi, schwer>_<holz, metall>` | Schleife: Kugel rollt auf Holz oder Metall |
| `rutsch_holz`, `rutsch_hart` | Schleife: Körper rutscht |
| `korb_fang` | Weidenkorb fängt eine Kugel; bei jeder weiteren höher |
| `klack` | Kleine Stahlklinke löst aus |
| `feder` | Starke Feder entspannt sich |
| `faustschlag` | Boxhandschuh trifft |
| `katapult_wurf` | Wurfarm schnellt hoch und schlägt an |
| `knarz` | Holzgelenk unter Last |
| `wippe_wurf` | Wippe schleudert hoch |
| `federn` | Trampolin |
| `bande` | Kugel prallt von der Bande ab |
| `seil_schnitt` | Schnur reißt |
| `schere` | Schere schließt sich |
| `rolle` | Schleife: Seilrolle dreht sich |
| `auto_start`, `auto_lauf`, `auto_aus` | Aufziehauto: loslassen, fahren (Schleife), auslaufen |
| `glocke` | Tischglocke, häufiges Ziel eines Levels |
| `wecker_tick`, `wecker_klingel` | Schleifen: Wecker tickt, Wecker klingelt |
| `schalter` | Kippschalter |
| `platte` | Druckplatte |
| `relais` | Leises Relais, wenn ein Stromkanal schaltet |
| `strom_an`, `strom_aus` | Kabel bekommt oder verliert Strom |
| `ventilator` | Schleife: Tischventilator |
| `magnet_an`, `magnet_aus`, `magnet_brumm` | Elektromagnet: anziehen, abfallen, brummen (Schleife) |
| `band_lauf` | Schleife: Förderband |
| `toaster_druck`, `toaster_heiz`, `toaster_pop` | Toaster: Hebel, Glühen (Schleife), Auswurf |
| `lampe_an`, `lampe_summ` | Glühlampe: aufleuchten, summen (Schleife) |
| `laser_an`, `laser_summ` | Laser: zünden, summen (Schleife) |
| `brutzeln` | Etwas brennt durch |
| `roboter_wach`, `roboter_lauf` | Blechroboter: erwacht, läuft im Leerlauf (Schleife) |
| `grammophon_start`, `grammophon_musik` | Nadel setzt auf; Tanzkapelle aus dem Trichter (Schleife) |
| `ballon_platz` | Ballon platzt |
| `anzuenden` | Flamme fasst |
| `streichholz` | Streichholz reibt an und flammt auf |
| `ausblasen` | Flamme geht aus |
| `flamme` | Schleife: kleine Flamme |
| `lunte_an`, `lunte` | Zündschnur: fängt Feuer, brennt (Schleife) |
| `eis_knack`, `eis_schmelz`, `eis_weg` | Eisblock: erster Riss, tauen (Schleife), Rest sackt zusammen |
| `kanone` | Tischkanone feuert |
| `knallfrosch` | Knallfrosch |
| `rakete_start` | Rakete: Zündung, Schub, Abheben durch die Kuppel; stereo, folgt der Rakete |
| `weiche` | Zunge der Weiche schlägt um; nach rechts etwas tiefer als nach links |
| `balg_stoss`, `balg_atem` | Blasebalg: Schlag aufs Leder und Windstoß; holt wieder Luft (Schleife) |
| `kanne_kipp`, `wasser_guss`, `wasser_tropfen` | Gießkanne: kippt; Wasser plätschert (Schleife); letzte Tropfen |
| `wasser_zisch` | Wasser löscht eine Flamme |
| `blume_blatt`, `blume_auf` | Blume: Blätter richten sich auf (Schleife); Blüte springt auf, Zielklang so wichtig wie die Glocke |
| `spiegel_dreh` | Drehspiegel: Vierteldrehung, feine Ratsche, dauert 0,5 s |
| `trichter_summ` | Schleife: Hörrohr hört etwas |
| `paternoster_lauf` | Schleife, 3 s = 6 Becher: Kettenrad, Kette, Rumpeln |
| `bruecke_lauf`, `bruecke_zu`, `bruecke_auf` | Klappbrücke: Kette und Knarren (Schleife), unten aufgesetzt, oben angekommen |
| `kuckuck_auf`, `kuckuck_tick`, `kuckuck_tuer`, `kuckuck_ruf` | Kuckucksuhr: aufziehen, ticken (Schleife), Türchen, ein Ruf aus zwei Tönen (h″–g″) |
| `schaltkasten` | Relais im Kasten: „Klack“; an etwas höher als aus |
| `ui_hover`, `ui_klick`, `ui_tipp`, `ui_seite` | Oberfläche: darüberfahren, klicken, Hinweis, Seite umblättern |
| `ui_greifen`, `ui_einrasten`, `ui_raster`, `ui_drehen`, `ui_loeschen`, `ui_ungueltig` | Teil aufnehmen, absetzen, um ein Raster schieben, drehen, zurücklegen, geht hier nicht |
| `ui_start`, `ui_zurueck` | Lauf starten, zurückspulen |
| `ui_stern` | Stern im Tagebuch; Variante 0, 1, 2 = erster, zweiter, dritter Stern (steigender Akkord) |
| `feder_1` … `feder_4` | Adeles Feder schreibt ein Wort von etwa 0,12, 0,2, 0,32, 0,5 s; nur in `pur` |
| `feder_punkt` | Die Feder tippt den Punkt |
| `hall_<welt>` | Raumantwort (Impulsantwort) für alle Geräusche dieser Welt; stereo, kein Klang zum Abspielen |
| `bett_<welt>` | Schleife, 40 s: Grundton des Raums |
| `vogel_amsel`, `vogel_spatz`, `holz_knack` | Gäste der Werkstatt |
| `balken`, `vogel_taube`, `fensterladen`, `uhr_tick` | Gäste des Dachbodens; `uhr_tick` Variante 0 = Tick, 1 = Tack |
| `kessel`, `geschirr`, `vogel_meise`, `tropfen` | Gäste der Küche |
| `blubbern`, `dampfstoss`, `lichtbogen` | Gäste des Labors (dazu `tropfen`) |
| `getriebe`, `eule`, `grille` | Gäste der Sternwarte |

## Lyria-Aufnahmen (nur für `plus`)

`pipeline/cache/lyria/<stück>-1.mp3` (erste Prompts, 160 s, falsche Länge, nur Hörmaterial) und `-a1.mp3` (Zeitplan in
Sekunden; bei Welten Teil A ruhig, Stille, Teil B im Lauf, Finale, Nachwort). Prompts daneben als `.txt`. Google Lyria 4.
Gemessen, nicht gehört:

| Aufnahme | Länge | Tempo gemessen (bestellt) | Tonart erkannt | Lautheit | Schlag | Einschätzung |
|---|---|---|---|---|---|---|
| `werkstatt-a1` | 230,2 s | 96,07 (96) | d-Moll / F-Dur | −14,2 LUFS | 0,29 | Tempo stimmt, Tonart passt (Paralleltonart), Aufbau deutlich: 8 LU von ruhig bis Finale |
| `dachboden-a1` | 216,8 s | 104,0 (102) | d-Moll statt a-Moll | −14,2 | 0,54 | festes Raster, aber 2 % zu schnell und falsche Tonart |
| `kueche-a1` | 221,2 s | 115,0 (116) | D-Dur / G-Dur | −14,2 | 0,61 | gleichmäßigstes Raster von allen, 1 % zu langsam; kaum Dynamik (3 LU) |
| `labor-a1` | 240,3 s | 112,06 (112) | unklar (D-Dur, h-Moll, e-Moll) | −14,2 | 0,28 | 5/4 bleibt über die ganze Länge im Raster |
| `sternwarte-a1` | 230,3 s | 69,99 (56 punktierte Viertel) | d-Moll statt Des-Dur | −14,2 | 0,25 | zu schnell, Schläge wandern, großer Aufbau (10 LU) |
| `titel-a1` | 120,4 s | 132,09 (132) | B-Dur / Es-Dur statt d-Moll | −14,2 | 0,25 | Länge und Teile auf die Sekunde, falsche Tonart, viel Rubato |
| `abspann-a1` | 155,2 s | 112,0 (112) | d-Moll, D-Dur | −14,2 | 0,31 | Länge stimmt, klarer Bogen, Schlussabfall eingebaut |

„Schlag“: wie deutlich die Anschläge im gleichmäßigen Raster liegen (0 = gar nicht, 1 = Maschine). Alle Spitzen liegen
bei rund 0 dBTP, vor dem Mischen also absenken. Messung wiederholen: `python pipeline/audio/hoeren.py <datei> [bpm]`.

Lyria hält Zeitplan, Tempo und Instrumente ein, aber nicht unsere Akkordfolge (Übereinstimmung 0,2 bis 0,35, eigene
Fassung 0,77). Eigene Spuren lassen sich deshalb nicht einfach darüberlegen.

## Sprechproben (nur für `plus`)

`pipeline/cache/stimmproben/*.wav`, Messwerte in `tabelle.txt`, Skript `pipeline/audio/stimmproben.py`. Zehn von elf Proben
wurden wortgenau erkannt. `inworld-tts-2-Judith` verspricht sich mehrmals. Grundfrequenz (Median): Gacrux 127 Hz (tief für
eine Frau), Vindemiatrix 157, Heike 178, Judith 190, Sulafat 200, Sabine 200, matilda 205, seed-audio 205, Birgit 211,
alice 213, lily 235. Gewählt hat Astra: Gemini 3.8 Flash TTS, Vindemiatrix.

**Texte der Stimme:** `stimme.py --texte` druckt alle mit ihrer Id (`level-NN`, `level-NN-ziel`, `level-NN-tipp-1..3`,
`raum-<welt>`, `brief-NN`, `abspann`). `stimme.py --aufnehmen` lässt `plus/voice.py` nur aufnehmen, was fehlt oder sich
geändert hat; Ziele und Tipps erst mit `--mit-levels`, wenn die Leveltexte endgültig sind.

---

## Tonmeister Astra – plus

Adele spricht mit Gemini 3.8 Flash TTS, Stimme Vindemiatrix. Die Regieanweisung aus `stimmproben.py` ist in `plus/voice.py` um wortgetreues Lesen und deutliche Satzenden ergänzt. Mono, rund −18,5 LUFS. Der Spielindex enthält fünf Räume, vier Briefe, den Abspann, die Tagebuchtexte, Ziele und Tipps aller 20 Level. Die lokalen Schnitte in `plus/voice.py` gelten jeweils nur für die dort genannten WAV-Dateien. „Parade“ stammt aus dem ersten Tipp von Level 19, „weck den Roboter“ aus dem Ziel von Level 13 und der Doppellaut in „Tauwetter“ aus „Auto“ im ersten Tipp von Level 20.

Für den lokalen Nachbau müssen die ausgewählten Takes in `pipeline/cache/lyria` und `pipeline/cache/plus` sowie die Ausgangssignale in `pipeline/work/audio/{wav,sfx}` vorliegen. Die Musik verwendet werkstatt-a1, dachboden-astra1, kueche-a1, labor-a1, sternwarte-1, titel-a1 und abspann-a1. Seed Audio liefert einzelne Schlagzeugklänge aus besen.wav. Puls und Steigerung folgen dem Bass der Aufnahme. Erfolg und Fehlschlag übernehmen die komponierten Motive mit eigener Raum- und Schlagzeugspur.

```sh
pipeline/.venv/bin/python pipeline/audio/plus/effects.py
pipeline/.venv/bin/python pipeline/audio/plus/score_plus.py
pipeline/.venv/bin/python pipeline/audio/plus/audition.py
pipeline/.venv/bin/python pipeline/audio/plus/audition.py sounds
pipeline/.venv/bin/python pipeline/audio/check_loops.py plus
FASSUNG=plus npx tsx pipeline/audio/mix.ts --datei pipeline/audio/plus/jobs.json
```

Die Hörfassungen in `pipeline/work/audio/plus` enthalten jeweils drei Sekunden vor und nach dem Schleifenübergang. Die Dateien mit der Endung `-start.wav` decken die erste Phrase mit allen drei Spuren ab. Für den Hörtest wurde auf Mono zusammengeführt. Die Stereobreite ist damit nicht abschließend beurteilt.

### Blindtest
Die Shell liefert die WAV-Daten an die Funktion `audio({type:"audio", mimeType:"audio/wav", data:…})`. Codex erhält damit einen Audioeingang. Zufall mit SystemRandom, Sprache lokal mit say, Aufprall aus der Projektpipeline. Erst nach jedem Durchgang die Lösungen geöffnet.

| Nr. | Gehört | Lösung |
|---|---|---|
| 1 | 6 aufwärts, Metall, Kaktus | 6 aufwärts, Metall, Kaktus |
| 2 | 3 aufwärts, Metall, Pendelhammer | 3 aufwärts, Metall, Pendelhammer |
| 3 | 6 aufwärts, Holz, Pendelhammer | 6 aufwärts, Holz, Pendelhammer |
| 4 | 7 aufwärts, Metall, Zündschnur | 7 aufwärts, Metall, Zündschnur |

**Integration der neuen plus-Aufnahmen:** Ziele und Tipps löst `spokenOf()` in `src/audio/speech.ts` auf, genauso wie `stimme.py::texts()`. `textOf()` bleibt bei dem, was Adele mit der Feder schreibt.


### Sprachprüfung von Level 8

„Gegengewicht“ ist vollständig hörbar. Whisper lässt beim ganzen Ziel den Titel aus, erkennt ihn einzeln aber korrekt. Falls der Eintrag nach einer Vollprüfung fehlt, prüft `pipeline/.venv/bin/python pipeline/audio/plus/check_title.py` den Titel separat und gleicht ihn zusammen mit dem erkannten Auftrag wortgenau mit dem Spieltext ab. Erst dann ergänzt es den Index.
