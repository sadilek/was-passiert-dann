"""Decode the delivery files for listening. Include loop wraps and the game's gradual entry of both layers."""
import json
from pathlib import Path
import sys
import numpy as np
from scipy.io.wavfile import write
from scipy.signal import resample_poly
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from dsp import OUT, WORK, SR, secs, read_audio, as_browser, norm

out = OUT.parent/'plus'
dest = WORK/'plus'
dest.mkdir(exist_ok=True)
data = json.loads((out/'klang.json').read_text())
def reel(name,x):
    if x.ndim==2: x=x.mean(axis=1)
    write(dest/(name+'.wav'),24000,(norm(resample_poly(x,1,2))*29000).astype('int16'))

if 'sounds' in sys.argv:
    xs=[]
    for name,m in data['sounds'].items():
        for i,v in enumerate(m['v']):
            y=read_audio(WORK/'opus/plus'/f'{name}-{i}.webm',1)
            if 'loop' in m:
                a=secs(m['loop'])
                y=as_browser(y)[a:a+secs(v[2])]
                y=np.r_[y,y[:secs(.35)]]
            if name.startswith('bett_'): reel(name,y)
            else: xs.extend([norm(y),np.zeros(3000)])
    reel('fx',np.concatenate(xs))
def decode(m,stem):
    import subprocess
    data=(out/stem['f']).read_bytes()
    n=m['cuts'][-1]
    result=np.zeros(n)
    h=secs(.01)
    front=secs(m['margin'])
    for i,(a,b) in enumerate(zip(m['cuts'],m['cuts'][1:])):
        raw=subprocess.check_output(['ffmpeg','-v','error','-i','-','-ac','1','-ar',str(SR),'-f','f32le','-'],
                                    input=data[stem['s'][i]:stem['s'][i+1]])
        x=as_browser(np.frombuffer(raw,'<f4'))[front-h:front+b-a+h].copy()
        idx=np.arange(a-h,b+h)
        if m['loop']:
            ramp=np.arange(2*h)/(2*h)
            x[:2*h]*=ramp
            x[-2*h:]*=1-ramp
            result[idx%n]+=x
        else: result[a:b]=x[h:-h]
    return result

for name,m in data['music'].items():
    if len(sys.argv)>1 and name not in sys.argv:continue
    ys={k:decode(m,f) for k,f in m['stems'].items()}
    if not m['loop']:
        reel(name,ys['mix'])
        continue
    a,b=0,m['cuts'][-1]
    y={k:np.r_[x[b-3*SR:b],x[a:b],x[a:a+3*SR]] for k,x in ys.items()}
    if 'bau' in y:
        t=np.arange(len(y['bau']))/SR
        vol=lambda at,d: np.clip((t-at)/d,0,1)
        result=y['bau']+vol(3+4*m['bar'],.5*m['beat'])*y['puls']+vol(3+5*m['bar'],8)*y['spannung']
        reel(name+'-start',sum(y.values())[:secs(4+5*m['bar']+8)])
    else: result=y['mix']
    reel(name,result)
