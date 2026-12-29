# Bauteile (verbindliche Vorgabe)

Maße in Metern, bauteil-lokal, Ursprung = Mitte der Standfläche, +X = vorwärts. „schwebend“ = darf mit Stützen/Halter in
jeder 5-cm-Höhe stehen (`floating`). Zustände (`state`) sind die Schlüssel, auf die Ziele, Ansichten und Ton zugreifen.
Wer ein Teil baut, darf Werte feinjustieren, muss sie dann aber **hier nachtragen**. Dateien: `src/sim/parts/…`,
`src/render/views/…`, Modell `public/models/parts/<id>.glb` (Varianten `<id>_<variante>.glb`).

Grundsatz: Kugelbahnteile passen im 5-cm-Raster lückenlos aneinander. Eine Schiene gibt eine Kugel genau an der Kante
ihrer Grundfläche ab; der Eingang des nächsten Teils liegt dort auf gleicher Höhe (kleine Stufe abwärts ≤ 5 mm erlaubt).

### Worauf ein Teil steht

- Grund gibt es dort, wo das Teil den Boden berührt. Meist ist das sein Ursprung. Liegt der Fuß daneben, nennt ihn das Teil in
  `feet` (`PartDef`): `magnet` (z −0,2), `schere` (x −0,07), `pendelhammer` (beide Enden des Fußes), `dominokurve` und
  `zuendschnurkurve` (alle Steine, der ganze Bogen). Unter jedem dieser Punkte braucht es Grund auf derselben Höhe. Ein Klotz unter
  dem Pol hebt den Magneten also nicht an, und ein Podest gehört unter seinen Fuß, nicht unter den Pol.
- `restHeights(teil, andere)` in `placement.ts` liefert die möglichen Höhen, `checkPlacement` prüft damit. `supportHeights(x, z, …)`
  kennt nur einen Punkt und taugt für Teile mit `feet` nicht. `tests/stand.test.ts` meldet jedes neue Teil, dem `feet` fehlt.
- Zeigt der Spieler mit so einem Teil auf eine freie Fläche, stellt es seinen Fuß dorthin. Ist sie besetzt, etwa der Klotz mit der
  Glocke, bleibt der Fuß auf dem Tisch und der Pol kommt darüber.
- Ein `foerderband` trägt nur, was mitfahren kann: Kugeln und lose Teile (`loose`: `domino`, `dominoriese`, `aufziehauto` …, dazu
  `dominoreihe` und `dominokurve`). Alles Feste kommt daneben auf den Tisch.

### Karten

`blurb` ist der Satz auf der Karte. Hängt er an einer Einstellung, bekommt das Teil in `cards` weitere Fassungen (`magnet`: `aus`;
`hoerrohr`: `nah`, `mittel`, `weit`; `fotozelle`: `mond`; `relais`: `und`, `nicht`). Eine Fassung gilt, wenn das Level die
Einstellung festgelegt hat; wo der Spieler sie selbst wählt, bleibt es beim `blurb`. Adeles Aufnahme heißt `teil-<bauteil>` oder
`teil-<bauteil>-<fassung>`. Zahlen als Wort, Entfernungen in Klötzen (0,1 m).

## Familie A – Bahn & Kugeln

| id | Name | Maße / Params | Verhalten, state |
|---|---|---|---|
| `murmel` | Glasmurmel | r 0,03, Glas, 0,28 kg | leicht, schnell; Laser geht hindurch |
| `stahlkugel` | Stahlkugel | r 0,035, Stahl, 1,4 kg | magnetisch |
| `gummiball` | Gummiball | r 0,05, 0,13 kg | springt (0,85 auf jedem Untergrund), windempfindlich |
| `bowlingkugel` | Bowlingkugel | r 0,09, 4 kg | sehr schwer |
| `rampe` | Rampe | `groesse`: klein 0,3×0,1 hoch / gross 0,5×0,25 hoch, Breite 0,12, Brett 12 mm | schwebend; sanft gerundeter Ein- und Auslauf; yaw in 45° |
| `schiene` | Schiene | 0,3×0,10, Gefälle 0,05, runde Rinne, Rand 22 mm | schwebend |
| `kurve` | Kurve | Viertelkreis Radius 0,15, Gefälle 0,05, Außenwand 50 mm, `richtung`: links/rechts | schwebend; links = nach −Z, rechts = nach +Z |
| `weiche` | Weiche | zwei Kurven mit gemeinsamem Eingang (Radius 0,15, Gefälle 0,05); x −0,15…0,05, z ±0,15, 0,085 hoch; `start`: links/rechts = Seite der ersten Kugel; Etappe 1 | schwebend, yaw in 90°; jede Kugel von −X legt die Zunge auf die andere Seite, siehe „Weiche“; `seite` (links/rechts, wohin die nächste rollt), `anzahl` (Kugeln, die von −X hindurch sind), `winkel` −1 (links) … 1 (rechts); Körper `zunge`; Ereignis `trigger` beim Umschlagen, `strength` = Tempo der Kugel, `data.seite` |
| `klappbruecke` | Klappbrücke | wie eine Schiene (0,3 lang, Gefälle 0,05), Scharnier bei x −0,06; Raum: x ±0,15, z ±0,068, hochgeklappt 0,31 hoch; `channel`, `ruhe`: oben/unten = Stellung ohne Strom (Standard oben); Etappe 7 | schwebend, yaw in 90°; Strom bringt sie in 0,5 s in die andere Stellung, siehe „Klappbrücke“; `winkel` 85 (oben) … 0 Grad (unten), `offen` = ganz hochgeklappt, `unten` = liegt auf, man kann hinüber; Körper `klappe`, `balken`; Ereignis `custom` am Ende jeder Bewegung, `data.ort` oben/unten |
| `trichter` | Trichter | oben r 0,15, Loch r 0,04, Höhe 0,2 | schwebend; fängt Kugeln, lässt sie mittig fallen |
| `rohr` | Rohrbogen | innen r 0,0415; Einwurf senkrecht über dem Ursprung auf 0,2, Haube bis 0,25 | schwebend; dreht Fall in Rollen; Messing mit Bullaugen, hält den Laser auf; yaw in 45° |
| `looping` | Looping | Radius 0,15, Grundfläche 0,4 lang, 0,2 breit (z −0,05…0,15) | schwebend; braucht 2,1 m/s am Eingang |
| `klotz` | Holzklotz | 0,1³ | fest; Standfläche oben 0,1; yaw in 45° |
| `podest` | Podest | 0,3×0,2, `hoehe` 0,1/0,2/0,3/0,4 | fest; Standfläche oben |
| `bande` | Bande | 0,3 lang (quer, entlang Z) × 0,1 hoch, Brett mit Filzkante 6 mm, Pfosten 0,03 | schwebend; Einfallswinkel = Ausfallswinkel, behält 92 % des Tempos |
| `korb` | Korb | r 0,12, h 0,15, `anzahl` 1/2/3 | **Ziel**; `count` = Kugeln, die seit 0,4 s drin liegen; `done`, sobald `anzahl` erreicht ist |

### Anschlusspunkte

Bauteil-lokal bei yaw 0. Der Ausgang des einen Teils muss auf dem Eingang des nächsten liegen, dann passt es in allen vier
Drehungen. Im Code: `trackJoint(part, params)` und `attach(cursor, part, params)` aus `src/sim/index.ts` (setzt ein Teil
an einen Punkt an und liefert den Punkt am Ausgang; an der Weiche den linken, mit `attach(cursor, part, params, 1)` den
rechten).

| Teil | Eingang (x, y, z) | Ausgang (x, y, z) | Laufrichtung am Ausgang |
|---|---|---|---|
| `schiene` | −0,15 / 0,05 / 0 | 0,15 / 0 / 0 | +X |
| `klappbruecke` | −0,15 / 0,05 / 0 | 0,15 / 0 / 0 | +X, wie die Schiene |
| `rampe` klein | −0,15 / 0,10 / 0 | 0,15 / 0 / 0 | +X |
| `rampe` gross | −0,25 / 0,25 / 0 | 0,25 / 0 / 0 | +X |
| `kurve` links | −0,15 / 0,05 / 0 | 0 / 0 / −0,15 | −Z (yaw des nächsten Teils: +90°) |
| `kurve` rechts | −0,15 / 0,05 / 0 | 0 / 0 / 0,15 | +Z (yaw des nächsten Teils: −90°) |
| `weiche` | −0,15 / 0,05 / 0 | links 0 / 0 / −0,15, rechts 0 / 0 / 0,15 | wie bei den Kurven: links −Z (+90°), rechts +Z (−90°) |
| `rohr` | −0,05 / 0,20 / 0, oder von oben auf 0 / 0,25 / 0 | 0,10 / 0 / 0 | +X, waagerecht |
| `foerderband` | −0,25 / 0,10 / 0 | 0,25 / 0,10 / 0 | +X, waagerecht mit 0,3 m/s |
| `paternoster` | −0,15 / 0 / 0 | 0,10 / **0,50** / 0 | +X, waagerecht mit 0,37 m/s |
| `looping` | −0,20 / 0 / 0 | 0,20 / 0 / **0,10** | +X, eine Spur weiter rechts |
| `trichter` | von oben, Rand auf 0,20, bis 0,1 neben der Mitte | 0 / 0 / 0 | senkrecht nach unten |
| `bande` yaw 45 | Kugel kommt von −X | Wendepunkt −0,05 / – / 0 | +Z (bei yaw 135: −Z) |

Alle Fugen haben eine Stufe von 2 mm abwärts und am Ausgang dasselbe Gefälle (1:6; Rohr und Looping waagerecht).

### Geschwindigkeiten (Murmel und Stahlkugel fast gleich)

Als Faustformel für Schienen und Rampen: v² = v₀² + 14·h (h = Gefälle in m), davon 95 %.

| Teil | aus der Ruhe, vom obersten Ballplatz | Eingang 0,6 | Eingang 1,1 | Eingang 1,5 | Eingang 1,9 m/s |
|---|---|---|---|---|---|
| `schiene`, `klappbruecke` unten | 0,74 | 1,0 | 1,3 | 1,7 | 2,05 |
| `kurve`, `weiche` | – | 0,9 | 1,25 | 1,6 | 2,0 |
| `rampe` klein | 1,05 | 1,25 | 1,55 | 1,95 | 2,15 |
| `rampe` gross | 1,75 | 1,9 | 2,1 | 2,4 | 2,6 |
| `rohr` | 1,4 (Fall aus 0,25) · 1,9 (0,4) · 2,2–3,0 (0,7) | 1,3 | 1,7 | 1,85 | 1,95 |

Trichter über Rohr: 1,4–2,3 m/s, je nach Fallhöhe und Versatz. Bande: 0,92 × Eingang. Looping: ein 2,5 → aus 2,4.

Wurfweite auf den Tisch, vom Ausgang gemessen, Start aus der Ruhe vom obersten Ballplatz (`rohr`: Fall aus 0,25):

| Ausgang auf Höhe | 0,1 | 0,2 | 0,3 | 0,4 | 0,6 |
|---|---|---|---|---|---|
| `schiene` | 0,10 | 0,15 | 0,18 | 0,21 | 0,26 |
| `rampe` klein | 0,13 | 0,19 | 0,24 | 0,28 | 0,35 |
| `rampe` gross | 0,21 | 0,30 | 0,38 | 0,45 | 0,57 |
| `rohr` | 0,25 | 0,35 | 0,44 | 0,50 | – |

### Kombinationsregeln

- **Kugel auf die Bahn legen**: Auf Schienen und Rampen dürfen nur Kugeln stehen, auf der Achse und mindestens 5 cm von
  den Enden entfernt. Rasterhöhe über der Grundhöhe des Teils (Zahlen in Klammern: x lokal): Schiene überall 0,05;
  Rampe klein 0,1 (−0,1 / −0,05), 0,05 (0 / 0,05 / 0,1); Rampe gross 0,25 (−0,2 / −0,15), 0,2 (−0,1 / −0,05), 0,15 (0),
  0,1 (0,05 / 0,1), 0,05 (0,15 / 0,2).
  Die Kugel senkt sich schon beim Bauen auf die Rinne ab (höchstens 6 cm) und rollt beim Start von allein los.
- **Trichter auf Rohr**: gleiches x/z, `y` des Trichters = `y` des Rohrs + 0,25.
- **Rampe/Schiene in Trichter**: Ausgang auf Randhöhe (`y` + 0,2) an der Kante x = −0,15. Bis 2 m/s sicher, ab 2,5 fliegt
  die Kugel darüber hinweg. In das Rohr von −X her ebenso bis 2 m/s.
- **Weiche**: Schienen, Kurven, Rampen und weitere Weichen passen an alle drei Enden, auch Weiche direkt hinter Weiche.
  - *Abstand*: Ab 0,2 s zwischen zwei Kugeln (gemessen bei 0,4 bis 2 m/s am Eingang) trennt sie jedes Paar, 0,3 s ist
    bequem. Kommen zwei dichter, schlägt die Zunge zwischen ihnen nicht um und beide rollen auf dieselbe Seite; beide
    zählen, die nächste Kugel nimmt die andere Seite. Berühren sich zwei Kugeln, hängt es am Zufall: nicht in Lösungen.
  - *Rückwärts*: Eine Kugel, die durch einen Ausgang zurückkommt, drückt die Zunge auf und rollt zum Eingang hinaus,
    gleich schnell, wie auch immer die Zunge steht. Hinter ihr springt die Zunge zurück; `seite` und `anzahl` bleiben. Bis
    vor den Eingang braucht sie am Ausgang 1,3 m/s. Unter 1,0 m/s kehrt sie um und rollt dorthin zurück, wo sie herkam;
    dazwischen kommt sie gerade noch an der Zunge vorbei und rollt dann mit ihr. Jede Kugel, die von vorn an der Zunge
    vorbeirollt, zählt wie eine neue (Spitzkehre: Rampe gross davor, Bande 10 cm hinter dem linken Ausgang,
    beim zweiten Mal geht es nach rechts).
  - *Rand*: Eine Kugel, die auf dem Rand der gesperrten Seite anrollt oder vor der Zungenspitze (x −0,08) dorthin fällt,
    rutscht in die Rinne und nimmt den Weg, den der Pfeil zeigt. Fällt sie erst hinter der Spitze auf den gesperrten Ast,
    rollt sie dort hinaus. Der Gummiball hüpft beim Fallen auch einmal über die Zunge.
  - *Kugeln*: Murmel und Stahlkugel 0,3 bis 2,4 m/s, Gummiball bis 1,5 m/s. Die Bowlingkugel passt nicht hinein.
- **Klappbrücke**: Passt überall, wo eine Schiene passt, braucht aber Luft: Über der ganzen Klappe muss 0,25 m frei sein,
  über dem Scharnier 0,31. Eine Bahn daneben braucht 15 cm Abstand (Mitte zu Mitte).
  - *Oben*: Die Klappe ist die Schranke. Eine Kugel (bis 2 m/s) bleibt 8 bis 9 cm vor der Mitte liegen, weitere stauen
    sich dahinter auf der Bahn davor.
  - *Senken*: Ab dem Strom ist die erste Kugel nach 0,95 s am Ausgang, mit 0,7 m/s; die nächsten folgen alle 0,08 s. Für
    eine Weiche dahinter ist das zu dicht, siehe oben.
  - *Heben*: Eine Kugel auf der Klappe rollt zurück und wartet. Ist sie schon auf den letzten Zentimetern, wirft die Klappe
    sie irgendwohin: nicht in Lösungen verwenden.
  - *Vor dem Start* liegt eine Kugel nur auf dem festen Stück (x −0,1, Höhe 0,05), mit `ruhe` unten auch auf der Klappe
    wie bei der Schiene. Gummiball bis 1 m/s.
- **Looping** braucht 0,35 m Gefälle davor (z. B. Rampe gross + klein), 0,5 m ist komfortabel (zweimal gross). 0,25 m
  reichen sicher nicht. Zwischen 0,3 und 0,35 hängt es am Zufall: nicht in Lösungen verwenden.
- **Bande bei 45°**: Die Kugel wendet 5 cm vor dem Ursprung der Bande (Murmel 4,5, Stahlkugel 5,2, Gummiball 7,1 cm). Folgt
  eine Schiene, gehört ihr Eingang also auf die Linie 5 cm **vor** der Bande.
- **Platz unter hohen Enden**: Unter dem hohen Ende der großen Rampe (vorderste 10 cm) passt etwas bis 0,2 Höhe, unter den
  Trichterrand bis 0,1 (ab 0,1 neben der Mitte), unter den Kopf des Loopings ein Klotz. Die Stützen selbst sind nur Zierde,
  Kugeln rollen hindurch.
- **Gummiball**: Rampe und Schiene ja, Kurve und Weiche nur bis 1,5 m/s; für Trichter, Rohr und Looping ist er zu groß (er verstopft
  den Trichter). **Bowlingkugel**: nur Rampe, Bande, Podest, Korb.
- Schnelle Kugeln (ab 1,9 m/s) heben über der Kuppe einer folgenden Rampe ein paar Zentimeter ab und landen auf ihr wieder.
- Eine Kugel, die von außen gegen Korb, Klotz oder Podest rollt, prallt kaum zurück. Auf ebenem Tisch rollt sie fast ohne
  Verlust weiter, bis sie auf etwas trifft oder herunterfällt.

## Familie B – Kettenmechanik

Alle Werte sind mit der Simulation gemessen (`tests/parts-b.test.ts`) und gelten für jede erlaubte Drehung. `x` zählt in
Laufrichtung ab dem Ursprung des Teils. Drehschritt 45°, nur `wippe`, `flaschenzug` und `glocke` 90°.

| id | Name | Maße / Params | Verhalten, state |
|---|---|---|---|
| `domino` | Dominostein | 0,12×0,06×0,018, 0,131 kg | beweglich; fällt entlang ±X; Körper `stein1` |
| `dominoreihe` | Dominoreihe | 5 Steine bei x = ±0,12 / ±0,06 / 0; Länge 0,3 | Körper `stein1`…`stein5` |
| `dominokurve` | Dominokurve | 90°, Radius 0,15, 6 Steine; `richtung` links/rechts; Eingang (−0,15 \| 0), Ausgang (0 \| ∓0,15) | läuft in beide Richtungen; Körper `stein1`…`stein6` |
| `dominoriese` | Riesendomino | 0,3×0,15×0,05, 2,25 kg | kippt nur bei Wucht, siehe unten; Körper `stein1` |
| `wippe` | Wippe | Brett 0,6×0,12, Drehpunkt 0,1 hoch; Ballplätze: Löffel x +0,25 auf 0,05, hohes Ende x −0,25 auf 0,15 | Ruhelage: −X-Seite oben; schleudert aus dem Löffel nach +X; `winkel` −1 (Ruhe) … 1; Körper `brett` |
| `trampolin` | Trampolin | r 0,12, Mitte der Haut immer auf 0,10; `neigung` 0/15/30° nach +X | federt alle Kugeln gleich, 0,93 des Tempos; `hits` |
| `katapult` | Katapult | x −0,25…+0,20, Breite 0,13; Löffel bei x −0,15 auf 0,05; `spannung` schwach/mittel/stark | Auslöserplatte; wirft einmal nach +X, was im Löffel liegt; `fired`, `winkel` 0…1; Körper `arm`, `platte` |
| `boxhandschuh` | Boxhandschuh | Kasten 0,2×0,12×0,14, Hub 0,35 | Auslöserplatte; schlägt einmal nach +X und bleibt ausgefahren; `fired`, `hub` 0…1; Körper `handschuh`, `platte` |
| `flaschenzug` | Flaschenzug | Balken 0,8 hoch, Körbe bei x ∓0,25; `korb1` (−X) beginnt oben auf 0,40, `korb2` (+X) unten auf 0,05 | der schwerere Korb sinkt; `korb2` kippt oben seine Ladung bei x 0,35 auf Höhe 0,40 nach +X aus; `s` −1…1, `oben` |
| `haengegewicht` | Hängegewicht | Galgen 0,7; Gewicht 2 kg, r 0,04, bei x +0,15, Unterkante 0,50; Seil senkrecht bei x −0,10 | Seil brennbar/schneidbar, Gewicht fällt; `cut`, `brennt`, `gelandet`, `seil` (Punkte x,y,z); Körper `gewicht` |
| `schere` | Schere | 0,3 lang, Klingen auf 0,10 | Auslöserplatte; schließt in 0,12 s und schneidet Seile in der Klingenzone; `closed`, `winkel` 1…0; Körper `klinge1`, `klinge2`, `platte` |
| `pendelhammer` | Pendelhammer | Achse 0,55 hoch über dem Ursprung, Arm 0,5, Kopf 1,5 kg; Fadenöse bei x −0,40, Platte bei x −0,50, Pfosten bei z −0,11 | Faden brennbar/schneidbar, oder Stoß auf die Platte; schlägt am tiefsten Punkt (x 0) nach +X; `cut`, `brennt`, `geloest`, `winkel` Grad, `faden` (Punkte); Körper `hammer`, `platte` |
| `aufziehauto` | Aufziehauto | 0,16×0,08×0,08, 0,4 kg | beweglich; fährt nach einem Stoß von hinten 6 s mit 0,5 m/s (3 m); `running`, `rest` 1…0, `rad` rad; Körper `karosserie` |
| `glocke` | Glocke | r 0,06, h 0,1 | **Ziel**; läutet bei Berührung ab 0,12 m/s; `done`, `hits` |
| `blasebalg` | Blasebalg | Bretter x −0,10…+0,10, Breite 0,16 (vorn 0,08), h 0,1; Düse bis x +0,15 auf Höhe 0,05; Ballplatz oben auf 0,10 | Gewicht von oben klappt den Deckel hinten auf 0,05 herunter: ein Windstoß nach +X, immer gleich stark, siehe unten; `druck` 0…1, `hits`, `wind` 0…1; Körper `deckel` (Etappe 2) |
| `kuckucksuhr` | Kuckucksuhr | 0,14 tief, 0,19 breit, 0,30 hoch, Tür nach **+X** am Boden; `sekunden` 3/6/9 | Impuls oder Stoß zieht sie einmalig auf; nach `sekunden` schießt der Kuckuck dreimal im Sekundentakt heraus und stößt weg, was dort steht, siehe unten; `running`, `rest`, `raus` 0…1, `rufe` 0–3, `done`; Körper `kuckuck` (Etappe 8) |

Ereignisse: `trigger` (alles mit Auslöser, Seil gerissen, Flaschenzug läuft an), `ignite`/`cut` (Seile), `launch` (Katapult,
Wippe; `strength` = Tempo in m/s), `bounce` (Trampolin), `ring`/`done` (Glocke), `trigger` mit `pos` an der
Düse und `strength` 1 (Blasebalg, Beginn des Windstoßes), `trigger` beim Aufziehen und `ring` mit `data.ruf` 1–3 und `pos` am
Schnabel für jeden Ruf, zuletzt `done` (Kuckucksuhr), `impact` (Schere zu, Wippe schlägt an,
Korb oben), `custom` mit `art: 'feder-leer'` (Auto).

### Auslöserplatten

Boxhandschuh, Schere, Katapult, Pendelhammer und Gießkanne haben hinten die gleiche Platte (0,09 breit, 0,01–0,12 hoch). Sie löst aus

- bei einem **Stoß in Richtung +X ab 0,08 m/s und 0,1 kg** (jede Kugel, jeder Domino, das Aufziehauto) oder
- bei einem **Druck ab 3 N** nach +X (ein angelehnter Domino, eine geschobene Kugel).

Eine Kugel, die 0,15 davor losrollt, braucht 0,15 m/s. Auf der Tischebene reicht also jede Kugel, die von irgendeiner Schiene
oder Rampe kommt. Das Auto startet ebenso, hat aber keine Platte: der Stoß muss sein Heck treffen.

| Teil | Platte / Heck bei x | einzelner Domino (Mitte bei x) | Dominoreihe (Mitte bei x) |
|---|---|---|---|
| `boxhandschuh` | −0,10 | −0,15 · −0,20 | −0,25 · −0,30 · −0,35 |
| `schere`, `giesskanne` | −0,15 | −0,20 · −0,25 | −0,30 · −0,35 · −0,40 |
| `katapult` | −0,25 | −0,30 · −0,35 | −0,40 · −0,45 · −0,50 |
| `pendelhammer` | −0,50 | −0,55 · −0,60 | −0,65 · −0,70 · −0,75 |
| `aufziehauto` | −0,08 | −0,10 · −0,15 · −0,20 | −0,25 · −0,30 |

Eine Rasterstufe weiter weg reicht der letzte Stein nicht mehr heran.

### Dominos aneinanderreihen

| Übergang | geht (Mittenabstand) | geht nicht |
|---|---|---|
| Stein → Stein | 0,05 · 0,10 (diagonal 0,05/0,05) | ab 0,15; diagonal 0,10/0,10 ist Zufall (4 von 24) |
| Reihe → Stein | 0,15 · 0,20 | ab 0,25 |
| Reihe → Reihe / Kurve, gerade | 0,30 (nahtlos) · 0,35 | 0,25 überlappt |
| Reihe → Reihe, beide 45° | 0,20 oder 0,25 je Achse | 0,30 je Achse |
| Reihe 0° → Reihe 45° | (0,25 \| ∓0,05) · (0,25 \| ∓0,10) · (0,30 \| ∓0,10) | (0,25 \| ∓0,15) · (0,30 \| ∓0,15) |

- Kurve wie eine Bahnkachel: Eingang an der Kante −X, Ausgang an der Seitenkante. Links endet bei z −0,15 (nächstes Teil
  yaw +90), rechts bei z +0,15 (yaw −90).
- **Riese:** Es kippen ihn Bowlingkugel ab 0,5 m/s, Stahlkugel ab 1,0 (0,8 reicht nicht), Murmel ab 3, Boxhandschuh und
  Pendelhammer immer. Gummiball (bis 3 m/s) und Dominos nie. Er selbst wirft alles um: Riese → Riese 0,10–0,25,
  Riese → Reihe 0,20–0,40, jeweils Mitte zu Mitte.

### Stöße: Boxhandschuh und Pendelhammer

Tempo des Getroffenen in m/s:

| | Ziel bei x | Murmel | Gummiball | Stahlkugel | Bowlingkugel | Domino |
|---|---|---|---|---|---|---|
| Boxhandschuh | 0,15 | 3,5 | 5,9 | 2,7 | 1,6 | 3,5 |
| Boxhandschuh | 0,25 | 3,5 | 5,9 | 2,4 | 1,4 | 3,5 |
| Boxhandschuh | 0,40 | 3,2 | 5,9 | 2,0 | 1,1 | 3,5 |
| Pendelhammer | 0,05–0,20 | 2,3 | 3,7 | 1,4 | 0,7 | 2,2 |

Der Handschuh reicht mit der Vorderseite von x 0,095 bis **0,45** (Höhe 0,02–0,11), der Hammer trifft auf Höhe 0,005–0,095.
Beide läuten die Glocke und werfen den Riesen um.

### Würfe: Katapult

Das Tempo hängt nur von der Spannung ab, nicht davon, wie genau die Kugel im Löffel liegt (bis 2 cm daneben geprüft). Kugel
in den Löffel: `x` −0,15, `y` 0,05. Unterkante der Kugel in cm über der Tischebene, gemessen ab dem **Ursprung** des Katapults:

| Spannung | 0,1 | 0,2 | 0,3 | 0,4 | 0,5 | 0,6 | 0,7 | 0,8 | 0,9 | 1,0 | Aufprall | Korb (Mitte) trifft |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| schwach | 34 | 33 | 28 | 17 | 0 | | | | | | 0,50 | 0,35–0,55 |
| mittel | 36 | 40 | 41 | 39 | 33 | 25 | 14 | | | | 0,80 | 0,65–0,80 |
| stark | 36 | 43 | 46 | 48 | 47 | 44 | 40 | 32 | 23 | 12 | 1,09 | 0,90–1,10 |

Murmel, Gummiball und Stahlkugel fliegen gleich. Die **Bowlingkugel** kommt auf 0,35 / 0,52 / 0,68 (Korb bei „mittel“:
0,40–0,55). Fällt eine Kugel erst im Spiel in den Löffel, bleibt sie darin liegen und fliegt genauso weit.

### Würfe: Trampolin

Fallhöhe = Unterkante der Kugel beim Loslassen über der Haut (Haut auf 0,10). Kugel genau über die Mitte setzen. Alle Kugeln
springen gleich.

| `neigung` | Fallhöhe | 0,1 | 0,2 | 0,3 | 0,4 | 0,5 | 0,6 | 0,7 | 0,8 | 0,9 | 1,0 | 1,1 | 1,2 | 1,3 | Aufprall | Korb trifft |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 15° | 0,2 | 21 | 22 | 12 | | | | | | | | | | | 0,37 | 0,30–0,40 |
| 15° | 0,4 | 23 | 32 | 35 | 33 | 26 | 13 | | | | | | | | 0,68 | 0,50–0,70 |
| 15° | 0,6 | 24 | 36 | 43 | 47 | 48 | 44 | 37 | 27 | 13 | | | | | 0,98 | 0,80–1,00 |
| 15° | 0,9 | 25 | 38 | 48 | 56 | 62 | 66 | 67 | 65 | 61 | 55 | 46 | 35 | 22 | 1,43 | – |
| 30° | 0,2 | 14 | 13 | 9 | 2 | | | | | | | | | | 0,42 | 0,30–0,35 |
| 30° | 0,4 | 15 | 17 | 18 | 17 | 14 | 9 | 3 | | | | | | | 0,74 | 0,45–0,65 |
| 30° | 0,6 | 14 | 18 | 20 | 21 | 21 | 20 | 17 | 14 | 9 | 3 | | | | 1,05 | 0,75–0,95 |
| 30° | 0,9 | 15 | 18 | 22 | 24 | 26 | 27 | 27 | 26 | 25 | 23 | 20 | 16 | 11 | 1,50 | – |

- 15° wirft hoch (über Kisten), 30° flach. 0° federt senkrecht auf 85 % der Fallhöhe zurück.
- 5 cm neben der Mitte getroffen, verschiebt sich der Aufprall um rund 6 cm in dieselbe Richtung.

### Würfe: Wippe

Ein Gewicht fällt auf das hohe Ende (x −0,25), die Last fliegt aus dem Löffel (x +0,25). Fallhöhe = Unterkante des Gewichts
über dem Ballplatz (0,15). Aufprall ab dem **Drehpunkt**, in Klammern der Scheitel der Unterkante. „–“ = Last wird nur gehoben.

| Gewicht | Fallhöhe | Murmel | Gummiball | Stahlkugel | Bowlingkugel |
|---|---|---|---|---|---|
| Murmel | 0,2 | 0,36 (0,17) | 0,42 (0,19) | – | – |
| Murmel | 0,4 | 0,44 (0,19) | 0,55 (0,23) | – | – |
| Murmel | 0,6 | 0,51 (0,22) | 0,66 (0,27) | – | – |
| Gummiball | 0,4 / 0,6 | – | 0,42 / 0,52 | – | – |
| Stahlkugel | 0,15 | 0,54 (0,23) | 0,58 (0,24) | 0,37 (0,17) | – |
| Stahlkugel | 0,25 | 0,65 (0,26) | 0,70 (0,28) | 0,41 (0,18) | – |
| Stahlkugel | 0,45 | 0,90 (0,35) | 0,99 (0,39) | 0,51 (0,22) | – |
| Bowlingkugel | 0,15 | 0,62 (0,25) | 0,63 (0,26) | 0,50 (0,21) | 0,39 (0,17) |
| Bowlingkugel | 0,25 | 0,77 (0,31) | 0,79 (0,32) | 0,61 (0,25) | 0,43 (0,18) |
| Bowlingkugel | 0,45 | 1,08 (0,41) | 1,14 (0,44) | 0,80 (0,31) | 0,49 (0,21) |
| `haengegewicht`, Wippe bei dessen x +0,40 | | 0,95 (0,37) | 1,05 (0,41) | 0,57 (0,23) | – |
| `haengegewicht`, Wippe bei dessen x +0,45 | | 0,78 (0,31) | 0,81 (0,32) | 0,51 (0,21) | – |

- Ein Korb steht am sichersten 5–10 cm **näher** als der Aufprall (sein Rand ist 0,15 hoch).
- **Mindesttempo 0,76 m/s**, darunter wirft sie nicht. Ein nur aufgelegtes Gewicht hebt die Last, wirft sie aber nie.
- Das Hängegewicht genau bei x +0,40 einsetzen; bei +0,35 überlappen die Teile.

### Flaschenzug

- Er bewegt sich ab **0,1 kg Unterschied** und braucht für den ganzen Weg rund 1 s. Kleinster Aufbau für das Auto (0,4 kg):
  **zwei Murmeln** oder eine Stahlkugel; eine Murmel reicht nicht. Gleich schwere Ladungen stehen still.
- Was oben ankommt, rollt nach 1,2–1,3 s mit rund 0,5 m/s bei x 0,35 auf Höhe 0,40 hinaus. Ein Podest 0,4 direkt davor
  übernimmt es, auch das Auto. Ohne Podest landen Kugeln bei x 0,49–0,51.
- Über `korb1` hängt der Balken (0,76–0,80 hoch): Eine Kugel, die hineinfallen soll, muss samt ihrem Durchmesser darunter
  starten, die Bowlingkugel also höchstens auf 0,55, kleine Kugeln auf 0,65.
- Steht etwas unter einem Korb, bleibt er darauf stehen statt es zu zerdrücken. Eine Druckplatte darunter löst er nicht aus.

### Seile durchtrennen

| | Fußpunkt des Seils | Kerze (Teilabstand vom Fußpunkt) | Schere |
|---|---|---|---|
| `haengegewicht` | (−0,10 \| 0) | (−0,05 \| 0), (−0,05 \| ±0,05), (0 \| ±0,05): reißt nach 0,5 s; eine Zelle weiter nach 0,8 s | in Richtung +X bei x −0,25 oder −0,20, z 0 oder ±0,05 |
| `pendelhammer` | (−0,40 \| 0) | (0 \| ±0,05), (0,05 \| ±0,05): 0,5 s; (0 \| ±0,10): 0,8 s | quer: x −0,40 oder −0,35, z ±0,15, auf der Seite z + auch 0,10; Klingen zum Faden (yaw 90 bei z +, −90 bei z −) |

- Zeiten ab brennender Kerze. Das Seil fängt nach 0,1 s Feuer und reißt 0,4 s später. Das Gewicht schlägt 0,32 s danach auf.
- Schere: Klingenzone x 0,025…0,175, z ±0,055, Höhe 0,065–0,135. Sie schneidet auch Ballonfäden.
- Der Laser (Strahlhöhe 0,095) brennt beide Seile durch. Den Hammerfaden muss er von der Seite treffen, von hinten steht die
  Platte im Weg.

### Aufziehauto

- Startet durch einen Stoß ab 0,08 m/s gegen das Heck oder wenn es selbst vorwärts rollt. Frontal angestoßen bleibt es aus.
- Es schiebt Stahl- und Bowlingkugel, wirft Dominos um, löst Handschuh, Schere und Glocke aus. Am Riesen bleibt es hängen.
- Fährt es von einem Podest (0,1–0,4), landet es auf den Rädern und fährt in derselben Spur weiter. An der Tischkante hält es
  nicht an.

### Blasebalg

Er kennt nur zwei Antworten. Zu leicht: Der Deckel gibt ein paar Millimeter nach und kommt zurück. Schwer genug: Er klappt in
0,12 s ganz herunter und pustet einmal, gleich stark, egal was ihn wie gedrückt hat. Fallhöhe = Unterkante über dem Deckel (0,10).

| Was von oben kommt | drückt ihn |
|---|---|
| Stahlkugel, Bowlingkugel | immer, auch beim Darüberrollen oder wenn sie nur daraufliegen (ab 1 kg, nach 0,03 s) |
| Murmel | ab Fallhöhe 0,20; bis 0,15 nie, beim Darüberrollen nie. Zu leicht gefallen bleibt sie auf dem Deckel liegen |
| Gummiball, Domino | nie, aus keiner Höhe. Der Gummiball prallt ab |
| `haengegewicht` (Balg bei dessen x +0,20, quer gedreht auch +0,15) | immer, in jeder Drehung; es bleibt meist darauf liegen, dann bleibt er zu |
| `dominoriese`, Mitte 0,25 oder 0,30 hinter dem Ursprung | immer, wenn er auf ihn kippt; bleibt darauf liegen |
| `korb1` des Flaschenzugs, Balg genau darunter (bei dessen x −0,25) | mit Stahl- oder Bowlingkugel ja, mit einer Murmel nicht; der Korb bleibt auf ihm stehen |
| Aufziehauto (0,4 kg) | nur im Fall, ab 0,10 |

**Danach.** Der gedrückte Deckel ist nach hinten geneigt. Eine Kugel, die senkrecht gefallen ist, rollt von allein nach **−X** herunter
und auf dem Tisch mit rund 0,6 m/s weiter (0,35 s nach dem Stoß an der Kante x −0,10 auf Höhe 0,05: dort schließt eine
Schiene mit yaw 180 an, Mitte bei x −0,25, `y` wie der Balg). Eine Kugel mit Schwung von einer Rampe rollt weiter, wohin sie
wollte. Liegt nichts mehr darauf, füllt er sich in 0,6 s; der nächste Stoß geht frühestens 1,1 s nach dem vorigen. Endet hinten bei
x −0,10 eine Bahn auf Höhe 0,10, versperrt sie der Kugel den Rückweg: lieber von der Seite (±Z) zuführen.

**Windstoß.** 0,36 s lang, 0,9 m weit ab der Düse, schmal: Es zählt die Mitte des Getroffenen, bis ±0,10 neben der Achse, von
der Standfläche des Balgs bis 0,15 darüber. Abstand = Mitte des Ziels ab der Düse (x −0,15). Bewegt nur, was unter 0,25 kg wiegt:

| Abstand | 0,05 | 0,1 | 0,2 | 0,3 | 0,4 | 0,5 | 0,6 | 0,7 | 0,8 |
|---|---|---|---|---|---|---|---|---|---|
| Gummiball, Tempo in m/s | 2,4 | 2,2 | 1,9 | 1,6 | 1,3 | 1,0 | 0,8 | 0,6 | 0,4 |
| Gummiball, Ziel 0,05 daneben | 2,1 | 1,9 | 1,65 | 1,4 | 1,15 | 0,9 | 0,7 | 0,5 | 0,4 |
| Gummiball, Ziel 0,10 daneben | 1,1 | 1,05 | 0,95 | 0,85 | 0,7 | 0,6 | 0,45 | 0,35 | 0,25 |
| Ballon `'ohne'`, Verschiebung in m | 0,48 | 0,51 | 0,45 | 0,38 | 0,32 | 0,26 | 0,20 | 0,15 | 0,10 |
| Domino, quer zum Wind | fällt | fällt | fällt | fällt | fällt | fällt | fällt | fällt | steht |

- **Murmel, Stahlkugel, Bowlingkugel, Auto, Riese und Knallfrosch rühren sich nicht.** (Der Ventilator bewegt die Murmel, der Blasebalg nicht.)
- **Gummiball auf dem Förderband**: nur in Längsrichtung des Bands; quer bläst der Balg ihn nicht herunter.
- **Dominos fallen im Windstoß um**, anders als beim Ventilator: bis 0,7 vor der Düse, 0,10 neben der Achse bis 0,5. Steine, die
  mit der Schmalseite im Wind stehen, bleiben stehen. So startet er eine Reihe aus der Ferne.
- Der Gummiball schafft die kleine Rampe hinauf (0,1) bis Abstand 0,2 sicher, die große (0,25) nur bis 0,1.
- **Kerzen** auf gleicher Standfläche löscht er auf ganzer Länge bis 0,9 (0,10 daneben erst ab 0,5), nach 0,28 s. Kerzen, die 0,1 höher
  stehen, nicht.
- **Windschatten** geben nur feste Teile auf der geraden Linie Düse–Ziel. Ein Klotz mit Mitte bei x 0,20–0,35 schützt jede Kerze dahinter.
  Steht er weiter weg, muss die Kerze Abstand halten (Klotz bei 0,45: ab 0,15 hinter seiner Mitte, bei 0,55: ab 0,20), sonst schaut
  die Flamme oben heraus. Ein Podest ab 0,1 Höhe schützt immer.
- **Ballon am Faden**: mit `faden` 0,2 muss der Balg auf 0,2–0,4 stehen, mit 0,4 auf 0,4; er schwingt dann 0,1–0,19 zur Seite (Abstand
  0,2–0,4), genug, um an einen Kaktus zu stoßen.
- Er passt mit seinem Ursprung auf die Mitte eines Podests (0,3 × 0,2). Auf dem Deckel dürfen nur lose Teile stehen; eine Stahlkugel,
  die der Spieler dort ablegt, löst beim Start sofort aus. Soll er das nicht können, stell etwas Loses darauf oder darüber.

### Kuckucksuhr

Aufziehen: kurzer Impuls auf dem Kanal oder ein Stoß ab 0,1 kg und 0,08 m/s aus jeder Richtung, auch von oben aufs Dach. Sie läuft
danach unbeirrt und nur einmal je Durchlauf; weitere Impulse zählen nicht. Mit `sekunden` = T kommt der Kuckuck bei T, T + 1 und
T + 2 Sekunden, ist nach 0,08 s ganz draußen, bleibt bis 0,38 s und ist nach 0,66 s wieder im Haus; dann ist die Tür zu und fest.

Er trifft, was mit der Mitte 0,10 bis 0,20 vor dem Ursprung steht (Gummiball bis 0,25, Bowlingkugel 0,20 bis 0,25), höchstens 0,03 neben der
Achse. Bei 0,25 bleiben Murmel, Stahlkugel, Domino und Riese stehen. Tempo gleich nach dem Stoß und 0,7 s später:

| | Gummiball | Murmel | Stahlkugel | Bowlingkugel | Aufziehauto |
|---|---|---|---|---|---|
| Tempo in m/s, Mitte bei 0,15 (Bowlingkugel 0,20) | 3,2 → 2,2 | 2,0 → 1,45 | 1,1 → 0,95 | 0,65 | 2,0, fährt dann selbst |
| Mitte bei 0,20 (Bowlingkugel 0,25) | 3,2 → 2,2 | 1,8 → 1,25 | 0,9 → 0,75 | 0,55 | 1,8, fährt dann selbst |
| Rampe hinauf (Mitte bei x 0,60) | klein und groß | klein | keine | keine | |

- **Dominos** fallen und rutschen: Ein einzelner Stein liegt am Ende bei x 0,7–0,8. Reihen aus Einzelsteinen ab 0,10, 0,15 oder 0,20 fallen ganz,
  mit 0,05 und 0,10 Abstand; eine `dominoreihe` mit Mitte bei 0,20 bis 0,30. Der Riese fällt aus 0,10–0,20.
- Trifft er eine Kugel nicht in der Mitte, fliegt sie schräg weg: 0,03 daneben etwa 6°, 0,05 daneben 35–45°.
- **Feste Teile** vor der Tür halten ihn auf, er kommt trotzdem dreimal. Was er dabei berührt, bekommt seinen Stoß: Ein Wecker mit
  Mitte 0,15 bis 0,25 startet beim ersten Ruf.
- **Mehrere Kugeln** hintereinander vor der Tür schiebt er alle auf einmal an. Kommt eine Kugel zurück (Bande, Klotz, eine Rampe, die sie nicht
  schafft), kann der nächste Ruf sie noch einmal treffen; ob der Takt passt, hängt vom Abstand ab, das muss jedes Level für sich messen.
- **Krach**: jeder Ruf 0,5 s, danach 0,5 s Ruhe. Ein `hoerrohr` in Reichweite gibt drei einzelne Impulse. Das Ticken davor hört es nicht.
- Auf dem Dach steht nichts. Das Zifferblatt über der Tür zeigt die Zeit bis zum ersten Ruf: Eine Sekunde ist eine Stundenziffer, bei der Zwölf
  kommt er. Von der Seite sieht man es an den Tannenzapfen: Sie sinken, unten ist es so weit.

### Bewegungsräume (nicht in der Grundfläche, der Editor warnt nicht)

| Teil | frei halten |
|---|---|
| `wippe` | über und unter dem Brett (x ±0,30, z ±0,06) zwischen 0,04 und 0,16; vor dem Löffel ab x 0,25 schräg nach oben |
| `boxhandschuh` | x 0,10…0,45, z ±0,05, bis 0,115 hoch |
| `pendelhammer` | x −0,50…+0,50, z ±0,05: Kreisbogen um (0 \| 0,55) mit Radius 0,55 |
| `katapult` | Bogen des Löffels um x 0,15 mit Radius 0,36, von x −0,21 bis 0,42 hoch, dazu die Kugel im Löffel |
| `flaschenzug` | unter `korb1` (x −0,35…−0,15) von 0 bis 0,47; über `korb2` (x 0,15…0,35) bis 0,52; Auslauf ab x 0,35 auf Höhe 0,40 |
| `haengegewicht` | unter dem Gewicht: x 0,11…0,19, z ±0,04 |
| `kuckucksuhr` | x 0,07…0,22, z ±0,03, bis 0,085 hoch |
| `blasebalg` | über dem Deckel der Weg der Kugel; hinter x −0,10, wohin sie abrollt |

Feste Teile im Weg halten Katapultarm, Handschuh und Körbe an (eine Schiene auf 0,2 über dem Katapult verhindert den Wurf).
Bewegliche Teile werden weggestoßen.

### Fallen

- `spannung`, `neigung` und `richtung` im Inventar festlegen, sonst darf der Spieler sie ändern.
- Eine Kugel, die fast stehen bleibt (unter 0,1 m/s an der Platte), löst nicht aus. Mindestens 0,3 m/s einplanen.
- Stahl- und Bowlingkugel ab 1 m/s in die Seite starten das Auto manchmal. Nicht als Lösung einplanen.
- Einen Riesen nie mit einer Stahlkugel um 0,9 m/s planen: kleine Rampe allein (1,05 m/s) ist zu knapp, große (1,75) sicher.
- Die Bowlingkugel (r 0,09) ist breiter als der Löffel. Sie passt hinein, stößt aber an, was direkt neben der Wippe steht.
- Nach dem Wurf rollen Gewicht und Kugel weiter. Dominos in der Nähe fallen dann oft doch noch um.

## Familie C – Strom & Licht

Stromteile haben `channel` (rot/blau/gruen/gelb). Alles auf demselben Kanal ist verbunden, ein sichtbares Kabel in dieser
Farbe wird automatisch über den Tisch gelegt (Aufgabe Familie C, `src/render/cables.ts`). Ein Kanal ist an, solange
mindestens eine Quelle ihn treibt (ODER). Quellen: `schalter`, `druckplatte`, `fotozelle`, `hoerrohr`, `wecker` und `relais` (Kanal `ausgang`).

| id | Name | Maße / Params | Verhalten, state |
|---|---|---|---|
| `schalter` | Kippschalter | 0,105×0,07, Hebel 0,12 hoch, neigt sich nach −X | Stoß nach +X (ab 0,1 kg und 0,08 m/s) legt ihn um, bleibt an; `on` |
| `druckplatte` | Druckplatte | 0,15×0,15×0,006, abgeschrägt; `gewicht` 0,2/1/3 | an, solange ≥ `gewicht` kg darauf liegen (+0,15 s Nachlauf); Filz fängt Kugeln bis 1,2 m/s; `on`, `kg`, `druck` 0…1 |
| `ventilator` | Ventilator | Rotor r 0,12, Achse 0,18, h 0,3; Strahl r 0,21, 1,2 m nach +X | läuft bei Strom (Anlauf 0,4 s, Auslauf 0,8 s); bewegt nur, was ≤ 1 kg wiegt; `on`, `spin` 0…1, `phase` Umdrehungen |
| `magnet` | Elektromagnet | Galgen 0,6 hoch, Pol 0,42 über dem Ursprung, Pfosten bei z −0,2, Reichweite 0,3 | `ruhe`: an/aus; Signal kehrt den Zustand um; `on`, `haelt` |
| `foerderband` | Förderband | 0,5×0,14×0,1, 0,3 m/s; `dauer` true/false | schwebend; läuft immer oder nur bei Strom (Anlauf 0,5 s); `on`, `speed` m/s, `phase` Meter Bandweg |
| `toaster` | Toaster | 0,28×0,16×0,2; `wurf` hoch/vorn | 2,0 s nach einem Impuls springt der Toast und wirft, was oben liegt; einmalig; trägt nur lose Teile (keine Schalter, Podeste usw.); `heating`, `rest`, `popped` |
| `wecker` | Wecker | 0,14×0,07×0,18, Zifferblatt nach **+Z**; `sekunden` 2/5/10, `ausgang` Kanal | Impuls oder Stoß startet ihn einmalig; danach klingelt er 3 s und schaltet `ausgang` dauerhaft an; `running`, `rest`, `done`, `klingelt` |
| `lampe` | Glühlampe | r 0,08, h 0,3 | **Ziel**; `on` nur mit Strom, `done` bleibt; wirft echtes Licht |
| `laser` | Laser | 0,2×0,08×0,14, Strahlhöhe 0,095; `dauer` true/false | immer an oder nur bei Strom; Strahl ab x = +0,1; brennt Seile/Ballons, zündet; `on` |
| `spiegel` | Spiegel | 0,16 breit, 0,16 hoch, spiegelt nach +X | lenkt den Strahl; Spiegelebene geht durch den Ursprung; Rückseite dunkel |
| `drehspiegel` | Drehspiegel | Trommel r 0,1, 0,075 hoch, darauf Spiegel bis 0,17; Glas 0,15 breit; Etappe 4 | jeder Impuls oder Stoß dreht ihn in 0,5 s um 90° gegen den Uhrzeigersinn; `stellung` 0–3, `winkel` Grad seit dem Start, `dreht`, `offen` |
| `fotozelle` | Fotozelle | 0,06×0,12×0,15, Fenster nach **−X**; `bei` licht/schatten | siehe unten; `on`, `hell` |
| `hoerrohr` | Hörrohr | 0,1×0,08, 0,22 hoch, Trichter nach −X, Kabel bei +X; `weite` 0,3/0,6/1; Etappe 5 | gibt Strom, solange im Umkreis `weite` etwas laut ist, siehe unten; `on`, `pegel` 0…1 (folgt weich) |
| `paternoster` | Paternoster | Schacht x ±0,05, z −0,15…0,05, 0,65 hoch; Einlauf bis x −0,15, Auslauf bis x 0,1; `dauer` true/false; Etappe 6 | hebt Murmeln und Stahlkugeln von der Standfläche auf 0,5, siehe unten; `on`, `phase` (vorbeigefahrene Kabinen, eine je Sekunde), `speed` 0…1, `kugeln` an Bord, `oben` abgelieferte; Ereignis `custom` mit `ort: auf/ab` |
| `relais` | Relais | 0,1×0,08, Kasten 0,07 hoch, offene Schrankenarme bis 0,1; Eingänge `a`, `b` bei −X, `ausgang` bei +X, `art` und/nicht; Etappe 9 | `und`: an, solange beide Eingänge an sind; `nicht`: an, solange `a` aus ist, `b` ist nicht angeschlossen; `on` |
| `roboter` | Blechroboter | 0,16×0,1×0,3, Gesicht nach **+Z** | **Ziel**; wacht bei Impuls oder Stoß auf; `done`, `wach` Sekunden |
| `grammophon` | Grammophon | 0,3×0,3×0,45, Trichter nach **+Z** | **Ziel**; spielt ab dem ersten Impuls weiter; `done`, `tempo` 0…1, `phase` Umdrehungen |

„Impuls“: kurzes Signal genügt, danach darf der Kanal wieder ausgehen. „Stoß“: ab 0,1 kg und 0,08 m/s, aus jeder Richtung
(beim Schalter nur nach +X). Der Gummiball (0,13 kg) reicht dafür, ein Ballon nicht.

**Schalter.** Ein Domino löst ihn aus 0,10 oder 0,15 m Abstand aus, das Ende einer `dominoreihe` mit Mitte bei −0,20 oder
−0,25. Kugeln dürfen 5 cm neben der Mitte ankommen. Die Kugel bleibt davor liegen oder prallt zurück, sie rollt nicht durch.
Trifft ihn etwas von einer anderen Seite (ab 0,1 kg und 0,16 m/s), bleibt er aus, aber der Hebel zuckt und schnappt zurück: Ereignis `custom` mit
`ort: falsch`, höchstens alle 0,4 s, nur Bild und Ton.

**Druckplatte.** Gummiball 0,13 kg (löst nie aus), Domino 0,131, Murmel 0,28, Stahlkugel 1,4, Bowlingkugel 3,97. Zwei
Dominos auf der Platte reichen für 0,2 kg; was auf etwas anderem steht, zählt mit. Unter 0,35 m/s kommt eine Kugel die Schräge nicht hoch
und tippt die Platte nur an (≈ 0,5 s an). Kugel von der kleinen Rampe: bleibt liegen, dauerhaft an. Von der großen: rollt
darüber, ≈ 0,2–0,4 s an. Gebremst werden nur Kugeln: Das Aufziehauto (0,4 kg) fährt hinüber und drückt sie 0,7 s lang.

**Ventilator.** Weg des ruhenden Gummiballs 1 s / 2 s nach dem Einschalten: 0,62 / 2,0 m bei 0,15 m Abstand, 0,47 / 1,5 m
bei 0,4, 0,25 / 0,9 m bei 0,8. Murmel in 3 s: 0,29 / 0,22 / 0,12 m. Der Strahl reicht am Tisch ±0,15 m zur Seite und bis
0,39 m Höhe (Ballon am kurzen Faden ja, am langen nur mit Podest). Feste Teile auf der Linie Rotor–Ball geben Windschatten,
bewegliche nicht. Dominos fallen im Wind nicht um. Kerzen auf gleicher Höhe löscht er auf ganzer Länge.

**Magnet.** Der Ursprung liegt genau unter dem Pol, er steht aber auf seinem Fuß bei z −0,2 (0,12 × 0,10): Auf einem Podest muss der
Fuß stehen. Eine gehaltene Stahlkugel steht mit ihrem Fuß auf **y = 0,35** (so auch als festes
Teil platzieren) und fällt auf den Punkt senkrecht. Korb und Trichter (r ≤ 0,15) passen darunter. Er hebt ruhende
Stahlkugeln an, deren Fuß auf 0,20 liegt (bis 0,20 m seitlich) oder auf 0,25–0,30 (bis 0,25 m seitlich); auf 0,15 und
tiefer nicht. Vorbeirollende fängt er auf 0,20–0,30 bis 2 m/s und 0,05 m seitlich, fallende bis 0,15 m seitlich aus jeder
Höhe. Auf dem Tisch rollt alles ungestört darunter durch.

**Förderband.** Oberseite 0,1, trägt nur Kugeln und Loses. Alles nimmt die Bandgeschwindigkeit an: Kugeln werden bis 2 m/s auf 0,3 m/s abgebremst,
von der kleinen Rampe seitlich einrollende werden aufgefangen (nicht der Gummiball, nicht von der großen Rampe). Dominos fahren aufrecht mit, auch
über die Fuge zum nächsten Band, und kippen erst am Ende. Solange das Band läuft, zieht es Kugeln zu seiner Mittellinie
(nach 0,2 m Weg liegen sie mittig); so passen sie auch außermittig in eine bündig anschließende Schiene oder Kurve.
0,4 m Weg dauern 1,65 s ab Start. Auf einem stehenden Band
bleiben Kugeln liegen. Vom Ende auf den Tisch:
Murmel und Stahlkugel landen 0,06 m dahinter und rollen mit 0,27 m/s weiter, Gummiball und Bowlingkugel 0,13 m und 0,55 m/s.

**Toaster.** Der Wurf hängt nicht vom Gewicht ab. `hoch`: Scheitel **0,49 m** über der Ruhelage, landet wieder auf dem
Toaster. `vorn`: Scheitel 0,375 m, landet nach 0,63 s **0,59 m** weiter vorn auf Fußhöhe des Toasters, 0,56 m auf +0,1,
0,53 m auf +0,2; ein Korb bei +0,50 bis +0,60 fängt jede Kugel. Ablage oben: ±0,10 × ±0,05 m auf Höhe 0,2, Kugeln bis
1 m/s bleiben dort liegen.

**Laser, Spiegel, Fotozelle.** Strahlhöhe überall 0,095 über der Standfläche (nicht 0,1: Klotz, Bande, Band und Gummiball
sind genau 0,1 hoch und blocken jetzt sicher). Der Strahl reicht 6 m und 12 Spiegel. Ein Spiegel mit yaw Y verbindet die
Richtungen Y − 45° und Y + 45°. Für einen Strahl nach +X: yaw 135 lenkt nach −Z, yaw 225 nach +Z. Die Fotozelle steht mit
demselben yaw wie der ankommende Strahl.

Fotozelle `bei: licht`: an nach 0,2 s ununterbrochenem Licht, bei jeder Unterbrechung sofort aus und frühestens 0,2 s
später wieder an. Liegt der Strahl schon beim Start an, ist sie ab dem ersten Takt an. `bei: schatten` (Lichtschranke):
an, solange ein vorher vorhandener Strahl unterbrochen ist, mindestens 0,2 s; ohne Strahl von Anfang an bleibt sie aus.
Das ist Absicht: Sonst genügte ein beliebiges Teil, das dauerhaft im Strahl steht, und Level 66 wäre mit einer Rampe gelöst.
Durchlässig sind Murmel und Glühlampe. Auf dem Tisch rollt die Stahlkugel (0,07 hoch) **unter** dem Strahl durch;
Gummiball, Bowlingkugel und Domino unterbrechen ihn, fallende Stahlkugeln auch. Welche Zelle es ist, zeigen drei große
Emailleschilder (beide Schmalseiten und oben): Sonne auf hellem Grund für `licht`, Mond auf dunklem für `schatten`. So heißen
sie auch in der Einstellung: „Zeigt: Sonne / Mond“.

**Drehspiegel.** Er ruht wie ein `spiegel` mit yaw + 90° · `stellung`: Ebene durch den Ursprung, blind von hinten, Strahlhöhe
0,095. Von oben gesehen dreht er immer gegen den Uhrzeigersinn, wie `yaw`; nach vier Anstößen steht er wieder wie zu Beginn. Für einen
Strahl nach +X und yaw 135 heißt das: nach −Z, nach +Z, blind, blind.

- **Impuls** ist das Angehen des Kanals, Ausgehen zählt nicht. **Stoß** wie überall ab 0,1 kg und 0,08 m/s, aus jeder Richtung. Was
  liegen bleibt oder nachwackelt, zählt einmal; war es 0,25 s weg, zählt es wieder. Ein Domino stößt ihn aus 0,15 und 0,20 m
  Mittenabstand an.
- **Mehrere Impulse** gehen nicht verloren: Was während der Drehung kommt, wartet in `offen` und folgt gleich darauf.
- **Kugeln und Dominos** bleiben an der festen Trommel liegen, der Spiegel dreht sich frei darüber. Nur was von oben auf den Teller fällt,
  schiebt er beiseite.
- **Unterwegs** wandert der Strahl doppelt so schnell wie der Spiegel, bei yaw 135 also von −Z am Laser vorbei nach +Z. Was
  er streift, reagiert sofort, auch wenn es dünn ist: Ballons platzen, Fäden reißen, Dochte und Seile brennen. Im Stehen braucht er
  dafür wie bisher 0,1 s. Eine Fotozelle ab 0,25 m Entfernung spricht im Vorbeistreichen nicht an, auch nicht bei zwei Drehungen
  hintereinander. Dreht der Spiegel an ihr vorbei, sieht sie den Strahl nur, wenn er dort stehen bleibt.
- Ist sein Kanal beim Start schon an, dreht er sich sofort einmal.
- **Beim Bauen** zeigt der ausgewählte Drehspiegel (ein fester, solange seine Infokarte offen ist) blass gestrichelt, wohin der
  Strahl nach der nächsten Vierteldrehung geht, bis zum ersten Hindernis (`SimWorld.aimTurned`). Ob der Laser schon an ist, spielt
  keine Rolle. Hat sein Kanal eine Quelle, drehen sich die anderen Drehspiegel an diesem Kanal in der Vorschau mit. Zeigt er dem
  Strahl danach den Rücken, erscheint nichts.

**Krach** (`hoerrohr`). Es zählt der Abstand der Mitten auf dem Tisch, bis einschließlich `weite`; Höhe, Richtung und Wände sind
egal. Ein Knallfrosch oder Ballon ist dort laut, wo er platzt, alles andere an seinem Platz.

| Laut ist | wie lange |
|---|---|
| Glocke, je Schlag · Knallfrosch · Ballon, der platzt · Kanone | 0,5 s |
| Rakete beim Abheben | 2 s |
| Wecker | 3 s, solange er klingelt |
| Grammophon | ab dem ersten Ton bis zum Ende |

Zwei Schläge im Abstand unter 0,5 s ergeben einen längeren Impuls, darüber zwei einzelne. Neue laute Teile rufen `b.noise(sekunden, ort?)`,
ein einzelner Schlag dauert `BANG`. Leise bleiben Stöße, Springfedern, der Toaster, der Roboter.

**Paternoster.** Der Eingang liegt auf Höhe der Standfläche: Dort dürfen Kugeln vom Tisch oder aus einem Bahnteil mit Ausgang auf 0
ankommen, mit jedem Tempo, bis 4 cm neben der Mitte. Vor dem Schacht warten sie, bis zwischen zwei Kabinen Platz ist (höchstens 1 s), steigen
ein und sind 2,4 s später oben. Eine Kabine kommt jede Sekunde, jede nimmt eine Kugel.

- **Ausgang**: 0,5 über der Standfläche, zum Anschließen einer Schiene also `y` + 0,45. Fällt die Kugel dort frei hinaus, landet sie auf dem
  Tisch 0,14 hinter dem Auslauf (x = 0,24) und rollt mit 0,4 m/s weiter.
- **Schlange**: Auf dem ebenen Tisch rückt nur die zweite Kugel nach. Kommen mehr auf einmal, gehört eine Schiene mit Gefälle davor, auf ihr
  rücken alle nach.
- **Oben kein Platz**: Liegt direkt am Auslauf etwas, bleibt die Kugel in der Kabine und fährt hinten hinunter noch eine Runde.
- **Ohne Strom** (`dauer: false`) bleibt alles stehen, wo es ist, auch Kugeln in den Kabinen. Anlauf und Auslauf 0,5 s.
- Gummiball und Bowlingkugel passen nicht hinein und versperren den Eingang. Dominos fährt er nicht.
- Er ist ein offener Käfig: Der Laser geht hindurch. Der Platz unter dem Auslauf ist frei.

**Relais.** Auf dem Deckel zwei Lampen für die Eingänge, eine größere für den Ausgang, dazwischen die Schranke aus zwei Armen; offen gibt
sie den Pfeil zum Ausgang frei. Die Schilder an den Längsseiten zeigen ebenfalls dorthin, damit man die Richtung auch bei gedrehtem Kasten
sieht. Bei `nicht` sitzt statt der zweiten Lampe ein Stopfen. Schaltet 0,05 s nach dem Eingang; kürzere Zuckungen lässt es nicht durch. Was
beim Start schon gilt, gilt sofort und ohne Klicken: Ein `nicht`-Relais ist von Anfang an an, außer sein Eingang ist es auch (Fotozelle im
Licht). Mehrere hintereinander gehen, auch im Kreis. Schaltet es sich selbst ab, summt es zehnmal je Sekunde. An `wecker`, `toaster`,
`drehspiegel` und anderen Teilen, die auf einen Impuls warten, löst ein `nicht`-Relais gleich beim Start aus.

## Familie D – Feuer & Luft

Gemessen und durch `tests/parts-d.test.ts` belegt. Drehschritt 45°, wo nichts anderes steht; „rund“ = nicht drehbar.
Vorgaben ohne Angabe: `faden` 0,2, `an` true, `richtung` links, `winkel` 30.

| id | Name | Maße / Params | Verhalten, state |
|---|---|---|---|
| `ballon` | Luftballon | r 0,11; `faden`: 0,2 / 0,4 / `'ohne'`; Mitte auf 0,335 / 0,535 / 0,115; Gewicht am Boden r 0,02; rund | siehe „Ballon“; `frei`, `popped`, `schnitt` 0…1 (Trennstelle ab Gewicht); Körper `ballon`, `faden` |
| `kaktus` | Kaktus | Topf r 0,045, Pflanze r 0,045, h 0,18; rund | Ballon platzt bei Berührung; sonst nur Hindernis |
| `kerze` | Kerze | Teller r 0,04, Wachs r 0,02, h 0,085, Docht 0,085–0,1, Flamme auf 0,13; `an`: true/false; rund | Hitze an Flamme **und Fuß** (Zündschnur läuft außen herunter). Am Fuß gezündet brennt sie nach 0,5 s, am Docht sofort. Fuß heiß 0,3 s nach dem Anzünden. Wind ab 0,4 m/s löscht nach 0,25 s; wieder anzündbar. Der Laser zündet sie nur am Docht (genau auf Strahlhöhe) und endet dort, auch wenn sie brennt; `lit`, `docht` 0…1, `wind` 0…1 |
| `streichholz` | Streichholzschachtel | 0,12×0,06×0,04, Kopf bei x = +0,10; fest verschraubt | Stoß von jeder Seite ab 0,08 m/s und 0,1 kg (wie Auslöserplatten) oder Hitze am Kopf; brennt einmal 6 s; `lit`, `burnt`, `rest` |
| `zuendschnur` | Zündschnur | Länge 0,3, Enden bei x = ±0,15; kein Hindernis | 0,15 m/s; zündbar an beiden Enden und alle 5 cm dazwischen, brennt dann in beide Richtungen; `burn` 0…1, `lit`, `rest` [a,b,…] unverbrannte Stücke 0…1, `funken` [x,y,z,…] lokal |
| `zuendschnurkurve` | Zündschnurkurve | 90°, Radius 0,15; Enden (−0,15 \| 0) und (0 \| ∓0,15); `richtung` links = Ende bei z −0,15, rechts = z +0,15 | wie oben, Länge 0,236. Links um 90° gedreht liegt genau wie rechts |
| `eisblock` | Eisblock | 0,1³, Standfläche oben 0,1; Drehschritt 90° | fest; schmilzt nach 3 s Hitze, Pausen zählen nicht, friert nicht nach; wird in 12 Stufen schmaler (bis halbe Breite), Höhe bleibt, dann weg. Umgekippt ebenso: Schmaler werden immer die Seiten, die gerade nicht oben sind. Solange er kippt oder schief lehnt, behält er seine Form und holt sie im Liegen nach; die Hitze zählt trotzdem. `melt` 0…1, `groesse` 1…0,5, `oben` (`y`, nach einem Sturz `-y`, `x`, `-x`, `z`, `-z`: seine Achse, die beim Schmelzen nach oben zeigt), `done` |
| `kanone` | Kanone | x −0,14…+0,12, Breite 0,12; Lunte bei x = −0,15; `winkel` 0/15/30/45 | schießt 0,5 s nach dem Zünden einmal; Kugel r 0,03, 0,88 kg Stahl, magnetisch, 4 m/s, Körper `kugel`; `lit`, `rest`, `fired`. Rückstoß nur in der Ansicht |
| `knallfrosch` | Knallfrosch | 0,08×0,06×0,08, 0,12 kg; rund | **beweglich** (Körper `frosch`); knallt 1 s nach dem Zünden; `lit`, `rest`, `exploded` |
| `rakete` | Rakete | h 0,5, Startplatte r 0,07, Lunte bei x = −0,10 | **Ziel**; 1,5 s Countdown, dann Höhe = 0,3·t² + 0,5·t³ (1 s: 0,8 m, 2 s: 5,2 m, 3 s: 16 m) durch alles hindurch; `lit`, `countdown`, `flight` (m), `done` beim Abheben; bläst 1 s lang im Umkreis 0,35 Leichtes weg |
| `giesskanne` | Gießkanne | 0,34 lang, 0,31 hoch, Platte bei x = −0,15, Ausguss auf 0,17; unter dem Hals (x ab 0,05) sind 0,15 frei | Auslöserplatte; kippt und gießt 2 s auf eine Stelle bei x = **+0,25**, einmal je Lauf; `kipp` 0…1, `giesst`, `rest` s, `leer`, `fleck` [x,y,z] lokal; Körper `kanne`, `platte`; siehe „Wasserregel“ |
| `blume` | Blume | Topf r 0,045, h 0,07; Pflanze bis 0,27; Blüte schaut nach **+Z**; `licht`: false/true | **Ziel**; braucht Wasser, mit `licht` auch Licht; `nass`, `hell`, `wuchs` 0…1, `done`, `bluete` 0…1 (Aufgehen nach `done`); siehe „Blume“ |

### Zündregel

Hitze- und Zündpunkte liegen am Boden auf dem 5-cm-Raster. Es zählt die Lücke zwischen zwei Kontaktpunkten:
**bis 8 cm zündet es immer, ab 9 cm nie.** Also: bündig ja, eine Rasterzelle Lücke ja (auch diagonal), zwei Zellen nein.

| Teil | gibt Hitze ab bei | fängt Feuer bei |
|---|---|---|
| Schnur, Kurve | beiden Enden, 0,6 s lang ab Ankunft der Flamme oder ab dem Anzünden dort; an Knoten auch unterwegs (siehe unten) | beiden Enden und allen 5 cm dazwischen, jeweils an der nächstgelegenen Stelle |
| Streichholz | (+0,10 \| 0) | (+0,10 \| 0) |
| Kerze | rundum, 0,05 von der Mitte; dazu Flamme auf 0,13 (Radius 0,05) | rundum, 0,05 von der Mitte; dazu Docht auf 0,095 |
| Kanone / Rakete | – / beim Abheben rundum, nur bündige Nachbarn (0,10 von der Mitte) | (−0,15 \| 0) / (−0,10 \| 0) |
| Knallfrosch, Eisblock, Ballonfaden | Knall zündet Nachbarn sofort / – / – | rundum, 0,05 von der Mitte |
| Seile (Hängegewicht, Pendelhammer) | – | Fußpunkt des Seils |

- **Bündige Mittenabstände** in einer Linie (+X): Schnur → Schnur 0,30 · Schnur → Kanone 0,30 · Schnur → Rakete 0,25 ·
  Schnur ↔ Kerze/Knallfrosch/Eis/Ballon 0,20 · Kerze → Kanone 0,20 · Kerze → Rakete 0,15 · Streichholz → Schnur 0,25 ·
  Streichholz → Eis/Ballon/Knallfrosch/Kerze 0,15 · Kerze ↔ Eis/Ballon/Knallfrosch/Kerze 0,10. Jeweils 0,05 mehr geht auch.
- **Knoten an der Mitte.** Ein Schnurende, eine Kerze und ein Streichholzkopf sind an der nächstgelegenen Stelle einer Schnur
  angeknotet, auch mitten auf ihr, bis 8 cm Lücke wie überall. Dort geht das Feuer in **beide Richtungen** über: vom Ende auf
  die Mitte und, wenn die Schnur dort durchgebrannt ist, 0,1 s später von der Mitte auf das Ende (die Kerze, das Streichholz).
  Es ist gleich, ob die Flamme am Knoten ankommt oder dort erst angezündet wird.
  Von Schnur zu Schnur springt Feuer nur an Knoten; zwei Schnüre, die ohne Knoten nebeneinander liegen, zünden einander nicht.
- **Alles andere** (Kanone, Rakete, Knallfrosch, Eis, Ballon, Seile) zündet eine Flamme unterwegs nur, wenn die Schnur es
  berührt; erst ihr Ende reicht eine Zelle weiter. (Genau: bis 4,4 cm neben der Schnur, bei runden Teilen 9,4 cm von der Achse.)
- Höhe zählt mit: Bodenteile auf verschieden hohen Podesten zünden einander nicht.
- **Zeiten**: bündige Schnur 1,8 s je Stück (die nächste fängt 3 cm vor dem Ende Feuer), mit einer Zelle Lücke 2,1 s,
  Kurve bündig 1,36 s. Brennende Kerze zündet Nachbarn nach 0,4 s, Kerze zu Kerze 0,9 s je Kerze, Streichholz nach 0,1 s.
- **Laser** (Strahl auf 0,095 über dem Fuß) zündet auf gleicher Ebene nur Kerzen, schmilzt Eis (3 s, danach geht der Strahl
  weiter), trennt Ballonfäden und Seile. Schnur, Lunten, Knallfrosch und Streichholz liegen darunter: Kerze dazwischen.
  Er zündet nur, was er trifft, nichts daneben. Trifft er Wachs oder Teller (Kerze oder Laser auf einem Podest), passiert
  nichts. Bauteile legen das mit `beam` an ihrem Zündpunkt fest (`Ignitable` in `src/sim/types.ts`).
- **Wind** löscht nur Kerzen, hinter festen Teilen nicht.

**Verbindungsstücke (nur Darstellung).** Wo Feuer über eine Lücke springt, zeichnet das Spiel ein Stück Schnur vom einen
Teil zum anderen, schon beim Aufbauen. Es brennt genau in den 0,1 s durch, die der Sprung dauert. **Wo kein Stück liegt und sich
nichts berührt, springt auch nichts über.** Die Knoten zwischen Schnüren, Kerzen und Streichhölzern stehen in
`src/sim/parts/_knoten.ts`, Simulation und Bild benutzen dieselbe Liste; wer angeknotet werden kann, trägt `tie` an seinem Zündpunkt
(`Ignitable` in `src/sim/types.ts`). Die übrigen Stücke berechnet `src/render/views/_anschluss.ts` aus den Hitze- und Zündpunkten,
ein neues Feuerteil braucht dort einen Eintrag in `GIVES` oder `TIED`. Gezeichnet wird die Flamme vor einem Anschluss etwas schneller als simuliert, damit sie ankommt, bevor das
nächste Teil brennt. `tests/schnur.test.ts` prüft beides, auch in dichtem Gewirr. Ohne Stück zündet nur, was keine
Schnur hat: Streichholz neben Streichholz, Knallfrosch, Ballon oder Seil, der Knall des Knallfroschs und die abhebende Rakete.

### Wasserregel

Gemessen und durch `tests/wasser.test.ts` belegt; das Feld steht in `src/sim/water.ts`.

- **Wohin.** Der Strahl fällt in einem kurzen Bogen auf die Stelle 0,25 vor der Kanne und hinterlässt dort eine runde Pfütze, die bis zum
  Ende des Laufs bleibt. Höhe des Strahls bei x 0,19 / 0,21 / 0,23 / 0,24: 17 / 14 / 9 / 5 cm. Er kommt also über nichts hinweg, was
  höher ist: Ein Kaktus bei 0,25 wird gegossen, was dahinter steht, bleibt trocken.
- **Wie groß.** Halbmesser 5 cm beim ersten Tropfen, nach 1 s 9 cm. Auf dem Raster heißt das: **die Zelle in der Mitte und alle acht
  daneben werden nass, zwei Zellen weiter nichts.** Das gilt auch, wenn die Kanne um 45° gedreht steht.
- **Von weiter oben** landet das Wasser etwas weiter vorn. 0,25 und 0,30 vor der Kanne wird es aus jeder Höhe nass, auch 0,05 seitlich:

  | Kanne steht höher als das Ziel um | 0 | 0,1 | 0,2 | 0,3 | 0,4 |
  |---|---|---|---|---|---|
  | Mitte der Pfütze bei x | 0,250 | 0,267 | 0,282 | 0,294 | 0,305 |
  | nass bei z = 0 | 0,20–0,30 | 0,20–0,35 | 0,20–0,35 | 0,25–0,35 | 0,25–0,35 |

- **Feste Teile sind ein Dach.** Klotz, Podest, Schiene, Lampe, Eisblock und Ähnliches fangen das Wasser auf: Die Pfütze liegt dann oben, darunter bleibt
  alles trocken. Bewegliches (Kugeln, Dominos) hält nichts ab und wird auch nicht weggespült. An Feuerteilen und Blumen läuft das Wasser herunter.
- **Nass wird, wessen Zündpunkt in der Pfütze liegt** (Tabelle „Zündregel“; bei runden Teilen zählt die Mitte), auf gleicher Höhe wie sie. Was erst
  später hineingerät, wird es auch. **Nasses fängt für den Rest des Laufs kein Feuer mehr**, weder durch Flamme, Glut, Laser noch Knall.
- **Zeiten** ab dem Stoß auf die Platte: Wasser verlässt die Kanne nach 0,4 s, trifft nach 0,6 s auf, versiegt nach 2,4 s. Was 5 cm neben der Mitte
  liegt, ist sofort nass, 7 cm daneben 0,5 s später, 8 cm daneben 0,8 s später.

| Teil | wenn es nass wird |
|---|---|
| Kerze | geht aus und bleibt aus. Das Wasser muss von oben auf die Flamme fallen: Steht sie höher als die Kanne, brennt sie weiter |
| Zündschnur, Kurve | nur das Stück in der Pfütze ist nass: 18 cm, wenn sie durch die Mitte läuft, 15 cm bei 5 cm Abstand. Eine Flamme geht an seinem Rand aus; das trockene Stück dahinter lässt sich vom anderen Ende her noch zünden („Brandschneise“). Ein nasses Ende oder ein nasser Knoten gibt kein Feuer weiter und nimmt keins an |
| Streichholz | es zählt der Kopf (+0,10 \| 0): geht aus, kein Stoß entzündet es mehr |
| Kanone, Rakete | es zählt die Lunte (−0,15 \| 0) / (−0,10 \| 0): kein Schuss, kein Start, auch wenn die Lunte oder der Countdown schon läuft. Abgehoben ist abgehoben |
| Knallfrosch | knallt nie mehr, auch nicht in der letzten Sekunde und nicht durch einen anderen; bleibt nass, wohin er auch rollt |
| Ballonfaden, Seile | in der Pfütze nicht mehr brennbar, schneiden geht weiter. Der Laser trifft Seile und Fäden auf 0,095, also darüber |
| Eisblock | nichts, Eis ist schon nass. Es schmilzt wie immer in 3 s, und Schmelzwasser löscht nichts |
| Strom, Laser, Kaktus und alles andere | nichts, kein Kurzschluss |

Ereignisse: `trigger` (Kanne kippt), `extinguish` mit `data.nass` (eine Flamme ist durch Wasser ausgegangen). Wird etwas nass, das nicht brannte, gibt es
kein Ereignis; `nass` steht im Zustand (bei Schnüren die Abschnitte [a,b,…] 0…1).

### Blume

- Wasser muss über den Topfrand (0,07) kommen; die Kanne darf also gleich hoch oder höher stehen, nicht tiefer. Kanne und Blume passen bei 0,25 und
  0,30 nebeneinander, auch 0,05 seitlich; bei 0,20 lehnt der Editor ab.
- Ohne `licht`: 1,2 s aufrichten (`wuchs` bis 0,5), 1,5 s Knospe (bis 1), dann `done`; danach öffnet sich die Blüte in 1,2 s.
- Mit `licht: true`: Das Wasser richtet sie auf, aber die Knospe bleibt zu, solange es dunkel ist. Sie braucht **1,5 s Licht am Stück**; im Dunkeln geht sie
  ebenso schnell wieder zurück. Wasser und Licht dürfen in beliebiger Reihenfolge kommen. Licht ist
  - eine leuchtende `lampe` bis **0,35** Abstand, Mitte zu Mitte auf gleicher Höhe (0,30 | 0,20 geht noch, 0,30 | 0,25 nicht); nichts wirft Schatten,
  - der `laser`, der die Pflanze trifft: auf gleicher Ebene immer, eine Stufe höher erst, wenn sie steht. Der Strahl endet dort.
- **Lichtschranke.** Schlaff endet sie im Bild bei 0,14. Aufgerichtet steht die Knospe über der Topfmitte im Strahl eines Lasers, der **0,10 höher** steht
  (Strahl auf 0,195; Halbmesser 1,5 cm): Ab `wuchs` 0,2, das ist 0,48 s nach dem ersten Wasser, endet er an ihr, vorher geht er frei über sie hinweg.
  Das gilt aus jeder Richtung, mit und ohne `licht`, und bis zum Ende des Laufs. Nur Strahlen und Wind spüren die Knospe, Kugeln und Wasser nicht. Ein
  Strahl auf gleicher Ebene (0,095) endet immer an der Pflanze, auch wenn sie schlaff ist; einer ab 0,20 höher geht immer vorbei.
- Kerzen und Feuer sind kein Licht für sie und tun ihr auch nichts.
- Nur fürs Auge: Nach `done` steigt Blütenstaub auf, und 2,1 s später landet ein Schmetterling auf der Blüte, bevor die Ergebniskarte kommt.

### Ballon

- Steigt mit 0,4 m/s (nach 0,4 s volles Tempo) bis Mitte 1,4 m und bleibt. Blockiert drückt er mit 0,7 N nach oben (hebt
  rund 70 g); Schienen und Rampen halten ihn auf, unter schrägen Teilen rutscht er seitlich weg.
- Eine Flamme mit weniger als 0,16 m Abstand zur Ballonmitte lässt ihn **sofort** platzen. Kerze am Boden neben `faden` 0,2/0,4
  brennt nur den Faden durch; Kerze auf Podest 0,1 neben `faden` 0,2 und Kerze bis 0,15 neben `'ohne'` platzen ihn bei t = 0.
- Ventilator (läuft bereits), Verschiebung bis zum Stillstand je Startabstand 0,2 / 0,4 / 0,6 / 0,8 / 1,0:
  `'ohne'`, Ventilator am Boden: 0,63 / 0,50 / 0,38 / 0,27 / 0,18 m. Losgeschnitten je Startabstand 0,3 / 0,5 / 0,7 / 0,9:

  | Ventilator auf | 0 | 0,1 | 0,2 | 0,3 | 0,4 |
  |---|---|---|---|---|---|
  | `faden` 0,2 | 0,27/0,22/0,16/0,11 | 0,51/0,40/0,29/0,20 | 0,64/0,50/0,37/0,26 | 0,68/0,54/0,41/0,28 | 0,65/0,52/0,41/0,29 |
  | `faden` 0,4 | 0 | 0 | 0,30/0,24/0,18/0,12 | 0,54/0,42/0,30/0,21 | 0,66/0,52/0,38/0,26 |

  Am Faden pendelt er höchstens 0,12 m aus.
- Der Knall wirft Dominos bis zu diesem waagerechten Abstand um (quer zur Kante stehende nicht zuverlässig): `'ohne'` am
  Boden 0,35, `faden` 0,2 bis 0,20, `faden` 0,4 und aufgestiegene Ballons am Tisch gar nicht.

### Kanone: Flugbahn

Höhe der Kugelmitte über der Standfläche in cm je Abstand vom Ursprung der Kanone (Mündung bei 0,12 / 0,12 / 0,10 / 0,08):

| Winkel | 0,2 | 0,3 | 0,4 | 0,5 | 0,6 | 0,7 | 0,8 | 0,9 | 1,0 | 1,1 | 1,2 | 1,3 | 1,4 | 1,5 | 1,6 | 1,7 | Aufprall |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0° | 9 | 8 | 6 | 4 | | | | | | | | | | | | | 0,53 nach 0,11 s |
| 15° | 15 | 16 | 17 | 17 | 17 | 16 | 14 | 11 | 8 | 4 | | | | | | | 1,14 nach 0,27 s |
| 30° | 21 | 25 | 29 | 32 | 33 | 34 | 34 | 34 | 32 | 30 | 27 | 23 | 18 | 12 | 6 | | 1,65 nach 0,45 s |
| 45° | 30 | 37 | 44 | 49 | 53 | 55 | 57 | 57 | 56 | 53 | 50 | 45 | 39 | 31 | 23 | 13 | 1,80 nach 0,62 s |

In einen Korb auf gleicher Höhe trifft sie bei 30° mit Korbabstand 1,35–1,55, bei 45° mit 1,60–1,80. Mit 0° und 15° fliegt
sie zu flach (Treffer dort nur durch Abpraller). Bei 0° trifft sie Schalter, Glocke und Dominos bis 0,5 m direkt.

### Knallfrosch: Druckwelle

Wirkt auf alle beweglichen Körper, deren Mitte höchstens 0,42 m entfernt ist, waagerecht nach außen und **durch Wände
hindurch**. Dominos fallen bis Abstand 0,40 in jeder Stellung, ab 0,45 bleibt alles stehen. Tempo danach in m/s:

| Abstand | Murmel | Gummiball | Stahlkugel | Bowlingkugel |
|---|---|---|---|---|
| 0,1 | 1,40 | 1,72 | 0,58 | 0,24 |
| 0,2 | 1,06 | 1,32 | 0,44 | 0,18 |
| 0,3 | 0,73 | 0,91 | 0,30 | 0,12 |
| 0,4 | 0,40 | 0,49 | 0,16 | 0,07 |

Sie legt Schalter um (wenn sie nach deren +X drückt, bis 0,4) und startet das Aufziehauto (geprüft bei 0,35), löst
aber keine Auslöserplatten, Glocken, Wecker und Roboter aus. Ein bewegter Knallfrosch (Förderband, Stoß) nimmt seine
Zündung mit und knallt dort, wo er nach 1 s ist.

### Fallen

- `an`, `faden`, `winkel` und `richtung` im Inventar festlegen, sonst darf der Spieler sie ändern. Eine Kerze mit `an: true`
  ist ein Zünder, der bei t = 0 losgeht.
- Eine Schnur neben Eis schmilzt nur 30 % weg; Kerze, Streichholz (6 s) oder Laser schmelzen es ganz.
- Auf einem Eisblock steht nur Bewegliches (Kugeln, Dominos, Knallfrosch, Aufziehauto) oder ein weiterer Eisblock, der
  mitfällt. Feste Teile lehnt der Editor dort ab, sie blieben nach dem Schmelzen in der Luft.
- Schnüre dürfen sich an Ecken und T-Abzweigen berühren, aber nicht kreuzen (gilt als Überlappung).
