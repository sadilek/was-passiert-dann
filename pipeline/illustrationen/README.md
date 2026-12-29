# Illustrationen, Fassung `plus`

Adeles Zeichnungen aus dem Bildmodell. Motive für beide Fassungen: `motive.md`. Ids und Seitenverhältnisse: `docs/VARIANTEN.md`.

| Datei | Aufgabe |
|---|---|
| `motive.py` | Stil, Prompts, Alternativtexte, gewählte Versuche (`TAKES`, `WAND_TAKES`) |
| `malen.py` | bezahlter Aufruf mit Zwischenspeicher, eigener Deckel 4,45 $ (`LIMIT`); ohne Argumente: Kostenstand |
| `teilfotos.ts` | fotografiert die echten 3D-Teile als Vorlage |
| `zeichnen.py` | malt Motive: `zeichnen.py level-05 --takes 0,1,2 --sheet bogen.jpg`; Wandbilder heißen `wand-<id>` |
| `ausgeben.py` | stellt frei, schreibt `public/illustrationen/plus/*.webp`, `index.json` und die Kontaktbögen `.shots/illustrationen/plus.jpg` und `band2.jpg` |
| `wand.py` | setzt die Wandbilder: Papier, Blaupause, Tafel, Beschriftung |

Alles mit `pipeline/.venv/bin/python` starten.

- Rohbilder liegen in `pipeline/cache/illustrationen/` (nicht im Git). Der Schlüssel enthält Prompt, Parameter **und die Bytes
  der Vorlagen**. Wer `STYLE`, `ANCHOR` oder ein Teilfoto ändert, bezahlt alle davon abhängigen Bilder neu und muss neu auswählen.
  Darum `teilfotos.ts` nicht ohne Not über vorhandene Fotos laufen lassen.
- Neues Motiv: Prompt in `motive.py`, zwei bis drei Versuche malen, ansehen, den besten in `TAKES` eintragen, `ausgeben.py <id>`.
- Die Oberfläche legt die Bilder mit `multiply` aufs Papier. Darum stehen alle auf reinem Weiß, das dabei verschwindet;
  auf anderem Untergrund ohne `multiply` wäre es zu sehen.
- Keine Schrift malen lassen. Beschriftet wird nur in `wand.py`. La Belle Aurore zeichnet „ falsch, also dort ohne
  Anführungszeichen; Wörter in Großbuchstaben sind in ihr kaum lesbar.
- Vier Räume wurden vom Modell über den Falz eines offenen Skizzenbuchs gemalt; `FOLD` in `ausgeben.py` nennt die Spalten, die
  dort überbrückt werden. Nach neuem Malen eines Raums prüfen und anpassen.
- Die zwei Einbände sind die einzigen Bilder mit Alphakanal. `cover()` glättet die Lederkörnung (`GRAIN`), sonst wären sie
  auf dem iPad fast doppelt so groß (zusammen jetzt 213 kB als AVIF).
- Hörrohr immer mit `HOERROHR` aus `motive.py` beschreiben, sonst malt das Modell eine Trompete.
