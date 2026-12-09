"""Deterministic exact-content deduplication and persisted, verifiable membership."""

import hashlib
import json
from collections import Counter
from pathlib import Path

import numpy as np

SPLIT_PATH = "ml/data/split-manifest.json"


def sha256_file(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def digest_json(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def deduplicate(items, quarantine_conflicts=False):
    groups = {}
    for path, code in sorted(items):
        groups.setdefault(sha256_file(path), []).append((path, code))
    conflicts = [
        {"sha256": h, "files": files}
        for h, files in groups.items()
        if len({c for _, c in files}) > 1
    ]
    if conflicts and not quarantine_conflicts:
        raise ValueError("cross-label exact duplicates: " + json.dumps(conflicts))
    unique = sorted(
        files[0] for files in groups.values() if len({c for _, c in files}) == 1
    )
    audit = {
        "method": "SHA256 of exact file bytes before split; source files retained",
        "originalCount": len(items),
        "uniqueCount": len(unique),
        "removedAliases": sum(
            len(files) - 1
            for files in groups.values()
            if len({c for _, c in files}) == 1
        ),
        "quarantinedFiles": sum(len(g["files"]) for g in conflicts),
        "originalPerCode": dict(Counter(str(c) for _, c in items)),
        "uniquePerCode": dict(Counter(str(c) for _, c in unique)),
        "duplicateGroups": [
            {
                "sha256": h,
                "canonical": files[0][0],
                "classCode": files[0][1],
                "aliases": [p for p, _ in files[1:]],
            }
            for h, files in groups.items()
            if len(files) > 1
        ],
        "crossLabelConflicts": conflicts,
        "conflictPolicy": "Exclude every member of cross-label groups; retain source files"
        if quarantine_conflicts
        else "Fail on any cross-label conflict",
        "limitations": "No fuzzy/near-duplicate, parent-photo, photographer, location or field-group audit performed.",
    }
    return unique, audit


def make_split(items, audit, codes, seed=7):
    rng = np.random.default_rng(seed)
    memberships = {"train": [], "val": [], "test": []}
    for code in codes:
        positions = np.array([i for i, (_, c) in enumerate(items) if c == code])
        rng.shuffle(positions)
        n_test = max(1, int(round(0.15 * len(positions))))
        n_val = max(1, int(round(0.15 * len(positions))))
        for name, subset in [
            ("test", positions[:n_test]),
            ("val", positions[n_test : n_test + n_val]),
            ("train", positions[n_test + n_val :]),
        ]:
            memberships[name].extend(
                {
                    "index": int(i),
                    "path": items[i][0],
                    "classCode": code,
                    "sha256": sha256_file(items[i][0]),
                }
                for i in subset
            )
    result = {
        "version": 1,
        "seed": seed,
        "dedup": audit,
        "memberships": memberships,
        "hashOverlap": 0,
    }
    verify_split(result, items)
    return result


def verify_split(split, items):
    seen = set()
    indices = set()
    for name in ("train", "val", "test"):
        for member in split["memberships"][name]:
            i = member["index"]
            if i < 0 or i >= len(items):
                raise ValueError("split index mismatch")
            path, code = items[i]
            if (
                member["path"] != path
                or member["classCode"] != code
                or member["sha256"] != sha256_file(path)
            ):
                raise ValueError("split membership/hash mismatch; retrain")
            if member["sha256"] in seen or i in indices:
                raise ValueError("duplicate content across split")
            seen.add(member["sha256"])
            indices.add(i)
    if indices != set(range(len(items))):
        raise ValueError("split does not cover current unique dataset")


def verify_cache(cached, items, signature):
    if "signature" not in cached or str(cached["signature"].item()) != signature:
        raise ValueError("stale feature cache identity; retrain")
    if list(cached["paths"]) != [p for p, _ in items] or list(cached["labels"]) != [
        c for _, c in items
    ]:
        raise ValueError("cached items do not match persisted split; retrain")
    if cached["features"].shape != (len(items), 1280):
        raise ValueError("cached feature shape mismatch")
