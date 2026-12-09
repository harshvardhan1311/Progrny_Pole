import re
text=open("figures/_doc_text.txt",encoding="utf-8").read()
for kw in ["scheme","animal","siren","flash","mandi","subsid"]:
    print("="*20,kw)
    for m in re.finditer(kw,text,re.I):
        s=max(0,m.start()-260); e=min(len(text),m.end()+300)
        print(re.sub(r"\s+"," ",text[s:e]))
        print("-")
