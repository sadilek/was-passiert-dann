# Effekte (`src/render/vfx/`)

Flammen, Funken, Rauch, Knall, Fetzen, Wasser, Konfetti. Für alle Teile da. Pro Szene gibt es genau eine Instanz, jede
Art ist ein einziger Draw Call, egal wie viele Teile gerade brennen. Teilchen leben auf der Grafikkarte: Auslösen
schreibt ein paar Zahlen, danach rechnet die CPU nichts mehr (Ausnahme: Fetzen, Konfetti, Tropfen).

```ts
import { vfx } from '../vfx/index.ts';

async load(part) {
  await super.load(part);
  this.fx = vfx(this.ctx);                    // immer in load(), dann sind die Shader vor dem Start übersetzt
}
objects() { return [...super.objects(), this.fx.root]; }
update(part, alpha, dt, world) {
  super.update(part, alpha, dt, world);
  this.fx.enter(world);                       // zuerst: räumt weg, was vom letzten Durchlauf oder Level noch herumliegt
  this.fx.tick(dt);                           // jede Ansicht darf rufen, nur der erste Aufruf im Bild zählt
}
onEvent(e) { if (e.type === 'impact') this.fx.dust(e.pos, e.strength); }
```

Wer brennt oder knallt, leitet besser von `FireView` (`views/_feuer.ts`) ab; dort ist das alles schon erledigt, dazu das
Aufräumen beim Zurücksetzen. In Vorschau und Icons tut `vfx()` nichts.

Verschwindet beim Levelwechsel die letzte Ansicht mit Effekten, merkt die Szene das im nächsten Bild selbst und räumt
Rauch, Funken, Fetzen, Druckwellen und Brandflecken weg. Danach laufen die Effekte ohne Ansicht weiter; Konfetti zum Sieg
braucht also kein Teil, das `tick` ruft. Flammen, Lunten und Raketenstrahl verschwinden mit `release()`.

## Fertige Ereignisse

| Aufruf | Wirkung |
|---|---|
| `explosion(ort, { size, scraps })` | Blitz, Druckwelle (bricht das Bild), Feuerball, Rauch, Funken, Papierfetzen, Brandfleck. `size` 1 = Knallfrosch |
| `muzzle(ort, achse, size)` | Mündungsfeuer mit Pulverdampf |
| `pop(ort, radius, farbe)` | Ballon zerplatzt in Gummifetzen |
| `sparks(ort, { count, speed, axis, spread, life, size, color, glitter })` | Funkenregen, z. B. Metall auf Metall oder Kurzschluss |
| `dust(ort, stärke, radius)` | Staub beim Aufprall; 1 = Bowlingkugel aus einem halben Meter |
| `wisp(ort, { count, color, opacity, size, seconds })` | aufsteigender Dampf oder Rauchfaden |
| `splash(ort, { count, speed, spread })` | Wassertropfen |
| `hiss(ort, size)` | Wasser trifft Glühendes: weiße Dampfwolke, dünner Nachzug, springende Tropfen. `size` 1 = Kerzenflamme |
| `confetti(ort, { count, axis, speed, spread, colors })` | Konfettikanone |
| `goldRain({ seconds, count, height, center, radius })` | Goldregen über dem ganzen Tisch |

## Was länger brennt

| Aufruf | Danach pro Bild setzen |
|---|---|
| `flame({ height, width, rough })` | `position`, `strength` 0…1, `lean` (Neigung im Wind in Flammenhöhen). `rough` 0 = Kerze, 1 = zischende Lunte |
| `fuse()` | `position`, `on`, `size`: Glutkopf mit Funken, Rauch und Licht |
| `exhaust()` | `position` (Düse), `power` 0…1, `ground` (Höhe der Platte): Raketenstrahl, Rauch wälzt sich über den Tisch |

In `dispose()` jeweils `release()` rufen. `flame` bringt kein Licht mit (dafür `ctx.lights.acquire`, Farbe `0xffc169`,
Kerze ≈ 0,17 cd), `fuse` und `exhaust` schon.

## Gießwasser

`water.ts` zeichnet, was die Sim in `world.jets` führt. `Shower` sind die Wasserfäden aus der Brause: Jeder Tropfen ist
eine Funktion der Zeit seit dem ersten Tropfen, es gibt also nichts mitzuführen (ein Draw Call, Tropfenmaterial
gemeinsam mit den Wasserfetzen). `Puddle` ist der nasse Fleck: ein Fächer mit 48 Ecken, die an den Kanten dessen enden,
worauf er liegt (Strahlen in die Physik, nur solange er wächst). Radius und Ringwellen kommen aus `userData`, der Shader
ist für alle Flecken derselbe.

## Einzelteile

`puff` (eine Wolke), `spark` (ein Funke), `scrap('papier' | 'konfetti' | 'gold' | 'latex' | 'wasser', …)`. Anzahlen immer
durch `many(n)` schicken, das passt sie der Qualitätsstufe an. Kein `Math.random`: `Dice.at(ort, salz)` liefert
wiederholbaren Zufall.

## Rauch

`public/vfx/rauch_a.webp` und `rauch_b.webp` (erzeugt von `pipeline/vfx/rauch.py`, reine Rechnung, keine fremde Quelle)
enthalten 16 Wolken, je aus sechs Richtungen beleuchtet, dazu ihre optische Dicke. Der Shader mischt daraus Fensterlicht
mit Schatten, Raumlicht und die drei stärksten Effektlichter.

## Tablet und niedrige Stufe

Bei `detail()` unter 0,6 werden die Shader beim Laden in einer sparsamen Fassung gebaut (weniger Schritte in Flamme und
Strahl, ein Schattenabruf statt zwei im Rauch), Wolken sind dann weniger und dafür größer. Dort fehlt der Tiefenpuffer für
weiche Schnittkanten; gegen Tischplatte und Fußboden blendet der Rauch deshalb selbst aus. Ein Teil, das sein Material im
Shader verbiegt (`positionNode`), zwingt das Tablet, die Schatten in jedem Bild neu zu zeichnen: Dafür gibt es `Twin` in
`views/_feuer.ts` (unberührtes und brennendes Netz, umgeschaltet beim Anzünden).

## Ansehen

```bash
npx tsx pipeline/vfx/film.ts szenen.json .shots/film          # mehrere Szenen, Kameras, Zeitpunkte in einem Lauf (Format im Kopf)
npx tsx pipeline/vfx/film.ts szenen.json .shots/film tablet   # dasselbe in der Qualitätsstufe des iPads
```

`testkit.ts` spielt jeden Effekt einzeln ab (`play`) und zündet Teile an beliebigen Stellen an (`kindle`).
