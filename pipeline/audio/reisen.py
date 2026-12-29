"""The ten travel pieces of the second notebook, one per stage (docs/BAND2.md): what the musicians get (lyria.py) and what the
cutting needs (reise.py). Each is a single quiet part that goes round for as long as somebody thinks; the layers for the run are
made from it afterwards. Key: that of the room or its relative, because the cadences of the room (erfolg-*, fehlschlag-*) follow.
"""

REISEN: dict[str, dict] = {
    "reise-01": {
        "room": "werkstatt", "key": "F major", "meter": 4, "bpm": 92, "bars": 48, "root": "F", "fifth": "C", "feel": "straight eighths with a lazy, rolling lilt",
        "text": "Morning in a harbour town: small shunting engines push single wagons to and fro along the quay, unhurried, very exact and a little self-important.",
        "form": ["concertina alone with the theme, short breaths, over soft pizzicato double bass in two", "clarinet takes the theme, bassoon chuffs dry short notes underneath like a small engine",
                 "middle part in B flat major: concertina and clarinet pass a phrase to and fro as if coupling and uncoupling wagons, one beat of rest between them",
                 "bassoon has the tune, comically dignified, muted plucked guitar", "clarinet and concertina together in thirds, very soft, upright bass, a few vibraphone notes like distant fog bells",
                 "thinning out: concertina phrases with longer and longer rests, the bass walks back to the beginning"],
        "avoid": "no sailor-song cliches, no seagull or ship-horn effects, no oom-pah band",
    },
    "reise-02": {
        "room": "dachboden", "key": "A minor (natural, with an open, airy sound)", "meter": 3, "bpm": 96, "bars": 64, "root": "A", "fifth": "E", "feel": "slow, swaying, much space between the phrases",
        "text": "A wide tidal flat by a cold northern sea, wind, a hat that flies away. Lots of air and sky, light-footed rather than sad.",
        "form": ["small harp alone, wide open fifths, one note at a time", "a wooden whistle has the theme, soft and breathy, over harp", "harp and pizzicato viola answer each other, whistle silent",
                 "middle part in C major: whistle and alto flute, harp arpeggios, bowed double bass very soft", "a playful gust: quick harp runs upwards, the whistle chases them, still quiet",
                 "felt piano has the theme low, harp harmonics above", "whistle and viola in long lines", "harp alone again, phrases further and further apart, leading back to the beginning"],
        "avoid": "no jig, no pub music, no pathos, no wind noise",
    },
    "reise-03": {
        "room": "kueche", "key": "E minor turning to G major", "meter": 4, "bpm": 84, "bars": 44, "root": "E", "fifth": "B", "feel": "gently flowing eighths, a little rubato in the ornaments only",
        "text": "Late afternoon in a steep old town by a river mouth, tiled house fronts, washing on lines, a small tram climbing the hill. Gently wistful, with a smile in it.",
        "form": ["Portuguese guitar, twelve bright steel strings, plucked, plays the theme over classical guitar", "the same, with little turns and tremolo at the ends of the phrases", "middle part in G major, sunnier: classical guitar has the tune, Portuguese guitar sparkles above, upright bass",
                 "clarinet, low and warm, sings the theme once, guitars pluck beneath", "both guitars in question and answer, dry-humoured", "Portuguese guitar alone, simpler and simpler, leading back to the beginning"],
        "bars_each": [8, 8, 8, 8, 6, 6],
        "avoid": "no singer, no castanets, no flamenco, no melodrama",
    },
    "reise-04": {
        "room": "labor", "key": "E minor", "meter": 3, "bpm": 120, "bars": 80, "root": "E", "fifth": "B", "feel": "light, dry waltz, played small and close",
        "text": "A back courtyard in a big city at night, lit windows, mirrors turning somewhere, a small band practising quietly so as not to wake the neighbours.",
        "form": ["button accordion alone with the theme, dry and close, hardly any bellows", "guitar strums very softly on two and three, upright bass on one", "clarinet takes the theme, accordion only chords", "middle part in G major: accordion and vibraphone play a phrase and its mirror image",
                 "the same with a solo violin, pizzicato", "guitar has the tune, single notes, everything else silent", "accordion and clarinet in parallel, still quiet", "a turn that stumbles once and laughs about it", "theme on vibraphone, accordion holds one long note",
                 "accordion alone, leading back to the beginning"],
        "avoid": "no postcard romance, no big accordion runs, no cafe noises",
    },
    "reise-05": {
        "room": "sternwarte", "key": "D-flat major", "meter": 3, "bpm": 108, "bars": 72, "root": "D flat", "fifth": "A flat", "feel": "graceful slow waltz that forgets a step: in every eighth bar the accompaniment leaves out beats two and three, a tiny silence, and goes on as if nothing had happened",
        "text": "An empty ballroom at blue hour; somebody practises the waltz alone and always forgets the same step.",
        "form": ["felt piano, waltz accompaniment with the theme in the right hand", "two violins and viola, very soft, take the theme, piano accompanies", "clarinet has the tune, pizzicato strings", "middle part in A flat major: french horn, quiet and round, harp", "celesta and violin, playful, on tiptoe",
                 "cello has the theme", "strings and clarinet together, still soft, the forgotten step becomes a little joke of the horn", "felt piano alone again, a bit absent-minded", "piano and celesta, leading back to the beginning"],
        "avoid": "no grand orchestral waltz, no quotation of any famous waltz, no bombast",
    },
    "reise-06": {
        "room": "werkstatt", "key": "D minor turning to F major", "meter": 4, "bpm": 96, "bars": 48, "root": "D", "fifth": "A", "feel": "even clockwork eighths, precise but friendly",
        "text": "Inside the works of a very old tower clock: wheels, chains, small figures that wait for their turn.",
        "form": ["music box alone, an even pattern, the theme hidden in it", "clarinet, dark and low, plays the theme over the music box", "pizzicato cello and bassoon mesh with the pattern like cogwheels", "middle part in F major: clarinet climbs step by step and comes down again on the other side, felt piano",
                 "music box and vibraphone interlock, clarinet only comments", "the clockwork thins out wheel by wheel until only the music box is left, leading back to the beginning"],
        "avoid": "no ticking sound effects, no horror music box, no folk dance",
    },
    # Second text: with the first one the band played in four and a high flute led (Astra).
    "reise-07": {
        "room": "dachboden", "key": "C major with a wistful A minor middle", "meter": 3, "bpm": 100, "bars": 64, "root": "C", "fifth": "G",
        "feel": "calm waltz time, one-two-three, a sparing bass note on one, soft short chords on two or three, slightly crooked, mechanical charm",
        "text": "Canals on a grey, mild day; drawbridges open and close, everyone waits politely. In the courtyard across the water somebody slowly turns the crank of a small street organ.",
        "form": ["small hand-cranked street organ alone: soft wooden pipes in the middle register, short chords in two parts, one can sense the crank turning", "pizzicato double bass joins on the first beats, the organ goes on",
                 "clarinet in its low register has the tune, the organ only breathes chords", "middle part in A minor: felt piano, with long waiting notes", "organ and low clarinet take turns, always waiting for the other to finish",
                 "cello has the tune, pizzicato strings", "the theme once more on the organ, softer, in the middle register", "organ alone, two bars play, two bars wait, leading back to the beginning"],
        "avoid": "no high solo flute, no whistle, nothing shrill, no fairground, no gallop, no loud organ, no percussion automata",
    },
    "reise-08": {
        "room": "kueche", "key": "G major", "meter": 3, "bpm": 100, "bars": 64, "root": "G", "fifth": "D", "feel": "slow country dance, crisp and dry",
        "text": "A clockmaker's kitchen in a deep dark forest: wood shavings, a warm stove, dozens of clocks that do not quite agree.",
        "form": ["concert zither alone with the theme", "tuned wood blocks and marimba, both with soft mallets, tap a quiet pattern under the zither", "clarinet plays a dry little answer after every phrase", "middle part in E minor: cello has the tune, zither harmonics",
                 "wood blocks and pizzicato strings slightly out of step with each other, amused", "flute and zither, the theme", "zither and marimba, sparse", "zither alone, leading back to the beginning"],
        "avoid": "no yodelling, no brass band, no cuckoo call",
    },
    "reise-09": {
        "room": "labor", "key": "E minor", "meter": 4, "bpm": 88, "bars": 44, "root": "E", "fifth": "B", "feel": "soft medium swing, understated",
        "text": "Steady rain on a big polite city. Someone waits under an umbrella for a bus that is certainly coming.",
        "form": ["pizzicato strings like single raindrops, irregular and soft, upright bass", "bassoon has the theme, deadpan, over the pizzicato", "vibraphone and clarinet answer", "middle part in G major: for a moment the rain stops, warm felt piano and cello", "bassoon and clarinet in polite conversation, both after you", "pizzicato alone, fewer and fewer drops, leading back to the beginning"],
        "bars_each": [6, 8, 8, 8, 8, 6],
        "avoid": "no spy-film music, no rain sound effects, no big band",
    },
    "reise-10": {
        "room": "sternwarte", "key": "D-flat major", "meter": 3, "bpm": 84, "bars": 56, "root": "D flat", "fifth": "A flat", "feel": "very calm, long breaths, wide spaces",
        "text": "The northernmost cape: no trees, no sound, a low sun that does not set, and the thought of going home.",
        "form": ["one long bowed note on cello and double bass, single felt piano notes far apart", "french horn, very far away, begins the theme and leaves it unfinished", "harp and high soft violins, still", "middle part in B flat minor: solo cello, simple", "felt piano takes up the theme, warm now, like a memory", "a music box joins it: the way home",
                 "strings, horn and piano very softly, leading back to the beginning"],
        "avoid": "no film-score swell, no drums, no synthesizer pads",
    },
}


def seconds(p: dict) -> float:
    return p["bars"] * p["meter"] * 60 / p["bpm"]


#: Added to the prompt of every take after the first, so that there is a real choice.
SPARSE = "Even softer and sparser: never more than three instruments at the same time, muted attacks, whole beats of silence between the gestures."


def prompt(p: dict, common: str, motif: str, take: str = "a1") -> str:
    """Timetable in seconds. No chord chart: the players do not follow one (docs/TON-NOTIZEN.md)."""
    bar = p["meter"] * 60 / p["bpm"]
    each = p.get("bars_each") or [p["bars"] // len(p["form"])] * len(p["form"])
    assert sum(each) == p["bars"], (sum(each), p["bars"])
    out = [f"{p['text']} {p['key']}, {p['meter']}/4 time, {p['bpm']} BPM (quarter note), {p['feel']}. Constant tempo from beginning to end, every bar lasts exactly {bar:.3f} seconds.",
           motif.format(**p) + "; it is hinted at throughout in new shapes. An original melody, no quotation of any existing tune.", "", "Timetable, follow it exactly:"]
    clock = lambda bars: "{:.0f}:{:04.1f}".format(*divmod(round(bars * bar, 1), 60))
    for i, (n, what) in enumerate(zip(each, p["form"])):
        out.append(f"[{clock(sum(each[:i]))}] {n} bars: {what}.")
    out.append(f"[{clock(p['bars'])}] silence, the last notes ring out naturally. End.")
    out.append("")
    out.append("One continuous quiet piece that will be repeated in a loop for twenty minutes while somebody thinks: even density and loudness, sparse, no drums, no build-up, no climax, no final cadence. No gliding notes, no clattering or clicking noises. "
               f"It starts on the first downbeat without any introduction noise. {p['avoid'][0].upper()}{p['avoid'][1:]}.")
    return "\n".join(out + ([] if take.endswith("1") else [SPARSE]) + ["", common])
