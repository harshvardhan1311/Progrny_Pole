import json, urllib.request, collections, os
ds="Project-AgML/wheat_disease_detection"
enc="Project-AgML%2Fwheat_disease_detection"
cnt=collections.Counter(); singles=collections.Counter(); samples=collections.defaultdict(list)
for off in range(0,1000,100):
    u=f"https://datasets-server.huggingface.co/rows?dataset={enc}&config=default&split=train&offset={off}&length=100"
    j=json.load(urllib.request.urlopen(u))
    for r in j["rows"]:
        row=r["row"]; cats=tuple(sorted(set(row["objects"]["categories"])))
        cnt[cats]+=1
        if len(cats)==1:
            singles[cats[0]]+=1
            if len(samples[cats[0]])<3: samples[cats[0]].append((row["image"]["src"], row["objects"]["bbox"]))
    if len(j["rows"])<100: break
print("multi-cat combos:", cnt.most_common(10))
print("singles:", singles)
json.dump({str(k):v for k,v in samples.items()}, open("ml/_wheat_samples.json","w"))
print("saved", {k:len(v) for k,v in samples.items()})
