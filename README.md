# Was passiert dann?

Ein Knobelspiel mit Kettenreaktionen in 3D, für Kinder und alle, die gern Dominosteine umwerfen.

**[▶ Jetzt spielen](https://sadilek.github.io/was-passiert-dann/)** (kostenlos, ohne Anmeldung, auf Deutsch)

[![Video: Level 1 wird gelöst, danach Kettenreaktionen aus Küche, Dachboden, Labor und Sternwarte](docs/bilder/vorschau.webp)](https://sadilek.github.io/was-passiert-dann/video/was-passiert-dann.mp4)

<sub>Alles direkt im Spiel aufgenommen. [Das ganze Video mit Ton ansehen](https://sadilek.github.io/was-passiert-dann/video/was-passiert-dann.mp4)</sub>

Adele Zwirbel ist verreist, und ihre Maschinen sind halb fertig. Zwei Tagebücher verraten, was sie vorhatte. In jedem Level fehlen ein paar Teile:
Stell sie auf den Tisch, drück auf Start und sieh zu, was dann passiert. Murmeln rollen, Dominosteine kippen, Laser schmelzen Eis, Ballons
steigen, Kuckucke rufen, und am Ende soll eine Glocke läuten oder eine Rakete starten.

- **120 Levels** in fünf Räumen, dazu freies Bauen
- **Echte Physik**: gleicher Aufbau, gleiches Ergebnis, auf jedem Gerät
- **Alles wird vorgelesen**, Lesen ist keine Voraussetzung
- **Ohne Werbung, Käufe, Konto und Tracking.** Der Spielstand bleibt auf deinem Gerät.

| | |
|---|---|
| ![Küche](docs/bilder/kueche.webp) | ![Labor](docs/bilder/labor.webp) |
| ![Sternwarte](docs/bilder/sternwarte.webp) | ![Tagebuch](docs/bilder/tagebuch.webp) |

## Was du brauchst

Einen Browser mit WebGPU: ein aktuelles Chrome oder Edge, oder Safari ab Version 26. Getestet ist das Spiel auf einem Mac (M4 Pro) und einem
iPad Pro von 2018 mit iPadOS 26. Auf anderen Geräten kann es ruckeln oder nicht starten.

**Auf dem Handy** spielst du quer. In Chrome für Android füllt das Spiel nach dem ersten Tippen den ganzen Bildschirm. Auf dem iPhone geht
das nur als App, siehe unten.

Bis zum ersten Level lädt das Spiel rund 100 bis 130 MB, danach nur, was du spielst. Nimm am besten ein WLAN.

**Als App auf iPad und iPhone:** in Safari auf „Teilen“ tippen, dann auf „Zum Home-Bildschirm“. Die App lädt alles auf einmal (rund 520 MB) und läuft
dann auch ohne Internet.

## Selbst bauen

```bash
npm ci
npm run dev        # http://127.0.0.1:5173
npm run build      # fertiges Spiel nach dist/
npm run typecheck && npm test
```

TypeScript, [three.js](https://threejs.org) mit WebGPU, [Rapier](https://rapier.rs) für die Physik. Die 3D-Modelle, Räume und Geräusche
entstehen per Skript (`pipeline/`, mit Blender und Python); ihre Ergebnisse liegen fertig in `public/`.

| Zum Weiterlesen | |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Aufbau des Codes und Regeln |
| [docs/DESIGN.md](docs/DESIGN.md) | Spielidee und Stil |
| [docs/PARTS.md](docs/PARTS.md) | alle Bauteile mit Maßen und Verhalten |
| [docs/LEVELS.md](docs/LEVELS.md), [docs/LEVELS2.md](docs/LEVELS2.md) | die Gedanken hinter den Levels (verrät Lösungen) |
| [docs/IPAD.md](docs/IPAD.md) | wie es auf ein iPad mit 4 GB passt |

## Wie es entstanden ist

Im Dezember 2026 mit [Claude Code](https://claude.com/claude-code): Claude hat Code, Levels, 3D-Modelle und Räume gebaut und selbst getestet, die
Vorgaben kamen von Daniel Sadilek. Zeichnungen, Musik und Adeles Stimme stammen von weiteren KI-Modellen, viele Requisiten von
[Poly Haven](https://polyhaven.com). Alle Quellen: [docs/CREDITS.md](docs/CREDITS.md).

## Lizenz

Code: [MIT](LICENSE). Texte, Levels, Bilder, Modelle und Ton: [CC BY 4.0](LICENSE-INHALTE.md), mit den dort genannten Ausnahmen.

---

**In English:** *Was passiert dann?* (“What happens next?”) is a 3D chain-reaction puzzle game that runs in the browser: 120 levels, WebGPU
graphics, deterministic physics. Everything in it is in German, spoken and written. It needs a browser with WebGPU (current Chrome or Edge, Safari 26+).
Code is MIT, content CC BY 4.0. Built with Claude Code in December 2026.
