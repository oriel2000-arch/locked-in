import numpy as np, json, sys
from scipy.signal import butter, sosfilt, sosfilt_zi, lfilter
sr=48000; fps=30; DUR=30; N=DUR*fps; OFF=int(sys.argv[1]) if len(sys.argv)>1 else 150
X=np.fromfile('kool.f32',dtype=np.float32).reshape(-1,2)[OFF*sr:OFF*sr+DUR*sr+sr].astype(np.float64)
sm=lambda x: x*x*(3-2*x)
cl=lambda a,b,x: sm(np.clip((x-a)/(b-a),0,1))
# the dial: static, then a slow turn onto 94.5 (station index 5), the view easing after the dial as in the piece
U0,U1,T1,T2=4.55,5.0,1.0,5.0
us=[];view=U0;views=[]
for f in range(N):
    t=f/fps; k=np.clip((t-T1)/(T2-T1),0,1); u=U0+(U1-U0)*sm(k); us.append(u)
    view+= (u-view)*min(1,(1/fps)*6); views.append(view)
views=np.array(views); d=np.abs(views-5)
lv=1-cl(0.05,0.36,d); q=1-cl(0.015,0.22,d); off=1-q; clear=lv*q
# per-sample control curves
ts=np.arange(DUR*sr)/sr; fi=np.arange(N)/fps
LV=np.interp(ts,fi,lv); OF=np.interp(ts,fi,off); Q=np.interp(ts,fi,q); CL=np.interp(ts,fi,clear); D=np.interp(ts,fi,d)
x=X[:DUR*sr]
# receiver: overdrive when off-station, a lowpass that opens as it comes clear, a wobble, the level
drive=(1+OF*4.5)[:,None]; y=np.tanh(x*drive)/(1+OF*1.6)[:,None]
out=np.zeros_like(y); B=480; zi=None
for b0 in range(0,len(y),B):
    fc=700+Q[b0]**2*17000; fc=min(fc,23000)
    sos=butter(2,fc/(sr/2),output='sos')
    if zi is None: zi=np.stack([sosfilt_zi(sos)*y[0,c] for c in range(2)],-1)
    seg=y[b0:b0+B]; o=np.empty_like(seg)
    for c in range(2): o[:,c],zi[...,c]=sosfilt(sos,seg[:,c],zi=zi[...,c])
    out[b0:b0+B]=o
flut=1+(OF*0.32*LV)*np.sin(2*np.pi*5.7*ts+0.6*np.sin(2*np.pi*0.9*ts))
music=out*(LV*flut)[:,None]
# static: band-limited hiss with crackle, loud off-station, a whisper when clear
rng=np.random.default_rng(7)
n=rng.standard_normal((len(ts),2))*0.35
n=sosfilt(butter(2,[250/(sr/2),6500/(sr/2)],btype='band',output='sos'),n,axis=0)
cr=(rng.random(len(ts))<0.0009)*rng.standard_normal(len(ts))*2.5
cr=lfilter([1],[1,-0.6],cr)
stat=(n+cr[:,None]*0.5)*(0.015+0.3*(1-CL)**1.3)[:,None]*3.2
# the whistle just off the station
wAmt=np.where((D>0.04)&(D<0.34),np.sin(np.pi*(D-0.04)/0.3),0)
ph=np.cumsum(2*np.pi*(260+D*7200)/sr); wh=np.sin(ph)*0.012*wAmt**2*3
mix=music+stat+wh[:,None]
mix/=max(1e-9,np.abs(mix).max())/0.89
mix.astype(np.float32).tofile('mix.f32')
# what the analyser hears: the music only, as in the piece (2048-point, Blackman, smoothing 0.6, -100..-30 dB)
mono=music.mean(1); win=np.blackman(2048); prev=np.zeros(1024); feats=[]
for f in range(N):
    e=int((f+1)/fps*sr); seg=mono[max(0,e-2048):e]
    if len(seg)<2048: seg=np.pad(seg,(2048-len(seg),0))
    m=np.abs(np.fft.rfft(seg*win))[:1024]/2048
    prev=0.6*prev+0.4*m
    db=20*np.log10(np.maximum(prev,1e-12)); byte=np.clip((db+100)/70*255,0,255).astype(int)
    feats.append({'u':float(us[f]),'st':float(1-clear[f]),'fft':byte.tolist()})
json.dump(feats,open('feats.json','w'))
print('done', clear[0], clear[150], clear[300], d[300])
