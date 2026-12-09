"""Print the exported artifacts so they can be eyeballed after training."""

import json

head = json.load(open("public/models/head.json", encoding="utf-8"))
print("keys:", list(head.keys()))
print("classes:", head["classes"])
print(
    "weights:",
    len(head["weights"]),
    "x",
    len(head["weights"][0]),
    "bias",
    len(head["bias"]),
)
print(
    "temperature",
    head["temperature"],
    "decision",
    head["decision"],
    "ood",
    head["ood"]["threshold"],
    "centroids",
    len(head["ood"]["centroids"]),
)
print("metrics:", json.dumps(head["metrics"], indent=1))

report = json.load(open("ml/report.json", encoding="utf-8"))
print("report keys:", list(report.keys()))
print("perClass:", json.dumps(report["perClass"], indent=1))
print("confusion:", report["confusionMatrix"])
print("acceptance:", report["acceptance"])

fixtures = json.load(open("ml/fixtures/index.json", encoding="utf-8"))
for item in fixtures:
    print(
        " ",
        item["file"],
        item["trueClassCode"],
        "->",
        item["predictedClassCode"],
        "|",
        item["note"],
    )
