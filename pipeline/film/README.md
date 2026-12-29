# Vorspannfilm (`public/film/mix/vorspann.mp4`)

Drehbuch: `docs/VORSPANN.md`. Einstellung 1 kommt aus Blender/Cycles, 2 bis 7 rechnet die Engine des Spiels Bild für Bild mit
der Physik des Spiels. Musik (Lyria) und Adeles Stimme (Gemini) sind die Aufnahmen des Films `plus` aus
`pipeline/cache/film_plus/ton/`, die Geräusche die der Fassung `mix`.

## Neu erzeugen

```bash
pipeline/.venv/bin/python pipeline/film/requisiten.py             # Koffer, Handschuhe, Tagebuch, Tür, Figur, Figur mit beweglichen Armen für den Schatten
pipeline/film/aussen.sh fein morgen                               # Einstellung 1, in Portionen über tools/gpu.sh
for s in e2 e3 e4 e5 e6 e7; do tools/gpu.sh npx tsx tools/film.ts --stufe fein --nur $s; done   # einzeln, damit andere drankommen
tools/cpu.sh pipeline/.venv/bin/python pipeline/film/ton.py fein  # Mischung, liegt auf den Ereignissen der Simulation
tools/cpu.sh python3 pipeline/film/schnitt.py fein                # Film und Bildstreifen in .shots/film/mix/ – ansehen, dann:
python3 pipeline/film/schnitt.py fein einbauen                    # public/film/mix/vorspann.mp4
```

Nichts davon ruft fremde Server auf. Rechenzeit auf dem M4 Pro bei freier Grafikkarte: rund 15 Minuten für Einstellung 1,
2 bis 5 Minuten je weitere. Die Engine darf sich währenddessen nicht ändern; arbeiten andere daran, aus einer Kopie von `src/`
und `tools/` rendern.

Mit `roh` statt `fein` entsteht in wenigen Minuten ein kleiner Rohschnitt in `.shots/film/mix/`. Einzelne Einstellungen:
`--nur e4,e5`, einzelne Bilder: `--bilder 0,40,83 --aus bogen` (siehe Kopf von `tools/film.ts`).

## Wo was steht

- `plan.py` – Reihenfolge und Länge der Einstellungen. Vier Takte Musik dauern genau eine Einstellung (3,5 s); wichtige
  Treffer liegen auf den Takten.
- `src/film/einstellungen.ts`, `werkstatt.ts` – Aufbau, Zeitlupe, Kamera je Einstellung. `buehne.ts` mittelt je Filmbild
  viele ganze Bilder der Engine über Verschluss, Blende und Bildpunkt; daher Bewegungs- und Tiefenunschärfe.
- `aussen.py`, `aussen_zeiten.py` – das Haus und wann welches Fenster dunkel wird (Bild und Ton lesen dieselben Zeiten).
- `aussen_morgen.py` – Himmel der Morgendämmerung, ganz gerechnet: `farbe(az, el, k)` mit k = 0 am Anfang und 1 am Ende der
  Einstellung. Der Nachthimmel von `pur` steht weiter in `aussen.py` (`aussen.sh fein nacht`).
- Einstellung 2: Adele steht neben der Kamera und wirft nur einen Schatten (`nurSchatten`, `greife` in `werkstatt.ts`). Die
  Sonne steht wie in der Werkstatt; nur das Fenster ist für diese Einstellung höher und ein Flügel offen (`fensterAuf`),
  sonst schnitte der Sturz den Kopf ab. Die Figur ist auf 72 % gestaucht, weil die flache Sonne sie auf das Doppelte streckt.
- `ton.py` – jedes Geräusch mit Zeit, Lautheit und Platz im Raum. `STIMME`: Datei, Schnittzeiten und Einsatz je Satz, nur dort.
  `MUSIK`: welche Takte der Aufnahme unter welcher Einstellung liegen.

## Der ältere Film `pur`

`public/film/pur/vorspann.mp4` ist der Vorgänger ohne fremde Musik und Stimme. Sein Stand der Skripte und Einstellungen ist
Commit `9537c71`; `musik.py` (eigene Musik) gehört nur zu ihm.

Die Seite `src/film/film.html` und alles in `src/film/` wird nur von `tools/film.ts` geladen und kommt nicht ins Spiel.
