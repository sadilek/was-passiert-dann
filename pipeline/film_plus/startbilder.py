"""Start and end pictures that do not come straight from the game: pipeline/.venv/bin/python pipeline/film_plus/startbilder.py [name …]"""
import pathlib
import sys

from bezahlt import CACHE, HERE, bild

B = CACHE / "bilder"
ILLU = HERE.parents[1] / "public" / "illustrationen" / "plus"
FILM = "Photorealistic frame from a big-budget feature film, shot on a large-format digital cinema camera, natural film grain, no text, no lettering, no signs, no logos, no watermark."
SAME = "Edit the reference photograph. Keep camera, framing, room, light, colours and every object exactly as they are, pixel for pixel where possible. "

BILDER = {
    "haus-an": lambda: bild(
        "haus-an",
        "Turn the house in the reference drawing into a real building and photograph it. A tall, narrow, slightly crooked old stone house with a steep slate roof, "
        "alone on top of a grassy hill, a round copper-and-zinc observatory dome with an open slit on its tower on the left, exactly like in the drawing: tower with dome left, "
        "gabled house with chimney right, small porch door, picket fence, a path winding down the hill. "
        "Blue hour just before sunrise, deep blue sky with a few last stars and a thin band of cold light at the horizon, low mist in the valley behind, wind in the tall grass in the foreground. "
        "Six windows glow warm amber: two in the tower, two on the upper floor, two on the ground floor, all clearly separate and well visible, and faint light in the dome. "
        "Wide establishing shot, the house in the right third and rather large, about half the picture height, seen from slightly below. No rocket, no smoke trail, no people, no socks, no power lines, no animals. " + FILM,
        refs=[ILLU / "abspann.webp"], resolution="2K"),
    # Same picture, everybody has left
    "haus-aus": lambda: bild(
        "haus-aus", SAME + "The only change: all lights in the house are switched off. Every window is dark and only reflects a little of the blue sky, the opening of the dome is dark, "
        "no warm light falls on the walls or on the grass any more. " + FILM, refs=[B / "haus-an.png"], resolution="2K"),
    # Adele's hands at the table of the workshop
    "abreise": lambda: bild(
        "abreise", "The first reference is a photograph of an old inventor's workshop with a large empty oak table. Keep this room, its window light, the table and all the tools in the background exactly as they are. "
        "Add on the table, close to the camera and in sharp focus: on the left an open, worn brown leather travelling case with brass latches and straps, its lid standing open to the back, "
        "neatly packed with a folded mint-green coat and rolled blank paper; on the right, in the patch of sunlight, a thick closed notebook bound in plain dark leather with a pencil under its elastic band. "
        "The two hands of a woman in her sixties, bony, capable, a smudge of ink on one finger, white shirt sleeves rolled up at the wrist, reach in from the bottom right edge of the frame and are just laying a pair of worn "
        "brown leather work gloves, one fingertip patched with stitches, down next to the notebook. The gloves look like those in the second reference drawing. Only forearms and hands are visible, no face, no body, no reflection of a person. "
        "No goggles. Exactly two hands with five fingers each, exactly two gloves. " + FILM,
        refs=[B / "tisch-0.png", ILLU / "handschuhe.webp"], resolution="2K"),
    # The door is still open
    "murmel-offen": lambda: bild(
        "murmel-offen", SAME + "The only change: the wooden door in the background now stands about half open, swung inwards on its hinges on the left side, and through the gap one sees nothing but bright, "
        "misty early morning light over a soft green garden, which throws a glow onto the door frame and the wall. The wooden chute with its brass edges, the table and everything else stay unchanged. "
        "The glass marble on the chute keeps its place, size and its red, white, blue and yellow ribbons inside, but its clear glass is now easy to read: a perfectly round, polished sphere of clear glass with a crisp bright rim, "
        "a window reflection on top and a small bright caustic below it. No people. " + FILM,
        refs=[B / "murmel-0.png"], resolution="2K"),
    # The marble has to be recognised from shot to shot
    "dachboden-murmel": lambda: bild(
        "dachboden-murmel", "Edit the first reference photograph. Keep camera, framing, attic, sunbeams, rail, seesaw, toy van and everything else exactly as they are, pixel for pixel where possible. "
        "The only change: the glass marble lying on the wooden rail at the upper right becomes the marble of the second reference: a round sphere of clear glass with red, white, blue and yellow ribbons inside. "
        "Same place, same size, touching the rail, lit by the sun from behind so that its rim glows. " + FILM,
        refs=[B / "dachboden-0.png", B / "murmel-offen.png"], resolution="2K"),
}


def nur_murmel() -> pathlib.Path:
    """The image model also rewrites the lettering of the van: keep the game's picture, take over the marble only."""
    from PIL import Image, ImageDraw, ImageFilter
    alt = Image.open(B / "dachboden-0.png").convert("RGB")
    neu = Image.open(B / "dachboden-murmel.png").convert("RGB").resize(alt.size, Image.LANCZOS)
    maske = Image.new("L", alt.size, 0)
    ImageDraw.Draw(maske).ellipse((1570, 180, 1738, 330), fill=255)
    Image.composite(neu, alt, maske.filter(ImageFilter.GaussianBlur(6))).save(B / "dachboden-start.png")
    return B / "dachboden-start.png"


BILDER["dachboden-start"] = nur_murmel


if __name__ == "__main__":
    for name in sys.argv[1:]:  # names only: a changed source picture would be paid for again
        print(BILDER[name]())
