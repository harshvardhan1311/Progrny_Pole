import json
import os
import tempfile
import unittest
import subprocess
from pathlib import Path
from PIL import Image
from split_audit import deduplicate, make_split, verify_split, digest_json, verify_cache
import numpy as np


class SplitAuditTests(unittest.TestCase):
    def test_production_typescript_sampler_matches_pillow_on_decoded_rgb(self):
        cases, expected = [], []
        rng = np.random.default_rng(7)
        for w, h, size in [
            (5, 3, 2),
            (3, 5, 7),
            (9, 9, 4),
            (2, 3, 3),
            (1, 1, 4),
            (225, 227, 224),
            (448, 447, 224),
            (224, 226, 224),
        ]:
            rgb = rng.integers(0, 256, (h, w, 3), dtype=np.uint8)
            side = min(w, h)
            left, top = (w - side) // 2, (h - side) // 2
            reference = (
                Image.fromarray(rgb)
                .crop((left, top, left + side, top + side))
                .resize((size, size), Image.Resampling.BILINEAR)
            )
            cases.append(
                {"w": w, "h": h, "size": size, "pixels": rgb.flatten().tolist()}
            )
            expected.append(np.asarray(reference).flatten().tolist())
        # Load the actual production helper, not a copied browser resize implementation.
        js = "const ts=require('typescript'),fs=require('fs');const m={exports:{}};new Function('exports',ts.transpileModule(fs.readFileSync('src/lib/ml/preprocess.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports);const cases=JSON.parse(fs.readFileSync(0,'utf8'));console.log(JSON.stringify(cases.map(c=>Array.from(m.exports.resizeRgb(Uint8Array.from(c.pixels),c.w,c.h,c.size)))));"
        result = subprocess.run(
            ["node", "-e", js],
            input=json.dumps(cases),
            capture_output=True,
            text=True,
            cwd=Path(__file__).resolve().parents[1],
            check=True,
        )
        self.assertEqual(json.loads(result.stdout), expected)

    def test_duplicate_aliases_never_cross_split(self):
        with tempfile.TemporaryDirectory() as root:
            items = []
            for i in range(20):
                for suffix in ("a", "b"):
                    path = os.path.join(root, f"{i}-{suffix}.jpg")
                    with open(path, "wb") as f:
                        f.write(f"pixels-{i}".encode())
                    items.append((path, 3))
            unique, audit = deduplicate(items)
            self.assertEqual(len(unique), 20)
            self.assertEqual(audit["removedAliases"], 20)
            split = make_split(unique, audit, [3], seed=7)
            self.assertEqual(split["hashOverlap"], 0)
            self.assertEqual(make_split(unique, audit, [3], seed=7), split)
            verify_split(split, unique)
            tampered = json.loads(json.dumps(split))
            tampered["memberships"]["test"][0]["sha256"] = "stale"
            with self.assertRaises(ValueError):
                verify_split(tampered, unique)

    def test_conflicting_labels_fail_explicitly(self):
        with tempfile.TemporaryDirectory() as root:
            paths = [os.path.join(root, n) for n in ("a.jpg", "b.jpg")]
            for path in paths:
                with open(path, "wb") as f:
                    f.write(b"identical")
            with self.assertRaisesRegex(ValueError, "cross-label"):
                deduplicate(list(zip(paths, [3, 4])))
            unique, audit = deduplicate(
                list(zip(paths, [3, 4])), quarantine_conflicts=True
            )
            self.assertEqual(unique, [])
            self.assertEqual(audit["quarantinedFiles"], 2)
            self.assertEqual(len(audit["crossLabelConflicts"]), 1)

    def test_manifest_or_cache_identity_change_is_detectable(self):
        self.assertNotEqual(digest_json({"hash": "old"}), digest_json({"hash": "new"}))
        cache = {
            "signature": np.array("current"),
            "paths": np.array(["image"]),
            "labels": np.array([3]),
            "features": np.zeros((1, 1280)),
        }
        verify_cache(cache, [("image", 3)], "current")
        with self.assertRaisesRegex(ValueError, "stale"):
            verify_cache(cache, [("image", 3)], "changed")
        with self.assertRaisesRegex(ValueError, "split"):
            verify_cache(cache, [("other-image", 3)], "current")


if __name__ == "__main__":
    unittest.main()
