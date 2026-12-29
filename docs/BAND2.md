# Band 2: hundert weitere Levels (21–120)

Wunsch vom 27.12.2026: „so 100“ Levels mehr, auch für Kinder, die noch nicht gern lesen und sich alles vorlesen lassen. Es gilt
derselbe Anspruch wie bei den ersten zwanzig: jedes Level ein eigener Gedanke, keine Füllware.

**Rahmen.** Adele ist auf Reisen und schickt ein zweites Tagebuch: zehn Etappen, von jeder zehn Maschinen. Gebaut wird weiter in
ihrem Haus, jede Etappe in einem Raum. Jede Etappe bringt ein neues Teil mit und wird **einzeln ausgeliefert**, sobald sie fertig ist.

| Etappe | Levels | Ort | Raum | Neues Teil | Thema |
|---|---|---|---|---|---|
| 1 | 21–30 | Hamburg | Werkstatt | `weiche` | Abbiegen, Verzweigen, Zählen |
| 2 | 31–40 | Nordsee | Dachboden | `blasebalg` | Wind ohne Strom, Leichtes und Schweres |
| 3 | 41–50 | Lissabon | Küche | `giesskanne`, Ziel `blume` | Wasser gegen Feuer |
| 4 | 51–60 | Paris | Labor | `drehspiegel` | Licht, das die Richtung wechselt |
| 5 | 61–70 | Wien | Sternwarte | `hoerrohr` | Krach als Signal |
| 6 | 71–80 | Prag | Werkstatt | `paternoster` | Höhe zurückgewinnen, Kreisläufe |
| 7 | 81–90 | Amsterdam | Dachboden | `klappbruecke` | Tore, Warten, Brücken |
| 8 | 91–100 | Schwarzwald | Küche | `kuckucksuhr` | Pünktlichkeit |
| 9 | 101–110 | London | Labor | `relais` | Und, Nicht |
| 10 | 111–120 | Nordkap | Sternwarte | keins | zehn große Maschinen, Heimkehr |

## Freischalten

- Band 2 öffnet sich nach Level 20 mit einem Brief (`band-2`).
- In einer Etappe sind immer die nächsten **drei** ungelösten Levels offen, damit niemand festsitzt.
- Die nächste Etappe öffnet sich nach **sieben** gelösten von zehn. Der Brief am Ende (`post-NN`) kommt nach dem siebten, der Weg
  zurück zu den übrigen bleibt offen. Der letzte (`post-10`) kommt erst, wenn alle 120 gelöst sind, denn Adele zählt darin nach.
  Fehlen nach dem Nordkap noch welche, führt „Nächstes Level“ dorthin, und das Tagebuch sagt, wie viele es sind.
- Noch nicht ausgelieferte Etappen zeigt das Tagebuch als „Die Post ist noch unterwegs“.
- Über dem Buch stehen beide Bände als beschriftete Reiter („Erstes Tagebuch Level 1–20“, „Reisetagebuch Level 21–120“). Blättern geht über
  den Einband hinweg: vor Hamburg liegt die Sternwarte. (Bis zum 28.12.2026 lag nur der halb verdeckte andere Einband daneben; den fand niemand.)
- **Ein altes Level noch einmal zu spielen, verstellt nichts:** „Weiterspielen“ nennt nie ein gelöstes Level, solange die Reise weitergeht, sondern
  die Stelle nach dem letzten gelösten (`Progress.resume`).

## Dateien

- `src/levels/etappeNN/levelNNN.ts` (`level21.ts` … `level120.ts`) und `index.ts` dort. `GELIEFERT` in `src/levels/index.ts` sagt, wie
  viele Etappen im Spiel sind; das ändert nur der Koordinator.
- Entwürfe sieht: `npm run levels -- 21 --trace`, `npm run shot -- --level 21 …`, Dev-Server mit `?entwurf&level=21`, Tests mit
  `WPD_ENTWURF=1 npx vitest run tests/einrasten.test.ts tests/game.test.ts tests/kamera.test.ts`.
- Ideen und Rätselbogen: `docs/LEVELS2.md`. Maße der Teile: `docs/PARTS.md`.

## Regeln für die Levels

Alles aus „Was ein gutes Level ausmacht“ (`docs/DESIGN.md`) gilt weiter. Dazu:

1. **Erst Ideen, dann bauen.** Lies dein Los (Abschnitt „Zündfunken“) und schreibe zuerst deinen Abschnitt in `docs/LEVELS2.md`: je Level eine Zeile Gedanke, eine Zeile Falle, die
   tragenden Teile, das Ziel. Vorher `docs/LEVELS.md` und die Abschnitte der anderen lesen. Kein Gedanke kommt zweimal vor; eine
   bekannte Idee darf wiederkommen, wenn etwas Neues sie umdreht. Streiche alles, was nur „dasselbe mit mehr Teilen“ ist.
2. **Bogen einer Etappe:** 1–2 stellen das neue Teil vor und sind leicht (ein Kind schafft sie in zwei, drei Versuchen). 3–7 verbinden
   es mit Bekanntem. 8–9 sind knifflig. 10 ist eine große Schau mit mehreren Lücken. Mindestens drei der zehn kommen **ohne** das neue
   Teil aus und zeigen eine unverbrauchte Seite alter Teile. Das erste Level einer Etappe ist immer leichter als das letzte der vorigen.
3. **Schwierigkeit über alles:** Etappe 1 beginnt etwa bei Level 7 und endet bei Level 14 des ersten Bandes. Etappe 10 darf schwerer sein als
   Level 20. Schwer heißt mehr Nachdenken, nie mehr Fummeln.
4. **Abwechslung:** Ziele, Startauslöser, Tischaufteilung und Blickwinkel wechseln von Level zu Level. Höchstens drei Levels je
   Etappe mit demselben Ziel, höchstens zwei hintereinander mit derselben Startidee.
5. **Zeigen statt erklären:** Der Spieler sieht beim ersten Fehlversuch, was fehlt. Jeder Fehlversuch soll etwas Lustiges oder Lehrreiches tun.
6. **Beweis:** `npm run levels -- NN --cheese 1000 --nahe 1000 --einzeln --knapp 6000` ohne FEHLER. `--einzeln` legt jede eigene Kugel für sich an jeden
   Platz des Tischs, auch auf Kanten und Körper, und meldet mit LOCH, wenn sie dort andere Teile der Lösung überflüssig macht
   (dauert zwei bis zehn Minuten je Level, deshalb erst zum Schluss). `--nahe` stellt die Teile an ihre naheliegendsten Plätze
   (freie Bahnenden, Rinnen, Körbe, dicht an festen Teilen) und zeigt jede Lösung, die anders ist als deine. Sieh dir jede Art
   einmal an: Derselbe Gedanke an anderer Stelle ist in Ordnung, ein übersprungener Gedanke nicht. Zufallstreffer unter 1 %, Toleranz über
   30 %, in den ersten drei einer Etappe über 50 %. Bahnteile müssen einrasten. Die Ergebniszeile nennt den geprüften `Stand`; der Beweis
   gilt, solange `npm run levels -- NN --stand` denselben zeigt (Texte und Kamera zählen nicht).
7. **Ansehen:** Start, Mitte und Ende jedes Levels mit `npm run shot -- --geraet tablet` ansehen, auch hochkant (1024×1366). Nichts Wichtiges
   verdeckt, das Ziel auf den ersten Blick zu sehen. **Am Blick einstellen** kannst du in `camera` für breite Fenster (Mac) alles, die Oberfläche
   rückt nur nach; auf dem iPad zählen allein `azimuth` (quer) und `polar` als Wunsch zwischen 38 und 66, kleiner ist steiler, Mitte und Abstand
   ergeben sich aus den Teilen; hochkant schaut die Kamera längs über den Tisch, außer du legst mit `upright: { azimuth, polar }` die Richtung fest.
8. **Texte:** `title` höchstens drei Wörter. `goalText` ein Satz im Imperativ, für Kinder verständlich. `story` ein bis drei kurze Sätze von Adele
   vom Ort der Etappe, trocken, knapp, nie albern, und mit einem Wink zum Gedanken. Drei Tipps vom Wink bis zur genauen Stelle, ohne Koordinaten,
   ohne „Kanal“, Höhen in cm. Alles wird vorgelesen: keine Klammern, Abkürzungen, Anführungszeichen; Zahlen bis zwölf als Wort. Texte
   erst als endgültig melden, wenn sie es sind, denn jede Aufnahme kostet.

## Zündfunken

Die Levels sollen nicht aussehen wie das, was jedem zuerst einfällt. Deshalb liegt für jede Etappe ein festes Los
zufälliger Wikipedia-Artikel in `docs/ZUFALL2.md`.

1. Lies dein Los ganz, **bevor** du Ideen aufschreibst. Notiere zu jedem brauchbaren Artikel in einem Satz, was darin passiert: ein Vorgang,
   ein Mechanismus, ein Missgeschick, eine Regel, ein Verhältnis. Der Gegenstand selbst ist selten das Interessante. Klingt der Auszug nur
   nach Ort oder Verwaltung, überflieg den ganzen Artikel; das Beste steht oft in einem Nebensatz weiter unten.
2. Mach aus dem Vorgang ein Rätsel für den Tisch. „Mistelfresser“ wird kein Level mit einem Vogel, sondern eines, in dem etwas kleben bleibt
   und erst später abfällt. Zwei Artikel zu kreuzen ist erlaubt und oft am besten.
3. **Mindestens fünf der zehn** Levels einer Etappe stammen aus dem Los, auch das letzte. Kein Neuziehen, kein Ausweichen auf eigene Artikel.
4. In `docs/LEVELS2.md` steht bei jedem dieser Levels *Funke:* mit Artikel und einem Halbsatz, wie daraus der Gedanke wurde.
5. Adele darf den Funken in ihrer Geschichte streifen, wenn er zum Ort passt und stimmt. Sonst bleibt er unsichtbar. Keine Texte abschreiben,
   keine echten Personen, nichts, was man einem Kind erklären müsste.
6. Der Funke entschuldigt nichts: Regeln 1–8 oben gelten weiter. Ein seltsames Level, das keiner versteht, fliegt raus.

## Neue Teile

Verhalten ist die Vorgabe, Maße darf der Bauende anpassen; danach stehen sie in `docs/PARTS.md`. Anspruch an Modell, Ansicht, Symbol und
Ton wie bei den vorhandenen Teilen. Speicher zählt (iPad): Modelle und Texturen in der Größe der vorhandenen, keine neuen Shader ohne Not.

| id | Familie | Verhalten |
|---|---|---|
| `weiche` | A | Bahnteil wie `kurve`, Eingang bei −X, zwei Ausgänge: links (−Z) und rechts (+Z). Die Zunge steht auf `start` (links/rechts); jede Kugel legt sie beim Durchrollen auf die andere Seite. Man sieht jederzeit, wohin die nächste geht. `seite`, `anzahl` |
| `blasebalg` | B | Leder und Messing. Was von oben mit Wucht darauf fällt oder ihn schwer belastet, drückt ihn einmal zusammen: ein kurzer, kräftiger Windstoß nach +X. Bewegt Leichtes, löscht Kerzen, Schweres lässt ihn kalt. Bläht sich wieder auf, wenn nichts mehr daraufliegt. `druck`, `hits` |
| `giesskanne` | D | Auslöserplatte hinten wie bei der Schere. Kippt und gießt zwei Sekunden auf eine Stelle vor sich, einmal je Lauf. Wasser löscht Kerze, Zündschnur und Streichholz und macht sie für den Rest des Laufs nass (zünden nicht mehr); die `blume` trinkt es. `kipp`, `giesst`, `leer` |
| `blume` | D, **Ziel** | Hängt schlaff im Topf, blüht auf, wenn sie gegossen wird. Variante `licht: true` braucht dazu eine leuchtende Lampe oder den Laser in der Nähe. `nass`, `hell`, `done`, `wuchs` 0…1 |
| `drehspiegel` | C | Spiegel auf einem Teller. Jeder Impuls oder Stoß dreht ihn um 90° (0,5 s, der Strahl streicht sichtbar mit). `stellung`, `winkel` |
| `hoerrohr` | C | Messingtrichter, der auf Krach hört: Glocke, Wecker, Knall, Kanone, Grammophon im Umkreis `weite`. Dann gibt er Strom auf seinen Kanal, kurz bei kurzem Krach, solange es dauert bei langem. Wände stören ihn nicht. `on`, `pegel` |
| `paternoster` | C | Kugelaufzug, etwa 0,5 hoch: nimmt unten bei −X Kugeln bis Stahlkugelgröße auf und legt sie oben bei +X auf Bahnhöhe ab. Läuft immer oder nur bei Strom. Mehrere Kugeln zugleich. `on`, `phase` |
| `klappbruecke` | A | Bahnstück, das ohne Strom hochgeklappt steht und Kugeln davor warten lässt; mit Strom senkt es sich in 0,5 s und sie rollen hinüber. `ruhe` kehrt das um. `offen`, `winkel` |
| `kuckucksuhr` | B | Impuls oder Stoß zieht sie auf, nach `sekunden` 3/6/9 schießt der Kuckuck dreimal im Sekundentakt nach +X heraus und stößt weg, was dort steht. Er ist laut (`hoerrohr`). `running`, `rest`, `raus` 0…1, `done` |
| `relais` | C | Kleiner Messingkasten mit zwei Lämpchen: Eingänge `a` und `b`, `ausgang`. `art`: `und` (nur wenn beide an sind) oder `nicht` (an, solange `a` aus ist). `on` |

Neue Wechselwirkungen laufen wie bisher über `world.ts`: Wasser (Familie D legt es an), Krach (Familie C). Bauteile kennen einander nicht.

## Texte der Etappen

Von `src/ui/texte.ts` übernommen, dort sind sie verbindlich.

- **band-2 · Ein Paket von Adele.** „Ich habe unterwegs gezeichnet. Hundert Maschinen, zehn von jeder Haltestelle. Bauen musst du sie, der Tisch im
  Zug ist zu klein.“ / „Im Paket sind auch ein paar neue Gegenstände. Ich konnte wieder nicht widerstehen.“ (Adele Zwirbel)
- **etappe-01 · Hamburg.** „Ich habe einen halben Tag lang Güterwagen beim Abbiegen zugesehen. Eine Weiche fragt nicht, wer kommt. Einen schickt sie nach
  links, den nächsten nach rechts. So etwas gehört in jeden Haushalt.“
  **post-01 · Gut rangiert.** „Der Rangiermeister lässt grüßen. Er fragt, ob man damit auch Verwandte sortieren kann.“ / „Ich fahre weiter nach Norden. Dort weht
  etwas.“ → „Weiter ans Meer“
- **etappe-02 · An der Nordsee.** „Der Wind hat mir den Hut genommen und nach einer Stunde zurückgebracht. Für zu Hause reicht ein Blasebalg. Einmal fest drücken,
  und alles, was leicht ist, geht.“
  **post-02 · Windstille.** „Der Hut ist jetzt endgültig weg. Er hat es weiter geschafft als ich.“ / „Mir ist nach Sonne. Im Süden gießen sie schon die Blumen.“ → „Weiter
  in die Sonne“
- **etappe-03 · Lissabon.** „Hier gießt jeder etwas, Blumen, Kaffee oder Fundamente. Ich habe eine Gießkanne gekauft, die umkippt, wenn man sie schubst. Der Händler
  nannte es einen Fehler.“
  **post-03 · Es blüht.** „Die Blumen in der Küche sind also versorgt. Der Kaktus tut, als hätte er nichts gemerkt.“ / „In Paris soll abends das Licht so schön
  sein. Ich messe nach.“ → „Weiter nach Paris“
- **etappe-04 · Paris.** „In meinem Hotelzimmer hängt ein Spiegel, der sich dreht, wenn man an die Wand klopft. Mein Nachbar klopft oft. Seitdem kenne ich
  das Zimmer aus jeder Richtung.“
  **post-04 · Licht aus.** „Der Nachbar ist abgereist. Es war zu hell für ihn.“ / „In Wien spielt man heute Abend etwas Lautes. Ich habe eine Karte.“ → „Weiter
  nach Wien“
- **etappe-05 · Wien.** „Neben mir in der Oper saß eine Dame mit Hörrohr. Bei den leisen Stellen hat sie geschlafen, beim Paukenschlag war sie sofort wach. Ein sehr
  brauchbares Prinzip.“
  **post-05 · Applaus.** „Man hat dich bis nach Wien gehört. Die Dame hat zugegeben.“ / „Jetzt geht es aufwärts. In Prag fährt ein Aufzug, der nie
  anhält.“ → „Weiter nach Prag“
- **etappe-06 · Prag.** „Der Aufzug im Rathaus hält nie an. Man steigt ein, wenn man sich traut. Ich bin elfmal gefahren, dann kam der Pförtner. Er wollte
  auch.“
  **post-06 · Oben angekommen.** „Wer oben ankommt, darf wieder hinunter. Kugeln verstehen das sofort.“ / „In Amsterdam muss man auf Brücken warten. Ich
  übe das.“ → „Weiter nach Amsterdam“
- **etappe-07 · Amsterdam.** „Kommt ein Schiff, geht die Brücke hoch, und alle warten. Niemand schimpft. Ein Herr hat in der Zeit einen Apfel gegessen, eine
  Dame ein Buch.“
  **post-07 · Freie Fahrt.** „Gelesen hat sie es, natürlich. Ich habe nachgefragt.“ / „Ich brauche Tannen und etwas Pünktliches. Beides gibt es im
  Schwarzwald.“ → „Weiter in den Schwarzwald“
- **etappe-08 · Im Schwarzwald.** „In meinem Zimmer wohnt ein Kuckuck. Er ist sehr pünktlich und hat kein Mitleid. Um drei Uhr nachts habe ich ihm die Tür zugehalten. Er
  ist stärker, als er aussieht.“
  **post-08 · Punkt zwölf.** „Der Wirt hat mir die Uhr geschenkt. Er wirkte erleichtert.“ / „In London gibt es für alles eine Regel. Manche haben zwei.“ → „Weiter
  nach London“
- **etappe-09 · London.** „An der Tür stand: Einlass nur mit Karte und Schirm. Ich hatte beides. Der Herr vor mir hatte nur die Karte. Er steht
  vermutlich noch da.“
  **post-09 · Beide Bedingungen erfüllt.** „Ich habe dem Herrn meinen Schirm gebracht. Er durfte hinein, ich nicht mehr.“ / „Dann eben ans Ende der Straße. Es
  heißt Nordkap.“ → „Weiter zum Nordkap“
- **etappe-10 · Am Nordkap.** „Hier hört die Straße auf. Abends ist der Himmel grün, und niemand hat einen Schalter dafür gefunden. Alles, was ich unterwegs gelernt
  habe, passt auf einen Tisch. Man muss nur stapeln.“
  **post-10 · Ich komme nach Hause.** „Hundertzwanzig Maschinen. Ich habe nachgezählt, du vermutlich auch.“ / „Morgen nehme ich den Zug. Stell bitte Wasser auf. Die
  Kettenreaktion dazu traue ich dir zu.“ (Adele Zwirbel)

## Stand

28.12.2026, 23:35. Ausgeliefert ist Fassung `464ccc756fad` mit allen 120 Levels, jedes durch die strenge Prüfung. Auf dem echten iPad
lief zuletzt `537213364bcc` in allen fünf Räumen mit 60 Bildern je Sekunde, ohne Bild über 50 ms (`docs/IPAD.md`, siebter Lauf). Neu
sind das Ziehen am Zeiger, das Aufräumen beim Seitenwechsel, 30 Bilder je Sekunde beim Nachdenken (alle seit `f8aecee476b9`) und die Reiter beider
Tagebücher (`176c57d4d5a9`) sowie das leichtere Tagebuch und das Unfallprotokoll (`464ccc756fad`); das und freies Spielen über längere Zeit
sind dort noch nicht gemessen. Alle zehn neuen Teile haben Physik, Modell, Klang und Ansage, alle zehn Reisestücke sind freigegeben.

| Etappe | Levels | Neues Teil | Levels gebaut | Blindtest | Levelbilder | Stimme | Ausgeliefert |
|---|---|---|---|---|---|---|---|
| 1 Hamburg | 21–30 | `weiche` | ja, 26 und 27 seither geändert, 22 (4c8ee2) seit `882705da2b7c` | ja | ja | ja | 27.12.2026, `5a4cacecbb96` |
| 2 Nordsee | 31–40 | `blasebalg` | ja, 34 (Stand ab6923) und 36 (284d11) seither gedichtet | ja | ja | ja | 27.12.2026, `5a4cacecbb96` |
| 3 Lissabon | 41–50 | `giesskanne`, `blume` | ja, endgültig (42 Stand 000ec6; 47 f7032d, seit `292e1905a375`) | ja | ja | ja | 28.12.2026, `95affae22b97` |
| 4 Paris | 51–60 | `drehspiegel` | ja, endgültig (54 zuletzt, Stand 1611af) | ja | ja | ja | 28.12.2026, `95affae22b97` |
| 5 Wien | 61–70 | `hoerrohr` | ja, endgültig | ja | ja | ja | 28.12.2026, `95affae22b97` |
| 6 Prag | 71–80 | `paternoster` | ja, endgültig (74 Stand 4656c3, 78 ba955d), beide im ersten Versuch blind gelöst | ja | ja | ja | 28.12.2026, `292e1905a375` |
| 7 Amsterdam | 81–90 | `klappbruecke` | ja, endgültig (81 zuletzt 311716, 90 fb1b9d) | ja | ja | ja | 28.12.2026, `292e1905a375` |
| 8 Schwarzwald | 91–100 | `kuckucksuhr` | ja, endgültig | ja | ja | ja | 28.12.2026, `292e1905a375` |
| 9 London | 101–110 | `relais` | ja, endgültig (102 zuletzt, Stand b8d5e3) | ja | ja | ja | 28.12.2026, `292e1905a375` |
| 10 Nordkap | 111–120 | keins | ja, endgültig | ja | ja | ja | 28.12.2026, `292e1905a375` |
