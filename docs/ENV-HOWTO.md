# Räume bauen: Anleitung

Ein Raum ist ein Python-Skript `pipeline/envs/<welt>.py`. Vorlage: `pipeline/envs/werkstatt.py` (Architektur, Tisch, Licht,
Requisiten in getrennten Funktionen). Der Vertrag mit dem Renderer steht in `docs/ENV.md`. Die Bibliothek
`pipeline/lib/env*.py` ist gemeinsam: Erweiterungen sind willkommen, wenn vorhandene Aufrufe gleich bleiben.

```bash
P=pipeline/.venv/bin/python
$P pipeline/lib/env_browse.py m .shots/raeume/x.jpg bench_vice_01 …       # Vorschaubilder: m Modelle, t Texturen, h HDRIs
$P pipeline/lib/env_parts.py .shots/raeume/x.jpg [--split] vintage_suitcase  # Modell bei yaw 0, Objektnamen, Maße in cm
$P pipeline/envs/werkstatt.py preview --cam default,links,rechts          # Cycles aus der Spielkamera, ~8 s je Bild
$P pipeline/envs/werkstatt.py preview --cam 0:0.1:0:-40:70:1.2            # tx:ty:tz:Azimut:Polar:Abstand; --cam all
                                                                          # mehrere mit Komma; negativer Anfang: --cam=-1:0:0:…
$P pipeline/envs/werkstatt.py check                                       # schwebende / sich durchdringende Objekte
tools/gpu.sh $P pipeline/envs/werkstatt.py bake --quality draft|mid|final # alles: Texturen, Lightmaps, Panorama, GLB, env.json
tools/gpu.sh $P pipeline/envs/werkstatt.py bake --quality final --only props   # nur eine Lightmap neu
$P pipeline/envs/werkstatt.py export                                      # nur GLB + env.json (Licht und Aufbau unverändert!)
npm run shot -- --parts '[]' --world werkstatt --cam 0,0.1,0,12,62,2.3 --out .shots/raeume/spiel   # so sieht es das Spiel
```

`export` und `bake` tragen die verwendeten Assets selbst in `docs/CREDITS.md` ein (Block je Raum).

Modell-, Textur- und HDRI-Listen mit Schlagworten: `pipeline/cache/polyhaven/_models.json`, `_textures.json`, `_hdris.json`
(von `https://api.polyhaven.com/assets?t=models|textures|hdris`).

## Arbeitsfolge

1. Hülle, Tisch, Licht mit wenigen großen Möbeln. Licht nur mit `preview` einstellen, bis Tisch und Rückwand stimmen.
2. Einmal `bake --quality draft` und im Spiel ansehen (Maßstab, Lesbarkeit, Belichtung).
3. Requisiten in Schichten: Möbel → mittlere Dinge → Kleinkram → Papier, Staub, Späne. Nach jeder Schicht `check`.
4. Alle Kameras (`--cam all`), dann `mid`, dann `final`.

Zeiten der Werkstatt (849 k Dreiecke, vier Karten, M4 Pro, Rechner stark ausgelastet): `mid` 14 min, `final` 33 min, davon
Aufbau 4, neue Tischplattentextur 6 (nur nach einer Änderung an ihr), Lightmaps 14, Panorama 2, Export mit KTX2 5. `export`
allein 4,5 min. Bei weniger Last dauerte der Aufbau nur 84 s.

## Koordinaten

Überall Spielkoordinaten: Meter, x rechts, **y oben**, z zur Startkamera, Tischplatte y = 0, Boden y = −0,9. `yaw` in Grad um
+Y. Modelle schauen bei `yaw=0` nach +Z (in den Raum, wenn sie an der Rückwand stehen). Rechte Wand `yaw=-90`, linke `yaw=90`,
Vorderwand `yaw=180`. Nur die Bibliothek rechnet nach Blender um.

Was die Startkamera (Polar 62°) sieht: den Tisch, die Rückwand nur bis y ≈ 0,6, den Boden dahinter und davor. Die Dichte
gehört also zuerst auf Möbel mit Oberkante um y = 0 an der Rückwand und an das Wandstück direkt darüber. Bei Polar 85° reicht
der Blick an der Rückwand bis y ≈ 1,5. Die Decke sieht man fast nur in Spiegelungen.

## Bausteine (`Room`)

| Aufruf | Zweck |
|---|---|
| `r.unique(name, ecke, u, v, b, h, layers, holes=…, px=…, dens=…)` | ebene Fläche mit eigenen Texturen (Wände, Boden, Tischplatte). Normale = u × v, muss in den Raum zeigen |
| `r.box(name, lo, hi, mat, grain="x", bevel=…, wobble=…)` | Brett, Balken, Rahmen mit Fase und metergenauen UVs; `grain` = Achse der Maserung |
| `r.lathe(name, [(radius, y), …], mat, at)` | Gedrehtes: Knäufe, Gläser, Rollen, Lampen |
| `r.tube(name, punkte, radius, mat)` | Rohre, Kabel, Seile, Drähte |
| `r.mesh(name, ecken, flächen, mat, uvs)` | alles andere |
| `r.image_plane(name, datei, mitte, breite, curl=…)` | Papier, Plakat; `roll=-90` legt es hin. Zeichnen mit `lib/env_draw.py` |
| `r.image_plane(…, bild="<id>")` | Bild, das das Spiel austauschen darf (docs/VARIANTEN.md): eigenes Mesh `bild_<id>`, eigene Textur, `extras.bild`. 2–4 gut sichtbare je Raum |
| `r.paint(o, mat, test)` | gibt einzelnen Flächen eines Modells ein anderes Material (weißes Email im Lampenschirm) |
| `r.ph(asset, (x, y, z), yaw, …)` | Poly-Haven-Modell, steht mit seiner Unterkante auf y. `align`, `pick`, `turn`, `scale`, `drop`, `tris`, `stand` siehe Docstring |
| `r.row([assets], x0, x1, y, z)` | Regalbrett füllen, bis es voll ist (`along="z"` für Seitenwände) |
| `r.sun(richtung, …)` / `r.spot_key(position, ziel, …)` | Hauptlicht (Echtzeit). Genau eines pro Raum |
| `r.sky(hdri, strength, rotation, clamp)` | Himmelslicht; `clamp` entfernt die Sonnenscheibe des HDRI |
| `r.lamp(name, position, farbe, candela)` | kleine Lampe: in der Lightmap **und** in `env.json` für bewegte Teile |
| `r.area(…)` | unsichtbares Fülllicht, nur Lightmap. Sparsam: es muss eine gedachte Quelle haben |
| `r.portal(mitte, richtung, b, h)` | pro Fenster eines, knapp außerhalb: halbiert das Rauschen |
| `r.backdrop(name, mitte, yaw, b, h)` | Aussicht hinter dem Fenster aus dem Himmels-HDRI |

**Material.** `tex(asset, size=…, tint=…, name=…)` für gekachelte Scans auf eigenen Teilen, `plain(…)` ohne Textur. Für große
Flächen `Layers`: Scans übereinander mit Masken aus Rauschen (Putz über Ziegel, Schmutz, Öl), `L.boards(…)` für Dielen und
Bretter aus nahtlosen Holzscans. Das Ergebnis wird gebacken, im GLB landen nur Farbe, Normale, Rauheit.

**Lightmaps.** `r.lightmaps = {"arch": {"size": 2048}, …}`; jedes Objekt nennt seine Karte in `lm=`. `lm=None` = nur Panorama
(Glas, Leuchtendes). `lm="on:boden"` = Krümel und flache Dinge, die die Texel der `unique`-Fläche darunter mitbenutzen (Späne,
Papier an der Wand, Nägel): kostet keinen Platz. `dens=` gibt wichtigen Dingen mehr Texel.

**Was automatisch passiert.** Modelle werden nach Größe und Entfernung vereinfacht. Alle deckenden Requisiten teilen sich
wenige 4096er-Atlanten (`r.atlases`, `r.atlas_px`), die Kachelgröße folgt der Nähe zum Tisch (`px=2` gibt einem Modell mehr).
Alles mit derselben Lightmap wird ein Mesh, Draw Calls = Materialien × Lightmaps.

## Licht

- Werte wie in three.js: Sonne in W/m², Lampen in Candela. Zielwerte in `preview` bei `exposure` 1: Tischplatte im Schatten
  mittelhell, Sonnenfleck etwa 3–4-mal so hell. Ein realistisches Verhältnis (20 : 1) macht das Spiel unlesbar.
- Durch Fenster kommt wenig an: Himmel kräftig hochdrehen (Werkstatt 7) und die Aussicht mit `gain` wieder abdunkeln.
- Die Lightmap enthält alles außer dem Direktanteil des Hauptlichts. Lampen, deren Licht man flackern sehen soll, gehören
  trotzdem hinein, der Renderer flackert nur auf bewegten Teilen.

- Panorama und Lightmap müssen dasselbe Licht zeigen, sonst wirken die Spielteile im Raum aufgeklebt. `bake` rendert das
  Panorama deshalb mit vollem Himmel statt der gedämpften Aussicht (`backdrop(gain=…)` wirkt nur im sichtbaren Raum) und mit
  sichtbaren `area`-Lichtern. Lampen aus `env.json` fehlen im Panorama absichtlich, der Renderer rechnet sie dazu.
- Danach vergleicht `bake` (auch `pano`) die Beleuchtung nach oben im Panorama mit der Tisch-Lightmap: Zeile „Abgleich
  Panorama/Lightmap … Faktor“. Über Faktor 1,6 endet der Lauf mit `FEHLER` und Exit-Code 1 (Dateien sind trotzdem
  geschrieben). Übliche Ursache: ein Licht, das nur eine Seite sieht, oder eine helle Lampe dicht über dem Tisch.
- Für den Abgleich muss die Tischplatte eine `r.unique`-Fläche bei y = 0 sein.

## iPad

Die Tablet-Fassung (docs/IPAD.md) wird per Skript aus den fertigen Raumdateien abgeleitet, niemand baut einen Raum doppelt.
Damit das klappt:

- Texturseiten durch 4 teilbar: macht der Export selbst.
- Lightmap-Inseln haben 4 Texel Abstand (`pad` 3 + 1, Vorgabe in `env_uv.pack`), damit halbe Kantenlänge nicht ausblutet.
  `"pad"` in `r.lightmaps` nicht kleiner setzen.
- Materialien sprechend benennen (`name=` bei `tex`/`plain`): Der Name landet im GLB.
- Bild auch in 4:3 und 3:4 ansehen, dort sind mehr Decke und Boden zu sehen: `preview --size 1366x1024` und `1024x1366`,
  im Spiel `npm run shot -- … --size 1024x1366`.

## Austauschbare Bilder

`bild="<id>"` an `image_plane` genügt. Das Bild wird wie alles andere mitgebacken und beim Export herausgelöst; UV 0–1 läuft
über das ganze Bild, die Lightmap-UV bleibt. Die per Code gezeichnete Datei ist die Fassung `pur`, die andere liegt mit gleichem
Seitenverhältnis unter `public/illustrationen/plus/wand/<id>.webp`. Ids sind im ganzen Spiel eindeutig, jedes Bild kostet einen
Draw Call. Der Export nennt sie in der Zeile „austauschbare Bilder“. Werkstatt: `getriebe`, `rakete`, `katapult`, `murmelwerk`.

## Fallen

- `import bpy` muss vor `bmesh`/`mathutils` stehen, sonst gibt es sie nicht.
- Einfache Ebenen am Raumrand lassen an den Kanten Licht durch: `shell()` der Werkstatt setzt dicke Kästen dahinter.
- Flächen, die auf einer `unique`-Fläche aufliegen, 0,5 mm absetzen, sonst flimmert es.
- Viele Modelle bestehen aus einer Auslage mehrerer Varianten: mit `env_parts.py --split` ansehen, mit `pick=` wählen.
- Holzscans haben verschiedene Maserungsrichtungen: `mat["grain"] = "v"`, wenn sie im Bild senkrecht läuft.
- `Layers`-Materialien rechnen in Metern ab der Ecke der Fläche (u, v), nicht in Raumkoordinaten.
- `r.glass(o)` nur für Fensterscheiben und Ähnliches: ohne Lightmap, ohne Schatten, vom Panorama beleuchtet. Dort die Grundfarbe
  fast schwarz wählen (`(0.02, 0.03, 0.03)`, `alpha=0.10`), sonst legt das Himmelslicht einen blauen Schleier über die Scheibe.
- Gläser, Flaschen, Kolben im Raum: normales Material mit `alpha` < 1 und `lm="props"`, kein `r.glass`. Dann stimmt ihr Licht.
- Die Lightmap der Tischplatte muss mit `tisch` anfangen: Der Renderer misst daran das Umgebungslicht für die Spielteile.
- `check` meldet „flimmert“, wenn zwei eigene Flächen in derselben Ebene liegen: eine um 1 mm zurücksetzen. Unsichtbare (unter
  einer Platte) sind harmlos.
- Blanke Metallschirme von Lampen spiegeln im Spiel nur das dunkle Panorama und wirken durchsichtig: innen mit `r.paint` weiß.
  Direkt neben der Birne ist die Lightmap so hell, dass Weiß zur flachen Scheibe ausbrennt: `plain(…, game_color=(0.07, 0.057,
  0.039))` gibt dem Material nur im Spiel eine dunklere Farbe, der Bake rechnet weiter mit der echten.
- Hängt an einem Modell etwas tiefer als sein Fuß (Knebel des Schraubstocks, Kabel), steht es sonst auf dem Knebel und schwebt:
  `stand="<Objektname des Fußes>"`. `check` meldet es danach weiter als schwebend, das ist dann in Ordnung.
- `check` meldet auch gewollte Berührungen (Griff in der Halterung). Alles über 10 mm ansehen.
- Nach jeder Änderung an Aufbau oder Licht neu backen. `export` allein passt nur bei Material- und `env.json`-Änderungen.
  Hat sich die Anordnung der Lightmap geändert, meldet `export` das als `FEHLER` und nennt die Karte.
- **Bakes vom 25.12.2026 vor 20:16 Uhr haben Streifen** (gepunktete dunkle oder helle Linien quer über einzelne Flächen,
  gefunden am Stuhl der Werkstatt): Einzelne Vierecke lagen in zwei Lightmap-Inseln. Die Bibliothek ist repariert. `export`
  behält bei solchen Räumen die alte Anordnung, damit nichts verrutscht, und meldet „zerrissene Dreiecke … neu backen“. Es
  genügt `bake --quality … --only <karte>` für die genannten Karten.
