import pypdf, re
r = pypdf.PdfReader("BHUMESH_Project_Document.pdf")
text = "\n".join((p.extract_text() or "") for p in r.pages)
open("figures/_doc_text.txt","w",encoding="utf-8").write(text)
print(len(text))
for kw in ["scheme","animal","siren","flash","voice","Dogri","market","mandi","Farmer App","farmer app","subsid"]:
    idxs=[m.start() for m in re.finditer(kw, text, re.I)]
    print(kw, len(idxs))
