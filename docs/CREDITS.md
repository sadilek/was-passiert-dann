# Quellen

Alle Fremd-Assets stehen unter CC0, nur die Schriften unter der SIL Open Font License (siehe unten). Format: `asset-id` – Quelle – verwendet in.

## Schriften

SIL Open Font License 1.1, auf lateinische Zeichen reduzierte woff2-Dateien von Google Fonts, Lizenztexte daneben in
`src/ui/fonts/`.

- `federo` – Federo, Cyreal (Olexa Volochay) – Titel und Überschriften
- `alegreya-sans` (400, 400 kursiv, 500, 700) – Alegreya Sans, Juan Pablo del Peral, Huerta Tipográfica – Bedientexte
- `la-belle-aurore` – La Belle Aurore, Kimberly Geswein – Adeles Handschrift

## Darstellung

- Testraum `public/envs/_test` (nur Ersatz, solange ein Raum fehlt; nicht im Git, `pipeline/test_env.py` erzeugt ihn): `walnut_veneer`, `wood_floor_worn`,
  `white_plaster_rough_01`, `oak_veneer_01` – Poly Haven, CC0 – `pipeline/test_env.py`
- Tonkurve `public/textures/agx.bin`: selbst erzeugt, Abtastung der Ansicht „AgX – Medium High Contrast" von Blender –
  `pipeline/agx_lut.py`

## Werkzeuge für den Tablet-Satz (`pipeline/tablet.ts`)

Im Spiel steckt davon nur der Transcoder, der mit three.js kommt.

- basisu 2.50 – Binomial LLC, Apache-2.0 – kodiert Texturen als KTX2 (ASTC 6×6, ETC1S); fertiges Programm von Homebrew,
  Prüfsumme in `pipeline/lib/env_ktx.py`
- `public/basis/` – Basis Universal Transcoder aus three.js, Apache-2.0
- meshoptimizer 1.2 – Arseny Kapoulkine, MIT – vereinfacht und komprimiert die Netze
- glTF Transform 4.5 – Don McCurdy, MIT; sharp – Apache-2.0, mit libvips (LGPL-3.0) und libaom (BSD-2-Clause) für AVIF; ktx-parse – Don McCurdy, MIT

App-Symbole und Startbilder (`public/symbole/`): selbst erzeugt, Bilder aus dem Spiel, `tools/symbole.ts`.

## Bauteile: Strom & Licht (Familie C)

Formen, Lacke, Metalle, Zifferblätter und Schilder: selbst erzeugt (`pipeline/parts/c_*.py`, `src/render/cables.ts`).

- `walnut_veneer` – Poly Haven, CC0 – Holz an Schalter, Magnet, Lampe, Spiegel, Grammophon
- `brown_photostudio_02` – Poly Haven, CC0 – nur Umgebung der Vorschaubilder, nicht im Spiel
- Gravuren und Zifferblätter in der Schrift Federo (siehe oben), als Geometrie oder Bild eingebacken

<!-- raum:werkstatt -->
## Raum Werkstatt

Poly Haven (polyhaven.com), CC0:

- Modelle: `Camera_01`, `CheeseBox_01`, `Lantern_01`, `WoodenTable_03`, `adjustable_wrench`, `alarm_clock_01`, `bench_vice_01`, `binder_notebook`, `binoculars`, `bolt_cutters_01`, `book_encyclopedia_set_01`, `brass_blowtorch`, `brass_goblets`, `brass_pot_01`, `brass_pot_02`, `brass_vase_02`, `brass_vase_03`, `brass_vase_04`, `can_rusted`, `cardboard_box_01`, `combination_wrench`, `concrete_cat_statue`, `cross_pein_hammer`, `crowbar_01`, `drill_press_01`, `filmstrip_projector_8mm`, `flathead_screwdriver`, `garden_gloves_01`, `hand_plane_no4`, `handsaw_wood`, `hanging_industrial_lamp`, `hatchet`, `horse_statue_01`, `industrial_pipe_lamp`, `lubricant_spray`, `magnifying_glass_01`, `mantel_clock_01`, `measuring_tape_01`, `metal_jerrycan`, `metal_jerrycan_green`, `metal_jug`, `metal_tool_chest`, `metal_toolbox`, `metal_trash_can`, `oil_tin`, `old_military_compressor`, `old_military_crate`, `old_tyre`, `painted_wooden_chair_01`, `pipe_wrench`, `pliers`, `postcard_set_01`, `potted_plant_04`, `propane_torch`, `retro_multimeter`, `round_spectacles`, `rubber_boots`, `rusted_hacksaw`, `screwdriver`, `seadogs_compass`, `small_oil_can_01`, `steel_frame_shelves_03`, `tea_set_01`, `tongue_groove_pliers`, `vintage_cabinet_01`, `vintage_flashlight`, `vintage_grandfather_clock_01`, `vintage_hand_drill`, `vintage_microscope`, `vintage_oil_lamp`, `vintage_radio_transceiver`, `vintage_spacecraft_instrument`, `vintage_video_camera`, `watering_can_metal_01`, `wicker_basket_01`, `wicker_basket_02`, `wine_barrel_01`, `wooden_bookshelf_worn`, `wooden_broom`, `wooden_bucket_01`, `wooden_bucket_02`, `wooden_crate_01`, `wooden_crate_02`, `wooden_hammer_01`, `wooden_lantern_01`, `wooden_stool_01`, `wooden_table_02`
- Texturen: `fine_grained_wood`, `oak_veneer_03`, `oak_wood_planks`, `plastered_wall_03`, `red_brick_03`, `rough_pine_door`, `rough_plaster_brick_04`, `rough_wood`, `rust_coarse_01`, `rusty_metal_02`, `walnut_veneer`, `weathered_brown_planks`
- HDRI: `garden_nook`
<!-- /raum:werkstatt -->

<!-- raum:labor -->
## Raum Labor

Poly Haven (polyhaven.com), CC0:

- Modelle: `binder_notebook`, `can_rusted`, `cardboard_box_01`, `croissant`, `garden_gnome`, `industrial_pipe_lamp`, `industrial_wall_lamp`, `korean_fire_extinguisher_01`, `medical_box`, `metal_jug`, `metal_stool_01`, `metal_stool_02`, `metal_toolbox`, `oil_tin`, `retro_multimeter`, `round_spectacles`, `rubber_duck_toy`, `small_lpg_tank`, `stationery_supplies`, `tea_set_01`, `vintage_electric_kettle`, `vintage_flashlight`, `vintage_spacecraft_instrument`, `wicker_basket_01`, `wicker_basket_02`, `wooden_bucket_02`, `wooden_crate_01`, `wooden_crate_02`, `wooden_table_02`, `worn_metal_rack`
- Texturen: `blue_metal_plate`, `brick_wall_001`, `green_metal_rust`, `hessian_230`, `large_floor_tiles_02`, `large_sandstone_blocks_01`, `leafy_grass`, `long_white_tiles`, `painted_plaster_wall`, `plastered_wall_03`, `rough_pine_door`, `rough_plaster_brick_04`, `rubber_tiles`, `rust_coarse_01`, `rusty_metal_02`, `rusty_metal_grid`, `scuffed_cement`, `walnut_veneer`, `whitewashed_brick`
- HDRI: `kloppenheim_02`
<!-- /raum:labor -->

<!-- illustrationen:plus -->
## Illustrationen und Wandbilder des Spiels (`mix`, Dateisatz `plus`)

KI-erzeugt: `public/illustrationen/plus/*.webp` und die Zeichnungen auf den Wandbildern `public/illustrationen/plus/wand/*.webp`
stammen vom Bildmodell `meta/muse-image-2` (über OpenRouter). Prompts und gewählte Versuche: `pipeline/illustrationen/motive.py`.
Als Vorlage dienten nur Bilder desselben Modells und Aufnahmen der eigenen 3D-Teile.

Freistellung, Papier, Blaupausen, Tafel und die gesamte Beschriftung der Wandbilder: eigener Code
(`pipeline/illustrationen/ausgeben.py`, `wand.py`), Schriften Federo, La Belle Aurore und Alegreya Sans (siehe oben).
<!-- /illustrationen:plus -->

<!-- illustrationen:pur -->
## Illustrationen der Fassung „Nur Opus“ (nur in `npm run build:pur`)

`public/illustrationen/pur/*.webp`: vollständig aus eigenem Code gezeichnet (`pipeline/illustrationen_pur/`). Eigene Zeichenmodelle,
Sichtbarkeit und Licht aus Blender/Cycles, Feder, Schraffur, Lavierung und Papier in numpy, scipy und Pillow. Kein Bildmodell,
keine fremden Vorlagen, keine Schriften.
<!-- /illustrationen:pur -->

<!-- teile:feuer-luft -->
## Bauteile Feuer & Luft und Effekte

- Holzoberflächen von Poly Haven (polyhaven.com), CC0: `walnut_veneer` (Kanone), `white_maple_veneer` (Streichholz)
- Alles andere ist selbst erzeugt: Formen, Lacke, Metalle, Kordeln und Etiketten (`pipeline/parts/d_*.py`), Rauchwolken
  (`pipeline/vfx/rauch.py`). Beschriftungen mit den Spielschriften (siehe „Schriften“).
- Nur für Vorschaubilder, nicht im Spiel: HDRI `photo_studio_loft_hall`, Textur `wood_table_worn` (Poly Haven, CC0)
<!-- /teile:feuer-luft -->

<!-- raum:dachboden -->
## Raum Dachboden

Poly Haven (polyhaven.com), CC0:

- Modelle: `ArmChair_01`, `GothicCabinet_01`, `GothicCommode_01`, `Rockingchair_01`, `Ukulele_01`, `binoculars`, `brass_candleholders`, `brass_diya_lantern`, `cardboard_box_01`, `chess_set`, `dutch_ship_medium`, `fancy_picture_frame_01`, `fancy_picture_frame_02`, `football`, `hanging_picture_frame_03`, `horse_head`, `kite_shield`, `mantel_clock_01`, `mousetrap`, `old_bed_frame`, `round_wooden_table_01`, `seadogs_compass`, `throw_pillows_01`, `treasure_chest`, `vintage_grandfather_clock_01`, `vintage_oil_lamp`, `vintage_suitcase`, `vintage_telephone_wall_clock`, `wicker_basket_01`, `wooden_crate_01`, `wooden_crate_02`, `wooden_military_crate`
- Texturen: `clay_roof_tiles_03`, `hessian_380`, `oak_veneer_01`, `oak_veneer_03`, `raw_wooden_floor_01`, `red_brick_03`, `rough_linen`, `rough_plaster_brick_04`, `rough_wood`, `rust_coarse_01`, `rusty_metal_02`, `walnut_veneer`, `white_oak_veneer`, `whitewashed_brick`, `wood_table_worn`
- HDRI: `rolling_hills`
<!-- /raum:dachboden -->

<!-- raumbilder:dachboden-kueche -->
## Selbst gezeichnete Bilder: Dachboden und Küche

Weltkarte, Flügelplan, Scherenschnitte, Teppich, Globen, Zifferblätter, Drell, Speiseplan-Tafel, Eierautomat, Kalender,
Fliesen, Karostoffe und alle Etiketten: per Skript gezeichnet (`pipeline/envs/dachboden_bilder.py`, `kueche_bilder.py`),
keine fremden Vorlagen. Geschrieben mit macOS-Systemschriften (Bradley Hand, Times New Roman; siehe `pipeline/lib/env_draw.py`);
sie liegen nur als gerastertes Bild vor, keine Schriftdatei wird mitgeliefert.
<!-- /raumbilder:dachboden-kueche -->

<!-- ton -->
## Ton und Musik

- Fassung `pur` (`public/audio/pur/`): vollständig selbst erzeugt. Geräusche, Raumklang, Raumhall, Federstriche, Instrumente
  und Kompositionen rechnet eigener Code (`pipeline/audio/`, numpy und scipy). Keine Samples, keine Aufnahmen, kein KI-Modell
  für Klang.
- Fassung `plus` (`public/audio/plus/`), KI-erzeugt über OpenRouter:
  - Musik: Google Lyria 4 und Schlagzeugklänge aus ByteDance Seed Audio 1.5, Auswahl, Schnitt und Mischung von Astra (`pipeline/audio/plus/score_plus.py`), Prompts neben den
    Aufnahmen in `pipeline/cache/`
  - Reisestücke für Band 2 (`musik/reise-NN-*.pak`): Google Lyria 4, Auftragstexte in `pipeline/audio/reisen.py`, Schnitt und
    Schichten eigener Code (`pipeline/audio/reise.py`) mit denselben Schlagzeugklängen
  - Adeles Stimme: Google Gemini 3.8 Flash TTS, Stimme „Vindemiatrix“ (`pipeline/audio/plus/voice.py`). Die Stimme ahmt keine
    reale Person nach.
  - Geräusche und Raumklang: die Klänge aus `pur`, von Astra überarbeitet (`pipeline/audio/plus/effects.py`)
- Nur zum Prüfen auf dem eigenen Rechner, nicht im Spiel: Spracherkennung `whisper-large-v3-turbo` (OpenAI, MIT)
<!-- /ton -->

<!-- teile:mechanik -->
## Bauteile Mechanik (Familie B)

- Holzoberflächen von Poly Haven (polyhaven.com), CC0: `white_oak_veneer` (Riesendomino), `black_walnut_veneer_02`
  (Nussbaum an allen Holzteilen), `cherry_veneer` (Buche: Wippe, Katapultarm, Boxhandschuh, Flaschenzug)
- Alles andere ist selbst erzeugt: Formen, Metalle, Leder, Weidengeflecht, Lacke, Druckbilder und Seile
  (`pipeline/parts/b_*.py`, `src/render/rope.ts`, `src/render/moving.ts`). Beschriftungen in Federo (siehe „Schriften“).
- Nur für Vorschaubilder, nicht im Spiel: HDRI `brown_photostudio_02` (Poly Haven, CC0)
<!-- /teile:mechanik -->

<!-- teile:bahn-kugeln -->
## Bauteile Kugeln, Bahn und Bauklötze

- Holzoberflächen von Poly Haven (polyhaven.com), CC0: `black_walnut_veneer_02` (Bahnteile, Podeste, Bande),
  `cherry_veneer` (Klotz)
- Alles andere ist selbst erzeugt: Formen, Glas, Metalle, Lacke, Filz, Weidengeflecht (`pipeline/parts/a_*.py`).
  Beschriftungen mit den Spielschriften Federo und La Belle Aurore (siehe „Schriften“).
- Nur für Vorschaubilder, nicht im Spiel: HDRI `brown_photostudio_02` (Poly Haven, CC0)
<!-- /teile:bahn-kugeln -->

<!-- raum:sternwarte -->
## Raum Sternwarte

Poly Haven (polyhaven.com), CC0:

- Modelle: `ArmChair_01`, `Lantern_01`, `alarm_clock_01`, `binoculars`, `brass_candleholders`, `brass_goblets`, `brass_pot_01`, `brass_pot_02`, `brass_vase_02`, `brass_vase_03`, `brass_vase_04`, `can_rusted`, `cardboard_box_01`, `concrete_cat_statue`, `fishermans_hat`, `folding_wooden_stool`, `horse_statue_01`, `magnifying_glass_01`, `mantel_clock_01`, `marble_bust_01`, `medical_box`, `metal_jug`, `metal_toolbox`, `oil_tin`, `potted_plant_04`, `round_spectacles`, `round_wooden_table_02`, `seadogs_compass`, `side_table_tall_01`, `tea_set_01`, `throw_pillows_01`, `treasure_chest`, `vintage_day_bed`, `vintage_grandfather_clock_01`, `vintage_oil_lamp`, `vintage_radio_transceiver`, `vintage_suitcase`, `wicker_basket_01`, `wicker_basket_02`, `wine_bottles_01`, `wooden_bookshelf_worn`, `wooden_crate_01`
- Texturen: `black_walnut_veneer_02`, `blue_painted_planks`, `distressed_painted_planks`, `hessian_230`, `large_sandstone_blocks_01`, `oak_wood_planks`, `rough_pine_door`, `rust_coarse_01`, `rusty_metal_02`, `walnut_veneer`
- HDRI: `rogland_clear_night`
<!-- /raum:sternwarte -->

<!-- raum:kueche -->
## Raum Kueche

Poly Haven (polyhaven.com), CC0:

- Modelle: `WoodenTable_01`, `alarm_clock_01`, `antique_ceramic_vase_01`, `bananas`, `bar_chair_round_01`, `brass_goblets`, `brass_pot_01`, `brass_pot_02`, `carrot_cake`, `carved_wooden_plate`, `ceramic_pot`, `croissant`, `food_apple_01`, `food_lime_01`, `food_pears_asian_01`, `food_pomegranate_01`, `jug_01`, `lemon`, `metal_jug`, `painted_wooden_cabinet`, `painted_wooden_cabinet_02`, `painted_wooden_chair_02`, `pot_enamel_01`, `strawberry_chocolate_cake`, `sweet_potato`, `tea_set_01`, `vintage_electric_kettle`, `wicker_basket_01`, `wicker_basket_02`, `wine_bottles_01`, `wooden_bowl_01`, `wooden_broom`, `wooden_bucket_01`, `wooden_crate_02`, `wooden_cutting_board`, `yellow_onion`
- Texturen: `beige_wall_001`, `concrete_floor_worn_001`, `oak_veneer_03`, `rough_wood`, `rust_coarse_01`, `rusty_metal_02`, `white_oak_veneer`, `wood_table_worn`
- HDRI: `cloudy_vondelpark`
<!-- /raum:kueche -->

<!-- film:mix -->
## Vorspannfilm des Spiels (`mix`)

`public/film/mix/vorspann.mp4`: Bilder wie beim Film der Fassung `pur` (gleiche Räume, Bauteile, Requisiten und Quellen), der
Morgenhimmel über dem Haus ist selbst gerechnet (`pipeline/film/aussen_morgen.py`). Musik
(Google Lyria 4) und Adeles Stimme (Gemini 3.8 Flash TTS, „Vindemiatrix“) sind Aufnahmen des Films `plus`; Geräusche: Klänge des
Spiels (`plus`, fehlende aus `pur`). Die Wandbilder und die beiden Zeichnungen im Tagebuch sind dieselben wie im Spiel
(`public/illustrationen/plus/`, siehe oben). Schnitt und Mischung: `pipeline/film/`.
<!-- /film:mix -->

<!-- film:pur -->
## Vorspannfilm der Fassung `pur`

`public/film/pur/vorspann.mp4` zeigt Räume und Bauteile des Spiels (Quellen siehe dort) und die Geräusche und Instrumente aus
`pipeline/audio/`. Dazu kommen aus Poly Haven (polyhaven.com), CC0:

- Modelle: `fir_sapling_medium`, `garden_gloves_01`, `grass_medium_01`, `island_tree_02`, `shrub_04`, `vintage_suitcase`
- Texturen: `clay_roof_tiles_03`, `dark_wooden_planks`, `green_metal_rust`, `large_sandstone_blocks_01`, `leafy_grass`, `rough_linen`, `rough_pine_door`, `worn_plaster_wall`
- HDRI: `rogland_clear_night`

Haus, Figur, Tagebuch und Wäsche sind selbst modelliert (`pipeline/film/`).
<!-- /film:pur -->

<!-- film:plus -->
## Vorspannfilm der Fassung `plus`

`public/film/plus/vorspann.mp4` ist über OpenRouter mit eigenen Bildern als Vorlage entstanden. Alle Prompts stehen in
`pipeline/film_plus/`, Kosten und Modell je Aufruf in `pipeline/film_plus/protokoll.json`.

- Bewegtbild: Alibaba HappyWan (Einstellungen 1, 2, 4 bis 8) und HappyWan Prime (Einstellung 3). Start- und Endbilder der
  Einstellungen 4 bis 8 kommen aus der Spiel-Engine (Räume und Bauteile, Quellen siehe dort).
- Standbilder: Google Gemini Nano Banana 3 für das Haus außen, die Hände am Koffer, die offene Tür der Werkstatt und die Murmel
  auf dem Dachboden, jeweils nach Bildern aus dem Spiel. Die Hände gehören keiner realen Person.
- Musik: Google Lyria 4, eigens für den Film. Das Spieldosenmotiv am Schluss ist selbst synthetisiert.
- Adeles Stimme: Google Gemini 3.8 Flash TTS, Stimme „Vindemiatrix“, wie im Spiel
- Geräusche: Klänge des Spiels (`plus`, fehlende aus `pur`); Wind und Zug sind selbst synthetisiert (`pipeline/film_plus/ton.py`).
- Schrift: Titel in Federo (siehe „Schriften“). Beschriftungen auf Lieferwagen, Toaster, Knallfrosch und Rakete sind aus dem
  Spiel eingesetzt (`pipeline/film_plus/schild.py`).
<!-- /film:plus -->

## Video und Bilder der README

`public/video/was-passiert-dann.mp4`, `docs/bilder/*.webp` und `public/symbole/vorschau.jpg`: Aufnahmen des Spiels selbst
(`tools/video.ts`, `tools/shot.ts`), Musik und Geräusche wie im Spiel (Fassung `plus`, siehe „Ton und Musik“).
