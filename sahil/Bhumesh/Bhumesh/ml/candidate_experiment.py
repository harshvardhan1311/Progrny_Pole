"""Validation-only selection; never trains a classifier or writes public artifacts.

Run from project root: python ml/candidate_experiment.py
All settings below are declared before reading validation/test outcomes.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import numpy as np

from train_head import (
    BACKBONE,
    CACHE,
    HEAD_OUT,
    CODES,
    CODE_TO_INDEX,
    collect,
    cache_signature,
    softmax,
    nll,
    expected_calibration_error,
    ood_scores,
)
from split_audit import SPLIT_PATH, verify_cache, verify_split, digest_json, sha256_file

FROZEN_HEAD_SHA = "8637ea1dbaa72bdb7738b85fce98b9c9a2493583a2caeeb80b1bb2777e1b8c80"
OUT = Path("ml/candidate")
CANDIDATE_HEAD = OUT / "head.json"
TEMPERATURE_GRID = np.round(np.arange(200, 5001) / 1000.0, 3)


def write_json(path, data):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(
        json.dumps(data, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )


def load_frozen():
    """Fail closed on any content, path, label, preprocessing or split mismatch."""
    if sha256_file(HEAD_OUT) != FROZEN_HEAD_SHA:
        raise ValueError("production head is not the frozen baseline")
    head = json.loads(Path(HEAD_OUT).read_text(encoding="utf-8"))
    items = collect()
    split = json.loads(Path(SPLIT_PATH).read_text(encoding="utf-8"))
    verify_split(split, items)
    indices = {
        name: np.array([m["index"] for m in split["memberships"][name]], dtype=np.int64)
        for name in ("train", "val", "test")
    }
    if (
        len(items) != 1057
        or split["seed"] != 7
        or [len(indices[s]) for s in indices] != [741, 158, 158]
    ):
        raise ValueError("dataset/split contract changed")
    signature = cache_signature(items)
    if head["splitSha256"] != digest_json(split) or head["cacheSignature"] != signature:
        raise ValueError("head/split/cache identity changed")
    with np.load(CACHE, allow_pickle=False) as cached:
        verify_cache(cached, items, signature)
        x = cached["features"].copy()
        y = np.array([CODE_TO_INDEX[int(c)] for c in cached["labels"]], dtype=np.int64)
    if not np.isfinite(x).all():
        raise ValueError("nonfinite cached features")
    audit = {
        "baselineHeadSha256": FROZEN_HEAD_SHA,
        "backboneSha256": sha256_file(BACKBONE),
        "splitSha256": digest_json(split),
        "splitFileSha256": sha256_file(SPLIT_PATH),
        "cacheSignature": signature,
        "cacheFileSha256": sha256_file(CACHE),
        "sourceManifestSha256": sha256_file("ml/data/manifest.json"),
        "nUnique": len(items),
        "splitSeed": 7,
        "splitSizes": {s: len(i) for s, i in indices.items()},
        "protectedFiles": {
            p: sha256_file(p)
            for p in [
                HEAD_OUT,
                BACKBONE,
                CACHE,
                SPLIT_PATH,
                "ml/report.json",
                "ml/MODEL_CARD.md",
            ]
        },
    }
    return head, x, y, indices, items, audit


def select_temperature(logits, y, old, grid=TEMPERATURE_GRID):
    values = sorted(set([float(old)] + [float(t) for t in grid]))
    if not all(np.isfinite(t) and t > 0 for t in values):
        raise ValueError("temperatures must be finite and positive")

    def metrics(t):
        return {
            "temperature": t,
            "ece": expected_calibration_error(softmax(logits / t), y),
            "nll": nll(logits, y, t),
        }

    baseline = metrics(float(old))
    rows = [metrics(t) for t in values]
    best = min(
        rows,
        key=lambda r: (
            r["ece"],
            r["nll"],
            abs(r["temperature"] - old),
            r["temperature"],
        ),
    )
    improved = best["ece"] < baseline["ece"] - 1e-12
    selected = best if improved else baseline
    return selected["temperature"], {
        "criterion": "minimum validation all-class ECE; ties: NLL, distance to old T, smaller T; retain old unless ECE improves by >1e-12",
        "binConvention": "confidence > lower edge AND <= upper edge",
        "binEdges": np.linspace(0, 1, 16).tolist(),
        "grid": values,
        "baseline": baseline,
        "selected": selected,
        "improved": improved,
        "splitUsed": "val only",
        "logits": "cached float32 features @ exact exported float32 weights.T + exported float32 bias",
    }


def fit_rice_diagonal(x, y, rice_indices, shrinkage=0.1):
    """Fixed .1 shrinkage toward TRAIN rice per-dimension pooled variance.
    ddof=0, floor=max(1e-6, 1e-4*mean(pooled variance)); no validation fit.
    """
    if not 0 <= shrinkage <= 1:
        raise ValueError("invalid shrinkage")
    rice = np.isin(y, rice_indices)
    if not rice.any() or not np.isfinite(x).all():
        raise ValueError("no rice or nonfinite features")
    pooled = x[rice].astype(np.float64).var(axis=0)
    floor = max(1e-6, 1e-4 * float(pooled.mean()))
    means, variances, counts = [], [], []
    for index in rice_indices:
        group = x[y == index].astype(np.float64)
        if not len(group):
            raise ValueError("missing train rice class")
        means.append(group.mean(axis=0).tolist())
        variances.append(
            np.maximum(
                (1 - shrinkage) * group.var(axis=0) + shrinkage * pooled, floor
            ).tolist()
        )
        counts.append(len(group))
    return {
        "means": means,
        "variances": variances,
        "classIndices": list(rice_indices),
        "trainCounts": counts,
        "shrinkage": shrinkage,
        "varianceFloor": floor,
        "varianceConvention": "population ddof=0; target=pooled train rice per-dimension variance",
        "scoreConvention": "min over rice classes of mean across feature dimensions of squared deviation / regularized variance",
    }


def diagonal_scores(x, model):
    means, variances = np.array(model["means"]), np.array(model["variances"])
    return np.min(
        np.stack(
            [
                np.mean((x.astype(np.float64) - mean) ** 2 / var, axis=1)
                for mean, var in zip(means, variances)
            ]
        ),
        axis=0,
    )


def auroc(scores, negative):
    """Known not-leaf negatives are positive OOD; pairwise ties receive half credit."""
    positive, rice = scores[negative], scores[~negative]
    if not len(positive) or not len(rice) or not np.isfinite(scores).all():
        raise ValueError("AUROC requires finite scores and both groups")
    return float(
        ((positive[:, None] > rice) + 0.5 * (positive[:, None] == rice)).mean()
    )


def rice_threshold(scores, negative):
    rice = scores[~negative]
    if not len(rice) or not np.isfinite(rice).all():
        raise ValueError("no finite validation rice scores")
    threshold = float(np.quantile(rice, 0.98, method="linear"))
    return threshold, {
        "rule": "98th percentile of validation rice only; np.quantile(method='linear'); flag iff score > threshold; no lower-bound clamp",
        "quantile": 0.98,
        "riceCount": len(rice),
        "threshold": threshold,
    }


def select_confidence(probs, y):
    rows = []
    for t in np.round(np.arange(0.30, 0.951, 0.01), 2):
        mask = probs.max(1) >= t
        if mask.sum() >= max(20, int(0.25 * len(y))):
            rows.append(
                {
                    "threshold": float(t),
                    "nAccepted": int(mask.sum()),
                    "coverage": float(mask.mean()),
                    "acceptedAccuracy": float(
                        (probs.argmax(1)[mask] == y[mask]).mean()
                    ),
                }
            )
    feasible = [r for r in rows if r["acceptedAccuracy"] >= 0.95]
    if not rows:
        raise ValueError("no eligible validation confidence floor")
    selected = (
        feasible[0]
        if feasible
        else max(rows, key=lambda r: (r["acceptedAccuracy"], r["coverage"]))
    )
    return selected["threshold"], {
        "criterion": "validation all-class confidence-only including negatives; smallest .30:.01:.95 floor achieving >=.95 accuracy and >=max(20,int(.25*n)) accepted; fallback best accuracy then coverage",
        "targetMet": bool(feasible),
        "selected": selected,
        "gridResults": rows,
    }


def main():
    baseline, x, y, idx, _, identity = load_frozen()
    vi, ti = idx["val"], idx["train"]
    logits = x[vi] @ np.array(baseline["weights"], dtype=np.float32).T + np.array(
        baseline["bias"], dtype=np.float32
    )
    temperature, calibration = select_temperature(
        logits, y[vi], baseline["temperature"]
    )
    rice_indices = [i for i, c in enumerate(CODES) if c != 6]
    diagonal = fit_rice_diagonal(x[ti], y[ti], rice_indices)
    rice_centroids = np.stack(
        [x[ti][y[ti] == i].mean(axis=0) for i in rice_indices]
    ).astype(np.float32)
    negative = y[vi] == CODE_TO_INDEX[6]
    scores = {
        "existing_cosine_all_classes": ood_scores(
            x[vi], np.array(baseline["ood"]["centroids"], dtype=np.float32)
        ),
        "cosine_rice_only": ood_scores(x[vi], rice_centroids),
        "diagonal_mahalanobis_rice": diagonal_scores(x[vi], diagonal),
    }
    comparisons = {}
    for name, s in scores.items():
        threshold, rule = rice_threshold(s, negative)
        flag = s > threshold
        comparisons[name] = {
            "auroc": auroc(s, negative),
            "threshold": threshold,
            "thresholdAudit": rule,
            "riceFalseFlagCount": int(flag[~negative].sum()),
            "riceFalseFlagRate": float(flag[~negative].mean()),
            "negativeFlagRate": float(flag[negative].mean()),
            "nRice": int((~negative).sum()),
            "nNegatives": int(negative.sum()),
        }
    original = scores["existing_cosine_all_classes"] > baseline["ood"]["threshold"]
    comparisons["existing_cosine_all_classes"]["originalThresholdReference"] = {
        "threshold": baseline["ood"]["threshold"],
        "riceFalseFlagCount": int(original[~negative].sum()),
        "riceFalseFlagRate": float(original[~negative].mean()),
        "negativeFlagRate": float(original[negative].mean()),
        "rule": "original exported threshold: max(.25, 98th percentile ALL validation including negatives); rounded to 4 decimals",
    }
    # Original all-class cosine is diagnostic only: the negative centroid is not a rice support prototype.
    chosen = max(
        ["cosine_rice_only", "diagonal_mahalanobis_rice"],
        key=lambda name: comparisons[name]["auroc"],
    )
    threshold = comparisons[chosen]["threshold"]
    accept, confidence = select_confidence(softmax(logits / temperature), y[vi])
    candidate = copy.deepcopy(baseline)
    candidate["temperature"] = round(temperature, 10)
    candidate["decision"] = {"acceptProb": accept, "abstainProb": round(1 - accept, 10)}
    candidate["ood"] = {
        "method": chosen,
        "centroids": np.round(rice_centroids.astype(np.float64), 10).tolist(),
        "threshold": round(threshold, 10),
    }
    if chosen == "diagonal_mahalanobis_rice":
        candidate["ood"]["diagonal"] = {
            **diagonal,
            "means": np.round(diagonal["means"], 10).tolist(),
            "variances": np.round(diagonal["variances"], 10).tolist(),
        }
    candidate["candidateMetadata"] = {
        "experimentalOnly": True,
        "runtimeCompatible": chosen == "cosine_rice_only",
        "browserRuntimeUnmodified": True,
        "weightsAndBiasUnchanged": True,
        "inheritedMetricsAreBaselineOnly": True,
        "identity": identity,
        "calibration": calibration,
        "confidencePolicy": confidence,
        "oodSelection": {
            "criterion": "maximum validation negatives-vs-rice AUROC among rice-only cosine and fixed-shrinkage diagonal Mahalanobis; exact tie retains cosine",
            "excludedReference": "original all-class cosine includes a negative centroid; measured but ineligible as a rice-only support score",
            "trainOnlyFit": True,
            "selectedMethod": chosen,
            "comparisons": comparisons,
        },
        "numericPrecision": "unchanged parsed exported weights/bias; T, centroids, variances and threshold rounded to 10 decimal places",
        "testUsedForSelection": False,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    CANDIDATE_HEAD.write_text(
        json.dumps(candidate, separators=(",", ":"), allow_nan=False), encoding="utf-8"
    )
    if CANDIDATE_HEAD.stat().st_size > 2_000_000:
        raise ValueError("candidate exceeds 2MB")
    selection = {
        **candidate["candidateMetadata"],
        "candidateHeadSha256": sha256_file(CANDIDATE_HEAD),
        "candidateHeadBytes": CANDIDATE_HEAD.stat().st_size,
    }
    write_json(OUT / "selection.json", selection)
    print(
        json.dumps(
            {
                "temperature": temperature,
                "calibration": {k: calibration[k] for k in ["baseline", "selected"]},
                "oodMethod": chosen,
                "comparisons": comparisons,
                "confidence": confidence["selected"],
                "sha256": selection["candidateHeadSha256"],
                "bytes": selection["candidateHeadBytes"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
