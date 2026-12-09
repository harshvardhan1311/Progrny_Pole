"""
Re-score the exported head on the held-out test split.

`ml/train_head.py` writes the artifacts; this script reads them back and reports
the same numbers from the outside, so the model card can be checked rather than
trusted. It also prints the abstention behaviour per class, which is the part a
judge is most likely to ask about.

Run: python ml/evaluate.py
"""

from __future__ import annotations

import json
import os

import numpy as np

from train_head import (
    CACHE,
    CLASSES,
    CODES,
    CODE_TO_INDEX,
    HEAD_OUT,
    confusion,
    expected_calibration_error,
    macro_f1,
    ood_scores,
    per_class_prf,
    softmax,
    collect,
    cache_signature,
)
from split_audit import SPLIT_PATH, verify_split, verify_cache, digest_json, sha256_file


def main() -> None:
    if not os.path.exists(HEAD_OUT):
        raise SystemExit(f"{HEAD_OUT} missing — run `python ml/train_head.py` first.")
    if not os.path.exists(CACHE):
        raise SystemExit(f"{CACHE} missing — run `python ml/train_head.py` first.")

    head = json.load(open(HEAD_OUT, encoding="utf-8"))
    items = collect()
    split = json.load(open(SPLIT_PATH, encoding="utf-8"))
    verify_split(split, items)
    if head.get("splitSha256") != digest_json(split) or head.get(
        "cacheSignature"
    ) != cache_signature(items):
        raise ValueError("stale head/split/cache identity; retrain")
    report = json.load(open("ml/report.json", encoding="utf-8"))
    if report.get("headSha256") != sha256_file(HEAD_OUT):
        raise ValueError("exported head changed since training report")
    cached = np.load(CACHE, allow_pickle=False)
    verify_cache(cached, items, cache_signature(items))
    x = cached["features"]
    codes = cached["labels"]
    y = np.array([CODE_TO_INDEX[int(code)] for code in codes], dtype=np.int64)
    k = len(CLASSES)

    test_idx = np.array(
        [m["index"] for m in split["memberships"]["test"]], dtype=np.int64
    )

    w = np.array(head["weights"], dtype=np.float32)
    b = np.array(head["bias"], dtype=np.float32)
    temperature = float(head["temperature"])
    probs = softmax((x[test_idx] @ w.T + b) / temperature)
    pred = probs.argmax(1)
    truth = y[test_idx]

    centroids = np.array(head["ood"]["centroids"], dtype=np.float32)
    ood = ood_scores(x[test_idx], centroids)
    threshold = float(head["ood"]["threshold"])
    accept = float(head["decision"]["acceptProb"])

    top_code = np.array([CODES[p] for p in pred])
    abstain = (top_code == 6) | (probs.max(1) < accept) | (ood > threshold)

    print(f"test images        {len(truth)}")
    print(f"accuracy           {(pred == truth).mean():.3f}")
    print(f"macro F1           {macro_f1(truth, pred, k):.3f}")
    print(f"ECE                {expected_calibration_error(probs, truth):.3f}")
    print(f"coverage           {(~abstain).mean():.3f}")
    if (~abstain).any():
        print(f"accepted accuracy  {(pred[~abstain] == truth[~abstain]).mean():.3f}")
    evaluation = {
        "testAccuracy": round(float((pred == truth).mean()), 4),
        "testMacroF1": round(macro_f1(truth, pred, k), 4),
        "testCalibratedECE": round(expected_calibration_error(probs, truth), 4),
        "testBrowserPolicyCoverage": round(float((~abstain).mean()), 4),
        "testBrowserPolicyAcceptedAccuracy": round(
            float((pred[~abstain] == truth[~abstain]).mean()), 4
        )
        if (~abstain).any()
        else None,
        "splitSha256": digest_json(split),
        "headSha256": sha256_file(HEAD_OUT),
        "policy": "Exported rounded head; PIL/CPU all-class test accuracy and full browser abstention policy. Production RGB resize is tested against PIL; native decoding and floating-point runtimes may differ.",
    }
    with open("ml/evaluation.json", "w", encoding="utf-8") as handle:
        json.dump(evaluation, handle, indent=2)
    report["exportedEvaluation"] = evaluation
    with open("ml/report.json", "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)
    card_path = "ml/MODEL_CARD.md"
    with open(card_path, encoding="utf-8") as handle:
        card = handle.read().split("\n## Exported-head independent evaluation")[0]
    with open(card_path, "w", encoding="utf-8") as handle:
        handle.write(
            card
            + "\n## Exported-head independent evaluation\n\n"
            + "\n".join(f"- {key}: {value}" for key, value in evaluation.items())
            + "\n"
        )
    print(
        f"abstain reasons    not-a-leaf {int((top_code == 6).sum())}, "
        f"low confidence {int((probs.max(1) < accept).sum())}, "
        f"OOD {int((ood > threshold).sum())}"
    )

    print("\nper class")
    print(f"{'class':28s} {'n':>4s} {'prec':>6s} {'rec':>6s} {'f1':>6s}")
    for label, values in per_class_prf(truth, pred, k).items():
        print(
            f"{label:28s} {values['support']:4d} {values['precision']:6.2f} "
            f"{values['recall']:6.2f} {values['f1']:6.2f}"
        )

    print("\nconfusion (rows = truth)")
    labels = [c[2] for c in CLASSES]
    matrix = confusion(truth, pred, k)
    width = max(len(label) for label in labels) + 2
    print(" " * width + "".join(f"{label[:9]:>11s}" for label in labels))
    for label, row in zip(labels, matrix):
        print(f"{label:{width}s}" + "".join(f"{value:11d}" for value in row))


if __name__ == "__main__":
    main()
