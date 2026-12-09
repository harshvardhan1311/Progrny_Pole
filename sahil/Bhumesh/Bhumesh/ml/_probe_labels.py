import json, urllib.request, urllib.parse
ds_list = ["EGOISTyrh/mvpdr-plant-disease","buildxsomnath/plantDiseaseDataset","SWEETHA0711/plant-disease-dataset","MuzammilMax/PlantDisease_E2_Dataset","virajwirle/Plant-disease-datasets","Hemg/new-plant-diseases-dataset","Project-AgML/Dhan-Shomadhan_rice_leaf_disease_classification","Project-AgML/uci_rice_leaf_diseases_classification"]
def get(u):
    return json.load(urllib.request.urlopen(u, timeout=60))
for d in ds_list:
    enc=urllib.parse.quote(d, safe="")
    print("===", d)
    try:
        sp=get(f"https://datasets-server.huggingface.co/splits?dataset={enc}")["splits"]
        cfg,split=sp[0]["config"],sp[0]["split"]
        j=get(f"https://datasets-server.huggingface.co/first-rows?dataset={enc}&config={cfg}&split={split}")
        for f in j["features"]:
            t=f["type"]; names=t.get("names")
            print("   ",f["name"], t.get("_type") or t.get("dtype"), ("names="+ "|".join(names)) if names else "")
    except Exception as e:
        print("   ERR", e)
