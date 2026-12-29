# Öffentliches Repo und GitHub Pages

- Quelltext: https://github.com/sadilek/was-passiert-dann, Spiel: https://sadilek.github.io/was-passiert-dann/
- Jeder Push auf `main`, der das Spiel ändert, baut und veröffentlicht es (`.github/workflows/pages.yml`). Von Hand: Actions → „Spiel
  veröffentlichen“ → „Run workflow“. Vorher prüfen wie bei einer Auslieferung im Heimnetz (`docs/IPAD.md`, „Im Heimnetz spielen“).

## Grenzen von GitHub Pages

- Höchstens 1 GB für die ganze Seite; der Bau bricht darüber ab (`ALLES` in `src/app/build.ts`). Stand 29.12.2026: rund 835 MB.
- Rund 100 GB Übertragung im Monat, eine weiche Grenze. Ein Besucher im Browser lädt rund 100 bis 130 MB bis zum ersten Level und danach nur,
  was er spielt. Wer das Spiel als App installiert, lädt alles: rund 520 MB auf dem Tablet, 390 MB auf dem Rechner.
- Die Quelle soll höchstens 1 GB groß sein. Große Dateien in `public/` deshalb selten ersetzen: Jede alte Fassung bleibt im Verlauf.

## Was öffentlich anders ist als im Heimnetz

`zuhause()` in `src/app/zuhause.ts` entscheidet nach der Adresse. Auf einer öffentlichen Seite

- sendet das Spiel nichts: kein Unfallprotokoll, kein Ergebnis des Messlaufs, und „Gerät messen“ fehlt,
- lädt ein Tablet im Browser nicht alles im Voraus, das tut nur die installierte App,
- stehen in den Einstellungen Verweise auf Quelltext und Lizenzen (nicht in der installierten App, dort führt kein Weg zurück).

Der Spielstand liegt nur im Browser und hängt an der Adresse. Heimnetz und öffentliche Seite haben je einen eigenen.

**Video der README:** `npx tsx tools/video.ts` spielt Level 1 mit der Maus, zeigt Ausschnitte aus fünf Lösungen und schreibt
`public/video/was-passiert-dann.mp4` (mit Ton) und `docs/bilder/vorschau.webp` (bewegt, stumm). GitHub spielt Videodateien aus dem Repo in einer
README nicht ab, deshalb steht dort die Vorschau mit einem Verweis auf das Video.

**Prüfen, wie ein Besucher das Spiel bekommt:** `npx tsx tools/oeffentlich.ts dist` vor dem Veröffentlichen, `--echt` danach.

Lizenzen: `LICENSE` (Code), `LICENSE-INHALTE.md` (Inhalte), `public/lizenzen.txt` (fremde Software im fertigen Spiel, schreibt
`npx tsx tools/lizenzen.ts`; nach jeder neuen Version einer Bibliothek laufen lassen).
