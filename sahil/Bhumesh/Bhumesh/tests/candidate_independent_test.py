"""Independent reproducibility audit. All regenerated files stay under tests/.

No public model, training cache, candidate release, report or model-card writes.
Selection and rounded-artifact evaluation run in separate fresh Python processes.
"""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "tests/artifacts/ml-independent"
PRODUCTION_SHA = "8637ea1dbaa72bdb7738b85fce98b9c9a2493583a2caeeb80b1bb2777e1b8c80"
CANDIDATE_SHA = "8bb4412a68a4fefd0019869575a8fc4203b723fa2b847c2dcfdce7b7668c15a6"


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


class IndependentCandidateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        OUT.mkdir(parents=True, exist_ok=True)
        cls.original = load(ROOT / "ml/candidate/selection.json")
        cls.protected = {
            path: sha(ROOT / path)
            for path in cls.original["identity"]["protectedFiles"]
        }
        cls.protected.update(
            {
                "ml/candidate/" + name: sha(ROOT / "ml/candidate" / name)
                for name in [
                    "head.json",
                    "selection.json",
                    "evaluation.json",
                    "robustness.json",
                    "summary.md",
                ]
            }
        )
        bootstrap = (
            "import sys;from pathlib import Path;sys.path.insert(0,'ml');"
            f"out=Path({str(OUT / 'reproduced')!r});"
        )
        scripts = [
            (
                "selection",
                "import candidate_experiment as m;m.OUT=out;m.CANDIDATE_HEAD=out/'head.json';m.main()",
            ),
            (
                "evaluation",
                "import candidate_evaluate as m;m.OUT=out;m.CANDIDATE_HEAD=out/'head.json';m.main()",
            ),
            (
                "robustness",
                "import candidate_evaluate as e;e.OUT=out;e.CANDIDATE_HEAD=out/'head.json';import candidate_robustness as r;r.OUT=out;sys.argv=['audit','--threads','1'];r.main()",
            ),
            # Change ONLY the held-out feature/label arrays supplied to selection.
            # If output bytes change, selection is using test outcomes.
            (
                "test-poison-selection",
                "import candidate_experiment as m;import numpy as np;original=m.load_frozen;"
                "f=original();head,x,y,idx,items,identity=f;x[idx['test']]=np.float32(12345);"
                "y[idx['test']]=(y[idx['test']]+1)%5;m.load_frozen=lambda:(head,x,y,idx,items,identity);"
                "m.OUT=out.parent/'test-poison';m.CANDIDATE_HEAD=m.OUT/'head.json';m.main()",
            ),
        ]
        cls.commands = []
        env = dict(os.environ, PYTHONIOENCODING="utf-8")
        for name, source in scripts:
            command = [sys.executable, "-c", bootstrap + source]
            completed = subprocess.run(
                command,
                cwd=ROOT,
                env=env,
                capture_output=True,
                text=True,
                encoding="utf-8",
            )
            (OUT / (name + ".log")).write_text(
                completed.stdout + completed.stderr, encoding="utf-8"
            )
            cls.commands.append(
                {"stage": name, "command": command, "exit": completed.returncode}
            )
            print(f"STAGE {name} EXIT {completed.returncode}", flush=True)
            if completed.returncode:
                raise AssertionError(completed.stderr + completed.stdout)
        (OUT / "commands.json").write_text(
            json.dumps(cls.commands, indent=2), encoding="utf-8"
        )

    @classmethod
    def tearDownClass(cls):
        changed = [
            path
            for path, expected in cls.protected.items()
            if sha(ROOT / path) != expected
        ]
        if changed:
            raise AssertionError("Protected artifacts changed: " + repr(changed))

    def test_frozen_head_hash_unique_split_and_zero_overlap(self):
        self.assertEqual(sha(ROOT / "public/models/head.json"), PRODUCTION_SHA)
        split = load(ROOT / "ml/data/split-manifest.json")
        members = split["memberships"]
        self.assertEqual(
            [len(members[s]) for s in ["train", "val", "test"]], [741, 158, 158]
        )
        hashes = {s: {row["sha256"] for row in rows} for s, rows in members.items()}
        self.assertEqual(sum(len(value) for value in hashes.values()), 1057)
        for a, b in [("train", "val"), ("train", "test"), ("val", "test")]:
            self.assertFalse(hashes[a] & hashes[b])
        self.assertEqual(split["seed"], 7)

    def test_reselected_candidate_bytes_and_no_test_outcome_dependency(self):
        reproduced = OUT / "reproduced/head.json"
        self.assertEqual(sha(reproduced), CANDIDATE_SHA)
        self.assertEqual(reproduced.stat().st_size, 240267)
        self.assertEqual(sha(OUT / "test-poison/head.json"), CANDIDATE_SHA)
        candidate = load(reproduced)
        baseline = load(ROOT / "public/models/head.json")
        for field in [
            "weights",
            "bias",
            "classes",
            "preprocess",
            "splitSha256",
            "cacheSignature",
            "featureDim",
        ]:
            self.assertEqual(candidate[field], baseline[field])
        self.assertEqual(candidate["temperature"], 0.962)
        self.assertEqual(candidate["decision"]["acceptProb"], 0.67)
        self.assertEqual(candidate["ood"]["method"], "cosine_rice_only")

    def test_train_only_centroids_and_validation_rice_only_quantile(self):
        sys.path.insert(0, str(ROOT / "ml"))
        import candidate_experiment as experiment
        from train_head import CODES, CODE_TO_INDEX, ood_scores

        _, x, y, idx, _, _ = experiment.load_frozen()
        candidate = load(OUT / "reproduced/head.json")
        rice = [i for i, code in enumerate(CODES) if code != 6]
        means = np.stack(
            [x[idx["train"]][y[idx["train"]] == i].mean(axis=0) for i in rice]
        ).astype(np.float32)
        np.testing.assert_array_equal(
            np.round(means.astype(np.float64), 10), candidate["ood"]["centroids"]
        )
        scores = ood_scores(x[idx["val"]], means)
        negatives = y[idx["val"]] == CODE_TO_INDEX[6]
        threshold = round(
            float(np.quantile(scores[~negatives], 0.98, method="linear")), 10
        )
        self.assertEqual(threshold, candidate["ood"]["threshold"])
        selection = load(OUT / "reproduced/selection.json")
        compare = selection["oodSelection"]["comparisons"]
        self.assertEqual(compare["cosine_rice_only"]["auroc"], 1.0)
        self.assertEqual(compare["diagonal_mahalanobis_rice"]["auroc"], 1.0)
        self.assertFalse(selection["testUsedForSelection"])

    def test_fresh_rounded_evaluation_matches_saved_metrics_bins_and_risk_curves(self):
        saved = load(ROOT / "ml/candidate/evaluation.json")
        fresh = load(OUT / "reproduced/evaluation.json")
        for field in [
            "splits",
            "reliability",
            "riskCoverage",
            "candidateHeadSha256",
            "weightsBiasDigest",
        ]:
            self.assertEqual(fresh[field], saved[field])
        for name in ["baseline", "candidate"]:
            curve = fresh["riskCoverage"][name]["all_classes_full_policy"]
            for target in ["at80", "at90"]:
                self.assertFalse(curve[target]["achievable"])
                for key in [
                    "risk",
                    "selectedN",
                    "acceptedAccuracy",
                    "realizedCoverage",
                ]:
                    self.assertIsNone(curve[target][key])
        self.assertEqual(fresh["splits"]["test"]["baseline"]["nAccepted"], 123)
        self.assertEqual(fresh["splits"]["test"]["candidate"]["nAccepted"], 118)

    def test_fresh_1106_cpu_forwards_reproduce_all_seven_conditions(self):
        saved = load(ROOT / "ml/candidate/robustness.json")
        fresh = load(OUT / "reproduced/robustness.json")
        self.assertEqual(fresh["status"], "complete")
        self.assertEqual(fresh["conditions"], saved["conditions"])
        self.assertEqual(fresh["inputShape"], [1, 3, 224, 224])
        self.assertEqual(fresh["batchSize"], 1)
        self.assertEqual(len(fresh["conditions"]), 7)
        for condition, data in fresh["conditions"].items():
            self.assertTrue(data["complete"])
            baseline, candidate = data["heads"]["baseline"], data["heads"]["candidate"]
            self.assertEqual(baseline["n"], 158)
            self.assertEqual(candidate["n"], 158)
            self.assertEqual(baseline["accuracy"], candidate["accuracy"])
            if condition != "clean":
                self.assertGreater(candidate["ece"], baseline["ece"])
        self.assertEqual(
            fresh["conditions"]["clean"]["cacheFeatureMaxAbsDifference"], 0
        )


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    unittest.main(verbosity=2)
