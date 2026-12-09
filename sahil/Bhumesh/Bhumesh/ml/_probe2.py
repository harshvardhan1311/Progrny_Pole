import json, urllib.request, urllib.parse, collections, re
def get(u):
    req=urllib.request.Request(u, headers={"User-Agent":"Mozilla/5.0"})
    return json.load(urllib.request.urlopen(req, timeout=90))
# zenodo per-class counts
for rec in (7307816,7573133):
    z=get(f"https://zenodo.org/api/records/{rec}")
    print("zenodo",rec,"license=",z["metadata"].get("license",{}).get("id"),"files=",len(z.get("files",[])))
    c=collections.Counter()
    for f in z.get("files",[]):
        m=re.match(r"([A-Za-z]+)", f["key"])
        c[m.group(1) if m else "?"]+=1
    print("   ",dict(c), "total_MB=", round(sum(f["size"] for f in z.get("files",[]))/1e6,1))
# licenses
for d in ["Project-AgML/rice_leaf_disease_classification","Project-AgML/rice_leaf_disease_classification_india","Project-AgML/plant_village_classification","Project-AgML/paddy_disease_classification"]:
    try:
        j=get("https://huggingface.co/api/datasets/"+d)
        print(d,"license=", (j.get("cardData") or {}).get("license"), "gated=",j.get("gated"))
    except Exception as e:
        print(d,"ERR",e)
# PV background count
for d,where in [("Project-AgML/plant_village_classification",'"label"=4')]:
    enc=urllib.parse.quote(d,safe="")
    try:
        u=f"https://datasets-server.huggingface.co/filter?dataset={enc}&config=default&split=train&where={urllib.parse.quote(where)}&limit=1"
        j=get(u); print(d, where, "total=", j.get("num_rows_total"))
    except Exception as e:
        print(d,"filter ERR",e)
