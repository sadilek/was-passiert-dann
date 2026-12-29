"""The clips of the video models: pipeline/.venv/bin/python pipeline/film_plus/clips.py name [name …]   (several run side by side)"""
import sys
from concurrent.futures import ThreadPoolExecutor

from bezahlt import CACHE, clip

B = CACHE / "bilder"
OMNI, WAN, PRIME, SEED = "google/gemini-omni-1.2-flash", "alibaba/happywan", "alibaba/happywan-prime", "bytedance/seedance-2.6-flash"
STIL = " Photorealistic live-action macro cinematography, real physics, natural weight, continuous single take, no cuts. No text, no extra objects appear; every object keeps its exact shape, size and number."

P = {
    "haus": "One after another the lit windows of the house go dark, as if someone walked through the rooms and switched off the lamps: first the glow in the dome at the top, then the window high in the tower, "
            "then the middle floor window by window, at last the ground floor. Each light switches off abruptly, about every half second, until after about three seconds the whole house is dark. The curved shutter of the dome stays open exactly as it is and does not move. Wind moves the tall grass and the bushes in gusts, "
            "mist drifts slowly through the valley, clouds barely move. The house itself stays perfectly rigid. Very slow, steady push-in of the camera." + STIL.replace("macro ", ""),
    "abreise": "The hands let go of the gloves, reach over to the travelling case on the left and close its lid firmly in one calm movement; the lid falls shut and the hands press the two brass latches down. "
               "The gloves and the notebook stay on the table. Only the forearms are ever visible, no face, no body enters the frame. At the end the closed case, the gloves and the notebook are all in the picture and the hands rest on the case. Warm morning light, dust floating in the sunbeam. The camera stands almost still, only a very slow push-in." + STIL,
    "tuer": "At the very start the wooden door in the background swings shut fast and slams into its frame; the bright daylight behind it is cut off and the room becomes darker. The slam shakes the room: the camera jolts "
            "a little, fine dust trickles down from the ceiling through the air. The glass marble at the top of the wooden chute shivers from the blow, hesitates for half a second, and then starts to roll down the "
            "chute towards the lower right, gathering speed, until it leaves the frame. The marble rolls inside the chute the whole time." + STIL,
    "labor": "The laser on the left fires: a thin bright red beam shoots out of its lens to the mirror at the back left, jumps from there to the next mirror, and on from mirror to mirror, one segment after the other in quick "
             "succession, until it strikes the wick of the candle on the right. The candle bursts into flame. A moment later the fuse at its foot catches fire and a small spark, spitting sparks and trailing white smoke, "
             "runs along the fuse on the table towards the left. The mirrors, the laser and the candle never move. Slow push-in of the camera." + STIL,
    "funke": "A bright crackling spark races along the burning fuse from the left towards the bundle of red firecrackers, spitting golden sparks and trailing white smoke, its warm light flickering over the table top and the domino stones. "
             "The camera glides forward close to the table, past the spark, towards the row of dominoes and the red and cream tin rocket under the open dome full of stars. The dominoes, the firecrackers and the rocket stand completely still." + STIL,
    "dachboden": "The glass marble on the right shoots down the wooden rail through the shafts of sunlight, drops off its end onto the raised end of the wooden seesaw, and the seesaw tips over with a thud, its raised end hitting the "
                 "base while the other end flies up. At that moment the yellow clockwork toy van jolts into motion, the brass key on its roof turning, and drives off to the right towards the camera and out of the frame. "
                 "Dust swirls in the light. The camera follows the marble with a slow pan to the left." + STIL,
    "kueche": "Right at the start, with a snap, two golden slices of toast pop up out of the chrome toaster, jump a little above it and drop back into the slots, crumbs flying. The brass blades of the table fan start to turn, faster and faster until they blur. "
              "The red balloon with its dangling string is caught by the wind and drifts through the picture from right to left in the foreground, bobbing, until it floats in front of the toaster. The pans on the wall sway a little. "
              "The camera stands almost still, only a very slow push-in; toaster, fan and balloon stay in the picture." + STIL,
    "luecke": "A flash and a few sparks from a small explosion just outside the left edge of the picture. The row of wooden domino stones on the left tips over from left to right in a fast wave, one stone after the other, each "
              "hitting the next with a click. The last stone of the row falls into the empty gap and lands flat on the table. It does not reach the three stones on the other side of the gap: these three stay upright and do not move at all, "
              "and neither do the matchbox and the red and cream tin rocket. After two seconds everything is completely still, only a little smoke drifts away on the left. Slow push-in of the camera that comes to rest." + STIL,
    "murmel": "The wooden door in the background trembles from having just slammed, fine dust trickles down from the ceiling through the warm light. The glass marble at the top of the wooden "
              "chute shivers for a moment, then slowly starts to roll and runs down the chute towards the lower right, faster and faster, out of the frame. Camera locked off with a tiny shake at the start." + STIL,
}

CLIPS = {
    # Final clips. The names carry the shot of docs/VORSPANN.md.
    "e3-tuer": lambda: clip("e3-tuer", P["tuer"], 4, WAN, first=B / "murmel-offen.png"),
    "e3-tuer-p": lambda: clip("e3-tuer-p", P["tuer"], 4, PRIME, first=B / "murmel-offen.png"),
    "e1-haus": lambda: clip("e1-haus", P["haus"], 4, WAN, first=B / "haus-an.png"),
    "e2-abreise": lambda: clip("e2-abreise", P["abreise"], 4, WAN, first=B / "abreise.png"),
    "e4-dachboden": lambda: clip("e4-dachboden", P["dachboden"], 4, WAN, first=B / "dachboden-start.png"),
    "e5-kueche": lambda: clip("e5-kueche", P["kueche"], 4, WAN, first=B / "kueche-0.png"),
    "e6-labor2": lambda: clip("e6-labor2", P["labor"], 4, WAN, first=B / "labor-0.png", last=B / "laboran-2.4.png"),
    "e7-funke": lambda: clip("e7-funke", P["funke"], 4, WAN, first=B / "funke-0.png"),
    "e8-luecke": lambda: clip("e8-luecke", P["luecke"], 4, WAN, first=B / "luecke-0.png", last=B / "luecke2-4.png"),
    # Tests
    "t-kueche2": lambda: clip("t-kueche2", P["kueche"], 4, WAN, first=B / "kueche-0.png", resolution="480p"),
    "t-luecke": lambda: clip("t-luecke", P["luecke"], 4, WAN, first=B / "luecke-0.png", last=B / "luecke2-4.png", resolution="480p"),

    "t-labor2": lambda: clip("t-labor2", P["labor"], 4, WAN, "480p", first=B / "labor-0.png", last=B / "laboran-2.4.png"),
    "t-funke": lambda: clip("t-funke", P["funke"], 4, WAN, "480p", first=B / "funke-0.png"),
    "t-dachboden": lambda: clip("t-dachboden", P["dachboden"], 4, WAN, "480p", first=B / "dachboden-0.png"),
    "t-kueche": lambda: clip("t-kueche", P["kueche"], 4, WAN, "480p", first=B / "kueche-0.png"),
    "t-haus": lambda: clip("t-haus", P["haus"], 4, WAN, "480p", first=B / "haus-an.png"),
    "t-abreise": lambda: clip("t-abreise", P["abreise"], 4, WAN, "480p", first=B / "abreise.png"),
    "t-tuer": lambda: clip("t-tuer", P["tuer"], 4, WAN, "480p", first=B / "murmel-offen.png"),
    "t-luecke-omni": lambda: clip("t-luecke-omni", P["luecke"], 4, OMNI, "360p", audio=True, first=B / "luecke-0.png"),
    "t-luecke-wan": lambda: clip("t-luecke-wan", P["luecke"], 4, WAN, "480p", first=B / "luecke-0.png"),
    "t-murmel-omni": lambda: clip("t-murmel-omni", P["murmel"], 3, OMNI, "360p", audio=True, first=B / "murmel-0.png"),
    "t-murmel-wan": lambda: clip("t-murmel-wan", P["murmel"], 3, WAN, "480p", first=B / "murmel-0.png"),
}

if __name__ == "__main__":
    def one(name):
        try:
            print(CLIPS[name](), flush=True)
        except RuntimeError as e:
            print(f"FEHLER {name}: {e}", flush=True)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(one, sys.argv[1:]))
