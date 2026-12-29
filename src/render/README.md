# Renderer: Schnittstelle für Bauteil-Ansichten und Effekte

Für alle, die `views/`, `vfx/` oder GLBs bauen. Laufende Beispiele zu jedem Punkt: `engine-testkit.ts` (Materialtisch).

## Ansicht (`PartView` in `view.ts`)

Ohne eigenen Code: `<teil>.glb` laden, Knoten mit dem Namen eines Sim-Körpers folgen diesem. Eigene Klasse nur für mehr:

| Methode | Wann |
|---|---|
| `load(part)` | einmal; `await super.load(part)`, danach Effekte anlegen (unsichtbar oder Stärke 0) |
| `update(part, alpha, dt, world)` | jedes Bild; `dt` = **Effektzeit** in Sekunden: folgt der Zeitlupe, 0 bei stehender Simulation |
| `onEvent(e, part)` | jedes Sim-Ereignis dieses Teils (`ignite`, `explode`, `pop` …), im Takt, in dem es passiert |
| `dispose()` | eigene Materialien, Geometrien und Lichter freigeben, dann `super.dispose()` |

`this.ctx` (`ViewContext`):

| Feld | Bedeutung |
|---|---|
| `scene` | Elternknoten für frei Bewegliches. Bei Vorschau und Symbolbild eine Gruppe, daher nur `add`/`attach` |
| `time` | TSL-Uniform, Effektzeit in Sekunden; für alles Animierte in Shadern |
| `now()` | dieselbe Zeit als Zahl |
| `lights` | Licht-Pool, siehe unten |
| `shake(ort, stärke)` | Kamerawackeln, erst ab Stärke 0,5: Nur Explosionen sollen das Bild erschüttern. `explode` wackelt von selbst |
| `detail()` | Faktor für Partikelzahlen (0,35 niedrig, 0,5 tablet … 1,4 ultra) |
| `preview` | `true` bei Vorschau unter dem Mauszeiger, Vorrat und Symbolbild: keine Lichter, keine laufenden Effekte |

Regeln:

- **Alles in `load()` anlegen, auch die Flamme, die erst später brennt.** Die Engine übersetzt danach alle Shader, auch
  die unsichtbarer Objekte und ihrer Schatten. Was erst zur Laufzeit ein neues Material bekommt, ruckelt und erscheint
  einen Moment zu spät. Danach nur `visible`, Uniforms und Instanzzahlen ändern.
- **Knoten einmal je Modul bauen, Werte je Exemplar mit `perMaterial()`.** Zwei Exemplare teilen sich einen Shader nur, wenn
  sie dieselben TSL-Knoten benutzen. Ein `T.uniform()` in der Klasse macht jedes Exemplar einzigartig; das kostet auf dem
  iPad je Exemplar und Level etwa eine Zwanzigstelsekunde. Muster: `views/foerderband.ts` und `cables.ts`. Lohnt sich bei
  allem, was mehrfach im Level steht; `makeGlow` macht es schon so.
- Wer die Szene selbst noch einmal zeichnet (Spiegel), nimmt für sein Bild Format und Kantenglättung des Hauptbilds, sonst
  braucht jedes Material darin einen zweiten Shader (`views/spiegel.ts`, `match`).
- Nichts mit `Math.random()` steuern, was man in einer Wiederholung sehen könnte; `T.hash(T.instanceIndex)` nehmen.
- Keine eigenen `THREE.Light`-Objekte. Kein `onBeforeCompile`, kein GLSL (WebGPU, nur TSL).
- **Nichts aus einem Modell modulweit aufheben** (`let kit = …`), weder Material noch Textur. `ctx.loadModel` hat selbst einen
  Zwischenspeicher und gibt Klone zurück. Verliert der Browser das Grafikgerät (auf dem iPad nach langer Pause üblich), baut
  die Engine alles neu auf; ein altes Material hat dann keine Bilder mehr und wird rosa. Wer Abgeleitetes doch teilen will,
  nimmt eine `WeakMap` mit dem Material als Schlüssel (`views/stuetzen.ts`).
- Bilddaten von GLB-Texturen verlassen den Arbeitsspeicher, sobald die Grafikkarte sie hat: nicht klonen, nicht mit
  `needsUpdate` neu hochladen, nicht auf eine Leinwand zeichnen.
- **Kein `DynamicDrawUsage`.** three schreibt solche Puffer in jedem Durchgang neu, auch unverändert, und jedes Mal muss alles
  bisher Gezeichnete vorher zur Karte. Es genügt `needsUpdate`, wenn sich etwas geändert hat, höchstens einmal je Bild.

## GLB-Materialien

Normale glTF-Materialien genügen; Clearcoat, Sheen, Anisotropie, Transmission, IOR, Volume und Iridescence werden
unterstützt. Die Engine stellt sie beim Laden selbst passend ein (`tuneMaterial`).

- Texturen mit Basisfarbe **ohne** eingebackenes Licht oder AO. AO, Kontaktschatten und Spiegelungen macht der Renderer.
- Rauheit ehrlich wählen: Unter 0,4 spiegeln sich Nachbarteile sichtbar, unter 0,1 wie Chrom. Kanten fasen, sonst fehlt
  das Glanzlicht. Holz 0,45–0,65, Lack 0,3–0,45 plus Clearcoat, Guss 0,5–0,7, poliertes Messing 0,15–0,3.
- **Glas/Eis:** `transmission` 1, `thickness` = Weg durchs Material in Metern (Murmel 0,05, Lampenkolben 0,002).
  Glas bricht nur, was undurchsichtig ist. Glüht oder brennt etwas **im** Glas, braucht das Material die
  Custom Property `hohl = 1` (`extras`), sonst verdeckt das Glas die Flamme.
- Materialien sind zwischen allen Exemplaren geteilt. Vor einer Änderung an einem Exemplar: `ownMaterial(mesh)`.

Auf dem Tablet bringt die Engine die Materialien beim Laden in eine Form, damit möglichst viele einen Shader teilen:
fehlende Karten werden durch einzelne Texel ersetzt, Undurchsichtiges mit Textur ist zweiseitig, Tangenten entfallen, Normalen
und UVs haben ein einheitliches Format (`engine-common.ts`). Am Bild ändert das nichts.

## Helfer (`engine-materials.ts`)

```ts
import { effectSprite, effectMaterial, makeGlass, makeGlow, markEffect, ownMaterial, softFade, ORDER } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';          // three/tsl ohne Typen
```

| Helfer | Wofür |
|---|---|
| `makeGlow(mesh, farbe, maske?)` | Mesh leuchtet; `.strength` und `.color` frei animierbar. 1 ≈ Papier in der Sonne, 5 Anzeige, 15 Lampenschirm, 60 Glühfaden |
| `makeGlass({ thickness, color, tint, roughness, ior, hollow })` | Glas und Eis im Code; `tint` = Meter bis zur vollen Färbung |
| `effectMaterial({ color, opacity, additive, soft, side, position })` | Flammen, Lichtkegel, Laser, Glut auf beliebiger Geometrie |
| `effectSprite({ …, scale, rotation })` | dasselbe als kameragerichtetes Sprite, mit `sprite.count = n` instanziert |
| `markEffect(objekt)` | Pflicht für jeden Effekt: kein Schatten, nicht anklickbar, kein Umriss, in der Vorschau unsichtbar |
| `softFade(meter)` | 0…1, blendet aus, wo ein Effekt etwas Festes berührt (steckt schon in `soft`) |
| `tuneMaterial(m)` | nur für selbst erzeugte klassische three-Materialien |
| `lookUp('_name', typ)`, `perMaterial(m, '_name', wert)` | aus `engine-common.ts`: gemeinsame Knoten, eigener Wert je Material (siehe Regeln) |

**Effekt-Ebene.** Effekte liegen im selben Bild wie alles andere und bekommen Unschärfe, Glanz und Farbabstimmung. AO,
Spiegelungen und Schatten sehen sie nicht, Bewegungsvektoren bleiben die des Hintergrunds. Dafür sorgen die beiden
`effect…`-Funktionen; ein selbst gebautes transparentes Material ohne sie zieht Schlieren. Reihenfolge über `renderOrder`:
`ORDER.smoke` < `ORDER.fire` < `ORDER.sparks` (Glas liegt darunter bei 0).

Additiv (Standard) für alles, was leuchtet, `additive: false` für Rauch, Staub, Konfetti. Farbwerte sind linear und dürfen
weit über 1 liegen; Flammen etwa 8–20, Funken 20–40, Laser 12. Die Kurve entsättigt Helles von selbst: Flammenfarben
kräftig wählen, sonst werden sie weiß.

```ts
// Funken: Positionen aus Index und Zeit, nichts wird pro Bild hochgeladen
const leben = this.ctx.time.sub(start).mul(1.5).add(T.hash(T.instanceIndex).mul(0.2)); // start = T.uniform(-100)
const funken = new THREE.Sprite(effectSprite({ color, opacity, position, scale: T.float(0.004), soft: 0 }));
funken.count = Math.round(60 * this.ctx.detail());
funken.frustumCulled = false;                  // Instanzen verlassen die Hüllkugel
funken.renderOrder = ORDER.sparks;
this.group.add(markEffect(funken));
```

## Licht-Pool (`ctx.lights`)

```ts
this.licht = ctx.lights.acquire({ color: 0xffc169, intensity: 0, range: 1.2, flicker: 1 });
this.licht.position.set(x, y, z);              // Weltkoordinaten, jedes Bild nachführen
this.licht.intensity = brennt ? 0.16 : 0;
this.licht.release();                          // in dispose()
ctx.lights.flash(ort, 0xffe6c8, 30, 0.12);     // Blitz, räumt sich selbst weg
```

Farben sind sRGB-Hexwerte und schnell zu bunt. Kerze und Feuer 0xffc169, Glühlampe 0xffd7a2, Blitz 0xffe6c8.

Intensität in Candela: Zündschnur 0,03, Streichholz 0,1, Kerze 0,16, Glühlampe 0,9, Explosion 20–60 für 0,1 s. `range` so klein
wie möglich. Je nach Qualität leuchten die 2–8 stärksten gleichzeitig; wie viele angelegt sind, ist egal. Das stärkste
wirft Schatten: Es darf nicht im eigenen Gehäuse stecken (mindestens 2 cm Abstand zum nächsten Schattenwerfer; Glas und
alles mit `makeGlow` zählt nicht). Ein Licht ändert nichts am Aussehen der Quelle, dafür `makeGlow` oder ein Effekt.

## Tablet

Das iPad ist Hauptplattform (`docs/IPAD.md`) und hat einen eigenen Bildweg (`post-forward.ts`, Stufe `tablet`): ein einziger
Durchgang mit 4-facher Kantenglättung, dahinter nur Glanz und Farbabstimmung. Dieselben Ansichten und Materialien laufen
auf beiden Wegen, ohne dass eine Ansicht nachfragen muss. Was anders ist:

- **Glas bricht nicht**, sondern wird mit dem Hintergrund gemischt, mit eigener Färbung, vollen Glanzlichtern und dichteren
  Rändern (`applyGlassMode`). Eine Glasform muss deshalb auch ohne Lichtbrechung lesbar sein: dicke Ränder, Blasen, Inneres.
- Keine Spiegelungen von Nachbarteilen, keine Lichtstrahlen, keine Schärfentiefe; Glänzendes spiegelt nur das Panorama.
- Kontaktschatten gibt es auf der Tischplatte, nicht zwischen Teilen, die sich in der Luft berühren. Dunkle Fugen und
  Hohlräume im Modell gehören in die AO-Textur.
- Effektlichter werfen keinen Schatten, es leuchten höchstens 3. `detail()` ist 0,5.
- Schattenkarten werden nur gezeichnet, wenn sich etwas bewegt hat, und auf der Tischplatte nur die 8-cm-Kacheln neu
  gerechnet, auf die der Schatten des Bewegten vorher oder jetzt fällt (`environment-moved.ts`). Ein Material mit
  `positionNode` gilt immer als bewegt: Wer nur manchmal wackelt, schaltet `castShadow` am Mesh dazwischen aus. Ein
  `InstancedMesh` meldet seine Exemplare einzeln, solange kein Shader sie verschiebt; `instanceMatrix.needsUpdate` nur
  setzen, wenn sich wirklich etwas geändert hat. Bewegungen unter 1 mm zählen nicht.
- Modelle gibt es in vier Feinheiten (`engine-lod.ts`): ganz, für mittlere und große Entfernung, für die Schattenkarte. Ein
  Hintergrundprozess rechnet sie nach dem Laden aus. Netze, die ein Shader verbiegt, bleiben ganz; ihre Namen beginnen mit
  `schnur`, `lunte`, `docht`, `zuendholz`, `seil` oder `haut`.
- Spiegel zeichnen ihr Bild nur neu, wenn sich darin etwas ändern kann (`views/spiegel.ts`).
- Was JavaScript je Bild rechnet, zählt hier mehrfach. Verklingende Schwingungen beenden, sobald man sie nicht mehr sieht.
- **Höchstens 16 Texturen je Shader**, auf jedem Gerät. Der Renderer braucht davon bis zu 8, einem Teil bleiben 8. Heute liegt
  das aufwendigste Material bei 12. In der Entwicklung warnt die Konsole ab 15; `engine.limits()` nennt den Spitzenreiter.
- Transparente Flächen, die den Bildschirm füllen, kosten hier am meisten. Rauch lieber mit wenigen, dichten Sprites.

Ansehen: `?geraet=tablet` (eigener Dateisatz und Stufe) oder nur `?qualitaet=tablet`.

## Engine von außen

`Engine` in `engine.ts`; UI und Spielablauf nutzen nur ihre öffentlichen Methoden.

| | |
|---|---|
| `setWorld(welt)`, `sync(session)` | Raum laden, Teile aufbauen und Shader übersetzen; beide sind danach wirklich fertig |
| `pick(x, y, …)`, `setGhost`, `highlight`, `select` | Zeigen, Vorschau, Umriss, Auswahl (steht beim Bauen als `chosen` in der Ansicht). `pick` bekommt das gezogene Teil, damit es auf Podesten einrastet |
| `setCamera`, `flyTo`, `setFollow` | Kamera; dazu `controls.pose()`, `.enabled`, `.reduced` (weniger Bewegung) |
| `setQuality(stufe)` | `niedrig` … `ultra`; auf dem Tablet gibt es nur `tablet`, dort keine Auswahl anbieten |
| `renderIcon(teil, params, größe)` | Symbolbild; ausgeliefert werden die Dateien aus `npx tsx tools/icons.ts` (nach Modelländerungen neu) |
| `speicher()` | `{ gesamt, texturen, zwischenbilder, puffer, js }` in MB, für den Messlauf |
| `limits()` | meiste Texturen und Sampler in einem Shader |
| `spitzen(neu)` | meiste Shadermodule und unfertige Befehlspuffer zugleich: beides füllt den Grafikprozess, den iPadOS bei 300 MB beendet (docs/IPAD.md) |
| `render(dt)` | ein Bild; `false`, wenn es ausfällt, weil die Karte noch mit zweien beschäftigt ist |
| `vorbereiten(raum, melde, darf)` | übersetzt alle Shader eines Raums aus der Aufnahme `public/tablet/shader/<raum>.json`, ohne ihn zu laden; für die Einrichtung beim ersten Start. `darf()` = `false` bricht ab |
| `controls.cues` | was im Lauf noch geschieht (`Forecast.at(zeit)`), in jedem Bild neu setzen; ohne Vorauslauf leer. Alle Ziele des Levels gehören immer dazu, auch die, die der Lauf nicht erreicht. Was aus der Kette ausgeschieden ist und nur noch ausrollt, gehört nicht dazu |
| `controls.panels` | was im Lauf über dem Bild liegt (Lupen, Tempo, Knopf, Zielschilder), in Bildkoordinaten von −1 bis 1. Kein Ziel darf darunter liegen; leer: nichts liegt darüber |
| `controls.overview` | Blick des Levels. Dorthin fährt die Kamera im Lauf, wenn der Blick des Spielers die Maschine nicht zeigt; ohne ihn schätzt sie |
| `controls.following` | `true`, solange die Regie die Kamera hat; `false`, sobald der Spieler dreht, zoomt oder ein Knopf `flyTo` ruft. Gilt bis zum Ende des Laufs |
| `controls.ride` | Versprechen, solange die Kamera der Rakete folgt, sonst `null`; siehe Raketenstart |
| `shaderStand` | `{ fertig, gesamt }` für den Ladebalken; `gesamt` wächst noch, während Dateien ankommen |
| `ready()` | wartet, bis auch im Hintergrund nichts mehr übersetzt wird. Für Tests und Messungen, das Spiel braucht es nicht |
| `recovering` | `true`, solange nach einem Geräteverlust neu aufgebaut wird: Simulation so lange anhalten |

- **Schärfe:** Beim Bauen ist der ganze Tisch scharf, nur Hintergrund und Raum vor der Tischkante werden weich. Erst die
  mitfahrende Kamera stellt auf ihr Ziel scharf.
- **Auflösung:** Fällt die Bildrate, sinkt die interne Auflösung; steigen darf sie nur auf Probe und mit wachsenden Pausen,
  damit nichts pendelt. `?dynamik=0` hält sie fest. Wie lange ein Bild die Grafikkarte kostet, sagen ihre eigenen
  Zeitstempel (`engine-clock.ts`). `onSubmittedWorkDone()` taugt dafür nicht: Die Antwort kommt erst an, wenn kein
  JavaScript läuft. Rechnet die Karte noch, wenn das nächste Bild beginnt, misst man dessen JavaScript mit und kommt auf
  den Bildabstand; so sank die Auflösung im Lauf auf 0,62, obwohl jedes Bild pünktlich war. Zeichnen andere mit derselben
  Karte, zeigt sich das an ausgelassenen Bildern (`Submitter.late()`). Ohne Zeitstempel zählt allein der Bildabstand.
  Auf dem Tablet kostet das Auslesen Speicher: In WebKit hielt der Treiber rund 100 MB fest, solange jedes Bild gemessen
  wurde. Dort misst die Engine deshalb nur beim Aufblenden und im Lauf 20 Bilder alle 6 s, bei verspäteten Bildern alle 3 s
  (`DynamicResolution.asks`). In Ruhe misst sie nie; dort senken nur ausgelassene Bilder die Auflösung.
- **Shader:** Vor dem ersten Bild wird nur übersetzt, was zu sehen ist. Verstecktes, Effekte und der Vorrat folgen im
  Hintergrund, ein Auftrag je Bild. Alles läuft asynchron; three lässt ein Teil weg, bis sein Shader fertig ist. Shader
  bleiben, solange das Grafikgerät lebt, und was sich aus dem Raum ergibt, solange der Raum bleibt: Zurück in ein Level
  kostet fast nichts. Ein neuer Raum räumt alle Ansichten und Effekte des alten ab (`engine-shaders.ts`). Am Rechner zählt
  `sameNames()` die Funktionen in jedem Shader von null an. three nummeriert sie fortlaufend, und Spiegelung, Umgebungsschatten
  und Entrauscher kamen deshalb nach jedem Raumwechsel als 16 neue Programme.
- **Shader-Aufnahme:** Safari übersetzt Shader streng nacheinander, das kostet beim ersten Raum bis zu einer Minute. Das
  Ergebnis bleibt im Systemspeicher, wenn Quelltext und Beschreibung aufs Zeichen genau gleich sind. `Rehearsal` in
  `engine-rehearsal.ts` rundet deshalb Zahlen im Shader und gibt jeder Pipeline ihr eigenes Modul. **Vor jeder Auslieferung
  `npx tsx tools/shader-aufnahme.ts`**, sobald sich an Shadern, Materialien, Bauteilen oder Levels etwas geändert hat;
  `--pruefen --schnell` sagt, ob die Dateien noch stimmen. Dasselbe Werkzeug spielt ohne `--schnell` alle Levels durch und
  meldet jeden Shader, der erst im Lauf entsteht. Das müssen 0 sein.
  `--am-stueck 1` (oder eine andere Zahl) spielt alle Levels und Freies Bauen gemischt in einer einzigen Seite: So fällt
  auf, wenn ein Shader von der Spielreihenfolge abhängt. Auch dort müssen es 0 fehlende sein.
- **Reihenfolge der Kamera-Uniforms:** three legt sie erst an, wenn ein Shader sie braucht, und schreibt sie in dieser
  Reihenfolge in den Quelltext. `lineUpCamera()` legt sie deshalb beim Start fest an. Braucht ein Shader einen neuen
  Kamerawert, gehört er mit in diese Liste.
- **Zahlen in Shadern**, die von Ort oder Größe eines Teils abhängen, gehören in ein Uniform. Als Konstante ergibt jeder
  Wert einen neuen Shader, den keine Aufnahme kennt.
- **Aufblenden:** Nach dem Laden rechnet die Engine erst verdeckt Bilder, bis sechs hintereinander ruhig sind (höchstens
  2,5 s). Dabei misst sie auch, welche Auflösung das Gerät schafft, und merkt sie sich je Raum in `wpd.aufloesung.2`.
- **WebGL 2** (`?webgl`): dieselben Pässe, nur der Halbschatten des Hauptlichts ist überall gleich weich.
  Im iPad-Simulator (iPadOS 18.5) sind Tisch und Teile fast schwarz: Sein WebGL liefert beim Vergleich mit einer
  Tiefentextur immer 0, auch ohne three und ohne dieses Spiel. WebKit und Chrome auf dem Mac rechnen richtig. Bilder aus
  dem Simulator sagen deshalb nichts über das Licht.

## Raketenstart

In Räumen mit offenem Dach (`openSky(welt)` in `camera-ride.ts`, heute nur die Sternwarte) folgt die Kamera der Rakete vom
Tisch durch den Kuppelspalt in den Himmel. Das gilt in Level 20 wie im Freien Bauen, von jeder Stelle des Tischs aus. In allen
anderen Räumen bleibt sie im Raum.

- Hat der Spieler die Kamera genommen, gibt es keine Fahrt.
- `ignite` der Rakete ruft `controls.launch(welt, rakete, abheben)`. Die Fahrt hängt allein an der Simulationszeit, deshalb
  sieht jede Wiederholung gleich aus.
- Die Simulation lässt die Rakete senkrecht steigen. Den sichtbaren Bogen rechnet `Course`, für Rakete und Kamera derselbe.
- `controls.ride` erfüllt sich, sobald die Kamera zurück am Tisch ist, auch nach Abbruch. Der Zielzettel wartet darauf.
- `setCamera`, `flyTo`, `setFollow`, Zurücksetzen und Levelwechsel beenden die Fahrt.
- `Exhaust.axis` ist die Richtung, in der der Rauch die Düse verlässt, `Exhaust.reach` die Höhe über dem Tisch in Metern, bis
  zu der die Rauchspur reicht.

## Messen

- GPU-Zeit je Durchgang nur, wenn alles auf einmal abgegeben wird. Sonst wartet die Karte zwischen den Durchgängen auf
  JavaScript, und diese Zeit zählt mit. Außerdem taktet ein Mac bei wenig Last herunter: vorher mit einer festen Last heizen.
- Wer Bilder vergleicht, prüft zuerst mit einem eingebauten Fehler, ob der Vergleich ihn findet.
- **Wächst etwas?** `npx tsx tools/dauerlauf.ts` baut das Spiel, spielt alle Levels zweimal in einer Seite und schreibt nach
  jedem Schritt mit, was noch gehalten wird: Speicher, Puffer, Texturen, Zeichenobjekte, Physikwelten, Audioknoten. Dazu
  zeichnet es die Kurven nach `.shots/render/dauer/`. Einzelne Handgriffe mit `--szene neustart,raum,wieder,frei,seiten`.

## Nichts liegen lassen

- three hält alles, was es für ein Objekt vorbereitet hat, bis das Objekt sagt, dass es weg ist. Aus der Szene nehmen genügt
  nicht. Für Ansichten erledigt das `discard()` (`engine-device.ts`), auch für Teile, die sie in `dispose()` selbst aushängen.
  Es gibt auch die Geometrien frei, die die Ansicht selbst gebaut hat; die aus den GLBs bleiben für die nächste. Eigene
  Materialien und Texturen gibt jede Ansicht selbst frei.
- Ein `InstancedInterleavedBuffer`, den nur ein Shader liest, gehört zu keiner Geometrie: `freeBuffers()`.
- Wirft etwas mitten im Zeichnen, bereitet three danach in jedem Bild alles neu vor und gibt nichts davon frei. Ein einziges
  kaputtes Teil hat so in einer Minute 4 GB gefüllt. `engine-guard.ts` lässt das Teil weg, zeichnet den Rest und meldet
  „lässt sich nicht zeichnen“ auf der Konsole.

## Ansehen

```bash
npm run shot -- --parts '[{"id":"a","part":"kerze","x":0,"y":0,"z":0,"yaw":0}]' --cam 0,0.08,0,15,72,0.6 --out .shots/kerze
npm run shot -- --eval "(await import('/src/render/engine-testkit.ts')).materialTable(g.engine) && 1" --out .shots/materialien
```

- Zwischenbilder: `--eval "g.engine.post.show('ao')"`, ebenso `schatten`, `normalen`, `tempo`, `spiegelung`, `strahlen`,
  `glanz`, `bild` (vor der Entwicklung). `tempo` muss für bewegte Teile farbig sein, sonst ziehen sie Schlieren.
- In der URL: `?qualitaet=tablet|niedrig|mittel|hoch|ultra`, `?dynamik=0`, `?webgl`.

## Wie das Bild entsteht

G-Buffer (nur Undurchsichtiges) → Umgebungsverdeckung, weicher Hauptschatten mit Kontaktschatten, Spiegelungen → Bild mit
allen Materialien, Glas und Effekten → Lichtstrahlen → zeitliche Hochskalierung → Schärfentiefe, Glanz → Farbabstimmung,
AgX-Kurve, Korn, Dithering. Dateien: `post*.ts` (Pässe), `environment*.ts` (Raum, Hauptlicht, Umgebungslicht, Staub),
`engine-submit.ts` (alle Durchgänge eines Bildes in einem Befehlspuffer, abgeschickt, wenn die Karte ruht; was zwischen zwei Bildern gezeichnet oder geschrieben wird, läuft durch `beside()`), `engine-doubles.ts` (erneuert Ansichten und Bindungen, bevor WebKit daran zu viel merkt), `engine-varyings.ts` (was vom Eckpunkt zum Bildpunkt geht, nur auf dem Tablet), `icon-names.ts` (welche Symbole es geben muss), `camera.ts`, `quality.ts` (alle Zahlen je Stufe), `engine-icons.ts` (Symbolbilder).

Auf dem Tablet: Schattenkarten → Schatten und Umgebungslicht in einer Textur auf der Tischplatte (`environment-ground.ts`) →
ein Bild mit allem → Glanz → dieselbe Farbabstimmung. Wie viel Sonne Wände und Möbel bekommen, wird beim Laden einmal in
Masken mit den UVs der Lightmaps gerechnet.

Fehlt der Raum einer Welt, erscheint der Testraum `public/envs/_test` (nicht im Git, `pipeline/test_env.py` erzeugt ihn). Teile haben keine
Lightmap: Ihr Umgebungslicht kommt aus dem Panorama und wird an der Lightmap der Tischplatte geeicht
(`environment-probe.ts`), deshalb müssen Lightmaps der Tischplatte mit `tisch` beginnen.
