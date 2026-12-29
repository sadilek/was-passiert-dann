"""Render plus-only replacement samples into the two packs. Keep the shared IDs."""
import json
from pathlib import Path
import sys
import zlib
import numpy as np
from scipy import signal

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build import pack_sounds, write_index, SOUNDS
from dsp import SR, OUT, WORK, bp, lp, norm

DEST = OUT.parent / 'plus'
EXTRA = ('roll_', 'domino_', 'rakete_start', 'lunte', 'flamme', 'bett_', 'hall_', 'knarz',
         'balken','eis_schmelz','lampe_summ','magnet_brumm','laser_summ','korb_fang','holz_knack',
         'schalter','platte','relais','toaster_pop','katapult_wurf','wippe_wurf','auto_lauf')

def level(x):
    return x / (np.std(x)+1e-10)

def make(name, i):
    slug = f'{name}-{i}'
    r = np.random.default_rng(zlib.crc32(slug.encode()))
    x = np.load(WORK/'sfx'/(slug+'.npy')).astype(float)
    if x.ndim==2 and not name.startswith(("bett_", "hall_", "rakete_start")): x = x.mean(axis=1)
    n = len(x)
    t = np.arange(n)/SR
    def noise(lo, hi):
        return level(bp(r.standard_normal(n),lo,hi))
    def irregular(rate):
        return np.interp(t,np.linspace(0,t[-1],max(3,int(t[-1]*rate))),r.uniform(-1,1,max(3,int(t[-1]*rate))))
    def grain(rate,lo,hi):
        ticks = r.random(n)<rate/SR
        return level(bp(ticks*r.standard_normal(n),lo,hi))
    if name.startswith('roll_'):
        # Random contacts excite broad board modes. The eccentricity is much slower than the grain.
        ball, rail = name.split('_')[1:]
        f = dict(glas=395,stahl=270,gummi=152,schwer=100)[ball]
        metal = rail=='metall'
        if metal: f *= 1.65
        speed = round(t[-1]*f/85)/t[-1]
        force = (1+.16*np.sin(2*np.pi*speed*t)+.21*irregular(23))
        a = grain(2500,f*.6,f*2.7)+.42*noise(f*.75,f*1.35)
        b = grain(620,1300,6200)*(.23 if ball in ('glas','stahl') else .065)
        y = force*(a+b)+(.28 if metal else .11)*level(x)
    elif name.startswith('bett_'):
        # Diffuse air behind the identifiable sounds. Different wall transmission for each room.
        air = np.stack([noise(100,950),noise(115,1200)],axis=1)
        air = .68*air + .32*air[:,::-1]
        blend = dict(werkstatt=.55,dachboden=.28,kueche=.63,labor=.46,sternwarte=.52)[name[5:]]
        y = level(lp(x,3500)) * blend + air*(.84+.16*irregular(.7)[:,None])
    elif name.startswith('hall_'):
        # Narrow the early reflections, let the diffuse tail occupy the sides.
        side = x-x.mean(axis=1,keepdims=True)
        return lp(x+side*(.14-.42*np.exp(-t[:,None]/.04)),11500)
    elif name=='rakete_start':
        core = noise(46,156)*1.3 + noise(160,610)
        thrust = (1-np.exp(-t/.16))*(1+.19*irregular(29))/(1+(np.maximum(t-.94,0)/1.07)**2.4)
        jet = np.stack([noise(440,4100),noise(440,4100)],axis=1)
        whistle = np.sin(np.cumsum(2*np.pi*(380+520*np.exp(-((t-1.09)/.85)**2))/SR))
        y = ((core+.19*whistle)*thrust)[:,None]+jet*.6*thrust[:,None]**1.5
        y += level(x)*(.18+1.6*np.exp(-t[:,None]/.065))
        y *= np.clip((t[-1]-t[:,None])/1.1,0,1)
    elif name in ('lunte','flamme','lunte_an','eis_schmelz'):
        fire = name=='flamme'
        y = (.8+.17*irregular(15))*noise(150 if fire else 1200,950 if fire else 8600)
        y += grain(41 if fire else 265,1250,9600)*(.18 if fire else .44)
        y += level(x)*(.74 if name=='eis_schmelz' else .34)
        if name=='lunte_an': y *= np.exp(-t/.047)
    elif name in ('knarz','balken'):
        strain = np.maximum(0,np.sin(np.pi*t/t[-1]))**.8*(1+.7*irregular(14))
        clicks = grain(70,320,1650)
        y = strain*(clicks+.52*noise(190,590)+.5*level(x))
    elif name in ('magnet_brumm','lampe_summ','laser_summ','auto_lauf'):
        y = level(lp(x,1400))*(1+.065*irregular(9))+.36*noise(210,1600)+.27*noise(70,185)
    else:
        # A contact, a short flex of the wood, and the far edge landing separately.
        click = name=='domino_klick'
        wood = name.startswith(('domino','holz','korb','wippe','katapult'))
        f = (1340 if click else 620 if wood else 1800)*r.uniform(.82,1.14)
        u = np.maximum(0,t-r.uniform(.002,.006))
        body = noise(.54*f,2.4*f)*np.exp(-t/.009)
        split = noise(1650,8700)*(np.exp(-t/.0026)+.54*np.exp(-u/.004)*(u>0))
        y = norm(x)*(.44 if click else .68)+.58*norm(body)+.66*norm(split)
        y += .19*np.sin(2*np.pi*f*t)*np.exp(-t/.013)
        y *= np.minimum(1,(t[-1]-t)/.002)
    if SOUNDS[name]['loop']:
        # Crossfade periodic extension at constant duration.
        m = int(.035*SR)
        w = np.linspace(0,1,m)
        if y.ndim==2: w=w[:,None]
        y[:m] = w*y[:m]+(1-w)*y[-m:][::-1]
    return norm(y,.82)

if __name__=='__main__':
    jobs=[(n,i) for n,s in SOUNDS.items() if n.startswith(EXTRA) for i in range(s['variants'])]
    sounds=pack_sounds(DEST,jobs,make)
    path=DEST/'klang.json'
    write_index(DEST,sounds,json.loads(path.read_text())['music'] if path.exists() else {},
                **json.loads(Path(__file__).with_name('mix.json').read_text()))
