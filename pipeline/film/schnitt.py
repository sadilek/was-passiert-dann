"""
Joins the shots and the sound: pipeline/work/film/mix/<stufe>/{e2.mkv …} + mix/ton/vorspann.wav → mp4. The house at dawn (e1, Blender)
comes from pipeline/work/film/<stufe>/e1_morgen/*.png.

  python3 pipeline/film/schnitt.py roh             → .shots/film/mix/vorspann-roh.mp4 and strips
  python3 pipeline/film/schnitt.py fein            → .shots/film/mix/vorspann-fein.mp4 and strips (every third picture of a shot = 8 per second)
  python3 pipeline/film/schnitt.py fein einbauen   only puts that file in place: public/film/mix/vorspann.mp4
"""
import json
import os
import pathlib
import shutil
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from plan import DAUER, FPS, SCHNITT  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
ALT = ROOT / "pipeline" / "work" / "film"
FILM = ALT / "mix"
SHOTS = ROOT / ".shots" / "film" / "mix"
GROESSE = {"roh": (640, 360, 2_500), "mittel": (1280, 720, 5_000), "fein": (1920, 1080, 6_300)}


def lauf(*a):
    subprocess.run([str(x) for x in a], check=True)


def main():
    stufe = sys.argv[1] if len(sys.argv) > 1 else "fein"
    b, h, rate = GROESSE[stufe]
    ziel = SHOTS / f"vorspann-{stufe}.mp4"
    if sys.argv[2:] == ["einbauen"]:
        fertig = ROOT / "public" / "film" / "mix" / "vorspann.mp4"
        fertig.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ziel, fertig.with_suffix(".neu"))
        os.replace(fertig.with_suffix(".neu"), fertig)
        return print(fertig)
    ein, filt, namen = [], [], []
    for i, (name, bilder) in enumerate(SCHNITT):
        clip = FILM / stufe / f"{name}.mkv"
        roh = ALT / stufe / ("e1_morgen" if name == "e1" else name)
        if clip.exists():
            ein += ["-i", clip]
        elif (roh / "0000.png").exists():
            ein += ["-framerate", FPS, "-start_number", 0, "-i", roh / "%04d.png"]
        else:  # a missing shot stays black, so that the timing of a rough cut is right
            print("fehlt:", name)
            ein += ["-f", "lavfi", "-i", f"color=black:s={b}x{h}:r={FPS}"]
        # Cycles pictures get the same fine grain as those of the engine
        korn = ",noise=alls=2:allf=t" if name == "e1" else ""
        blende = ",fade=in:0:8" if i == 0 else ""  # the last picture stands still: the game fades from it to its title
        filt.append(f"[{i}:v]fps={FPS},tpad=stop_mode=clone:stop=99,trim=end_frame={bilder},setpts=PTS-STARTPTS,format=gbrp10le,scale={b}:{h}:flags=lanczos{korn}{blende},setsar=1[v{i}]")
        namen.append(f"[v{i}]")
    n = len(SCHNITT)
    filt.append(f"{''.join(namen)}concat=n={n}:v=1:a=0,scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd,format=yuv420p[v]")
    ziel.parent.mkdir(parents=True, exist_ok=True)
    ton = FILM / "ton" / "vorspann.wav"
    farbe = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"]
    video = ["-c:v", "libx264", "-preset", "slow", "-profile:v", "high", "-level", "4.1", "-b:v", f"{rate}k", "-maxrate", f"{int(rate * 1.9)}k", "-bufsize", f"{rate * 3}k",
             "-x264-params", "aq-mode=3:aq-strength=0.9:deblock=-1,-1:keyint=48", *farbe]
    tmp = FILM / "ton" / "2pass"
    lauf("ffmpeg", "-v", "error", "-y", *ein, "-filter_complex", ";".join(filt), "-map", "[v]", *video, "-pass", 1, "-passlogfile", tmp, "-an", "-f", "null", "/dev/null")
    lauf("ffmpeg", "-v", "error", "-y", *ein, "-i", ton, "-filter_complex", ";".join(filt), "-map", "[v]", "-map", f"{n}:a", *video, "-pass", 2, "-passlogfile", tmp,
         "-c:a", "aac", "-b:a", "256k", "-t", f"{DAUER:.3f}", "-movflags", "+faststart", ziel)
    q = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration,size:stream=codec_name,width,height,r_frame_rate,nb_frames,pix_fmt", "-of", "json", str(ziel)], capture_output=True, text=True).stdout)
    print(ziel, f"{float(q['format']['duration']):.2f} s, {int(q['format']['size']) / 1e6:.1f} MB", q["streams"])
    bogen(ziel, stufe)


def bogen(film, stufe):
    """Strips: every third picture, one file per shot, and an overview with eight pictures per shot."""
    a, teile = 0, []
    for name, bilder in SCHNITT:
        teile += [a + round((bilder - 1) * k / 7) for k in range(8)]
        zahl = -(-bilder // 3)
        aus = SHOTS / f"streifen-{stufe}-{name}.jpg"
        lauf("ffmpeg", "-v", "error", "-y", "-i", film, "-vf", f"select='between(n\\,{a}\\,{a + bilder - 1})*not(mod(n-{a}\\,3))',scale=640:-2:flags=lanczos,tile=4x{-(-zahl // 4)}:padding=4",
             "-fps_mode", "passthrough", "-frames:v", 1, "-q:v", 3, aus)
        print(aus)
        a += bilder
    wahl = "+".join(f"eq(n\\,{i})" for i in teile)
    aus = SHOTS / f"kontaktbogen-{stufe}.jpg"
    lauf("ffmpeg", "-v", "error", "-y", "-i", film, "-vf", f"select='{wahl}',scale=480:-2:flags=lanczos,tile=8x{len(SCHNITT)}:padding=4", "-frames:v", 1, "-q:v", 2, aus)
    print(aus)


if __name__ == "__main__":
    main()
