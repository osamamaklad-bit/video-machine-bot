# Generates the simple background tracks in data/music (original, made from code: no licence needed).
# Usage: python3 tools/make_music.py data/music   (needs numpy and ffmpeg)
import numpy as np, sys, subprocess, os
SR=44100
rng=np.random.default_rng(7)
def midi(n): return 440*2**((n-69)/12)
def env(n,a=0.005,d=0.3,s=0.0,r=0.05,length=None):
    t=np.arange(n)/SR
    e=np.minimum(1,t/a)*np.exp(-t/d)
    return e
def pluck(f,dur,bright=0.5):  # Karplus-Strong
    n=int(SR*dur); N=max(2,int(SR/f))
    buf=rng.uniform(-1,1,N)*1.0
    out=np.zeros(n); 
    for i in range(n):
        out[i]=buf[i%N]
        buf[i%N]=0.5*(buf[i%N]+buf[(i+1)%N])*(0.996)
    return out*env(n,d=dur*0.6)
def marimba(f,dur):
    n=int(SR*dur); t=np.arange(n)/SR
    s=np.sin(2*np.pi*f*t)+0.25*np.sin(2*np.pi*f*4*t)*np.exp(-t/0.05)
    return s*env(n,a=0.002,d=0.35)
def pad(fs,dur):
    n=int(SR*dur); t=np.arange(n)/SR; s=np.zeros(n)
    for f in fs:
        for det in (-0.003,0.003):
            s+=np.sin(2*np.pi*f*(1+det)*t)+0.3*np.sin(2*np.pi*2*f*(1+det)*t)
    e=np.minimum(1,t/0.4)*np.minimum(1,(dur-t)/0.4)
    return s*e/len(fs)/2
def bass(f,dur):
    n=int(SR*dur); t=np.arange(n)/SR
    s=np.sin(2*np.pi*f*t)+0.2*np.sin(2*np.pi*2*f*t)
    return s*env(n,a=0.005,d=0.25)
def kick(dur=0.4):
    n=int(SR*dur); t=np.arange(n)/SR
    f=50+80*np.exp(-t/0.04); ph=2*np.pi*np.cumsum(f)/SR
    return np.sin(ph)*np.exp(-t/0.15)
def hat(dur=0.08):
    n=int(SR*dur); x=rng.uniform(-1,1,n); x=np.diff(np.concatenate([[0],x]))
    return x*np.exp(-np.arange(n)/SR/0.02)*0.5
def clap(dur=0.2):
    n=int(SR*dur); x=rng.uniform(-1,1,n); return x*np.exp(-np.arange(n)/SR/0.05)*0.4
def put(track,sig,t,g=1):
    i=int(t*SR); j=min(len(track),i+len(sig)); track[i:j]+=sig[:j-i]*g

def song(name,bpm,root,prog,inst,feel,length=32):
    beat=60/bpm; n=int(SR*(length+2)); L=np.zeros(n); R=np.zeros(n)
    bars=int(length/(beat*4))
    scale=[0,2,4,7,9]  # major pentatonic for melody
    for b in range(bars):
        ch=prog[b%len(prog)]; base=root+ch[0]
        tones=[base+x for x in ch[1]]
        t0=b*beat*4
        p=pad([midi(x) for x in tones],beat*4)*0.18; put(L,p,t0); put(R,p,t0)
        for k in range(4 if feel!='half' else 2):
            bt=t0+k*beat*(1 if feel!='half' else 2)
            put(L,bass(midi(base-12),beat*0.9),bt,0.35); put(R,bass(midi(base-12),beat*0.9),bt,0.35)
        # arpeggio / melody
        steps=8
        for s in range(steps):
            if rng.random()<0.25 and s%2: continue
            note=tones[s%len(tones)]+12 if inst!='pluck' else tones[(s*2)%len(tones)]+12
            if rng.random()<0.3: note=root+12+scale[rng.integers(len(scale))]+ (12 if rng.random()<0.3 else 0)
            sig=marimba(midi(note),beat) if inst=='marimba' else pluck(midi(note),beat*0.9)
            pan=0.5+0.3*np.sin(s)
            put(L,sig,t0+s*beat/2,0.22*(1-pan)*2); put(R,sig,t0+s*beat/2,0.22*pan*2)
        # drums
        for k in range(4):
            bt=t0+k*beat
            if feel=='four' or (feel in('pop','half') and k in(0,2)):
                put(L,kick(),bt,0.55); put(R,kick(),bt,0.55)
            if feel in('pop','four') and k in(1,3):
                put(L,clap(),bt,0.35); put(R,clap(),bt,0.3)
            for h in range(2):
                put(L,hat(),bt+h*beat/2,0.12); put(R,hat(),bt+h*beat/2+0.005,0.14)
    st=np.stack([L,R],1)
    st/=np.max(np.abs(st))+1e-9; st*=0.85
    fade=int(SR*1.5); st[-fade:]*=np.linspace(1,0,fade)[:,None]
    raw=(st*32767).astype('<i2').tobytes()
    out=sys.argv[1]+f'/{name}.mp3'
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','s16le','-ar',str(SR),'-ac','2','-i','-',
      '-af','aecho=0.8:0.6:60|120:0.25|0.15,loudnorm=I=-16:TP=-1.5','-b:a','160k',out],input=raw,check=True)
    print(out)
I=[0,4,7]; m=[0,3,7]
song('petfriend-sunny',112,60,[(0,I),(7,I),(9,m),(5,I)],'marimba','pop')
song('petfriend-bounce',120,62,[(0,I),(5,I),(7,I),(5,I)],'pluck','four')
song('petfriend-chill',92,57,[(0,m),(5,I),(-2,I),(3,I)],'marimba','half')
song('petfriend-playful',126,64,[(0,I),(9,m),(5,I),(7,I)],'pluck','pop')
song('petfriend-warm',100,65,[(0,I),(4,m),(5,I),(7,I)],'marimba','half')
