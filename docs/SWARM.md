# Zuständigkeiten

So war die Arbeit beim Bau des Spiels im Dezember 2026 auf mehrere Claude-Threads verteilt.

Alle Threads arbeiten im selben Checkout auf `main`. Jeder ändert nur seine Dateien. Braucht jemand eine Änderung am Kern
(`src/sim/{types,world,placement,run,registry}.ts`, `src/render/view.ts`, `src/game/session.ts`), darf er sie machen, wenn
sie klein, rückwärtskompatibel und getestet ist; sonst im Abschlussbericht vorschlagen.

- **Nicht committen**, auch kein `git add/stash/reset/checkout/rebase`. Der Koordinator sichert Zwischenstände. Andere
  Threads arbeiten gleichzeitig im selben Verzeichnis: fremde Dateien nie zurücksetzen, verschieben oder formatieren.
- Schlägt `typecheck` in fremden Dateien fehl, ist dort gerade jemand am Werk: ignorieren, nicht reparieren.
- Eigene Prozesse nur gezielt beenden, nie `pkill node/chrome`. Fester Port nur, wenn er frei ist.
- Lange Cycles-Läufe und fps-Messungen über `tools/gpu.sh`. Es geht der Reihe nach; `WPD_VORRANG=1` stellt sich vorn an
  (nur für kurze Messungen oder Arbeit, auf die andere warten).
- **Der Rechner war mit Last 500 überfüllt.** Schwere Arbeit läuft jetzt in sechs Plätzen: `npm run shot/levels/icons/tablet/test`
  und alles, was `pipeline/lib/blend.py` importiert, wartet von selbst („[cpu] warte auf einen freien Platz“ ist kein Fehler).
  Anderes Schweres (basisu, ffmpeg-Stapel, eigene tsx-Läufe) bitte mit `tools/cpu.sh <befehl>` starten, nicht mehr als zwei
  Dinge je Thread gleichzeitig, und Screenshots in einem Aufruf bündeln statt viele einzelne zu starten. Dem Nutzer gehört
  der Rechner auch.
- Zwischenbilder nach `.shots/<thread>/`.

| Thread | Dateien |
|---|---|
| Teile A Bahn | `src/sim/parts/` und `src/render/views/` der Familie A, `pipeline/parts/a_*.py`, `public/models/parts/` |
| Teile B Mechanik | ebenso Familie B, `pipeline/parts/b_*.py` |
| Teile C Strom/Licht | ebenso Familie C, `pipeline/parts/c_*.py`, `src/render/cables.ts` |
| Teile D Feuer/Luft | ebenso Familie D, `pipeline/parts/d_*.py`, `src/render/vfx/` |
| Render-Engine | `src/render/{engine,post,environment,camera,quality}*.ts` |
| Räume | `pipeline/envs/`, `pipeline/lib/env*.py`, `public/envs/` |
| Oberfläche | `src/ui/`, `src/main.ts`, `src/game/`, `index.html` |
| Ton | `src/audio/`, `pipeline/audio/`, `public/audio/` |
| Levels | `src/levels/` |
| iPad & App | `src/game/geraet.ts`, `src/app/`, Service Worker, Manifest, App-Symbole, `pipeline/tablet*`, `public/tablet/`, `tools/ipad*`, `vite.config.ts` |

## Band 2 (Levels 21–120, `docs/BAND2.md`)

Fragen an ein Bauteil gehen direkt an den Thread, der es baut:

| Thread | Neue Teile |
|---|---|
| Teile A | `weiche`, `klappbruecke` |
| Teile B | `blasebalg`, `kuckucksuhr` |
| Teile C | `drehspiegel`, `hoerrohr`, `paternoster`, `relais` |
| Teile D | `giesskanne`, `blume` |
| Oberfläche | Tagebuch Band 2 |
| Ton | Geräusche der neuen Teile |

Jede Etappe gehört genau einem Leveldesigner: `src/levels/etappeNN/` und sein Abschnitt in `docs/LEVELS2.md`.
