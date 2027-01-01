import subprocess, sys, numpy as np
path=sys.argv[1]
W=240
p=subprocess.run(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=width,height,r_frame_rate,nb_frames","-of","csv=p=0",path],capture_output=True,text=True).stdout.strip()
print("probe",p)
raw=subprocess.run(["ffmpeg","-v","error","-i",path,"-vf",f"scale={W}:-1,format=gray","-f","rawvideo","-"],capture_output=True).stdout
import re
w,h,fps,nf=p.split(",")
from fractions import Fraction
w=int(w);h=int(h);fps=float(Fraction(fps));nf=int(nf)
h=int(round(W*h/w))
a=np.frombuffer(raw,dtype=np.uint8).reshape(-1,h,W).astype(np.int16)
print("frames",a.shape[0],"fps",fps)
d=np.abs(np.diff(a,axis=0))
newpic=(d>4).reshape(d.shape[0],-1).mean(axis=1)*100
motion=d.reshape(d.shape[0],-1).mean(axis=1)/255
print("new-picture pct mean %.1f  min %.1f  frames under 0.5%%: %d"%(newpic.mean(),newpic.min(),(newpic<0.5).sum()))
# longest run without a new picture
run=0;best=0;bestat=0
for i,v in enumerate(newpic):
    if v<0.5:
        run+=1
        if run>best: best=run;bestat=i
    else: run=0
print("longest no-new-pic %.2f s ending at %.2f s"%(best/fps,(bestat+1)/fps))
# identical frames
ident=(d.reshape(d.shape[0],-1).max(axis=1)==0)
_ir=0;_ib=0;_iat=0
for _i,_v in enumerate(ident):
    if _v:
        _ir+=1
        if _ir>_ib: _ib=_ir;_iat=_i
    else:
        _ir=0
print("identical consecutive frames",int(ident.sum()), "longest identical run %.2f s"%(0.0 if _ib==0 else _ib/fps))
print("motion per second:", " ".join("%.4f"%motion[i:i+int(fps)].mean() for i in range(0,len(motion),int(fps))))
