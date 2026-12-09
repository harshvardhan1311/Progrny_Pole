import re

text = open("figures/_doc_text.txt", encoding="utf-8").read()
i = text.find("9 The AI/ML core")
j = text.find("10 ", i + 10)
seg = text[i:j]
for line in seg.split("\n"):
    s = line.strip()
    if re.match(r"^(9\.\d+|N\d+)", s):
        print(s[:200])
