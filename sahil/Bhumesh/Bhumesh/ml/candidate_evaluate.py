"""Independent rounded-artifact evaluation. No selection, fitting or public writes.
Run python ml/candidate_evaluate.py AFTER candidate_experiment.py has exited.
"""

from __future__ import annotations

import json
import math

import numpy as np

from candidate_experiment import OUT, CANDIDATE_HEAD, load_frozen, write_json
from split_audit import sha256_file, digest_json
from train_head import (
    CODES,
    softmax,
    ood_scores,
    expected_calibration_error,
    macro_f1,
    nll,
)


def reliability_bins(probs, y, bins=15):
    conf, correct = probs.max(1), probs.argmax(1) == y
    rows = []
    for lo, hi in zip(
        np.linspace(0, 1, bins + 1)[:-1], np.linspace(0, 1, bins + 1)[1:]
    ):
        mask = (conf > lo) & (conf <= hi)
        rows.append(
            {
                "lowerExclusive": float(lo),
                "upperInclusive": float(hi),
                "n": int(mask.sum()),
                "meanConfidence": float(conf[mask].mean()) if mask.any() else None,
                "accuracy": float(correct[mask].mean()) if mask.any() else None,
                "eceContribution": float(
                    mask.mean() * abs(correct[mask].mean() - conf[mask].mean())
                )
                if mask.any()
                else 0.0,
            }
        )
    return rows


def score_ood(x, head):
    """Decode the candidate format independently; never use fitted in-memory models."""
    method = head["ood"]["method"]
    if method == "diagonal_mahalanobis_rice":
        model = head["ood"]["diagonal"]
        means, var = (
            np.array(model["means"], dtype=np.float64),
            np.array(model["variances"], dtype=np.float64),
        )
        if (
            means.shape != var.shape
            or means.shape[1] != head["featureDim"]
            or not np.isfinite(var).all()
            or (var <= 0).any()
        ):
            raise ValueError("invalid candidate diagonal parameters")
        scores = [
            np.mean(np.square(x.astype(np.float64) - mean) / variance, axis=1)
            for mean, variance in zip(means, var)
        ]
        return np.min(np.stack(scores), axis=0)
    if method == "cosine_rice_only" or method.startswith("cosine-centroid on raw"):
        return ood_scores(x, np.array(head["ood"]["centroids"], dtype=np.float32))
    raise ValueError("unsupported OOD format")


def predictions(x, head):
    temperature = float(head["temperature"])
    if not np.isfinite(temperature) or temperature <= 0:
        raise ValueError("invalid temperature")
    w, b = (
        np.array(head["weights"], dtype=np.float32),
        np.array(head["bias"], dtype=np.float32),
    )
    logits = x @ w.T + b
    probs = softmax(logits / temperature)
    scores = score_ood(x, head)
    codes = np.array([c["code"] for c in head["classes"]])[probs.argmax(1)]
    accepted = (
        (codes != 6)
        & (probs.max(1) >= head["decision"]["acceptProb"])
        & (scores <= head["ood"]["threshold"])
    )
    return probs, accepted, scores, logits


def metrics(x, y, head):
    probs, accepted, scores, logits = predictions(x, head)
    pred, correct = probs.argmax(1), probs.argmax(1) == y
    rice = np.array(CODES)[y] != 6
    return {
        "n": len(y),
        "accuracy": float(correct.mean()),
        "macroF1": macro_f1(y, pred, len(CODES)),
        "ece": expected_calibration_error(probs, y),
        "nll": nll(logits, y, head["temperature"]),
        "coverage": float(accepted.mean()),
        "nAccepted": int(accepted.sum()),
        "acceptedAccuracy": float(correct[accepted].mean()) if accepted.any() else None,
        "oodRiceFlagCount": int((scores[rice] > head["ood"]["threshold"]).sum()),
        "oodRiceFlagRate": float((scores[rice] > head["ood"]["threshold"]).mean())
        if rice.any()
        else None,
        "abstentionCountsOverlapping": {
            "notLeafPrediction": int((np.array(CODES)[pred] == 6).sum()),
            "lowConfidence": int((probs.max(1) < head["decision"]["acceptProb"]).sum()),
            "ood": int((scores > head["ood"]["threshold"]).sum()),
        },
    }


def risk_curve(confidence, correct, eligible=None):
    """Top-confidence ranking; stable original split order for exact ties.
    All target coverages use the entire named population, NOT eligible count.
    AURC=mean of cumulative risks at k=1..eligible_n (right rectangles, no k=0).
    Restricted curves also give sum(risk_k)/population_n (partial area only).
    """
    n = len(correct)
    if not n:
        raise ValueError("empty risk population")
    eligible = np.ones(n, dtype=bool) if eligible is None else eligible
    order = np.flatnonzero(eligible)
    order = order[np.argsort(-confidence[order], kind="stable")]
    counts = np.arange(1, len(order) + 1)
    risks = np.cumsum(~correct[order]) / counts if len(order) else np.array([])

    def point(coverage):
        requested = math.ceil(round(coverage * n, 10))
        feasible = requested <= len(order)
        return {
            "requestedCoverage": coverage,
            "requestedN": requested,
            "achievable": feasible,
            "selectedN": requested if feasible else None,
            "realizedCoverage": requested / n if feasible else None,
            "risk": float(risks[requested - 1]) if feasible else None,
            "acceptedAccuracy": float(1 - risks[requested - 1]) if feasible else None,
        }

    return {
        "populationN": n,
        "eligibleN": len(order),
        "maximumCoverage": len(order) / n,
        "ranking": "descending max calibrated class probability; exact ties stable membership order",
        "coverageDenominator": "entire named population; ceil(target*n); policy exclusions never overridden",
        "aurcConvention": "right-rectangle sum of risk at each k; conditionalAURC divides by eligible_n; populationPartialArea divides by population_n; no extrapolation to unattainable coverage",
        "conditionalAURC": float(risks.mean()) if len(order) else None,
        "populationPartialArea": float(risks.sum() / n),
        "curve": [point(round(c, 1)) for c in np.arange(0.1, 1.01, 0.1)],
        "at80": point(0.8),
        "at90": point(0.9),
    }


def verify_candidate(baseline, identity):
    candidate = json.loads(CANDIDATE_HEAD.read_text(encoding="utf-8"))
    selection = json.loads((OUT / "selection.json").read_text(encoding="utf-8"))
    if sha256_file(CANDIDATE_HEAD) != selection["candidateHeadSha256"]:
        raise ValueError("candidate changed since validation selection")
    for field in [
        "weights",
        "bias",
        "classes",
        "preprocess",
        "splitSha256",
        "cacheSignature",
        "featureDim",
        "featureOutputName",
    ]:
        if candidate[field] != baseline[field]:
            raise ValueError("frozen candidate field changed: " + field)
    if candidate["candidateMetadata"]["identity"] != identity:
        raise ValueError("candidate source identity changed")
    return candidate, selection


MANUAL_SUMMARY_HEADING = "## Interpretation and verification"


def preserved_manual_section():
    """Keep the hand-written interpretation block; regenerating must not erase it."""
    path = OUT / "summary.md"
    if not path.exists():
        return ""
    text = path.read_text(encoding="utf-8")
    index = text.find(MANUAL_SUMMARY_HEADING)
    if index < 0:
        return ""
    return text[index:].rstrip("\n") + "\n"


def write_summary(evaluation, robustness=None):
    selection = json.loads((OUT / "selection.json").read_text(encoding="utf-8"))
    calibration = selection["calibration"]
    lines = [
        "# Isolated frozen-head candidate experiment",
        "",
        "**Experimental only; not promoted. Synthetic and same-dataset results are not field accuracy.**",
        "",
        f"Production head: `{evaluation['identity']['baselineHeadSha256']}` (unchanged).",
        f"Frozen backbone: `{evaluation['identity']['backboneSha256']}`.",
        f"Split canonical SHA256: `{evaluation['identity']['splitSha256']}`; file SHA256: `{evaluation['identity']['splitFileSha256']}`.",
        f"1057 unique images; seed 7; 741 train / 158 validation / 158 test. No dataset, split, class or classifier-weight change.",
        f"Candidate: `{selection['candidateHeadSha256']}`; {selection['candidateHeadBytes']} bytes; private `ml/candidate/head.json` only.",
        "",
        "## Validation-only selection",
        "",
        calibration["criterion"],
        "4801 grid temperatures 0.200..5.000 step 0.001 plus original T; 15 uniform bins, (lower, upper].",
        f"Baseline T={calibration['baseline']['temperature']:.10g}, ECE={calibration['baseline']['ece']:.8f}, NLL={calibration['baseline']['nll']:.8f}.",
        f"Selected T={calibration['selected']['temperature']:.10g}, ECE={calibration['selected']['ece']:.8f}, NLL={calibration['selected']['nll']:.8f}.",
        "",
        selection["oodSelection"]["criterion"],
        "Original cosine with all five centroids is included as a diagnostic reference; eligible cosine and diagonal methods exclude negatives from rice prototypes.",
        "Diagonal .1 shrinkage is fixed, toward train-rice per-dimension pooled variance; ddof=0; variance floor=max(1e-6,1e-4*mean(pooled variance)). Score is minimum class mean standardized squared distance.",
        "Candidate OOD threshold: validation rice 98th percentile, linear quantile, strict score > threshold flags; no threshold clamp.",
        "",
        "| Validation OOD method | AUROC | Threshold | Rice falsely flagged | Negatives flagged |",
        "|---|---:|---:|---:|---:|",
    ]
    for name, r in selection["oodSelection"]["comparisons"].items():
        lines.append(
            f"| {name} | {r['auroc']:.6f} | {r['threshold']:.8f} | {r['riceFalseFlagCount']}/{r['nRice']} ({r['riceFalseFlagRate']:.4%}) | {r['negativeFlagRate']:.4%} |"
        )
    lines += [
        "",
        f"Selected method: **{selection['oodSelection']['selectedMethod']}**.",
        selection["confidencePolicy"]["criterion"],
        f"Selected confidence floor: {selection['confidencePolicy']['selected']['threshold']:.2f}.",
        "These validation estimates are selection-biased; no test or perturbation outcomes choose settings. Known not-leaf negatives do not establish detection of unsupported crops or field OOD.",
        "",
        "## Independently reloaded rounded head",
        "",
        "| Split / head | n | Accuracy | Macro F1 | ECE | Full-policy coverage | Accepted accuracy |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for split, models in evaluation["splits"].items():
        for name, r in models.items():
            a = (
                "n/a"
                if r["acceptedAccuracy"] is None
                else f"{r['acceptedAccuracy']:.6f}"
            )
            lines.append(
                f"| {split} / {name} | {r['n']} | {r['accuracy']:.6f} | {r['macroF1']:.6f} | {r['ece']:.6f} | {r['coverage']:.6f} ({r['nAccepted']}) | {a} |"
            )
    lines += [
        "",
        "Reliability bins (including empty bins) are in `evaluation.json`, validation and test, baseline and candidate. Inherited head.metrics are baseline-only; authoritative candidate measurements are in evaluation.json.",
        "Full policy excludes predicted not-leaf, confidence below floor, or OOD above threshold. Baseline reproduces the original all-class cosine policy.",
        "",
        "## Risk / coverage",
        "",
        "Confidence-only curves explicitly disable abstention and include all five classes, or restrict the population by true disease codes 3/4/7 (exclude healthy and negatives). Disease-only is retrospective subgroup measurement, not a deployable truth filter.",
        "Full-policy curves cannot override base abstention. Coverage denominator is the named population; requested counts ceil(target*n). Unattainable 80%/90% points are null, not extrapolated.",
        "AURC convention: right-rectangle mean of cumulative error rates at k=1..eligible n. Conditional AURC normalizes eligible n; population partial area normalizes total n and does not invent the missing coverage area.",
        "",
        "| Head / population / ranking | Population / eligible n | Max coverage | Conditional AURC | Risk @80 | Risk @90 |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for name, curves in evaluation["riskCoverage"].items():
        for key, r in curves.items():
            val = lambda p: (
                "unachievable"
                if p["risk"] is None
                else f"{p['risk']:.6f} (n={p['selectedN']})"
            )
            aurc = (
                "n/a" if r["conditionalAURC"] is None else f"{r['conditionalAURC']:.6f}"
            )
            lines.append(
                f"| {name} / {key} | {r['populationN']} / {r['eligibleN']} | {r['maximumCoverage']:.6f} | {aurc} | {val(r['at80'])} | {val(r['at90'])} |"
            )
    lines += [
        "",
        "## Deterministic robustness (measurement only)",
        "",
        "Six PIL synthetic transformations on the exact held-out test source images, before the existing RGB center crop/bilinear 224/ImageNet preprocessing. Clean features are freshly inferred, not just copied from cache. No transformations become training or selection data.",
    ]
    if robustness is None:
        lines += ["Robustness not yet run. No results are claimed."]
    else:
        lines += [
            f"Status: {robustness['status']}. CPU ONNX Runtime; model input shape {robustness['inputShape']}, actual batch {robustness['batchSize']}. Runtime {robustness['elapsedSeconds']:.1f}s.",
            "| Condition / head | n | Accuracy | Coverage | Accepted accuracy | ECE |",
            "|---|---:|---:|---:|---:|---:|",
        ]
        for condition, data in robustness["conditions"].items():
            for name, r in data["heads"].items():
                a = (
                    "n/a"
                    if r["acceptedAccuracy"] is None
                    else f"{r['acceptedAccuracy']:.6f}"
                )
                lines.append(
                    f"| {condition} / {name} | {r['n']} | {r['accuracy']:.6f} | {r['coverage']:.6f} ({r['nAccepted']}) | {a} | {r['ece']:.6f} |"
                )
        if robustness.get("error"):
            lines.append("Failure: " + robustness["error"])
    lines += [
        "",
        "Synthetic corruptions are not field photographs and do not establish field improvement. Public source split can contain near-duplicates/related parent images despite exact-byte dedup. Decoder/orientation and numerical runtime differences remain possible. No browser runtime or UI changes, no public model promotion, no field-accuracy claim.",
        "",
    ]
    body = "\n".join(lines)
    manual = preserved_manual_section()
    if manual:
        body = body.rstrip("\n") + "\n\n" + manual
    (OUT / "summary.md").write_text(body, encoding="utf-8")


def load_existing_robustness(candidate_sha256):
    """Reuse a completed robustness run only if it belongs to this exact candidate."""
    path = OUT / "robustness.json"
    if not path.exists():
        return None
    try:
        existing = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    if existing.get("status") != "complete":
        return None
    if existing.get("candidateHeadSha256") != candidate_sha256:
        return None
    return existing


def main():
    baseline, x, y, idx, _, identity = load_frozen()
    candidate, selection = verify_candidate(baseline, identity)
    result = {
        "identity": identity,
        "candidateHeadSha256": selection["candidateHeadSha256"],
        "weightsBiasDigest": digest_json(
            {"weights": baseline["weights"], "bias": baseline["bias"]}
        ),
        "policyAudit": {
            "baseline": "original exported full browser policy",
            "candidate": "rounded independent candidate format; predicted code !=6 AND confidence>=floor AND OOD<=threshold",
            "selection": "validation-only frozen before this process; no test-based adjustments",
            "precision": "float32 logits and cosine exactly like baseline evaluator; float64 diagonal arithmetic",
            "baselineBrowserUnmodified": True,
        },
        "splits": {},
        "reliability": {},
        "riskCoverage": {},
    }
    for split in ["val", "test"]:
        result["splits"][split], result["reliability"][split] = {}, {}
        for name, head in [("baseline", baseline), ("candidate", candidate)]:
            xx, yy = x[idx[split]], y[idx[split]]
            probs, accepted, _, _ = predictions(xx, head)
            result["splits"][split][name] = metrics(xx, yy, head)
            result["reliability"][split][name] = reliability_bins(probs, yy)
            if split == "test":
                conf, correct = probs.max(1), probs.argmax(1) == yy
                disease = np.isin(np.array(CODES)[yy], [3, 4, 7])
                result["riskCoverage"][name] = {
                    "all_classes_confidence_only": risk_curve(conf, correct),
                    "true_disease_only_confidence_only": risk_curve(
                        conf[disease], correct[disease]
                    ),
                    "all_classes_full_policy": risk_curve(conf, correct, accepted),
                    "true_disease_only_full_policy": risk_curve(
                        conf[disease], correct[disease], accepted[disease]
                    ),
                }
    reference = {
        "accuracy": 0.9241,
        "macroF1": 0.9287,
        "ece": 0.0582,
        "coverage": 0.7785,
        "acceptedAccuracy": 0.9268,
    }
    actual = result["splits"]["test"]["baseline"]
    if any(abs(actual[key] - value) > 0.0001 for key, value in reference.items()):
        raise ValueError("baseline reproduction failed: " + json.dumps(actual))
    result["baselineReproducedWithin"] = 0.0001
    write_json(OUT / "evaluation.json", result)
    write_summary(result, load_existing_robustness(selection["candidateHeadSha256"]))
    print(json.dumps(result["splits"], indent=2))


if __name__ == "__main__":
    main()
