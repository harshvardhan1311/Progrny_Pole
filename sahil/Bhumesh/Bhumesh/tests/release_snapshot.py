"""Freeze local and served model/fixture bytes; verify unchanged after tests."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ARTIFACTS = (
    Path(os.environ["LOCALAPPDATA"]) / "Temp/opencode/bhumesh-final-quality"
)


def snapshot(base="http://127.0.0.1:3000"):
    public = ROOT / "public"
    files = [
        public / "models/head.json",
        public / "models/mobilenetv2-features.onnx",
        *sorted((public / "fixtures").glob("*")),
    ]
    hashes = {}
    for path in files:
        relative = path.relative_to(public).as_posix()
        local = path.read_bytes()
        with urllib.request.urlopen(base + "/" + relative, timeout=30) as response:
            served = response.read()
        digest = hashlib.sha256(local).hexdigest()
        assert hashlib.sha256(served).hexdigest() == digest, (
            f"Served/local mismatch: {relative}"
        )
        hashes[relative] = {
            "sha256": digest,
            "bytes": len(local),
            "served_matches": True,
        }
    for relative in [
        "src/lib/ml/preprocess.ts",
        "src/lib/ml/inference.ts",
        "ml/fixtures/index.json",
        "ml/split.json",
        ".next/BUILD_ID",
    ]:
        path = ROOT / relative
        if path.exists():
            hashes["local:" + relative] = {
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                "bytes": path.stat().st_size,
            }
    return hashes


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["before", "after"])
    parser.add_argument("--base-url", default="http://127.0.0.1:3000")
    parser.add_argument("--artifacts", default=str(DEFAULT_ARTIFACTS))
    args = parser.parse_args()
    folder = Path(args.artifacts)
    folder.mkdir(parents=True, exist_ok=True)
    current = snapshot(args.base_url.rstrip("/"))
    (folder / f"release-{args.mode}.json").write_text(
        json.dumps(current, indent=2), encoding="utf-8"
    )
    if args.mode == "after":
        before = json.loads(
            (folder / "release-before.json").read_text(encoding="utf-8")
        )
        assert current == before, "Release changed during verification"
    print(
        f"PASS release-{args.mode}: {len(current)} hashed files; all served assets match local bytes"
    )
    print("head", current["models/head.json"]["sha256"])
    print("backbone", current["models/mobilenetv2-features.onnx"]["sha256"])
    canonical = json.dumps(current, sort_keys=True, separators=(",", ":")).encode()
    print("release manifest SHA256", hashlib.sha256(canonical).hexdigest())


if __name__ == "__main__":
    main()
