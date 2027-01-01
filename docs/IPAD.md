# Das Spiel auf dem iPad

Kinder sollen das Spiel auf dem iPad **einfach spielen** können. Installiert wird es als Web-App über „Teilen → Zum
Home-Bildschirm“, eine App aus dem App Store braucht es nicht. Das iPad ist damit eine **Hauptplattform**, kein Rückfall. Der
Mac bleibt die Plattform für höchste Bildqualität.

## Zielgerät

iPad Pro 12,9″, 3. Generation (2018): A12X, 4 GB Arbeitsspeicher (6 GB nur beim 1-TB-Modell), iPadOS 26.7,
1366 × 1024 CSS-Pixel bei 2×, also **4:3**, quer und hochkant.

Was das heißt (nachgelesen im WebKit-Quelltext, `HardwareCapabilities.mm`, Familie „Apple 5“):

- WebGPU läuft, aber nur mit den **Mindestgrenzen**: 16 Texturen und 16 Sampler je Shaderstufe, 32 Byte Farbziele je
  Pixel, Texturen bis 8192, 4 Bind Groups. Niemals `requiredLimits` setzen; so gelten auf dem Mac dieselben Grenzen.
- Texturkompression: ASTC und ETC2, **kein BC**. Kantenlängen müssen durch die Blockgröße teilbar sein: Bei ASTC 6×6 durch
  6, sonst entsteht die Textur gar nicht. Sicher ist ein Vielfaches von 12. Für HDR gibt es in WebGPU kein ASTC: Lightmaps liegen dort als
  RGB9E5 (4 Byte je Pixel) oder RGBA16F (8 Byte).
- `timestamp-query` ist da (A12X, iPadOS 26.7), kann auf anderen Geräten aber fehlen. Die Auflösungsregelung
  nutzt es und muss auch ohne auskommen.
- Rechenleistung grob ein Sechstel bis ein Achtel des M4 Pro (Schätzung; der Messlauf auf dem Gerät entscheidet).
- Wird die Seite zu groß, beendet iPadOS sie und lädt neu. Das darf nie passieren.

## Budgets für `tablet`

| Größe | Grenze |
|---|---|
| Bildrate | 60 B/s angestrebt, 30 B/s nie unterschritten, auch bei Explosion und Zeitlupe |
| GPU-Zeit je Bild auf dem M4 Pro mit `?geraet=tablet` | ≤ 2,5 ms |
| Speicher des ganzen GPU-Prozesses, auch als kurze Spitze beim Laden, Raumwechsel und Vorbereiten der Shader | ≤ 240 MB (bei 300 MB beendet iPadOS ihn, siehe „Speicher des GPU-Prozesses“; die früheren 450 MB waren falsch) |
| JS-Speicher nach dem Laden | ≤ 250 MB, Dekodierpuffer freigeben; beim Raumwechsel alten Raum **vor** dem Laden des neuen abbauen |
| Dreiecke Raum / Teil | ≤ 250.000 / ≤ 18.000 (Korb 28.000, Kanone 34.000: ihr blankes Rohr bleibt ganz, weil jede Lücke darin als Streifen spiegelt) |
| Erste Ladung (Werkstatt samt Programm, darauf wartet ein neuer Spieler) | ≤ 134,5 MB, Stand der Fassung 2556b995e22d; **darf mit Band 2 nicht wachsen**. `ERSTE_LADUNG` in `src/app/build.ts`, geprüft von `tests/zimmer.test.ts` und `mac.ts` |
| Download gesamt (alle Räume) | Richtwert 500 MB, Stand 27.12.2026: 452 MB, mit ganz Band 2 rund 500 bis 525 (siehe „Größe mit Band 2“); Bildqualität geht vor Dateigröße, darüber warnt `npm run tablet` nur |
| Levelstart, Dateien im Cache | ≤ 6 s, Wechsel im selben Raum ≤ 1,5 s |

Zum Vergleich: Die Werkstatt belegt in der Mac-Fassung rund 1,3 GB allein an Texturen.

### Gemessen auf dem echten iPad (25.12.2026, iPadOS 26.7.3, Fassung 97f54f6bb788, im Browser, 1366 × 892 bei 2×)

| Raum | Laden s | Wechsel s | Bilder/s | 1 % schlechteste | längstes ms | Rechnen ms | GPU-Speicher MB |
|---|---|---|---|---|---|---|---|
| Werkstatt, Level 3 | 8,0 | 0,1 | 60 | 42 | 37 | 4,5 | 249 |
| Dachboden, Level 7 | 15,6 | 1,6 | 55 | 47 | 27 | 7,0 | 258 |
| Küche, Level 12 | Abbruch nach 90 s | – | – | – | – | – | – |
| Labor, Level 13 | 18,0 | 9,9 | 54 | 23 | 106 | 6,9 | 290 |
| Sternwarte, Level 19 (noch im Testraum) | 3,9 | 2,9 | 58 | 49 | 31 | 7,3 | 238 |

- WebGPU läuft (Bild 2195 × 1434), Ton als WebM/Opus geht, das System hat die Seite nie neu geladen. Speicherplatz: 41 GB.
- Vorhanden sind ASTC, ETC2, `timestamp-query`, `shader-f16`, `rg11b10ufloat-renderable`; Grenzen wie unten angenommen.
- **Level 12**: Die Wegsuche der Kabel drehte sich wegen gerundeter Kosten im Kreis (auf dem Mac 29 s). Behoben: 0,1 s.
- **Laden und Wechsel**: Es waren vor allem die Shader. Sie werden jetzt nebeneinander übersetzt und nach einem Level behalten.
- Die Spalte „Zeichnen ms“ jener Fassung (18–51 ms) war falsch: Sie zählte die Wartezeit von bis zu drei Bildern mit. Der
  Messlauf zeigt jetzt „Grafik ms“, die Zeit, in der die Grafikkarte je Bild wirklich arbeitet (Zeitstempel), und in einer
  zweiten Tabelle, woraus die Ladezeit besteht.

Zweiter Lauf, 21:41 Uhr, Fassung c78879090189, Chrome auf demselben iPad:

| Raum | Laden s | Wechsel s | Bilder/s | 1 % schlechteste | längstes ms | GPU ms | Speicher MB |
|---|---|---|---|---|---|---|---|
| Werkstatt, Level 4 | 22,7 | 0,1 | 51 | 41 | 25 | 19,2 bei ×0,78 | 208 |
| Dachboden, Level 7 | 2,5 | 2,3 | 53 | 42 | 26 | 18,1 bei ×0,70 | 196 |
| Küche, Level 12 | 5,3 | 2,5 | 45 | 4 | 1.323 | 21,5 bei ×0,62 | 190 |
| Labor, Level 13 | 12,9 | 3,5 | 37 | 29 | 36 | 26,7 | 279 |
| Sternwarte, Level 19 | 4,0 | 0,3 | 35 | 28 | 36 | 27,9 | 272 |

- Level 12 startet, kein Grafikverlust, kein Neuladen. Zu langsam ist die Grafikkarte. Dreieckszahlen und Kompression der
  Räume waren fast dieselben wie in der schnelleren Fassung davor.
- Die Werte von Werkstatt und Dachboden sind zu schlecht: Jener Messlauf wartete nach dem Neuanfang nur 1,5 s auf den Service
  Worker, und so kamen während der Messung alle 164 MB. Jetzt lädt er vorher alles und währenddessen nichts.
- Die App vom Home-Bildschirm hat nicht mehr Bildpunkte als der Browser: Beides ist auf 3,15 Mio. gedeckelt (2195 × 1434 und
  2049 × 1536).

Dritter und vierter Lauf, 26.12.2026, 08:41 und 08:46 Uhr, Fassung df2313b2da22, als App vom Home-Bildschirm. Hier der dritte;
im Labor hat dabei jemand die Ansicht gedreht:

| Raum | Laden s | Wechsel s | Bilder/s | 1 % schlechteste | längstes ms | GPU ms | Speicher MB |
|---|---|---|---|---|---|---|---|
| Werkstatt, Level 4 | 2,1 | 0,1 | 60 | 44 | 35 | 9,6 | 284 |
| Dachboden, Level 7 | 1,5 | 0,2 | 60 | 54 | 20 | 10,8 | 295 |
| Küche, Level 12 | 2,0 | 0,3 | 60 | 47 | 28 | 10,2 bei ×0,88 | 284 |
| Labor, Level 13 | 1,9 | 0,4 | 60 | 29 | 113 | 10,2 bei ×0,88 | 308 |
| Sternwarte, Level 19 (Sparstufe 1) | 2,5 | 0,5 | 60 | 35 | 51 | 9,8 | 247 |

- Aufblenden: längstes Bild 17 bis 35 ms in beiden Läufen. Scharfe Texturen kosten keine messbare Grafikzeit.
- **Die Grafik ging fünfmal verloren**, je einmal in Werkstatt (Teile laden) und Sternwarte (Shader vorbereiten), einmal 13 s
  nach dem Ende des dritten Laufs, einmal gleich nach dem Neustart zum vierten Lauf, einmal in der Küche (Shader vorbereiten). Zwei
  davon stehen nicht in den Messwerten. Der vierte Lauf begann schon in Sparstufe 2 (1449 × 1086), seine Werte gelten nur dafür.
- **Ursache (Systemprotokoll des iPads): iPadOS erlaubt dem Prozess `com.apple.WebKit.GPU` nur 300 MB** („ActiveSoft 300 MB“) und
  beendet ihn, wenn er darüber liegt und das System Speicher braucht (`killing_highwater_process`, bei 292 bis 326 MB). Es gibt
  dann keinen Absturzbericht. In WebKit 7624 (Safari 26) meldet die Seite dafür „destroyed“, weil die offene Anfrage mit dem
  Standardwert beantwortet wird. Das Spiel ruft `device.destroy()` nirgends auf. Um 250 MB warnt das System den Prozess
  bereits; das geschah in beiden Läufen ständig. Ohne Speichernot überlebt er auch mehr, ein Lauf ohne Verlust beweist also
  nichts. Was in diesem Prozess liegt und was nicht, steht im nächsten Abschnitt.
- „2 Shader fehlen in der Aufnahme: Tischschatten“ stand nur in Läufen mit Sparstufe: Dort nahm der Tischschatten weniger Proben,
  und das änderte den Shadertext. Das iPad übersetzte also neu, wenn der Speicher knapp war. Die Zahl der Proben bleibt jetzt gleich.

Siebter Lauf, 28.12.2026, 15:08 Uhr, Fassung 537213364bcc, als App, ohne Aufnahme daneben, sonst dieselben Maschinen wie im sechsten Lauf:

| Raum | Laden s | Wechsel s | Bilder/s | 1 % schlechteste | längstes ms | Aufblenden ms | JavaScript ms, höchstens | GPU ms im Lauf | Speicher MB |
|---|---|---|---|---|---|---|---|---|---|
| Werkstatt, Level 30 | 3,1 | 0,2 | 60 | 53 | 25 | 27 | 6,2, 24 | 9,6 bei ×1,00 | 290 |
| Dachboden, Level 39 | 2,2 | 0,2 | 60 | 59 | 17 | 18 | 4,6, 11 | 9,6 bei ×1,00 | 306 |
| Küche, Level 100 | 3,0 | 0,3 | 60 | 53 | 22 | 21 | 6,7, 16 | 10,4 bei ×1,00 | 315 |
| Labor, Level 13 | 2,2 | 0,6 | 60 | 48 | 33 | 31 | 5,1, 29 | 12,5 bei ×1,00 | 343 |
| Sternwarte, Level 120 | 2,8 | 0,4 | 60 | 38 | 29 | 17 | 7,8, 27 | 11,5 bei ×0,88 | 323 |

- **Ziel erreicht** (55 B/s, kein Bild über 50 ms), obwohl der Messlauf jetzt strenger zählt: kein einziger Eintrag unter „Ruckler“, kein Grafikverlust,
  kein Neuladen. „Alles stand“ ist beim Aufblenden überall 0, iPadOS hat die App dort also nicht angehalten.
- **Wie viel davon die neue Fassung ist und wie viel das kühlere iPad, trennt der Vergleich nicht.** Am Vormittag war es heiß, und `xctrace` lief mit; auch die
  Grafikkarte, an deren Arbeit sich nichts geändert hat, war jetzt schneller. Offen bleibt, wie es auf einem heißen iPad nach längerem Spielen aussieht.

- **Drei Minuten nach diesem Lauf, um 15:14 Uhr, beendete iPadOS beim Spielen den GPU-Prozess** (`JetsamEvent-2026-12-28-151759.ips`, Grund `highwater`,
  310 MB; damit fiel auch der Ton einige Sekunden aus). Die Seite hatte 1971 MB, höchstens 2054, das iPad (3,7 GB) warf in dieser Lage 863 Prozesse hinaus, und alles
  ruckelte. Ursache und Abhilfe: „Seitenwechsel“ im nächsten Abschnitt. Nach dem Neustart der App lagen Seite und GPU-Prozess, fast ohne Spielen,
  zweimal drei Minuten lang bei 920 bis 980 und 126 bis 132 MB.

Sechster Lauf, 28.12.2026, 11:04 Uhr, Fassung 882705da2b7c, als App, am Kabel und mit `ipad-speicher.ts` daneben. Gemessen wird je Raum die größte Maschine,
seit Band 2 also schwerere als vorher:

| Raum | Laden s | Wechsel s | Bilder/s | 1 % schlechteste | längstes ms | Aufblenden ms | JavaScript ms, höchstens | GPU ms im Lauf | Speicher MB |
|---|---|---|---|---|---|---|---|---|---|
| Werkstatt, Level 30 | 3,4 | 0,2 | 59 | 27 | 64 | 24 | 7,5, 39 | 12,9 bei ×1,00 | 290 |
| Dachboden, Level 39 | 2,6 | 0,3 | 59 | 30 | 38 | 121 | 6,2, 28 | 13,4 bei ×1,00 | 306 |
| Küche, Level 100 | 6,0 | 0,7 | 57 | 20 | 98 | 54 | 9,2, 60 | 13,3 bei ×1,00 | 315 |
| Labor, Level 13 | 3,2 | 0,7 | 59 | 33 | 38 | 37 | 6,1, 17 | 14,0 bei ×0,88 | 317 |
| Sternwarte, Level 120 | 5,2 | 1,0 | 50 | 13 | 143 | 95 | 12,0, 77 | 13,9 bei ×0,78 | 304 |

- **Der GPU-Prozess blieb unter der Warnung:** 114 MiB vor dem Lauf, darin 160 bis 210, Spitze 217, keine Sekunde über 240. Kein Grafikverlust, kein Neuladen.
  Die Seite selbst wuchs von 0,8 auf 1,3 bis 1,6 GiB, Spitze 1,84 (1888 MiB). Freies Spielen über längere Zeit ist noch nicht aufgezeichnet.
- **Das iPad war heiß:** Wärmestufe „Serious“ über die ganze Aufnahme, iPadOS drosselt dann. Bildraten und Ladezeiten sind deshalb nicht mit dem
  fünften Lauf zu vergleichen, dessen Wärmestufe niemand kennt.
- Die Verbindung am Kabel schläft ein, dann meldet `ipad-speicher.ts` „Kein iPad verbunden“. `xcrun devicectl device info details --device <Name>`
  weckt sie. Das Sichern der Aufnahme dauerte bei stark belastetem Mac 32 Minuten für 4,4 Minuten Aufnahme; nicht abbrechen, die Werte stehen bis dahin nur im Speicher von `xctrace`.

Fünfter Lauf, 26.12.2026, 16:38 Uhr, Fassung e2992f45c7e0, als App vom Home-Bildschirm. Das ist die Fassung mit dem halbierten Speicher
des GPU-Prozesses:

| Raum | Laden s | Wechsel s | Bilder/s | 1 % schlechteste | längstes ms | Aufblenden ms | GPU ms in Ruhe | GPU ms im Lauf | Speicher MB | Mac bei ×1,00 |
|---|---|---|---|---|---|---|---|---|---|---|
| Werkstatt, Level 4 | 2,4 | 0,1 | 60 | 46 | 28 | 25 | 10,7 | 11,2 bei ×1,00 | 284 | 284 |
| Dachboden, Level 7 | 1,7 | 0,2 | 60 | 46 | 30 | 19 | 11,4 | 9,7 bei ×0,88 | 269 | 295 |
| Küche, Level 12 | 2,2 | 0,2 | 60 | 39 | 35 | 25 | 10,5 | 12,5 bei ×0,62 | 239 | 309 |
| Labor, Level 13 | 2,0 | 0,6 | 60 | 49 | 34 | 32 | 12,0 | 12,6 bei ×0,70 | 278 | 336 |
| Sternwarte, Level 19 | 2,1 | 0,3 | 60 | 42 | 39 | 17 | 11,5 | 15,1 bei ×0,62 | 258 | 328 |

- **Der Speicherfehler ist damit nicht behoben.** Gut eine Stunde nach diesem Lauf, um 17:47:43 Uhr, beendete iPadOS den GPU-Prozess beim Spielen
  (Bericht `JetsamEvent-2026-12-26-174743.ips`, Grund `highwater`): **392 MB, Höchstwert 397**, davon 106 komprimiert; die Seite hatte 887, höchstens
  1020. Beide Prozesse liefen rund 20 Minuten, gespielt wurden mehrere Levels, zuletzt Level 4. Sehr wahrscheinlich war es diese Fassung,
  bestätigt ist das nicht. Die Mac-Werte ohne Treiberblock (rund 205) sagen für das iPad also nichts Verlässliches. Auf dem Mac nachgespielt,
  wuchs der Prozess um rund 10 MB je Minute; Ursache und Abhilfe stehen im nächsten Abschnitt.
- Im Lauf selbst: kein Grafikverlust, kein Neuladen, Sparstufe 0. Im dritten und vierten Lauf am Morgen ging die Grafik noch fünfmal verloren.
  **Ein einzelner Lauf ist kein Beweis:** Ohne Speichernot lässt iPadOS den Prozess auch über 300 MB leben. Sicherer wäre
  das Systemprotokoll eines solchen Laufs ohne `MemoryPressure`-Zeilen von `com.apple.WebKit.GPU`; für diesen Lauf liegt keins vor.
- Höchstens 18 Shadermodule und 10 offene Befehlspuffer zugleich, wie auf dem Mac (WebKit: 20 und 10).
- **Speicher MB hängt an der Auflösung im Augenblick des Ablesens.** Die letzte Spalte ist derselbe Messlauf im WebKit des Mac, wo die
  Regelung nie herunterging. Der Unterschied ist die Kantenglättung: Safari 26 kennt `TRANSIENT_ATTACHMENT` nicht, also liegen ihre
  Zwischenbilder dort im Speicher, 101 MB bei 2049 × 1536 (4 Proben zu 8 Byte), 39 bei ×0,62. Chrome auf dem Mac legt sie nicht an und zeigte
  deshalb zuerst 31 bis 100 MB weniger als das iPad; `mac.ts` verschweigt ihm das Merkmal jetzt, wie es `speicher.ts` schon immer tat.
  Für den GPU-Prozess ändert das wenig: Mit und ohne Merkmal lag seine Spitze bei 178 und 181 gegen 187 und 204 MB (`--transient`, je zwei
  Läufe, übliche Streuung), der Prozess der Seite im Lauf dagegen im Mittel um 103 MB höher. Die Mac-Werte unten sind also nicht zu günstig,
  jedenfalls nicht deswegen.
- Der Texturvergleich im Labor zeigte 337,5 / 292,3 / 323,5 / 292,3 MB, der Mac aufs Zehntel dasselbe. **Von den Texturen bleibt nichts liegen:** Sternwarte und
  Labor zweimal im Wechsel ergibt jedes Mal denselben Wert. Von den 14 MB zwischen erstem und drittem Durchgang sind 11 die beiden
  Rauchbilder, die mit dem Raum gehen und erst mit dem nächsten Effekt wiederkommen, der Rest Wandbild und Bleche, die beim erneuten Laden außerhalb
  des Bildes liegen. Am Morgen waren es weniger
  (erster Durchgang 263 und 246), weil die Auflösung nach den Verlusten kleiner war: Sparstufe 1 spart nachgemessen 55 MB, Sparstufe 2 81. Der Rest
  dürfte daran liegen, dass nach dem Neuladen noch wenige Bauteile im Speicher waren.
- Was im Lauf des Spiels zunimmt, sind die Modelle der Bauteile: Sie bleiben absichtlich da, damit ein Levelwechsel nicht lädt. Nach allen 20 Levels sind es
  49 MB mehr als beim ersten Öffnen des Labors (354 statt 305), nach der zweiten Runde genauso viel.

## Speicher des GPU-Prozesses

iPadOS warnt `com.apple.WebKit.GPU` bei 240 MB und beendet ihn über 300 MB (gezählt in Einheiten von 2²⁰ Byte). Keine Seite kann
fragen, wie groß er ist. Gemessen ist das Folgende am 26.12.2026 auf dem **Mac** (M4 Pro, WebKit von macOS 27.0.1). **Dass es auf
dem iPad genauso ist, ist eine Schlussfolgerung**: Im Systemprotokoll des iPads waren bei den Warnungen nur 98 bis 150 von rund
250 MB im Arbeitsspeicher, der Rest ausgelagert. Das passt zu Shadern und nicht zu Texturen. Beweisen kann es nur ein Lauf ohne
`MemoryPressure`-Zeilen auf dem Gerät.

**Zählt nicht zum GPU-Prozess, sondern zur Seite:** Texturen, Lightmaps, Zwischenbilder, Kantenglättung, Leinwand und Puffer. 256 MB
Texturen zusätzlich ließen ihn unverändert. Kleinere Texturen (`SATZ = 'klein'`) helfen gegen diese Grenze also nicht.

**Zählt dazu:**

| Was | Wie viel | Was dagegen getan ist |
|---|---|---|
| Shadermodule | 0,65 MB je Stück, bis JavaScript aufräumt, auch wenn die Pipeline längst fertig ist. Je Raum blieben beim Vorbereiten rund 180 liegen | Vorbereitet wird in einem Worker, der nach je 12 Pipelines endet (`engine-prepare.ts`); im Spiel entsteht ein Modul erst, wenn es gebraucht wird, und wird dann aufgeräumt (`engine-rehearsal.ts`) |
| **Ansichten von Texturen (`GPUTextureView`)** | **wächst mit der Spielzeit:** WebKit merkt sich an jeder Ansicht jeden Befehlspuffer, der sie benutzt hat, 16 bis 20 Byte je Bild, und vergisst das nie. Bei rund 150 Ansichten je Bild sind das 10 MB je Minute | Jede Ansicht wird nach 1000 bis 2000 Bildern durch eine neue ersetzt, mit den Bindungen, in denen sie steckt, über die Bilder verteilt (`engine-doubles.ts`). Zeitstempel haben denselben Fehler, ihr `GPUQuerySet` wird alle 2000 Bilder erneuert (`engine-clock.ts`) |
| Befehlspuffer, die die Karte noch nicht fertig hat | 1 bis 2,4 MB je Stück, egal wie wenig drin ist. Das Spiel schickte 9 bis 17 je Bild, bis zu 53 waren unterwegs | Alle Durchgänge eines Bildes gehen in einen (`engine-submit.ts`), und er geht möglichst erst hinaus, wenn die Karte mit dem vorigen fertig ist. Laden, Himmelsspiegelung und Tischmasken warten zwischendurch (`settled()`) |
| Geometriepuffer der Karte | 60 bis 120 MB, rund 100 je Million Dreiecke, wächst mit den sichtbaren Dreiecken und damit, ob sich zwei Bilder überlappen; streut stark. **Kommen Raum und fertiges Level in einem Bild dazu, nimmt der Treiber etwa doppelt so viel (Level 120: 169 statt 78) und gibt es nicht zurück** | Nichts Sichtbares weggelassen. Bevor ein Level sichtbar wird, kommen seine Bauteile hinter dem Vorhang in fünf Bildern dazu, das erste zeigt nur den Raum (`Engine.stepwise()`, nur Tablet, zusammen 30 bis 60 ms). Der Raum wird je Bild einmal gezeichnet und wirft keinen Schatten in die laufenden Karten. Von den Eckpunkten zu den Bildpunkten geht nichts mehr doppelt: three reichte Ort und Normale mehrfach weiter, 9 Zahlen von meist 17 rechnet jetzt der Bildpunkt aus (`engine-varyings.ts`) |
| Vorspann | rund 70 MB für Dekoder und Zwischenspeicher | Er wird nie gleichzeitig mit den Shadern geladen, siehe unten |
| Bildschirmgroße Ebenen der Oberfläche | 21 MB je Stück, beim Vorhang kurz zwei bis vier davon | Kein `filter` auf Zeichnungen: Die kräftigere Tinte steckt in den Tablet-Dateien (`zeichnung()` in `pipeline/tablet.ts`). Der Vorhang behält seine Ebene (`will-change: opacity`) |
| Symbole ohne Datei | Das Spiel fotografierte sie mitten im Betrieb nach, mit eigener Himmelsspiegelung und eigenen Shadern | Für jedes Bauteil gibt es jede Einstellung als Datei (`tools/icons.ts`); `tests/symbole.test.ts` schlägt an, wenn eine fehlt |
| Block des Grafiktreibers | auf dem Mac 115 MB ab dem ersten Dreieck, 13 bis 60 mehr durch Shader mit großen eigenen Feldern und **80 mehr, sobald etwas kopiert wird, während die Karte rechnet**: `writeBuffer`, `writeTexture`, `mapAsync`, Zeitstempel. Eine Sekunde nach der letzten Kopie sind die 80 wieder frei. Im Spiel 153 ohne Kopien, 240 mit, kurz bis 286. **Auf dem iPad nicht gemessen** | Ein Bild wird fertig gezeichnet, aber nur vorgemerkt. Danach werden die Puffer in einem Zug geschrieben und alles abgeschickt, möglichst erst, wenn die Karte ruht (`engine-submit.ts`). Zeitstempel gibt es nur im Lauf, 20 Bilder alle 6 s. `speicher.ts` zieht den Block weiterhin ab, höchstens 250; was zählt, sind die Rohwerte unten |

**Rohwerte**, also der ganze Prozess, wie iPadOS ihn zählt, in MB (2²⁰ Byte) auf dem Mac, je Minute oder Abschnitt der Mittelwert (Median):

| Ablauf | Fassung e2992f45c7e0 | jetzt |
|---|---|---|
| Lauf in Level 4, 7, 12, 13, 19 (`spiel`) | 356, 357, 387, 400, 405 | 260, 261, 264, 270, 275 |
| Level 1 bis 4, gespielt wie ein Kind, 20 Minuten | von 365 auf 602, Spitze 644 | nicht gemessen |
| Level 4, gespielt wie ein Kind, 30 Minuten | nicht gemessen | von 309 auf 328, Spitze 449 |

- **Woher der Gewinn im Lauf kommt:** Früher wurden Puffer mitten im Zeichnen beschrieben, dadurch war der große Treiberblock im Lauf die ganze
  Zeit da. Jetzt sammelt `engine-submit.ts` alles und schreibt es in einem Zug am Ende des Bildes, das spart 90 MB. Rechnet die Karte dann
  noch, wartet es zusätzlich auf sie.
- **Was das Warten bringt:** nur etwas, wenn die Karte lange braucht. Der Mac, künstlich auf 9 bis 17 ms Grafikzeit gebremst, hatte im Lauf
  den großen Block mit Warten 10 bis 26 % der Zeit, ohne 13 bis 57 %. Der Mittelwert ist gleich, die Spitzen sind seltener. Ohne
  Bremse und über 20 ms gibt es keinen Unterschied. `?abgabe=sofort` an der Adresse schaltet das Warten ab, zum Vergleichen auf dem
  iPad. Das Sammeln und das Erneuern der Ansichten bleiben dabei an; wer den alten Zustand messen will, nimmt eine alte Fassung.
- **Warten kostet keine Bilder:** Das nächste Bild wird schon gezeichnet, während die Karte noch rechnet. Kommt es dreimal kurz
  nacheinander (höchstens 120 Bilder Abstand) nicht rechtzeitig los, schaut `Submitter.judge()`, wie lange die Karte gebraucht hat:
  - Bis 16,7 ms: Die Störung kam von woanders, es wird weiter gewartet.
  - Bis 3 ms darüber: Nur hier gewinnt sofortiges Abschicken etwas. Es gilt für 600 Bilder.
  - Noch länger, oder das sofortige Abschicken half eben schon nicht: weiter warten und der Auflösung melden, dass die Karte
    überlastet ist.

  Bis 8bf2bb0f3f12 wurde in allen drei Fällen 600 bis 4800 Bilder lang sofort abgeschickt, und so lange blieb der große Block
  stehen. In WebKit auf dem Mac nachgestellt, mit künstlicher Last je Bild und fester Auflösung, je zwei Läufe:

  | Last | großer Block vorher | jetzt | Bilder/s vorher | jetzt |
  |---|---|---|---|---|
  | schwer, vorher 23 ms je Bild | 98 bis 99 % der Zeit | 6 % | 42 bis 44 | 52 bis 54 |
  | mittel | 12 bis 35 % | 0 | 60 | 60 |
  | leicht, alle 3 s eine Störung von 0,25 s | 40 bis 41 % | 0 | 58 | 58 |

  Nachgerechnet in `tests/takt.test.ts`: 60 Bilder/s bis 15,1 ms Grafikzeit bei 8,3 ms JavaScript. Dort verliert Warten bei 17 bis
  20 ms und fester Auflösung 3 bis 6 Bilder/s; mit geregelter Auflösung, wie im Spiel, höchstens eins.
- **Vorarbeit zwischen zwei Bildern** (Schatten und Shader eines gerade abgelegten Teils) schrieb mitten in die rechnende Karte. Sie läuft jetzt
  durch `Submitter.beside()` und geht mit dem nächsten Bild hinaus. Ablegen löste den großen Block vorher in 3 von 3 Versuchen aus,
  jetzt in 0 von 7. Wer außerhalb eines Bildes zeichnet oder schreibt, während gespielt wird, benutzt das auch.
- **WebKit darf auf dem Tablet kein Symbol skalieren und keinen `drop-shadow` rechnen.** Malt es ein Bild in anderer Größe, als es ist, kommt
  der große Block für gut eine Sekunde, und die Leiste wird bei fast jedem Handgriff neu gemalt. Deshalb rechnet `fitted()` in
  `src/ui/sketch.ts` jedes Symbol einmal auf genau die Bildschirmpixel um, für die Hand und für das angetippte Teil mit dem Schatten darin. Sprünge
  je Versuch: aus der Leiste nehmen vorher 3 von 3, jetzt 2 von 12, beide Male beim ersten Mal nach dem Laden; über die Leiste
  3 von 3, jetzt 0 von 12; Start 4 von 4, jetzt 2 von 22, wieder nur beim ersten Mal (ohne Grafikzeit-Messung, siehe unten); Abbruch 4 von 4, jetzt 0 von 22; antippen 5 von 5, jetzt 0 von 5.
- Der Geometriespeicher springt in Level 4 zwischen 64 und 95 MB, in beiden Fassungen und ohne erkennbaren Anlass. Wer zwei Fassungen
  vergleicht, misst mehrmals.
- **Was das im langen Lauf bringt** (`kind`, Level 4, 30 Minuten, Mac):

  | | 8bf2bb0f3f12 | 2556b995e22d |
  |---|---|---|
  | Großer Block taucht auf | 288-mal, 26 % der Zeit | 105-mal, 8,5 % der Zeit |
  | davon bei Setzen, Zurücklegen, Verschieben | 162 | 1 |
  | beim Start | 96 | 94 |
  | beim Tagebuch | 20 | 7 (7-mal geöffnet) |
  | Mitte je Minute, erste und letzte | 309, 330 | 309, 328 |
  | Spitze | 466 | 449 |

- **Bleibt beim Start:** Die Grafikzeit wird bei jedem Start 20 Bilder lang gemessen (`DynamicResolution.asks`), und das Auslesen kopiert. Mit
  Messung 6 Sprünge bei 6 Starts, ohne (`&dynamik=0`) 1 bei 6. Seltener messen hieße, Überlast im Lauf später zu merken.
- **Bleibt beim Tagebuch:** Öffnen kostet jedes Mal rund 130 MB, Schließen 73 bis 90, je gut eine Sekunde. Ohne die Zeichnungen bleibt es beim
  Öffnen weg. Nicht geholfen haben (je 4 Versuche): passend verkleinerte Bilder, Leinwände mit und ohne Grafikkarte, vorab dekodierte Bilder.
- **Ganz flach ist es noch nicht:** „Malloc Small“ wächst in 30 Minuten von 17 auf 39 MB, rund 0,7 MB je Minute, in beiden Fassungen. Die
  Übergänge von `.leiste` und `.fahrt` kosten rund 85 KB je Start und Abbruch, das erklärt bei 65 Starts nur etwa 6 davon. Woher
  der Rest kommt, ist nicht gefunden.
- **Woran es nicht lag:** Puffer, Pipelines und Objekte, die auf das Aufräumen von JavaScript warten. Erzwungenes Aufräumen änderte nichts,
  Bündel (`GPURenderBundle`) und neue Bindungen mit alten Ansichten auch nicht.

Spitzen in MB auf dem Mac, ohne den Treiberblock (streng gerechnet, höchstens 250 abgezogen). Zwei Läufe derselben Fassung weichen um 20 bis
30 voneinander ab:

| Ablauf | df2313b2da22 | e2992f45c7e0 | 8bf2bb0f3f12 | 2556b995e22d |
|---|---|---|---|---|
| Größtes Level jedes Raums (`spiel`) | 404 | 213 | 205 | 209 |
| Level sofort nach dem Titelbild (`eilig`) | 416 | 205 | 198 | 211 |
| Alle Levels nacheinander (`alle`) | 470 | 206 | 193 | 207 |
| Erster Start mit Vorspann (`film`) | 407 | 219 | 224 | 220 |
| Grafikverlust und Neuaufbau (`verlust`) | 480 | 255 bis 262 (sechs Läufe) | 246 | 231 bis 260 (vier Läufe) |
| „Gerät messen“ (`messlauf`) | 505 | 163 | 181 | 209 |

- **Nach einem Grafikverlust (behoben am 28.12.2026):** Das Spiel brauchte danach dauerhaft rund 100 MB mehr. Es blieb nichts Altes liegen: Ein
  frischer Browser, der das Level ohne Titelbild öffnete, sprang genauso. Der Grund war das erste Bild mit Raum und fertigem Level zugleich, siehe
  „Geometriepuffer der Karte“. Mit `Engine.stepwise()`, Spitze nach dem Verlust und beim direkten Öffnen:

  | Level | vorher | jetzt |
  |---|---|---|
  | 120, `verlust` | 275, 293, 298 | 180, 180, 183 |
  | 120, `direkt` | 252 | 189 |
  | 68, `direkt` | 247 | 189 |
  | 19, `direkt` | 233 | 163 |
  | 13, `direkt` | 203 | 164 |
  | 12, `direkt` | 196 | 162 |
  | 7, `direkt` | 180 bis 192 | 144 bis 176 |
  | 4, `direkt` | 180 | 178 |

  `--nur direkt --level 120` öffnet ein Level ohne Titelbild in einem frischen Browser und ist schneller als `verlust`. `--dazu <datei>` führt vor dem
  Spiel eigenes JavaScript in der Seite aus, etwa um Dreiecke je Abgabe zu zählen.
- **Vorspann beim ersten Start:** Hinter „Eintreten“ werden die Shader der übrigen Räume vorbereitet. Erst wenn sie fertig sind,
  wird der Film geöffnet; wer früher eintritt, hält die Shader an, und der Film kommt aus dem Speicher des Geräts, wo er
  da schon liegt. Hinter dem Film wird vom ersten Bild an nichts gezeichnet, und geladen oder vorbereitet wird erst wieder,
  wenn er ganz aus dem Speicher ist (`projector` in `src/ui/app.ts`, `open()` in `src/main.ts`).
- **Seitenwechsel** (Spiel → „Gerät messen“ → Spiel, auch jedes Neuladen): Alle Seiten der App laufen in denselben zwei Prozessen, und WebKit räumte die
  alte nicht weg. Zwei Ursachen, zwei Abhilfen:
  - Die Grafik einer verlassenen Seite blieb bis zu irgendeiner Speicherbereinigung stehen, rund 350 MB bei der Seite und alles im GPU-Prozess.
    `Engine.leave()` gibt sie bei `pagehide` selbst frei: erst alle Texturen und Puffer, dann das Gerät, dann `renderer.dispose()`. Ohne das letzte hielten
    Bindungen und Ansichten noch 242 von 375 MB fest, danach sind es 74.
  - Nach `location.assign()` hob WebKit die ganze alte Seite für den Zurück-Knopf auf. **Zwischen Seiten des Spiels deshalb nur `location.replace()`.**

  Fünf Seiten nacheinander, Mac: GPU-Prozess höchstens 229 statt 403 MB, die Seite zwischen 670 und 900 statt bis 1190.
  `speicher.ts --nur wechsel` prüft das und schreibt dazu, woraus der Speicher der Seite besteht. Ausgeliefert seit 28.12.2026, 18:45, als `f8aecee476b9`.
- **Tagebuch (Absturz am 28.12.2026, 22:09, beim Wechsel der Bände, Fassung `176c57d4d5a9`):** Einen Bericht von iPadOS genau dazu gibt es nicht. Um 22:11 lief
  dort aber ein neuer Grafikprozess, der später gestartet war als die Seite; vermutlich wurde der alte beendet. Auf dem Mac ließ sich der Absturz nicht nachstellen.
  Gefunden und behoben sind drei Lasten, die dabei zusammenkamen:
  - Hinter dem Buch lief die 3D-Szene weiter. Auf dem Tablet steht sie jetzt samt Lauf und Effekttönen still, solange das Buch offen ist (`App.halted`).
  - Die Shader der übrigen Räume wurden ausgerechnet dann vorbereitet, wenn das Buch offen war (nach jeder neuen Fassung wirklich übersetzt). Jetzt
    nur noch auf dem Titelbild, bei der Ergebniskarte, bei Einstellungen und Briefen.
  - Beim Umblättern lagen dieselben Zeichnungen doppelt da, und sie waren größer als gezeigt. Jetzt wandert der Inhalt der Seiten (`pass()` in `journal.ts`),
    und die Dateien sind so groß wie die Anzeige: Räume und Etappen 1400 statt 2400 Punkte breit (ausgepackt 3,9 statt 11,5 MB), Levels 1–20 880 statt 1200.

  `speicher.ts --nur tagebuch`, ganzer Grafikprozess auf dem Mac: beim Bandwechsel vorher 381 bis 397 MB durchgehend, jetzt 371 bis 383 und nach rund zehn Sekunden
  332 bis 351. Der Sprung um rund 100 MB, sobald überhaupt Zeichnungen erscheinen, bleibt. Auch ohne Mischmodus, ohne Einblenden und mit eigenen Ebenen je Bild war er da.
- **Seite erneuern (Absturz am 01.01.2027, 10:51, beim Wechsel von Level 66 zu 67, Fassung `a21c05a43d16`):** Laut Systemprotokoll beendete iPadOS den
  Grafikprozess bei 300,3 MB (`ActiveSoft 300 MB`, dann `highwater`), gut eine Sekunde nach dem Öffnen. Gewarnt hatte es ihn erst ab 10:49, bei 234 bis 248 MB. Die Seite war seit
  dem Vorabend offen und rund 137 Minuten bespielt; der Prozess wuchs langsam, und der Levelwechsel gab den Rest. In einer frischen Seite braucht derselbe Wechsel höchstens 209 (Mac).
  - **Auf dem iPad nachgemessen** (Level 66 im Zeitraffer gestartet und abgebrochen, 118-mal in 3 Minuten): Der Grafikprozess wächst dabei von rund 172 auf 210 MB, die Seite von 700 auf 790.
    Eine neue Seite bringt den Grafikprozess auf 164 zurück, danach wächst er wieder gleich schnell.
  - **Es liegt nicht an der Oberfläche:** Ohne jede CSS-Bewegung wuchs er genauso (185 auf 230). Auf dem Mac sah es erst nach der Teileleiste aus, aber dort streuen gleiche Läufe zwischen
    0 und 60 MB, erst recht, wenn etwas anderes die Grafikkarte benutzt. Solche Vergleiche nur mit mehreren Läufen je Variante und freier Karte glauben.
  - **Es liegt auch nicht am Spiel:** Nach je 20 Starts und erzwungenem Aufräumen gibt es in Chrome keinen Puffer, keine Textur, keine Bindung und keine Geometrie mehr als vorher. Der Rest
    bleibt demnach in WebKit liegen; was es ist, steht nicht fest. Nur das Ende der Seite gibt es frei.
  - **Abhilfe** (`src/app/abnutzung.ts`, nur WebKit auf dem Tablet): Nach 100 Starts oder 45 Minuten öffnet das nächste Level in einer neuen Seite. Nach einer Pause im Hintergrund ab 5 Minuten
    reicht ein Drittel davon, und wer bei einem einzigen Level bleibt, bekommt sie nach dem Doppelten zwischen zwei Starts. Der Aufbau bleibt, es zählt nicht als Absturz und sieht aus wie ein
    Zimmerwechsel. Nur der Ton wartet danach auf die nächste Berührung. `?frisch=0` schaltet es ab, `speicher.ts` misst damit. Prüfung: `ui-test.ts --nur erneuern`. Ausgeliefert seit 01.01.2027, 16:25, als `154679a64aa5`.
- **Unfallprotokoll** (`src/app/vorfall.ts`): Geht die Grafik verloren oder war die Seite plötzlich weg, schickt das Spiel seine letzten 40 Schritte (Level, Start, Seiten im
  Tagebuch) mit Uhrzeit, Fassung und Speicherzahlen an den Rechner, von dem es kommt. Es landet bei den Messungen in `dist-heimnetz/messungen/`, erkennbar am Feld `vorfall`. Höchstens
  zwanzig am Tag, nichts Persönliches, kein fremder Server.
- `npx tsx tools/ipad/speicher.ts` misst das für jede Phase, **vor jeder Auslieferung laufen lassen**. Die Levels kommen aus `LEVELS`; `--etappe 3`
  oder `--level 41,44` spielt nur diese, `--entwurf` nimmt statt des Baus die Quellen mit allen Entwürfen (Dev-Server mit `?entwurf`). `--aufstellung` zeigt,
  woraus der Speicher besteht, `--nur dauer` spielt alle Levels dreimal und zeigt, ob etwas wächst. Bildschirm wach lassen.
- **`--nur kind --minuten 30 --level 4`** spielt wie ein Kind: ziehen, drehen, starten, abbrechen, Tagebuch. Es druckt die Rohwerte je Minute und je
  Handgriff. Wer an `src/render/` etwas ändert, das je Bild neue Objekte braucht, lässt es laufen: Der Wert muss flach bleiben.
- **Direkt auf dem iPad messen:** `npx tsx tools/ipad/ipad-speicher.ts` zeichnet mit Apples Instruments auf, wie groß GPU-Prozess und Seite über die Zeit
  sind, roh und ohne Abzug, und endet mit Strg-C oder nach `--minuten 30`. Das iPad muss am Kabel hängen, entsperrt sein und den
  Entwicklermodus an haben; über WLAN geht es nicht. Ergebnis mit Bild in `pipeline/cache/ipad/geraet/`. Die Aufnahme kennt alle Prozesse des
  Geräts, deshalb wird sie sofort gelöscht, und nur `com.apple.WebKit.*` bleibt. Es wird einmal je Sekunde gemessen, kürzere Spitzen können fehlen. **Kurz halten:** 7,5 Minuten unter Last waren 26 GB,
  und `xctrace` brauchte danach 27 Minuten, bis das Ergebnis da war. Lieber wenige Sekunden vor und nach dem Versuch. Während einer Aufnahme kein `devicectl` benutzen, das trennt die Verbindung.
- „Gerät messen“ kennt den Prozess nicht, aber was ihn füllt: Es zeigt je Raum die meisten gleichzeitig offenen Befehlspuffer (rot
  ab 17) und Shadermodule (rot ab 41).
- Wer die Oberfläche ändert: `filter`, `backdrop-filter`, Blenden über den ganzen Bildschirm und Bilder, die nicht genau in ihrer Größe gezeigt
  werden, danach mit `speicher.ts --nur spiel` oder `--nur kind` messen. Das Testfenster ist unsichtbar und stumm, `WPD_SICHTBAR=1` zeigt es.
  `?stumm` an der Adresse schaltet nur die Systemstimme ab.
- Wer etwas Neues zeichnet: nie viele `submit()` nacheinander ohne `settled()` dazwischen, keine Shadermodule behalten, während des Spielens nichts
  in Texturen schreiben und nichts zurücklesen (hält den Treiberblock groß).

## Rechenzeit je Bild und Ruckler

Große Maschinen aus Band 2 kosten in Level 120 rund 480 Zeichenbefehle je Bild. Das JavaScript dafür dauert auf dem heißen iPad etwa
2,5-mal so lange wie in WebKit auf dem Mac. Untersucht am 28.12.2026 nach dem sechsten Lauf oben, gemessen in WebKit auf dem Mac und in
Chrome mit vierfach gebremstem Prozessor:

| Level 120 | vorher | nachher |
|---|---|---|
| JavaScript je Bild im Lauf, WebKit | 4,8 ms | 3,8 ms |
| Hauptthread je Bild belegt, WebKit, mit allem außerhalb des Zeichnens | 6,1 ms | 5,5 ms |
| JavaScript je Bild im Lauf, Chrome gebremst | 12,6 ms | 9,4 ms |
| Lange Speicherbereinigungen in 12 s Lauf, WebKit | 6 bis 8 zu je 10 bis 16 ms | 3 bis 4, gleich lang |
| `session.start()`, WebKit | 7,7 ms | 1,0 ms |
| Start und erstes Bild einer frischen Seite, Chrome gebremst | 178 ms | 37 ms |

- **three fragt je Gegenstand nach, ob sich etwas geändert hat**, und fast immer ist die Antwort nein. `engine-lean.ts` beantwortet das über
  Versionsnummern. Es kennt das Innere von three r188 und tut bei jeder anderen Fassung nichts; `tests/lean.test.ts` wird dann rot.
  Der Test lässt das echte three auf einer erfundenen Grafikkarte zeichnen und vergleicht jeden Befehl mit und ohne die Abkürzungen.
- **Die Welt des Laufs entsteht in Ruhe**, 0,8 s nach der letzten Änderung (`Session.prepare`), nicht erst beim Druck auf den Startknopf. Beim
  ersten Mal wird eine Welt zur Probe einen Schritt gerechnet, weil der Browser die Physik erst dann übersetzt.
- **Lange Bereinigungen kann das Spiel nicht verhindern, nur seltener machen:** Sie richten sich danach, wie viel über mehrere Bilder am Leben
  bleibt, und halten die Seite in WebKit ganz an. In Code, der je Bild läuft, also keine Listen, Vektoren und Funktionen neu anlegen.
- Neue Ansichten einer Textur verteilt `engine-doubles.ts` auf mehrere Bilder, höchstens 12 Gruppen je Bild. Vorher waren es über 200 auf einmal.
- **Der Messlauf ließ bis `882705da2b7c` das erste Bild des Laufs weg**, deshalb steht im sechsten Lauf beim Startruckler „JavaScript 0“. Jetzt zählt es mit,
  samt `session.start()`; „längstes ms“ und „1 %“ sind also strenger als vorher.
- Ausgeliefert seit 28.12.2026, 14:55, als Fassung `537213364bcc`. Auf dem Mac hält der Messlauf in allen fünf Räumen 60 B/s, im Lauf und beim
  Aufblenden dauert kein Bild über 20 ms (in Ruhe einmal 50, Level 30).
  Auf dem iPad bestätigt es der siebte Lauf.
- **Woran ein langes Bild lag, sagt jetzt der `Klopfer`** in `messlauf.ts`, ein zweiter Faden, der alle 8 ms an die Seite klopft. „Seite stand“ groß und
  „Rechnen“ klein: Speicherbereinigung des Browsers. „Alles stand“ groß: iPadOS hat die ganze App angehalten. Beide klein: Es war die Grafikkarte.

### Beim Bauen

Rückmeldung vom 28.12.2026: Gezogene Teile hinkten dem Zeiger hinterher. In Level 100 dauerte ein Rasterschritt beim Verschieben fast 400 ms, das meiste davon
für die Kabel, die alle neu verlegt wurden. Abstand zum Zeiger bei 700 Pixeln je Sekunde, Chrome gebremst: Level 30 102 → 3 Pixel, Level 100 208 → 6, Level 120 231 → 16.

- **Beim Ziehen baut nichts die Welt neu:** `Session.show()` verschiebt das Teil in der gezeigten Welt, `Bench` baut erst beim Ablegen oder nach 150 ms Ruhe.
  Was in dieser Zeit je Bild läuft, muss unter 1 ms bleiben. Prüfung: `ui-test.ts --nur ziehen`.
- `App.hand()` liest den Zeiger **vor** dem Zeichnen, `App.frame()` setzt die Oberfläche danach. In Bewegung folgt das Teil ohne Raster und mit 34 ms
  Vorhersage (`src/ui/glide.ts`), in Ruhe gleitet es auf seinen Platz.
- Offen: Das Zurückhalten der Bilder (`engine-submit.ts`) kostet dabei noch 8 bis 15 ms. Der Eilmodus springt öfter an als früher; was das im
  GPU-Prozess ausmacht, ist auf dem iPad nicht gemessen. Auf dem Mac nichts: `--nur kind --level 30,100,120`, vorher und nachher Mitte 340 bis 360, Spitze 479 und 486 MB roh.
- **Wer nachdenkt, bekommt 30 Bilder je Sekunde** (`main.ts`, nur Tablet): 3 s nach der letzten Berührung, solange nichts läuft, fliegt oder
  aufblendet. Das iPad meldete vorher 70 % Rechenzeit eines Kerns im Mittel und wurde heiß; dann drosselt iPadOS. Ob es jetzt kühler bleibt, ist nicht gemessen.

## Im Heimnetz spielen

Öffentlich spielbar ist es über GitHub Pages (`docs/VEROEFFENTLICHEN.md`). Zum Entwickeln und Messen liefert der eigene Rechner es im Heimnetz
aus. Die Adressen dort sind Sache jedes Rechners und stehen nicht im Git: `docs/HEIMNETZ.local.md`.

```bash
npm run heimnetz -- --bauen               # frisch bauen und ausliefern
npm run heimnetz -- --bauen --nur-bauen   # nur die ausgelieferte Kopie ersetzen, der laufende Server nimmt sie sofort
# besser: erst prüfen, dann genau diesen Stand ausliefern (andere Threads ändern laufend Dateien)
npx tsx tools/ipad/mac.ts && npm run heimnetz -- --aus pipeline/cache/ipad/mac --nur-bauen
```

- Einrichten (einmal, in Safari auf dem iPad): `http://<rechner>.local:8480`. Spiel: `https://<rechner>.local:8443/`, Messlauf:
  `…:8443/?messlauf`
- Bequemer über Tailscale, dann ist kein Zertifikat zu installieren: `tailscale serve --bg --https=8444 https+insecure://127.0.0.1:8443`,
  abschalten mit `tailscale serve --https=8444 off`. Android löst `.local` bei aktivem VPN nicht auf und braucht diesen Weg. Eigene
  Adresse heißt eigener Spielstand.
- WebGPU und Service Worker gibt es nur über https. Deshalb stellt `tools/heimnetz.ts` ein eigenes Zertifikat aus, dem das
  iPad einmal vertrauen muss. Der Schlüssel der Ausstellerin wird sofort gelöscht. Gültig bis März 2029.
- Name, Port und `dist-heimnetz/zertifikat/` bleiben, wie sie sind: Der Spielstand hängt an der Adresse.
- Beantwortet werden nur private Adressen. Der Mac wird nur zum Laden und für neue Versionen gebraucht.
- Der Server schickt komprimiert (Brotli, etwa ein Drittel weniger) und spricht HTTP/2. Die komprimierten Kopien entstehen
  beim Ausliefern in `spiel/.br/`. `--port 9443 --ordner <ordner>` startet einen zweiten Server zum Ausprobieren.
- Ergebnisse des Messlaufs schickt die Seite von selbst nach `dist-heimnetz/messungen/*.json`.
- Spielt ein Gerät eine alte Fassung: `…/neu` öffnen (bei Fassungen vor dem 25.12.2026 abends `…/dateien.json`). Die Seite
  entfernt Service Worker und gespeicherte Dateien, nicht den Spielstand.
- Ausgeliefert wird nur, was im Tablet-Modus geprüft ist, nicht jeder Zwischenstand. Reihenfolge:
  1. Bei einer neuen Etappe zuerst `GELIEFERT` in `src/levels/index.ts` erhöhen (nur der Koordinator).
  2. `npm run tablet`
  3. `npx tsx tools/shader-aufnahme.ts --pruefen --schnell`. Meldet es etwas, neu aufnehmen: ohne Zusätze alles, mit `--etappe 3` nur
     die neue Etappe. **Pflicht nach jedem neuen Teil und jedem neuen Effekt** (Wasser, wandernder Lichtstrahl), sonst ruckelt das iPad
     beim ersten Mal. Wer ein Material eines alten Teils ändert, muss auch die Räume neu aufnehmen, und zwar vor den Etappen: Die
     enthalten nur, was kein Raum hat. Wo sich nichts geändert hat, bleibt die Datei, wie sie ist, und niemand lädt sie noch einmal.
     Stand der Entwürfe am 27.12.2026: Etappe 1, 2 und 4 brauchen keinen neuen Shader, Etappe 3 neun (Wasser, Blüten; 0,23 MB).
  4. `npx tsx tools/ipad/mac.ts` schlägt fehl, wenn ein ausgeliefertes Teil in keiner Aufnahme steht, wenn die Grafikkarte einen Shader
     bekommt, den die Aufnahme nicht kennt, oder wenn die erste Ladung gewachsen ist.
  5. `npx tsx tools/ipad/speicher.ts` (dabei auch der Messlauf in WebKit), für die neue Etappe dazu `--nur spiel --etappe 3`.
  6. `npm run heimnetz -- --aus pipeline/cache/ipad/mac --nur-bauen`

## Aufbau

- `src/game/geraet.ts`: `geraet(): 'tablet' | 'rechner'` (iPadOS meldet sich als Macintosh; `maxTouchPoints > 1` zählt)
  und `datei(pfad)`, das auf dem Tablet `tablet/<pfad>` liefert, wenn es diese Datei gibt. Testen: `?geraet=tablet`.
- `public/tablet/…` spiegelt die Pfade von `public/…`. Alles darin erzeugt `pipeline/tablet.*` aus den fertigen Dateien,
  nie von Hand; nur `shader/` kommt aus `tools/shader-aufnahme.ts`. Räume und Teile werden **nicht** doppelt gebaut.
- Qualitätsstufe `tablet` in `src/render/quality.ts`, auf dem Tablet voreingestellt.
- Service Worker: hält nur den Satz des eigenen Geräts vor, danach spielt alles ohne Internet.

### Einmal einrichten

- Der allererste Start (`erstesMal()` in `src/app/index.ts`) zeigt „Adeles Haus wird aufgeschlossen“ mit den fünf Zimmern.
  Geladen wird Raum für Raum (`src/app/zimmer.ts` sagt, welche Datei welcher Raum zuerst braucht), 12 Anfragen zugleich,
  höchstens 40 MB unterwegs. Kleine Dateien überholen große nur innerhalb ihres Raums, sonst nehmen die anderen Zimmer der
  Werkstatt die Leitung weg. Ist die Werkstatt fertig, kommt „Eintreten“ (bei 10 MB/s nach etwa 22 s).
- Der Rest folgt nur, wenn niemand spielt: Titelbild, offene Seite, Ergebniskarte (`ladeWenn(...)` in `src/ui/app.ts`). Im
  Level wird nichts angefragt, und was unterwegs ist, wartet.
- Die Shader aller Räume bereitet `src/app/farben.ts` bei jedem Start vor, zu denselben Zeiten. Gemerkt wird davon nichts, weil
  das System seinen Zwischenspeicher jederzeit leeren darf. Was dazugehört, steht in `public/tablet/shader/<raum>.json`; diese
  Dateien schreibt `npx tsx tools/shader-aufnahme.ts`. Vier Räume haben fast alle Shader gemeinsam, deshalb dauert der erste
  lange, das Labor noch einmal, der Rest ist schnell (`GEWICHT` in `farben.ts`). Die Räume enthalten nur, was der erste Band braucht. Jede
  Etappe hat eine eigene kleine Datei mit dem, was in keinem Raum steht. In jeder Datei steht unter `teile`, was bei der Aufnahme auf dem Tisch stand.
- Vorbereitet ist ein Shader nur, wenn sein Text Zeichen für Zeichen in der Datei steht. Jede Änderung an Material, Licht,
  Schatten oder Texturformat macht die Dateien ungültig, ohne dass etwas kaputt aussieht: Am 25.12.2026 fehlten so 36 von 95
  je Raum, und WebKit übersetzte sie erst beim Laden (6 bis 9 s). Deshalb vergleicht der Messlauf, was die Grafikkarte wirklich
  bekommt, und meldet „n Shader fehlen in der Aufnahme“; `tools/ipad/mac.ts` gilt dann als nicht bestanden.

### Band 2 im Vorrat

- Jede ausgelieferte Etappe ist eine eigene Vorratsstufe hinter den fünf Räumen (`stufeVon()` und `reihenfolge()` in
  `src/app/zimmer.ts`). Sie bringt nur Neues: Zeichnungen, Sätze, ihre Teile mit Symbolen, `etappe-NN.pak`, `reise-NN-….pak`,
  `shader/etappe-NN.json`. Zugeordnet wird nach dem Namen (`level-21…120`, `etappe-NN`, `post-NN`, `reise-NN`; `band-2`, `noch-…` und die Einbände zu Etappe 1) und nach
  `PartDef.etappe`. Wer Dateien mit anderem Namen anlegt, ergänzt die Regel, sonst landen sie in der ersten Ladung und der Test schlägt an.
- Wer noch im ersten Band ist, bekommt erst alle Räume, dann die Etappen. Wer schon im zweiten ist (laut Spielstand,
  `naechstesLevel()`), bekommt nach der Werkstatt den Raum seiner Etappe, die Etappe selbst und die folgende, dann den Rest. Shader ebenso.
- Symbole der Teile kommen seit Band 2 mit dem Raum, der das Teil zuerst braucht. Das spart in der ersten Ladung 1,7 MB und macht Platz für die
  Leveldaten im Programm.
- **Was zu einer Etappe über `GELIEFERT` gehört, lässt der Bau weg** (`src/app/lieferung.ts`), auch wenn es schon in `public/` liegt. Die Zeile
  „Band 2: n Dateien … bleiben draußen“ sagt, wie viel.

#### Größe mit Band 2 (Hochrechnung vom 27.12.2026, MB)

| | Tablet | Rechner | Grundlage |
|---|---|---|---|
| Heute, mit den Bedienungstipps | 452,2 | 320,4 | gebaut |
| 100 Levelzeichnungen | 3,2 | 9,8 | Mittel der ersten 20; Tablet 800 × 600 zu 32 kB, Rechner 98 kB |
| Etappenbilder, Briefe, Einbände | 3,5 | 5,4 | liegen vor |
| 500 Sätze zu den Levels | 21,0 | 21,0 | Mittel der ersten 100: 42 kB |
| Sätze zu Etappen, Briefen und Teilen | 1,3 | 1,3 | liegen vor, 11 Teile zu 22 kB |
| 11 Teile | 16,5 | 7,3 | zehn liegen vor (15,0 und 6,6) |
| Symbole, Geräusche, Shader, Leveldaten | ~2,5 | ~1,5 | geschätzt; Geräusche 0,3 liegen vor |
| **Am Ende, ohne Reisemusik** | **~500** | **~367** | Richtwert 500 |
| Reisemusik für zehn Etappen | 22,3 | 22,3 | liegt vor |
| **Am Ende, mit Reisemusik** | **~523** | **~389** | |

- Probebau mit den Entwürfen der Etappen 1 bis 3 (27.12.2026): Die erste Ladung blieb bei 133,4 MB, die drei Etappen zusammen wogen 15,0 MB.
- Speicher mit den Entwürfen der Etappen 1 bis 3, gebaut: höchstens 210 MiB ohne Treiberblock über alle ihre Levels (Grenze 240). Die Zahlen
  gelten nur, wenn sonst niemand auf der Grafikkarte rechnet; neben einer Shader-Aufnahme standen dort 284.
- Das Tablet landet also am Richtwert, mit Musik für alle Etappen bei rund 523 MB. Am meisten wiegen die Räume (je 62 MB) und alle Teile zusammen (70, am Ende 86). Die ganze Ausgabe mit
  beiden Sätzen wächst von 742 auf rund 810 bis 835 MB; `build.ts` bricht bei 1000 ab.
- `level-21` bis `level-120` rechnet `npm run tablet` auf 800 × 600: Im zweiten Tagebuch stehen zehn davon zugleich auf der Seite, und
  im Speicher zählt die ausgepackte Größe (1,9 statt 4,3 MB je Bild). Breiter als 400 Punkte ist keines zu sehen.

### Neue Versionen

- Nur das Geänderte wird geladen, und was die neue Fassung nicht mehr kennt, wird beim Wechsel gelöscht. `tests/auslieferungen.test.ts` spielt
  zehn Auslieferungen hintereinander durch, dazu eine unterbrochene und drei verpasste; `mac.ts` macht zehn mit dem gebauten Spiel und
  prüft auch, dass der Spielstand bleibt.
- Physik (rapier, 4,4 MB) und three.js (1,0 MB) sind eigene Dateien (`vite.config.ts`). Vorher steckten sie in denselben Paketen wie
  unser Programm und kamen bei jeder Fassung neu.
- Startet eine Fassung nicht („Da klemmt etwas“ oder nach 90 s noch kein Bild), holt sich das Spiel die nächste, sobald sie auf dem Server
  liegt, und lädt neu (`startetNicht()`). Vorher suchte es dann gar nicht mehr, und neu laden half nicht, weil alles vom Gerät kommt.
  Auch das prüft `mac.ts`: eine kaputte Fassung, dann eine heile (`--fassungen 60` spielt 60 statt zehn durch). Nicht abgedeckt: Das Hauptpaket `index-….js` selbst ist kaputt; dafür
  bleibt der Notausgang `/neu` des Heimnetz-Servers.
- Das Titelbild zeigt „Neue Version wird geladen, 40 %“. Sie gilt nach „Jetzt nehmen“ oder von
  selbst beim nächsten Start der App, nie mitten im Level. Welche läuft, steht unten in den Einstellungen.
- Bittet die Seite um die Übernahme, spricht der neue Service Worker erst den alten an, wartet auf dessen Antwort und dann noch 0,7 s
  (`ruhe()` in `src/app/sw.ts`). Vorher übernahm er sofort. Lief der alte da gerade erst an oder bekam er noch Anfragen, vergaß Chrome
  den Wechsel (28 von 74 Wechseln; mit der Antwort allein noch 6 von 30, mit beidem keiner von 46). Nach 3 s lud die Seite neu, der
  alte lieferte noch die alte Startseite und trat dann mitten im Laden ab. Im schlimmsten Fall gab es das alte Hauptpaket nirgends
  mehr, und das Bild blieb stehen, denn vom Spiel lief keine Zeile. Weil die Pause im neuen Service Worker steckt, wirkt sie auch beim
  Wechsel von Fassungen, die davon nichts wissen.
- Damit so etwas nie mehr stehen bleibt, gibt es zwei Netze:
  - **Wecker** in `index.html`: läuft ohne das Programm. Lädt das Hauptpaket nicht oder bewegt sich beim Laden 60 s lang nichts (beim
    ersten Einrichten 180 s), lädt er die Seite neu, höchstens dreimal. Dann steht da „Da klemmt etwas“ mit dem Knopf „Noch einmal“.
    Er zählt seine eigenen Takte, nicht die Uhr: Ein schlafendes oder ausgelastetes Gerät weckt er nicht.
  - **Stellvertreter** (`tools/ipad/stellvertreter.ts`): `tools/heimnetz.ts` legt beim Ausliefern unter jedem alten Paketnamen eine
    kleine Datei ab, die neu lädt, höchstens dreimal in der Minute. Das hilft den Fassungen ohne Wecker, zuerst 88c420ac118f. Die Liste schreibt sich
    fort, weil die alten Namen aus dem ausgelieferten Ordner kommen. Sie stehen nicht in `dateien.json`, kein Service Worker speichert sie.
    Fragt eine Seite den Service Worker nach einem Programmteil, den seine Fassung nicht kennt, bekommt sie dieselbe kleine Datei.
- Jedes Warten auf Service Worker und Speicher hat eine Frist (`frist()`). Schlägt die allererste Installation fehl, spielt das Spiel
  ohne Vorrat; vorher wartete die Seite „Adeles Haus wird aufgeschlossen“ endlos.
- Läuft doch einmal das alte Programm mit den Dateien der neuen Fassung an, lädt sich die Seite noch einmal, höchstens
  dreimal (`passtNoch()`; fehlt schon das Hauptpaket, macht es der neue Service Worker).
- Eine Fassung räumt beim Wechsel nicht mehr auf, wenn schon die übernächste da ist: Unter Last löschte sie sonst deren frisch geladene
  Dateien, und das Gerät blieb dunkel. Das Aufräumen holt dann die nächste nach. Fehlt trotzdem einmal die Startseite, holt der Service
  Worker selbst die Fassung vom Server (`NOCHMAL` in `src/app/sw.ts`). Beides fand sich in einem Lauf mit 60 Fassungen in Chrome ohne
  Fernsteuerung auf einem voll ausgelasteten Mac.
- **Nach jeder Änderung am Wechsel** (`sw.ts`, `src/app/index.ts`, `index.html`) und vor jeder Auslieferung, am besten zwei Läufe gleichzeitig:
  `node tools/ipad/fassungen.mjs <build> 60` und `… 40 --von dist-heimnetz/spiel` (der Wechsel, den das iPad machen wird). `--taub` prüft
  einen Service Worker, der nicht antwortet. Weitere Schalter stehen im Kopf der Datei.
  Stand 27.12.2026, alle vier Läufe gleichzeitig auf dem vollen Mac (Last 30 bis 50): 50-mal von 88c420ac118f und zweimal 60 Fassungen,
  kein Hänger, Spielstand jedes Mal unverändert. Gemessen in Chrome; wie Safari auf dem iPad wechselt, ist nicht gemessen.
- Was neben dem Spiel liegt und nicht dazugehört (`NEBENBEI`: Startbilder, Linkbild, Video der README), überlässt der Service Worker dem
  Server, ebenso jede Unterseite, die er nicht kennt. Bis zum 31.12.2026 antwortete er dort mit der Startseite: Wer das Spiel schon einmal
  offen hatte, sah statt des Videos eine kaputte Seite.
- `?messlauf` fragt zuerst den Server, holt eine neuere Version, wechselt und misst erst dann.

### Wenn die Grafik verloren geht

- WebKit nimmt einer Seite die Grafikkarte weg, wenn ein Auftrag länger als 3 s rechnet oder der GPU-Prozess stirbt, und nennt
  nie den Grund. `Engine.recover()` baut dann alles neu auf, dahinter steht kurz der Vorhang „Licht geht gleich wieder an“.
  Level und Teile bleiben. Bekommt die Seite keine Karte mehr, lädt sie sich neu und öffnet dasselbe Level.
- `src/app/rueckkehr.ts` merkt sich den Ort und zählt: Beim zweiten Verlust in 15 Minuten wird das Bild sparsamer (zwei Stufen,
  nach drei Tagen vergessen). Gezählt wird je Version: Eine neue fängt wieder mit dem vollen Bild an.
- Geprüft mit `mac.ts --nur verlust`: Gerät zerstört, echter Absturz des GPU-Prozesses, kein zweites Gerät. Warum der
  Dachboden auf dem iPad einmal verloren ging, ist nicht geklärt; der Messlauf schreibt jetzt auf, wobei es geschah.

## Bedienung

- Alles geht mit einem Finger. Nichts hängt an Tastatur, Mauszeiger-Hinweis, Rechtsklick oder Doppelklick.
- Eigene Teile haben Vorrang vor der Kamera: Wer höchstens 30 pt daneben oder auf ein festes Teil davor greift, zieht das eigene
  (`Bench.beside`). Tippen erklärt weiter das feste Teil. Test: `ui-test.ts --nur greifen`.
- Kein Zoom der Seite, kein Textmarkieren, kein Gummiband, keine Systemgesten im Weg; Ränder nach `env(safe-area-inset-*)`.
- Bild und Leisten sind für 4:3 komponiert, hochkant bleibt spielbar.
- Alles, was man zum Spielen wissen muss, lässt sich vorlesen (Ziel, Hinweise, Tagebuch).
- Der Spielstand liegt auf dem Gerät und übersteht Neustart und Update. Löschen nur mit Nachfrage.
- Ton beginnt nach der ersten Berührung und kommt nach Anruf, Sperre und App-Wechsel zurück. Im Hintergrund ruht alles.

### Telefone

- Telefone bekommen die Tablet-Dateien und eine eigene Anordnung ab 480 Punkten Höhe abwärts, eine zweite ab 320 (`ui.css`, ganz unten).
- Im Browser bleiben quer nur rund 250 Punkte Höhe. Deshalb füllt das Spiel auf Telefonen beim ersten Tippen den Bildschirm und
  stellt sich quer (`src/app/vollbild.ts`). Wer das verlässt, wird nicht wieder hineingeschickt; ein Knopf führt zurück. Das iPhone
  kennt kein Vollbild für Webseiten, dort hilft nur der Home-Bildschirm.
- `display-mode: fullscreen` gilt auch für ein so gefülltes Browserfenster. Ob das Spiel als App läuft, wird deshalb nur beim Start
  gefragt (`installiert()`), sonst lüde es ungefragt alles vor.
- **Android bekommt von three.js andere Schatten-Shader.** Adreno-Grafikchips rechnen den Vergleich mit der Schattenkarte falsch, three
  meidet ihn deshalb auf ganz Android und schreibt für unsere Abfragen dann ungültigen Code: Tisch und Teile fehlten (29.12.2026,
  Pixel 7 Pro). Das Spiel verlangt jetzt überall dieselben Shader, und außer auf Mali-Chips rechnet eine eigene Funktion den
  Vergleich nach (`src/render/engine-compare.ts`, zum Ausprobieren `?vergleich=hand`).
- Mit einem markierten Teil ruckelte der Schwenk (Pixel 7 Pro, 29.12.2026). Die Auflösung ist so gewählt, dass die Grafikkarte
  gerade mitkommt, und der goldene Umriss kam obendrauf: eine Maske so groß wie das Bild und dreizehn Abfragen für jeden Bildpunkt.
  Jetzt liegt die Maske als kleines Quadrat um das Teil (`src/render/engine-outline.ts`), und nur dort wird abgefragt. Auf dem Mac
  sank der Aufschlag je Bild in den Levels 1 und 12 von bis zu 0,45 auf rund 0,1 ms, bei 2 bis 4,5 ms Grafikzeit; in Level 60 ging
  der Unterschied in den Schwankungen unter. Auf dem Pixel
  schwenkt es seitdem ohne Ruckeln (nach Augenschein, nicht gemessen).
- Schatten und Vollbild prüft `tools/oeffentlich.ts` (Durchgang „telefon“). Es genügt die Kennung eines Android-Browsers auf dem Mac.

## Der Tablet-Satz (`npm run tablet`)

`pipeline/tablet.ts` macht aus den fertigen Dateien die kleine Fassung und prüft am Ende die Budgets. Es nimmt nur, was sich
geändert hat (Prüfsumme über Quelle und Einstellungen, `pipeline/tablet-stand.json`). **Nach jedem neuen Raum oder Teil
laufen lassen**, sonst zeigt das Tablet den alten Stand. `--nur labor,wecker` beschränkt, `--liste` zeigt jede Textur,
`--pruefen` rechnet nur die Budgets nach, `--neu` macht alles neu. Wer das Verfahren ändert, erhöht `REZEPT`.

- **Modelle**: meshoptimizer vereinfacht jedes zusammenhängende Stück so weit, wie es aus den erlaubten Kamerapositionen
  (`cameraBounds`) nicht auffällt, angegeben in Bildpunkten. Knotennamen, Extras, beide UV-Sätze bleiben.
- **Zeichnungen**: AVIF statt WebP, ein Viertel bis ein Drittel der Bytes.
- **Texturen**: KTX2, alles ASTC 6×6 und ohne weitere Verpackung: Das iPad lädt sie nur hoch, umrechnen muss es nichts. Je Raum
  sind 30 MB erlaubt, sie gehen dorthin, wo viel Bildfläche davon abhängt. **Seiten sind Vielfache von 12**: WebGPU lehnt
  Texturen ab, die mitten in einem Block enden (`tests/tablet.test.ts` prüft jede Datei).
- **Ohne ASTC**: Grafikkarten von Intel-Macs und PCs lesen ASTC nicht. Mit `?geraet=tablet` nimmt das Spiel dort die `.glb`
  des Rechnersatzes (`ohneAstc()` in `src/game/geraet.ts`), alles andere bleibt vom Tablet. Das Bild stimmt dann, Ladezeit und
  Speicher (rund 1,5 GB) nicht: Beides nur auf einem iPad oder Mac mit Apple-Chip messen. Was eine Karte trotzdem ablehnt,
  steht einmal je Format als Fehler in der Konsole. Beides prüft `npx tsx tools/ui-test.ts --nur astc` auf jedem Rechner.
- **Zurück auf kleine Texturen**: in `pipeline/tablet.ts` `SATZ = 'klein'` setzen und `npm run tablet` laufen lassen (je Raum
  33 statt 62 MB auf der GPU, sonst alles gleich). Ob das nötig ist, sagt der Vergleich im Messlauf: `public/tablet-klein/`
  enthält das Labor ein zweites Mal mit kleinen Texturen. Nur der Messlauf lädt es, Spiel und Vorrat nicht. Ändert sich das
  Labor: `npm run tablet -- --probe labor`. Ist die Frage entschieden, kann der Ordner weg; der Messlauf lässt den Vergleich dann aus.
- **Lightmaps und Panorama**: RGB9E5, 4 Byte je Pixel, ebenfalls unverpackt; die des Tisches in voller Größe. Einzelne helle
  Punkte, die aus ihrer Umgebung herausstechen, nimmt `despeckle()` heraus. In dieses Format kann man nicht hinein rendern;
  deshalb hängt das Panorama als `scene.backgroundNode` am Himmel und nicht als `scene.background`.
- **Spiegel**: auf dem Tablet halbe Kantenlänge und jedes zweite Bild.
- `src/app/vorhanden.ts` kennt alle optionalen Dateien seit dem Bau. Nichts auf Verdacht anfragen: Jeder 404 zählt als Fehler.

## Prüfen

1. `npm run shot -- … --geraet tablet` auf dem Mac (1366 × 1024 und mit `--size 1024x1366` hochkant).
2. `npx tsx tools/ipad/vergleich.ts [raum]`: jeder Raum von vier Seiten, links iPad, rechts Mac (`.shots/ipad/vgl-*.jpg`).
   `--teile korb,kanone` zeigt einzelne Teile aus der Nähe (`teil-*.jpg`), mit `--roh` links mit den Dateien des Mac: So
   sieht man, ob ein Fehler in der Datei oder im Renderer steckt. Mit `--messen` durch `tools/gpu.sh`: Speicher und GPU-Zeit.
3. `npx tsx tools/ipad/mac.ts`: baut und prüft in Chrome, was ausgeliefert würde: Titelbild, Messlauf durch alle Räume,
   Grafikverlust, erster Start über langsames WLAN, Unterbrechung, Start ohne Netz, neue Version. **Jede Meldung in der Konsole ist ein Fehler.**
   Vor jedem `npm run heimnetz -- --bauen` laufen lassen. `--langsam 4` bremst den Messlauf ungefähr auf das iPad herunter.
4. Simulator (`npm run ipad`), siehe unten: Aufbau, Berührung, Offline-Betrieb. Sagt nichts über Bild, Tempo oder Speicher.
5. `tools/ipad/webkit.swift` (Aufruf im Kopf der Datei): dieselbe Ausgabe im WebKit des Mac, der Engine des iPads, mit echtem
   WebGPU und Service Worker. Tempo und Speichergrenzen des iPads zeigt auch das nicht.
   Darauf baut `npx tsx tools/ipad/speicher.ts` auf, siehe „Speicher des GPU-Prozesses“.
6. Messlauf auf dem echten Gerät: Einstellungen → „Gerät messen“, im Browser auch `…/?messlauf`. Er lädt zuerst alle Dateien,
   spielt dann je Raum die größte Maschine ab und zeigt alles auf einer Seite: Bildrate, das längste Bild beim Aufblenden, jeden
   Ruckler mit dem Ereignis davor, GPU-Zeit je Durchgang (`src/app/durchgaenge.ts`) im Lauf und im stehenden Bild bei zwei
   Auflösungen, dazu Gegenproben ohne Raum, ohne Teile, ohne Durchsichtiges. Zwischen „jetzt“ und „im Lauf davor“ zeigt sich,
   ob übersetzte Shader einen Neustart überleben. Er übersteht, dass WebGPU fehlt, ein Raum
   nicht lädt oder das System die Seite neu lädt: Der Stand liegt in `localStorage`, der nächste Start macht beim nächsten
   Raum weiter und vermerkt den Neustart. `?messlauf=neu` beginnt von vorn, ebenso jeder Lauf, der über eine Stunde her ist.
   Gemessen wird immer das volle Bild; steht das Spiel selbst gerade in einer Sparstufe, sagt die Seite das. Jeder Grafikverlust
   steht oben mit Raum, Uhrzeit, Phase und Sparstufe, auch wenn er zwischen zwei Räumen, beim Texturvergleich oder erst nach dem
   Ergebnis geschah. „Alles im grünen Bereich“ gibt es dann nicht.
   Die Tabelle „Takt“ zeigt je Raum in Ruhe und im Lauf Bildabstand, JavaScript und Grafikzeit: Was davon näher an 16,7 ms
   liegt, bremst. Zum Schluss steht das Labor viermal still, abwechselnd mit scharfen und kleinen Texturen, in voller Auflösung.

### Simulator: was geht und was nicht (Stand 25.12.2026)

- Installiert ist die Laufzeit **iOS 27.1**. Sie kennt nur das „iPhone Duo“; jedes iPad meldet „Incompatible device“.
- iPads gibt es nur mit **iOS 18.3 bis 18.5**. WebGPU kennt Safari dort nicht; die Prüfung täuscht dem Spiel eine Karte ohne
  Antwort vor, dann zeichnet es mit WebGL. **Bilder aus dem Simulator sagen nichts
  über das Licht:** Sein WebGL liefert beim Vergleich mit einer Tiefentextur immer 0, der Tisch ist deshalb fast schwarz.
- **WebGPU gibt es in keinem Simulator**: Seine Grafikeinheit gehört zur Familie „Apple 2“, `requestAdapter()` liefert immer
  `null`. Das Spiel zeichnet dort mit WebGL 2. Aussehen, Tempo und Shader prüft man deshalb in Schritt 5.
- Deshalb zwei eigene Geräte: `wpd-duo` (iPhone Duo, 27.1) für Bedienoberfläche, Service Worker, Ton und Berührung,
  `wpd-ipad` (iPad Pro 12,9″, 18.5) für Format, Ränder und Home-Bildschirm. `tools/ipad.ts` legt sie an und löscht sie wieder.
- Home-Bildschirm von Hand, mit `npm run ipad -- --offen --geraet ipad`: `druecken` nimmt „ShareButton“, „Zum Home-Bildschirm“,
  „Hinzufügen“ (`"app":"safari"`), dann „Was passiert dann?“ (`"app":"board"`). Beenden: `xcrun simctl terminate <id>
  com.apple.webapp`. So geprüft am 26.12.2026: Symbol, Vollbild, neue Version, Start ohne Netz.
- Als installierte App zieht WebKit die Statusleiste von der Höhe ab, obwohl die Seite darunter liegt. Unten blieb ein dunkler
  Streifen von 23 Punkten; `:root { height: 100vh }` in `index.html` behebt das, nur dort.
- Eine Laufzeit mit iOS 26 wäre die passende, ist aber ein großer Download.
