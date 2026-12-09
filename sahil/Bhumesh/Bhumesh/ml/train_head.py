"""
Train the BHUMESH leaf-diagnosis head.

What this does, in order:

1. Reads the images `ml/fetch_data.py` downloaded (rice leaves + hard negatives).
2. Pushes every image through the frozen MobileNetV2-7 backbone that also runs
   in the browser (`public/models/mobilenetv2-features.onnx`), caching the 1280-d
   pooled embedding in `ml/data/features.npz`.
3. Trains a multinomial logistic-regression head with numpy (no torch, no GPU).
   Per-dimension standardisation is *folded back into the weights*, so the
   browser can keep multiplying raw features — `src/lib/ml/inference.ts` needs no
   change.
4. Calibrates the head with temperature scaling on the validation split and
   picks an acceptance floor from the same split.
5. Computes a cosine-centroid OOD score and its threshold, also from validation.
6. Writes the artifacts the app reads: `public/models/head.json`,
   `ml/report.json`, `ml/MODEL_CARD.md`, and `public/fixtures/*` with
   `ml/fixtures/index.json`.

Run: python ml/train_head.py
"""

from __future__ import annotations

import argparse
import json
import os
import time

import numpy as np
import onnxruntime as ort
from PIL import Image
from split_audit import (
    SPLIT_PATH,
    deduplicate,
    make_split,
    digest_json,
    sha256_file,
    verify_cache,
)

BACKBONE = "public/models/mobilenetv2-features.onnx"
FEATURE_TENSOR = "mobilenetv20_features_pool0_fwd"
DATA = "ml/data"
CACHE = "ml/data/features.npz"
HEAD_OUT = "public/models/head.json"
REPORT_OUT = "ml/report.json"
CARD_OUT = "ml/MODEL_CARD.md"
FIXTURES_OUT = "public/fixtures"
FIXTURES_INDEX = "ml/fixtures/index.json"

INPUT_SIZE = 224
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

# (code, id, label) — codes must match DISEASE_CLASSES in src/lib/types.ts.
CLASSES: list[tuple[int, str, str]] = [
    (0, "healthy", "Healthy"),
    (3, "paddy_blast", "Paddy leaf blast"),
    (4, "paddy_bacterial_blight", "Paddy bacterial blight"),
    (7, "paddy_brown_spot", "Paddy brown spot"),
    (6, "not_a_leaf", "Not a leaf"),
]
CODES = [c[0] for c in CLASSES]
CODE_TO_INDEX = {code: i for i, code in enumerate(CODES)}
NEG_CODE = 6

RICE_LICENSE = "CC-BY-4.0"
RICE_URL = "https://huggingface.co/datasets/Project-AgML/rice_leaf_bacterial_fungal"


# ---------------------------------------------------------------- features


def preprocess(path: str) -> np.ndarray:
    """PIL RGB reference preprocessing; browser RGB sampler is tested separately.
    Native decoder/orientation and floating-point differences remain possible.
    """
    image = Image.open(path).convert("RGB")
    w, h = image.size
    side = min(w, h)
    image = image.crop(
        ((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2)
    )
    image = image.resize((INPUT_SIZE, INPUT_SIZE), Image.BILINEAR)
    array = np.asarray(image, dtype=np.float32) / 255.0
    array = (array - MEAN) / STD
    return np.transpose(array, (2, 0, 1))[None, ...].astype(np.float32)


def collect_raw() -> list[tuple[str, int]]:
    """Every (path, class code) pair on disk."""
    items: list[tuple[str, int]] = []
    rice_root = os.path.join(DATA, "rice")
    if os.path.isdir(rice_root):
        for code_dir in sorted(os.listdir(rice_root)):
            folder = os.path.join(rice_root, code_dir)
            if not os.path.isdir(folder) or not code_dir.isdigit():
                continue
            code = int(code_dir)
            if code not in CODE_TO_INDEX:
                continue
            for name in sorted(os.listdir(folder)):
                if name.lower().endswith((".jpg", ".jpeg", ".png")):
                    items.append((os.path.join(folder, name), code))
    neg_root = os.path.join(DATA, "negatives")
    if os.path.isdir(neg_root):
        for term in sorted(os.listdir(neg_root)):
            folder = os.path.join(neg_root, term)
            if not os.path.isdir(folder):
                continue
            for name in sorted(os.listdir(folder)):
                if name.lower().endswith((".jpg", ".jpeg", ".png")):
                    items.append((os.path.join(folder, name), NEG_CODE))
    return items


def collect() -> list[tuple[str, int]]:
    return deduplicate(collect_raw(), quarantine_conflicts=True)[0]


def cache_signature(items):
    return digest_json(
        {
            "items": [(p, c, sha256_file(p)) for p, c in items],
            "backboneSha256": sha256_file(BACKBONE),
            "preprocess": {
                "size": INPUT_SIZE,
                "mean": MEAN.tolist(),
                "std": STD.tolist(),
                "resize": "PIL bilinear centre crop RGB v1",
            },
            "featureTensor": FEATURE_TENSOR,
        }
    )


def extract(items: list[tuple[str, int]], batch_log: int = 100) -> np.ndarray:
    """Cache identity binds exact image content, labels, preprocessing and backbone."""
    signature = cache_signature(items)
    if os.path.exists(CACHE):
        cached = np.load(CACHE, allow_pickle=False)
        try:
            verify_cache(cached, items, signature)
            print(f"  cache hit: {cached['features'].shape}")
            return cached["features"]
        except ValueError:
            print(
                "  stale cache invalidated (content/backbone/preprocess/items changed)"
            )

    session = ort.InferenceSession(BACKBONE, providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name
    output_name = FEATURE_TENSOR
    features = np.zeros((len(items), 1280), dtype=np.float32)
    started = time.time()
    for index, (path, _) in enumerate(items):
        output = session.run([output_name], {input_name: preprocess(path)})[0]
        features[index] = np.asarray(output, dtype=np.float32).reshape(-1)
        if (index + 1) % batch_log == 0:
            rate = (index + 1) / max(1e-6, time.time() - started)
            print(f"  {index + 1}/{len(items)}  ({rate:.1f} img/s)")

    os.makedirs(DATA, exist_ok=True)
    np.savez_compressed(
        CACHE,
        features=features,
        paths=np.array([p for p, _ in items]),
        signature=np.array(signature),
        labels=np.array([code for _, code in items]),
    )
    print(f"  features {features.shape} in {time.time() - started:.0f}s -> {CACHE}")
    return features


# ---------------------------------------------------------------- training


def one_hot(y: np.ndarray, k: int) -> np.ndarray:
    out = np.zeros((len(y), k), dtype=np.float32)
    out[np.arange(len(y)), y] = 1.0
    return out


def softmax(z: np.ndarray) -> np.ndarray:
    z = z - z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def train_logreg(
    x: np.ndarray,
    y: np.ndarray,
    k: int,
    lam: float = 1e-3,
    iters: int = 900,
    lr: float = 0.05,
) -> tuple[np.ndarray, np.ndarray]:
    """Multinomial logistic regression with Adam; returns weights folded to raw features."""
    mu = x.mean(axis=0)
    sd = x.std(axis=0) + 1e-6
    xs = (x - mu) / sd
    n, d = xs.shape
    yh = one_hot(y, k)

    w = np.zeros((k, d), dtype=np.float32)
    b = np.zeros(k, dtype=np.float32)
    mw = np.zeros_like(w)
    vw = np.zeros_like(w)
    mb = np.zeros_like(b)
    vb = np.zeros_like(b)

    for step in range(1, iters + 1):
        p = softmax(xs @ w.T + b)
        grad = (p - yh) / n
        gw = grad.T @ xs + lam * w
        gb = grad.sum(axis=0)

        mw = 0.9 * mw + 0.1 * gw
        vw = 0.999 * vw + 0.001 * gw * gw
        mb = 0.9 * mb + 0.1 * gb
        vb = 0.999 * vb + 0.001 * gb * gb
        c1 = 1 - 0.9**step
        c2 = 1 - 0.999**step
        w -= (lr * (mw / c1) / (np.sqrt(vw / c2) + 1e-8)).astype(np.float32)
        b -= (lr * (mb / c1) / (np.sqrt(vb / c2) + 1e-8)).astype(np.float32)

        if step % 150 == 0:
            loss = -np.mean(np.log(np.clip(p[np.arange(n), y], 1e-12, None)))
            print(
                f"    step {step:4d}  loss {loss:.4f}  train acc {(p.argmax(1) == y).mean():.3f}"
            )

    # Fold the standardisation into the weights so the browser multiplies raw features.
    w_raw = (w / sd).astype(np.float32)
    b_raw = (b - (w * mu / sd).sum(axis=1)).astype(np.float32)
    return w_raw, b_raw


def logits_of(x: np.ndarray, w: np.ndarray, b: np.ndarray) -> np.ndarray:
    return x @ w.T + b


def nll(logits: np.ndarray, y: np.ndarray, temperature: float) -> float:
    p = softmax(logits / max(1e-3, temperature))
    return float(-np.mean(np.log(np.clip(p[np.arange(len(y)), y], 1e-12, None))))


def fit_temperature(logits: np.ndarray, y: np.ndarray) -> tuple[float, float, float]:
    """Golden-section-free grid search: 200 candidate temperatures, then refine."""
    best = (1.0, nll(logits, y, 1.0))
    grid = np.exp(np.linspace(-1.5, 1.8, 200))
    for t in grid:
        value = nll(logits, y, float(t))
        if value < best[1]:
            best = (float(t), value)
    before = nll(logits, y, 1.0)
    return best[0], before, best[1]


def expected_calibration_error(
    probs: np.ndarray, y: np.ndarray, bins: int = 15
) -> float:
    conf = probs.max(axis=1)
    pred = probs.argmax(axis=1)
    correct = (pred == y).astype(np.float64)
    edges = np.linspace(0.0, 1.0, bins + 1)
    total = len(y)
    error = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        mask = (conf > lo) & (conf <= hi)
        if not mask.any():
            continue
        error += (mask.sum() / total) * abs(correct[mask].mean() - conf[mask].mean())
    return float(error)


def confusion(y: np.ndarray, pred: np.ndarray, k: int) -> list[list[int]]:
    matrix = [[0] * k for _ in range(k)]
    for truth, guess in zip(y, pred):
        matrix[int(truth)][int(guess)] += 1
    return matrix


def per_class_prf(
    y: np.ndarray, pred: np.ndarray, k: int
) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = {}
    for index, (code, _, label) in enumerate(CLASSES):
        tp = int(((pred == index) & (y == index)).sum())
        fp = int(((pred == index) & (y != index)).sum())
        fn = int(((pred != index) & (y == index)).sum())
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = (
            2 * precision * recall / (precision + recall) if precision + recall else 0.0
        )
        out[label] = {
            "code": code,
            "support": int((y == index).sum()),
            "precision": round(precision, 3),
            "recall": round(recall, 3),
            "f1": round(f1, 3),
        }
    return out


def macro_f1(y: np.ndarray, pred: np.ndarray, k: int) -> float:
    scores = []
    for index in range(k):
        tp = int(((pred == index) & (y == index)).sum())
        fp = int(((pred == index) & (y != index)).sum())
        fn = int(((pred != index) & (y == index)).sum())
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        scores.append(
            2 * precision * recall / (precision + recall) if precision + recall else 0.0
        )
    return float(np.mean(scores))


def cosine(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    a_norm = a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-8)
    b_norm = b / (np.linalg.norm(b, axis=-1, keepdims=True) + 1e-8)
    return a_norm @ b_norm.T


def ood_scores(x: np.ndarray, centroids: np.ndarray) -> np.ndarray:
    return 1.0 - cosine(x, centroids).max(axis=1)


def pick_accept_prob(
    probs: np.ndarray, y: np.ndarray, floor_target: float = 0.95
) -> tuple[float, dict]:
    """Smallest confidence floor whose accepted predictions are >= floor_target accurate."""
    conf = probs.max(axis=1)
    pred = probs.argmax(axis=1)
    chosen = 0.6
    detail: dict = {}
    for threshold in np.round(np.arange(0.30, 0.951, 0.01), 2):
        accepted = conf >= threshold
        if accepted.sum() < max(20, int(0.25 * len(y))):
            continue
        accuracy = float((pred[accepted] == y[accepted]).mean())
        detail = {
            "threshold": float(threshold),
            "coverage": round(float(accepted.mean()), 3),
            "acceptedAccuracy": round(accuracy, 3),
        }
        if accuracy >= floor_target:
            chosen = float(threshold)
            break
    else:
        # Never reached the target: keep the most accurate operating point seen.
        chosen = float(detail.get("threshold", 0.6))
    return chosen, detail


# ---------------------------------------------------------------- fixtures


def write_fixtures(
    items: list[tuple[str, int]],
    test_idx: np.ndarray,
    probs: np.ndarray,
    accept_prob: float,
) -> list[dict]:
    """Copy a handful of held-out images into `public/fixtures` for the demo buttons."""
    os.makedirs(FIXTURES_OUT, exist_ok=True)
    os.makedirs(os.path.dirname(FIXTURES_INDEX), exist_ok=True)
    chosen: list[dict] = []
    test_codes = np.array([items[i][1] for i in test_idx])
    predicted = np.array([CODES[int(p)] for p in probs.argmax(axis=1)])
    counters: dict[str, int] = {}
    manifest = json.load(open(os.path.join(DATA, "manifest.json"), encoding="utf-8"))
    commons = {
        f["path"].replace("\\", "/"): f
        for f in manifest.get("negatives", {}).get("files", [])
    }

    def take(positions: list[int], count: int, slug: str, note: str) -> None:
        for position in positions[:count]:
            counters[slug] = counters.get(slug, 0) + 1
            name = f"{slug}-{counters[slug]}.jpg"
            target = os.path.join(FIXTURES_OUT, name)
            Image.open(items[test_idx[position]][0]).convert("RGB").save(
                target, "JPEG", quality=88, optimize=True
            )
            source_path = items[test_idx[position]][0].replace("\\", "/")
            metadata = commons.get(source_path, {})
            is_rice = int(test_codes[position]) != NEG_CODE
            fixture = {
                "file": name,
                "trueClassCode": int(test_codes[position]),
                "predictedClassCode": int(predicted[position]),
                "note": note,
                "confidence": float(probs[position].max()),
                "belowAcceptFloor": bool(probs[position].max() < accept_prob),
                "selection": "Curated from held-out test examples for demonstration only; not a performance sample",
                "sourcePath": source_path,
                "sourceSha256": sha256_file(items[test_idx[position]][0]),
                "url": RICE_URL if is_rice else metadata.get("source"),
                "title": manifest["rice"]["dataset"]
                if is_rice
                else metadata.get("title"),
                "author": None if is_rice else metadata.get("artist"),
                "license": RICE_LICENSE if is_rice else metadata.get("license"),
                "attributionNote": "Individual photographer not supplied by dataset manifest"
                if is_rice
                else (
                    None
                    if metadata
                    else "No per-file metadata supplied in downloaded manifest; attribution unknown"
                ),
                "transformation": "RGB conversion and JPEG re-encoding quality 88; browser display/inference centre-crops and resizes",
            }
            chosen.append(fixture)
            with open(
                os.path.join(FIXTURES_OUT, name + ".json"), "w", encoding="utf-8"
            ) as handle:
                json.dump(fixture, handle, indent=2)

    # Confident, correctly classified leaf examples — the presenter's Test 1.
    # Two per class: the most confident correct image and the least confident
    # correct one. The spread is the point — a model that reports 100% on every
    # photograph cannot demonstrate calibration, and the hard case is the honest
    # one to put in front of a judge.
    for code, slug, note in [
        (3, "paddy-blast", "Paddy leaf blast — held-out test image, rice dataset"),
        (
            4,
            "paddy-blight",
            "Paddy bacterial blight — held-out test image, rice dataset",
        ),
        (7, "paddy-brown-spot", "Paddy brown spot — held-out test image, rice dataset"),
        (0, "healthy-rice", "Healthy rice leaf — held-out test image, rice dataset"),
    ]:
        index = CODE_TO_INDEX[code]
        positions = [
            int(p)
            for p in np.where((test_codes == code) & (probs.argmax(1) == index))[0]
        ]
        positions.sort(key=lambda p: -float(probs[p].max()))
        if positions:
            take(positions[:1], 1, slug, f"{note} — most confident correct example")
        if len(positions) > 1:
            take(positions[-1:], 1, slug, f"{note} — least confident correct example")

    # A genuinely low-confidence leaf, selected only to illustrate abstention.
    low_leaf = [
        int(p)
        for p in np.where(
            (test_codes != NEG_CODE)
            & (predicted != NEG_CODE)
            & (probs.max(1) < accept_prob)
        )[0]
    ]
    low_leaf.sort(key=lambda p: float(probs[p].max()))
    take(
        low_leaf,
        1,
        "low-confidence-rice",
        "Curated low-confidence rice leaf — tentative class may be wrong; not performance evidence",
    )

    # High-confidence not-leaf contrast, not a low-confidence example.
    neg_index = CODE_TO_INDEX[NEG_CODE]
    for term, slug, note in [
        ("soil", "not-a-leaf-soil", "Bare soil — the model must refuse a diagnosis"),
        (
            "brick-wall",
            "not-a-leaf-wall",
            "Brick wall — the model must refuse a diagnosis",
        ),
        ("hand", "not-a-leaf-hand", "A hand — the model must refuse a diagnosis"),
        ("sky", "not-a-leaf-sky", "Sky — the model must refuse a diagnosis"),
    ]:
        positions = [
            int(p)
            for p in np.where(
                (test_codes == NEG_CODE) & (probs.argmax(1) == neg_index)
            )[0]
            if term in items[test_idx[int(p)]][0].replace("\\", "/").lower()
        ]
        positions.sort(key=lambda p: -float(probs[p].max()))
        take(positions, 1, slug, note)

    with open(FIXTURES_INDEX, "w", encoding="utf-8") as handle:
        json.dump(chosen, handle, indent=2)
    with open(
        os.path.join(FIXTURES_OUT, "credits.json"), "w", encoding="utf-8"
    ) as handle:
        json.dump(chosen, handle, indent=2)
    print(f"  wrote {len(chosen)} fixtures -> {FIXTURES_OUT}")
    return chosen


# ---------------------------------------------------------------- report


def write_report(
    head: dict,
    counts: dict,
    split_sizes: dict,
    prf: dict,
    matrix: list[list[int]],
    extra: dict,
) -> None:
    report = {
        **{
            key: value
            for key, value in split_sizes.items()
            if key not in ("train", "val", "test")
        },
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "backbone": head["backbone"],
        "featureDim": head["featureDim"],
        "classes": head["classes"],
        "counts": counts,
        "split": split_sizes,
        "metrics": head["metrics"],
        "temperature": head["temperature"],
        "decision": head["decision"],
        "ood": {"method": head["ood"]["method"], "threshold": head["ood"]["threshold"]},
        "perClass": prf,
        "confusionMatrix": {"labels": [c[2] for c in CLASSES], "matrix": matrix},
        **extra,
        "limitations": [
            "Exact-byte SHA256 dedup precedes splitting; no near-duplicate, parent-photo or field-group audit. Prior non-deduplicated metrics are superseded.",
            "Production RGB resize is tested against PIL bilinear, but native image decoding/orientation and floating-point runtimes may differ. No universal exact parity claim.",
            "Trained on public rice-leaf photographs, not on Jammu field images. This is a demonstration model.",
            "Classes are limited to healthy, leaf blast, bacterial blight and brown spot, plus not-a-leaf. "
            "Wheat and mustard codes exist in the protocol but are not trained.",
            "Accuracy is reported on a held-out split of the same datasets, so it is an in-distribution number. "
            "It is not a field accuracy and must not be quoted as one.",
            "The head is a linear probe on frozen MobileNetV2 features: fast and small, but weaker than a "
            "fine-tuned network on hard field images.",
        ],
    }
    with open(REPORT_OUT, "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)

    metrics = head["metrics"]
    rows = "\n".join(
        f"| {label} | {values['code']} | {values['support']} | {values['precision']:.2f} | "
        f"{values['recall']:.2f} | {values['f1']:.2f} |"
        for label, values in prf.items()
    )
    card = (
        f"""# BHUMESH leaf model — model card

Generated by `ml/train_head.py` on {report["generatedAt"]}.

## What it is

- **Backbone:** {head["backbone"]}, frozen, 1280-d pooled embedding.
- **Head:** multinomial logistic regression trained with numpy (no GPU, no torch),
  temperature-scaled on the validation split.
- **Runs:** Inference runs in-browser; a 320px thumbnail is sent to the gateway and saved for expert review; original image is not uploaded.
- **Input:** {head["inputSize"]}×{head["inputSize"]} centre crop, ImageNet mean/std.

## Classes

| Code | Class |
|---|---|
"""
        + "\n".join(f"| {code} | {label} |" for code, _, label in CLASSES)
        + f"""

## Training data

| Source | Licence | Images |
|---|---|---|
| Project-AgML/rice_leaf_bacterial_fungal (Hugging Face) | {RICE_LICENSE} | {counts.get("rice", 0)} |
| Wikimedia Commons (soil, hand, wall, sky) | mixed free licences | {counts.get("negatives", 0)} |

Split: {split_sizes["train"]} train / {split_sizes["val"]} validation / {split_sizes["test"]} test,
stratified by class.

Exact-byte SHA256 duplicates are collapsed before splitting (source files retained).
Dedup audit and explicit path/class/hash memberships: `ml/data/split-manifest.json`, zero hash overlap.
Prior non-deduplicated metrics are superseded. No near-duplicate, parent-photo or field-group audit has been done.
Fixture credits: `/fixtures/credits.json`; each fixture has a `.jpg.json` provenance sidecar.
Examples are curated highest/lowest-correct and low-confidence test cases for demonstration, not performance evidence.

## Measured numbers (explicit validation / test labels)

| Metric | Value |
|---|---|
| Validation accuracy | {metrics["valAccuracy"]:.3f} |
| Test accuracy | {metrics["testAccuracy"]:.3f} |
| Test macro F1 | {metrics["macroF1"]:.3f} |
| Validation ECE before temperature scaling | {metrics["eceBefore"]:.3f} |
| Validation ECE after temperature scaling | {metrics["eceAfter"]:.3f} |
| Temperature | {head["temperature"]:.3f} |
| Acceptance floor | {head["decision"]["acceptProb"]:.2f} |
| OOD threshold (cosine-centroid) | {head["ood"]["threshold"]:.3f} |

| Class | Code | Support | Precision | Recall | F1 |
|---|---|---|---|---|---|
{rows}

## Abstention

Three rules, in order:

1. The top class is `not_a_leaf` → abstain, escalate to the expert desk.
2. Calibrated confidence is below the acceptance floor → abstain.
3. The cosine-centroid OOD score exceeds the threshold → abstain.

The floor targets 95% accuracy on the validation confidence-only policy, including negatives.
This is not a test accuracy guarantee and is not the full browser policy.
Validation confidence-only coverage: {extra["acceptance"].get("coverage", 0):.3f}; accepted accuracy: {extra["acceptance"].get("acceptedAccuracy", 0):.3f}.
Test full browser policy coverage: {metrics["coverage"]:.4f}; accepted accuracy: {metrics["acceptedAccuracy"]:.4f}.
Exported-head test calibrated ECE and policies are independently checked in `ml/evaluation.json` by `ml/evaluate.py`.
Production RGB resize is tested against PIL bilinear. Native image decoding/orientation and floating-point runtimes may differ; browser results are measured separately, not universally guaranteed identical.

## What this model is not

- It is **not** a field-accuracy claim. Every number above comes from a held-out split of the
  same public datasets, and public datasets are cleaner than a phone photo at dusk.
- It does **not** know wheat or mustard diseases; those codes exist in the frame protocol but
  are not trained. Crop selection is manually restricted to paddy. OOD/not-leaf abstention is not
  guaranteed to detect unsupported wheat or mustard leaves, which can receive confident rice labels.
- It is **not** a substitute for an agronomist. It is a triage instrument.
"""
    )
    with open(CARD_OUT, "w", encoding="utf-8") as handle:
        handle.write(card)
    print(f"  wrote {REPORT_OUT} and {CARD_OUT}")


# ---------------------------------------------------------------- main


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--lam", type=float, default=0.01)
    parser.add_argument("--iters", type=int, default=900)
    args = parser.parse_args()

    if not os.path.exists(BACKBONE):
        raise SystemExit(
            f"{BACKBONE} missing — run `python ml/export_backbone.py` first."
        )

    raw_items = collect_raw()
    items, dedup = deduplicate(raw_items, quarantine_conflicts=True)
    if dedup["crossLabelConflicts"]:
        print(
            "QUARANTINED cross-label groups (sources retained): "
            + json.dumps(dedup["crossLabelConflicts"])
        )
    print(
        f"dedup: {len(raw_items)} raw -> {len(items)} unique; {dedup['removedAliases']} aliases in {len(dedup['duplicateGroups'])} groups"
    )
    if not items:
        raise SystemExit("no images found — run `python ml/fetch_data.py` first.")
    counts = {
        "rice": sum(1 for _, code in items if code != NEG_CODE),
        "negatives": sum(1 for _, code in items if code == NEG_CODE),
    }
    per_code = {code: sum(1 for _, c in items if c == code) for code in CODES}
    print(f"images: {len(items)}  per class: {per_code}")
    thin = [code for code, count in per_code.items() if count < 20]
    if thin:
        raise SystemExit(
            f"class(es) {thin} have fewer than 20 images — finish the download "
            f"(`python ml/fetch_data.py`) or fix the negative fetch before training."
        )

    print("extracting features")
    x = extract(items)
    y = np.array([CODE_TO_INDEX[code] for _, code in items], dtype=np.int64)
    k = len(CLASSES)

    split = make_split(items, dedup, CODES, seed=7)
    with open(SPLIT_PATH, "w", encoding="utf-8") as handle:
        json.dump(split, handle, indent=2)
    train_idx, val_idx, test_idx = [
        np.array([m["index"] for m in split["memberships"][name]], dtype=np.int64)
        for name in ("train", "val", "test")
    ]
    print(f"split: train {len(train_idx)}  val {len(val_idx)}  test {len(test_idx)}")

    print("training head")
    w, b = train_logreg(x[train_idx], y[train_idx], k, lam=args.lam, iters=args.iters)

    val_logits = logits_of(x[val_idx], w, b)
    temperature, nll_before, nll_after = fit_temperature(val_logits, y[val_idx])
    print(f"temperature {temperature:.3f}  val NLL {nll_before:.3f} -> {nll_after:.3f}")

    val_probs = softmax(val_logits / temperature)
    test_logits = logits_of(x[test_idx], w, b)
    test_probs = softmax(test_logits / temperature)

    val_accuracy = float((val_probs.argmax(1) == y[val_idx]).mean())
    test_accuracy = float((test_probs.argmax(1) == y[test_idx]).mean())
    f1 = macro_f1(y[test_idx], test_probs.argmax(1), k)
    ece_before = expected_calibration_error(softmax(val_logits), y[val_idx])
    ece_after = expected_calibration_error(val_probs, y[val_idx])
    accept_prob, accept_detail = pick_accept_prob(val_probs, y[val_idx])
    print(
        f"val acc {val_accuracy:.3f}  test acc {test_accuracy:.3f}  macroF1 {f1:.3f}  "
        f"ECE {ece_before:.3f} -> {ece_after:.3f}  floor {accept_prob:.2f}"
    )

    centroids = np.stack(
        [x[train_idx][y[train_idx] == index].mean(axis=0) for index in range(k)]
    ).astype(np.float32)
    val_ood = ood_scores(x[val_idx], centroids)
    threshold = float(max(0.25, np.percentile(val_ood, 98)))
    print(f"OOD threshold {threshold:.3f} (val median {np.median(val_ood):.3f})")

    # Abstention behaviour on the test split, using the same rules as the browser.
    test_ood = ood_scores(x[test_idx], centroids)
    pred = test_probs.argmax(1)
    top_code = np.array([CODES[p] for p in pred])
    abstain = (
        (top_code == NEG_CODE)
        | (test_probs.max(1) < accept_prob)
        | (test_ood > threshold)
    )
    coverage = float((~abstain).mean())
    accepted_accuracy = (
        float((pred[~abstain] == y[test_idx][~abstain]).mean())
        if (~abstain).any()
        else 0.0
    )
    print(f"coverage {coverage:.3f}  accepted accuracy {accepted_accuracy:.3f}")

    head = {
        "splitSha256": digest_json(split),
        "cacheSignature": cache_signature(items),
        "version": 1,
        "backbone": "MobileNetV2-7 (ONNX model zoo, ImageNet weights, frozen)",
        "inputSize": INPUT_SIZE,
        "featureDim": int(x.shape[1]),
        "featureOutputName": FEATURE_TENSOR,
        "preprocess": {
            "mean": [0.485, 0.456, 0.406],
            "std": [0.229, 0.224, 0.225],
            "layout": "NCHW",
            "scale": 0.00392156862745098,
        },
        "classes": [
            {"code": code, "id": ident, "label": label}
            for code, ident, label in CLASSES
        ],
        "weights": np.round(w, 5).tolist(),
        "bias": np.round(b, 5).tolist(),
        "temperature": round(temperature, 4),
        "ood": {
            "method": "cosine-centroid on raw 1280-d features (max over class centroids)",
            "centroids": np.round(centroids, 4).tolist(),
            "threshold": round(threshold, 4),
        },
        "decision": {
            "acceptProb": round(accept_prob, 2),
            "abstainProb": round(1 - accept_prob, 2),
        },
        "metrics": {
            "valAccuracy": round(val_accuracy, 4),
            "testAccuracy": round(test_accuracy, 4),
            "macroF1": round(f1, 4),
            "eceBefore": round(ece_before, 4),
            "eceAfter": round(ece_after, 4),
            "nTrain": int(len(train_idx)),
            "nVal": int(len(val_idx)),
            "nTest": int(len(test_idx)),
            "nClasses": k,
            "coverage": round(coverage, 4),
            "abstainRate": round(1 - coverage, 4),
            "acceptedAccuracy": round(accepted_accuracy, 4),
        },
        "sources": [
            {
                "dataset": "Project-AgML/rice_leaf_bacterial_fungal (healthy, blast, blight, brown spot)",
                "license": RICE_LICENSE,
                "n": counts["rice"],
                "url": RICE_URL,
            },
            {
                "dataset": "Wikimedia Commons — soil, hand, brick wall, sky (hard negatives)",
                "license": "mixed free licences",
                "n": counts["negatives"],
                "url": "https://commons.wikimedia.org/",
            },
        ],
    }

    os.makedirs(os.path.dirname(HEAD_OUT), exist_ok=True)
    with open(HEAD_OUT, "w", encoding="utf-8") as handle:
        json.dump(head, handle, separators=(",", ":"))
    print(f"  wrote {HEAD_OUT} ({os.path.getsize(HEAD_OUT) / 1024:.0f} kB)")

    fixtures = write_fixtures(items, test_idx, test_probs, accept_prob)

    write_report(
        head,
        counts,
        {
            "headSha256": sha256_file(HEAD_OUT),
            "dedup": dedup,
            "splitManifest": SPLIT_PATH,
            "splitSha256": digest_json(split),
            "metricPolicies": {
                "eceBefore": "validation, uncalibrated",
                "eceAfter": "validation, calibrated",
                "macroF1": "test, all classes",
                "acceptance": "validation confidence-only policy including negative class; not browser policy",
                "coverage": "test full browser policy (not-leaf OR confidence floor OR OOD); negatives abstain",
            },
            "train": int(len(train_idx)),
            "val": int(len(val_idx)),
            "test": int(len(test_idx)),
        },
        per_class_prf(y[test_idx], pred, k),
        confusion(y[test_idx], pred, k),
        {
            "acceptance": accept_detail,
            "splitSizes": {
                "train": int(len(train_idx)),
                "val": int(len(val_idx)),
                "test": int(len(test_idx)),
            },
            "fixtures": [
                {"file": f["file"], "trueClassCode": f["trueClassCode"]}
                for f in fixtures
            ],
            "training": {"lambda": args.lam, "iters": args.iters},
            "perCodeCounts": {str(code): count for code, count in per_code.items()},
        },
    )
    print("done")


if __name__ == "__main__":
    main()
