# Räume: Vertrag zwischen Blender-Pipeline und Renderer

```
public/envs/<welt>/
  room.glb        kompletter Raum samt Tisch, statisch
  lm_*.…          Lightmaps (HDR)
  pano.hdr        Reflexions-Panorama
  env.json        alles Weitere (Typ `EnvConfig` in src/render/environment.ts)
```

**Geometrie.** Meter, Y oben, Tischmitte = Ursprung, Tischplatte y = 0, 2,6 × 1,4 m, 6 cm dick, Boden y = −0,9. Die
Tischplatte ist frei (Deko nur unter dem Tisch, an Wänden, auf Regalen, neben dem Tisch). Kamera bewegt sich vor allem auf
der +Z-Seite, Azimut ±80°, Polar 25–85°, Abstand 0,6–3,2 m: Alles, was dabei ins Bild kommt, muss fertig aussehen, auch
die Rückwand in Unschärfe. Kein Objekt darf zwischen Kamera und Tisch hängen. Richtwert: ≤ 1,5 Mio. Dreiecke, ≤ 120 Draw
Calls (nach Material + Lightmap zusammenfassen).

**Lightmaps.** Zweite UV (`TEXCOORD_1`), überlappungsfrei. `mesh.extras.lightmap = "<name>"` verweist auf `lm_<name>`.
Inhalt: diffuse Beleuchtung ohne Farbe, wie Blender sie backt (= E/π, linear), und zwar **Gesamtlicht minus
Direktanteil des Hauptlichts**. Der Renderer setzt `lightMapIntensity = π`. Objekte ohne Lightmap bekommen
`extras.lightmap = null` und werden nur vom Panorama beleuchtet (kleine, bewegte oder durchsichtige Dinge).
Der Entwurf (`bake --quality draft`) schreibt EXR (half, ZIP), `mid` und `final` schreiben KTX2 (Basis UASTC HDR 4×4, auf der
Grafikkarte BC6H, ohne Mipmaps, rund 0,9 MB je 1024²). `format` in env.json nennt die Endung. In KTX2 liegt Bildzeile 0 oben wie
in glTF, der Renderer spiegelt nicht. Die 6×6-Varianten kann der Transcoder von three.js nicht lesen.

**Schatten.** `mesh.extras.castShadow = false` nimmt ein Mesh aus dem Schatten des Hauptlichts (Glas, Aussicht).

**Panorama.** Equirektangular 2048×1024, HDR, aus (0, 0.35, 0), Tischplatte sichtbar, ohne die direkte Sonnenscheibe.
Lichtstärken wie in den Lightmaps: voller Himmel hinter den Fenstern, Flächenlichter sichtbar. Lampen aus `lights` fehlen
darin, der Renderer rechnet sie dazu. `bake` prüft beides gegeneinander.
Dient als Umgebungslicht und Spiegelung der bewegten Teile (parallaxenkorrigiert mit `parallaxBox`).

**Hauptlicht.** Ein Licht bleibt in Echtzeit mit Schatten: Sonne/Mond als `directional`, im Labor eine Lampe als `spot`.
Zahlenwerte entsprechen Blender (Sonne in W/m² = `intensity` in three.js).

```jsonc
{
  "format": "ktx2",                      // oder "exr" (Entwurf)
  "exposure": 1.0,
  "keyLight": { "type": "directional", "direction": [0.5, -0.7, -0.5], "color": [1, 0.86, 0.66], "intensity": 4.0,
                "angularRadius": 0.5, "position": [0, 2, 0], "angle": 45 },   // nur bei spot: position, angle = voller Kegelwinkel, radius = Lampengröße in m
  "lights": [ { "name": "Pendelleuchte", "position": [0.8, 1.1, -0.4], "color": [1, 0.7, 0.4], "intensity": 3, "flicker": 0 } ],
                                         // schon in der Lightmap enthalten; Echtzeit nur für bewegte Teile
  "panorama": "pano.hdr", "panoramaPosition": [0, 0.35, 0],
  "parallaxBox": { "min": [-2.6, -0.9, -1.8], "max": [2.6, 1.9, 2.6] },
  "godrays": { "density": 0.6, "color": [1, 0.9, 0.7] },
  "dust": { "count": 400, "min": [-2, 0, -1.5], "max": [2, 1.6, 1.5], "color": [1, 0.9, 0.7] },
  "grade": { "temperature": 0.1, "contrast": 1.05, "saturation": 1.05, "lift": [0, 0, 0], "vignette": 0.25 },
  "cameraBounds": { "min": [-2.3, 0.05, -0.6], "max": [2.3, 1.7, 2.4] },
  "defaultCamera": { "target": [0, 0.1, 0], "azimuth": 12, "polar": 62, "distance": 2.3 }
}
```

`cameraBounds` steht noch einmal in `ROOMS` (`src/ui/stage.ts`), damit sich Ansichten ohne Grafik berechnen lassen. Wer die
Grenzen ändert, ändert beides; `tests/kamera.test.ts` vergleicht.
