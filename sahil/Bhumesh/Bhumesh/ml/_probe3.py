import json, urllib.request, urllib.parse, os, io
from PIL import Image
def get(u):
    return json.load(urllib.request.urlopen(u, timeout=120))
enc="Project-AgML%2Fplant_village_classification"
j=get(f"https://datasets-server.huggingface.co/filter?dataset={enc}&config=default&split=train&where=%22label%22%3D4&limit=12")
os.makedirs("ml/_probe", exist_ok=True)
ims=[]
for r in j["rows"]:
    src=r["row"]["image"]["src"]
    b=urllib.request.urlopen(src, timeout=60).read()
    im=Image.open(io.BytesIO(b)).convert("RGB"); im.thumbnail((200,200)); ims.append(im)
    print(r["row"]["image"]["height"], r["row"]["image"]["width"])
W=sum(i.width for i in ims[:6]); H=max(i.height for i in ims[:6])
m=Image.new("RGB",(W,H),(255,255,255)); x=0
for i in ims[:6]: m.paste(i,(x,0)); x+=i.width
m.save("ml/_probe/pvbg.jpg")
print("saved", m.size)
