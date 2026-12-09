import json, urllib.request, os
from PIL import Image
import io
samples=json.load(open("ml/_wheat_samples.json"))
os.makedirs("ml/_wheat_probe", exist_ok=True)
for cat, items in samples.items():
    crops=[]
    for i,(src,bbox) in enumerate(items):
        try:
            raw=urllib.request.urlopen(src, timeout=60).read()
            im=Image.open(io.BytesIO(raw)).convert("RGB")
            W,H=im.size
            for b in bbox:
                x,y,w,h=[float(v) for v in b]
                box=(int(max(0,x)),int(max(0,y)),int(min(W,x+w)),int(min(H,y+h)))
                if box[2]-box[0]>10 and box[3]-box[1]>10:
                    c=im.crop(box); c.thumbnail((300,300)); crops.append(c); break
        except Exception as e:
            print(cat,i,"ERR",e)
    if not crops: continue
    H=max(c.height for c in crops); W=sum(c.width for c in crops)
    m=Image.new("RGB",(W,H),(255,255,255)); x=0
    for c in crops:
        m.paste(c,(x,0)); x+=c.width
    m.save(f"ml/_wheat_probe/cat{cat}.jpg", quality=88)
    print("cat",cat,"->",len(crops),"crops", m.size)
