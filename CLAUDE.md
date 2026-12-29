# Was passiert dann? – 3D-Kettenreaktions-Knobelspiel

Der Spieler bekommt vorgegebene Gegenstände, ordnet sie auf einem Tisch an und startet die Kettenreaktion. 120 Levels in
5 Räumen (Adeles erstes Tagebuch 1–20, zweites Tagebuch 21–120 in zehn Etappen), fotorealistische Grafik (Anspruch: AAA),
alles auf Deutsch. Läuft im Browser (Three.js WebGPU, Rapier-Physik).

- Spielidee, Welten, Levelbogen, Stil: `docs/DESIGN.md`
- Rätselbogen: Levels 1–20 `docs/LEVELS.md`, Levels 21–120 `docs/LEVELS2.md`; Band 2 (Etappen, Texte, Stand der Auslieferung):
  `docs/BAND2.md`
- Ausgelieferte Fassung `mix` (Bilder, Musik, Stimme aus `plus`; Vorspann selbst gerendert) und ihre Quellen `pur`/`plus`:
  `docs/VARIANTEN.md`
- iPad als Web-App (Hauptplattform, Budgets, Bedienung): `docs/IPAD.md`
- Räume, Lightmaps, `env.json`: `docs/ENV.md`
- Alle Bauteile mit Maßen und Verhalten (verbindlich): `docs/PARTS.md`
- Zuständigkeiten der Threads: `docs/SWARM.md`
- Öffentliches Repo und GitHub Pages: `docs/VEROEFFENTLICHEN.md`. Adressen im Heimnetz und alles Persönliche: `docs/HEIMNETZ.local.md` (nicht im Git)

## Befehle

```bash
npm run dev                                   # Spiel, http://127.0.0.1:5173
npm run typecheck && npm test                 # muss grün sein
npm run levels -- 3 --cheese 500 --nahe 500   # Level 3 beweisen, Schlupflöcher suchen (Kopf von tools/validate-levels.ts)
tools/fern.sh <skript.ts> …                   # Rechenlauf auf einem Zweitrechner (Namen in .fern); npm run levels nutzt es selbst
npm run shot -- --level 3 --solution --t 0,2  # Screenshots des echten Spiels (siehe Kopf von tools/shot.ts)
pipeline/.venv/bin/python pipeline/…py        # Blender (bpy 5.3) headless; Einrichtung: pipeline/setup.sh
tools/gpu.sh <befehl>                         # GPU-Sperre für lange Cycles-Renderings/Bakes und fps-Messungen
```

## Architektur

- `src/sim/` – reine Logik ohne three.js, läuft identisch in Node und Browser. Fester Takt 240 Hz, bitgenau
  deterministisch (`rapier3d-deterministic-compat`). Kein `Math.random`, kein `Date`. Winkelfunktionen,
  `hypot` und Quadrate nur aus `src/sim/math.ts` (`sin`, `atan2`, `sq` …), nie `Math.sin` oder `**`: Safari, Chrome und
  Node rechnen deren letzte Stellen verschieden (`tests/trig.test.ts` wacht darüber). Vergleich der Maschinen:
  `diff <(npx tsx tools/gleich.ts) <(bun run tools/gleich.ts)`.
  Bauteile: `src/sim/parts/*.ts`, registriert über `parts/index.ts`. Wechselwirkungen (Hitze, Schneiden, Platzen, Wind,
  Magnet, Laser, Stromkanäle) laufen über die Felder in `world.ts`; Bauteile kennen einander nicht.
- `src/game/session.ts` – Spielzustand eines Levels ohne Grafik. UI, Ton und Renderer abonnieren `session.on(...)`.
- `src/render/` – `engine.ts` (öffentliche Methoden sind Vertrag), `view.ts` (Darstellung eines Bauteils: GLB-Knoten mit
  dem Namen eines Sim-Körpers folgen diesem), `views/` (Sonderfälle), `vfx/`.
- `src/ui/`, `src/audio/` – Bedienoberfläche und Ton.
- `src/levels/levelNN.ts` – Leveldaten. Ein Level gilt erst als fertig, wenn `npm run levels -- NN --cheese 1000` ohne
  FEHLER durchläuft.
- `pipeline/` – Blender-Skripte, die die Dateien in `public/` erzeugen. Alles muss per Skript reproduzierbar sein.

## Einheiten und Achsen

Meter, Kilogramm, Sekunden, überall (Sim, GLB, Blender). Y oben. Tischplatte = Ebene y = 0, Tischmitte = Ursprung,
Tisch 2,6 × 1,4 m in jeder Welt, Fußboden y = −0,9. Bauteil-lokal: Ursprung = Mitte der Standfläche, **+X = vorwärts**
(Laufrichtung der Kettenreaktion). `yaw` in Grad um +Y (mathematisch positiv: +X dreht nach −Z). Raster 5 cm.

## Regeln

- Code und Kommentare Englisch, Spieltexte und Doku Deutsch (Du-Form). Bezeichner der Bauteile deutsch wie in PARTS.md.
- Nur Assets mit CC0-Lizenz (Poly Haven, ambientCG) oder selbst erzeugte. Jede Quelle in `docs/CREDITS.md` eintragen.
- Rohdownloads nach `pipeline/cache/` (nicht im Git), Endformate nach `public/`. Texturen WebP oder KTX2, GLBs mit
  Meshopt komprimiert. Richtwert: Mac- und iPad-Dateisatz
  (`public/tablet/` plus gemeinsame Dateien) je unter 500 MB; Bildqualität geht vor Dateigröße.
- Keine persönlichen Angaben in Anfragen an fremde Server; User-Agent `asset-fetcher`.
- **Das Repo ist öffentlich:** keine Namen von Angehörigen, Adressen im Heimnetz, Schlüssel oder Pfade mit Benutzernamen in Code, Doku und Commit-Texten.
- Jede sichtbare Änderung mit `npm run shot` ansehen, nicht nur bauen.
