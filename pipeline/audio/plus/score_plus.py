"""Build the alternate score from the cached performances and the original cadence renders."""
from pathlib import Path
import json
import sys
import numpy as np
from scipy import signal

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from build import pack_music, write_index
from dsp import OUT, WORK, SR, db, hp, lp, loudness, norm, read_audio, secs


CACHE = WORK.parents[1]/'cache'
DEST = OUT.parent/'plus'
# Downbeats measured by spectral flux and checked against the phrasing by ear.
TAKES = {
    'werkstatt': ('werkstatt-a1', .957),
    'dachboden': ('dachboden-astra1', .631),
    'kueche': ('kueche-a1', .928),
    'labor': ('labor-a1', .793),
    'sternwarte': ('sternwarte-1', 2.184),
    'titel': ('titel-a1', .454),
    'abspann': ('abspann-a1', .752)
}

def gain(x,target):
    y = x*db(target-loudness(x))
    return y if np.max(abs(y))<.87 else .94*np.tanh(y/.94)

def excerpt(name,n):
    take,at = TAKES[name]
    x = read_audio(CACHE/('plus' if 'astra' in take else 'lyria')/(take+'.mp3'))[secs(at):]
    if name=='kueche':
        x = signal.resample_poly(x,115,116,axis=0)
    # Let the outgoing room ring into the opening. Use a short overlap before the
    # downbeat, so an outgoing attack can't double the incoming one.
    a,b = secs(.008),secs(1.45)
    x = np.pad(x,((0,max(0,n+b-len(x))),(0,0)))
    y = x[:n].copy()
    y[:a] *= np.sin(np.linspace(0,np.pi/2,a))[:,None]
    y[:b] += x[n:n+b]*np.cos(np.linspace(0,np.pi/2,b))[:,None]**3
    y = hp(np.concatenate([y[-SR:],y]),38)[SR:]
    # Keep quiet intro passages audible at the game's background level.
    envelope = np.sqrt(np.mean(y[:len(y)//2400*2400].reshape(-1,4800)**2,axis=1))
    env = signal.fftconvolve(envelope,np.hanning(101)/50,mode='same')
    y *= np.interp(np.arange(n),np.arange(len(env))*2400,(np.median(env)/np.maximum(.001,env)).clip(.52,3)**.48)[:,None]
    return y

def layers(name,x,m):
    r = np.random.default_rng(list(TAKES).index(name)+591)
    drum = read_audio(CACHE/'plus/besen.wav',1)
    kick = norm(lp(drum[:secs(.25)],210))
    hat = norm(hp(drum[secs(.295):secs(.50)],4800))
    kick[-1500:] *= np.linspace(1,0,1500)
    hat *= np.hanning(len(hat))**.45
    beat = m['beat']
    count = round(m['bar']/beat)
    pulse = np.zeros_like(x)
    lift = np.zeros_like(x)
    def play(dst,t,y,vol,pan):
        idx = (round(t*SR)+np.arange(len(y)))%len(dst)
        dst[idx] += y[:,None]*np.array([1-pan,1+pan])*vol
    # Resonant low pizzicato doubles the actual bass of this recording. On the
    # offbeats, excite a shorter pair of upper partials from the same note.
    for j in range(round(len(x)/SR/beat)):
        t = j*len(x)/SR/round(len(x)/SR/beat)
        k = j%count
        accent = k==0 or (count in (5,6) and k==3) or (count==4 and k==2)
        swing = .655 if name in ('werkstatt','kueche') else .5
        if accent:
            play(pulse,t,kick,.65 if k==0 else .42,0)
        play(pulse,t+beat*swing,hat,r.uniform(.055,.15),.19*(-1)**j)
        frag = x[secs(t):secs(t+.31)].mean(axis=1)
        spec = np.abs(np.fft.rfft(frag*np.hanning(len(frag)),SR))
        f = 52+np.argmax(spec[52:186])
        if f>112: f/=2
        u = np.arange(secs(beat*1.35))/SR
        phase = 2*np.pi*f*u
        pluck = (np.sin(phase)+.42*np.sin(phase*2)+.18*np.sin(phase*3))*np.exp(-u*9)*(1-np.exp(-u*200))
        pluck[-480:] *= np.linspace(1,0,480)
        play(pulse,t,pluck,.54 if accent else .23,-.08)
        for sub in (0,swing):
            offset = t+sub*beat+r.uniform(-.004,.004)
            ring = (np.sin(phase*4)+.44*np.sin(phase*6))*np.exp(-u*17)*(1-np.exp(-u*125))
            play(lift,offset,ring,r.uniform(.15,.43) if sub else .59,.28*(-1)**j)
            brush = hp(r.standard_normal(len(u)),5400)*np.exp(-u*23)*(1-np.exp(-u*380))
            play(lift,offset,brush,.075 if sub else .042,-.25*(-1)**j)
    # Early stereo reflections and a wider copy of the real ensemble.
    for y in (pulse,lift):
        for delay,amp in ((.031,.15),(.057,.12),(.117,.09)):
            y += amp*np.roll(y[:,::-1],secs(delay),axis=0)
    return {'bau':gain(x,-21.5),'puls':gain(pulse.mean(axis=1),-26.5)[:,None].repeat(2,axis=1),'spannung':gain(lift,-29)+gain(x,-35)}

def cadence(name,n):
    x = read_audio(WORK/'wav'/(name+'.wav'))[:n]
    win = name.startswith('erfolg')
    # Preserve the shared ending motif and its rubato. Add the sound of the
    # piano's wooden action and a softer, wider room after the final chord.
    y = lp(x,9300 if win else 6400)
    for t,a in ((.024,.12),(.043,.08),(.092,.055),(.16,.045)):
        y[secs(t):] += x[:-secs(t),::-1]*a
    drum = read_audio(CACHE/'plus/besen.wav',1)
    for i,at in enumerate([0,2*60/126,4*60/126] if win else [0,.28,.59,.93]):
        hit = norm(lp(drum[:secs(.18)],290 if win else 480))
        hit *= np.linspace(1,0,len(hit))**2
        y[secs(at):secs(at)+len(hit)] += hit[:,None]*(.15 if win else .06/(1+i))
    y[-secs(.2):] *= np.linspace(1,0,secs(.2))[:,None]
    return gain(y,-17 if win else -21)

def render(name,m):
    n = secs(m['length'])
    if name in TAKES:
        x = excerpt(name,n)
        stems = layers(name,x,m) if 'bau' in m['stems'] else {'mix':gain(x,-18.5)}
    else:
        stems = {'mix':cadence(name,n)}
    for y in stems.values():
        assert len(y)==n and np.isfinite(y).all()
    return pack_music(DEST,name,stems,m['loop'],{'beat':m['beat'],'bar':m['bar']},
                      {'bau':66,'mix':64,'puls':24,'spannung':31})

if __name__=='__main__':
    base=json.loads((OUT/'klang.json').read_text())
    for name in sys.argv[1:] or [*TAKES,*(k for k in base['music'] if k not in TAKES)]:
        entry=render(name,base['music'][name])
        index=json.loads((DEST/'klang.json').read_text())
        index['music']={k:v for k,v in index['music'].items() if 'cuts' in v}
        index['music'][name]=entry
        write_index(DEST,index['sounds'],index['music'],**json.loads(Path(__file__).with_name('mix.json').read_text()))
