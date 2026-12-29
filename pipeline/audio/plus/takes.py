"""Additional audition takes. Cache before listening, never overwrite a take."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lyria
from stimmproben import SEED, fetch
from lib import openrouter as o

cache = lyria.CACHE.parent / 'plus'
cache.mkdir(exist_ok=True)
lyria.CACHE = cache
lyria.COMMON += " Avoid romantic vibrato and melodrama. Play lightly, like a small mechanical theatre. Very restrained, mostly soft pizzicato, leave silence between gestures."
lyria.PIECES['dachboden']['a'] = 'close dry upright piano and quiet pizzicato viola, bass clarinet, a few music box notes, no bowed violin'
lyria.fetch('dachboden','astra1')
fetch(SEED, "", {}, "Instrumental acoustic percussion loop, just a jazz drummer at 96 BPM in four four very softly sweeping wire brushes around the snare with a gentle heel on the bass drum. Eight bars, extremely steady. Dry close microphones. Only drums, no melody or voice.",cache/'besen.wav')
