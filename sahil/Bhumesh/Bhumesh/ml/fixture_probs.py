"""PIL/CPU reference scores for curated exported fixtures, not browser measurements.

Weights, temperature and policy match the exported head. Native image decoders
and floating-point runtimes can differ; measure browser results separately.
"""

import json
import os

import numpy as np
import onnxruntime as ort
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEAD = os.path.join(ROOT, "public", "models", "head.json")
BACKBONE = os.path.join(ROOT, "public", "models", "mobilenetv2-features.onnx")
FIXTURES = os.path.join(ROOT, "public", "fixtures")
INDEX = os.path.join(ROOT, "ml", "fixtures", "index.json")


def load_head() -> dict:
    with open(HEAD, encoding="utf-8") as handle:
        return json.load(handle)


def features(session, path: str, head: dict) -> np.ndarray:
    size = head["inputSize"]
    image = Image.open(path).convert("RGB")
    width, height = image.size
    side = min(width, height)
    left = (width - side) // 2
    top = (height - side) // 2
    image = image.crop((left, top, left + side, top + side)).resize(
        (size, size), Image.BILINEAR
    )
    pixels = np.asarray(image, dtype=np.float32) * head["preprocess"]["scale"]
    mean = np.asarray(head["preprocess"]["mean"], dtype=np.float32)
    std = np.asarray(head["preprocess"]["std"], dtype=np.float32)
    pixels = (pixels - mean) / std
    tensor = np.transpose(pixels, (2, 0, 1))[None, ...].astype(np.float32)
    name = session.get_inputs()[0].name
    output = session.run(None, {name: tensor})[0]
    return np.asarray(output, dtype=np.float32).reshape(-1)


def cosine(a: np.ndarray, b: np.ndarray) -> float:
    denominator = float(np.linalg.norm(a) * np.linalg.norm(b))
    return float(a @ b) / denominator if denominator else 0.0


def main() -> None:
    head = load_head()
    session = ort.InferenceSession(BACKBONE, providers=["CPUExecutionProvider"])
    weights = np.asarray(head["weights"], dtype=np.float32)
    bias = np.asarray(head["bias"], dtype=np.float32)
    centroids = np.asarray(head["ood"]["centroids"], dtype=np.float32)
    temperature = float(head["temperature"])
    accept = float(head["decision"]["acceptProb"])
    threshold = float(head["ood"]["threshold"])
    codes = [c["code"] for c in head["classes"]]
    labels = [c["label"] for c in head["classes"]]

    with open(INDEX, encoding="utf-8") as handle:
        fixtures = json.load(handle)

    print(f"{'fixture':26s} {'truth':>5s} {'pred':>5s} {'p':>7s} {'ood':>6s}  decision")
    for item in fixtures:
        path = os.path.join(FIXTURES, item["file"])
        feat = features(session, path, head)
        logits = weights @ feat + bias
        scaled = logits / temperature
        scaled -= scaled.max()
        probs = np.exp(scaled)
        probs /= probs.sum()
        best = int(np.argmax(probs))
        ood = 1.0 - max(cosine(feat, c) for c in centroids)

        if codes[best] == 6:
            verdict = "ABSTAIN · not a leaf"
        elif float(probs[best]) < accept:
            verdict = "ABSTAIN · below floor"
        elif threshold > 0 and ood > threshold:
            verdict = "ABSTAIN · OOD"
        else:
            verdict = "accept"

        print(
            f"{item['file']:26s} {item['trueClassCode']:5d} {codes[best]:5d} "
            f"{float(probs[best]) * 100:6.2f}% {ood:6.3f}  {verdict}  ({labels[best]})"
        )


if __name__ == "__main__":
    main()
