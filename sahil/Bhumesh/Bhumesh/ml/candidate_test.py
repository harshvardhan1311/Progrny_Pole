"""Focused deterministic tests; run python ml/candidate_test.py."""

import importlib
import unittest

import numpy as np
from PIL import Image


class CandidateTests(unittest.TestCase):
    def module(self, name):
        try:
            return importlib.import_module(name)
        except ModuleNotFoundError:
            self.fail(f"candidate implementation missing: {name}")

    def test_temperature_keeps_old_without_strict_ece_improvement(self):
        m = self.module("candidate_experiment")
        logits = np.zeros((4, 2), dtype=np.float32)
        temperature, audit = m.select_temperature(
            logits, np.array([0, 0, 1, 1]), 1.2, [0.5, 2.0]
        )
        self.assertEqual(temperature, 1.2)
        self.assertFalse(audit["improved"])
        with self.assertRaises(ValueError):
            m.select_temperature(logits, np.array([0, 0, 1, 1]), 1.2, [0])

    def test_temperature_selects_ece_before_nll(self):
        m = self.module("candidate_experiment")
        logits = np.array([[2.0, 0.0], [2.0, 0.0]])
        temperature, audit = m.select_temperature(
            logits, np.array([0, 1]), 1.0, [1.0, 4.0]
        )
        self.assertEqual(temperature, 4.0)
        self.assertLess(audit["selected"]["ece"], audit["baseline"]["ece"])

    def test_rice_statistics_exclude_negatives_and_constant_variance_is_finite(self):
        m = self.module("candidate_experiment")
        x = np.array([[1.0, 2.0], [1.0, 2.0], [3.0, 2.0], [3.0, 2.0], [1e6, 1e6]])
        model = m.fit_rice_diagonal(x, np.array([0, 0, 1, 1, 4]), [0, 1])
        self.assertEqual(model["means"], [[1.0, 2.0], [3.0, 2.0]])
        self.assertTrue((np.array(model["variances"]) > 0).all())
        score = m.diagonal_scores(x, model)
        self.assertTrue(np.isfinite(score).all())
        self.assertEqual(score[0], 0.0)
        self.assertGreater(score[-1], score[0])

    def test_auroc_ties_are_half_credit_and_direction_is_negative_positive(self):
        m = self.module("candidate_experiment")
        self.assertEqual(
            m.auroc(
                np.array([0.0, 1.0, 1.0, 2.0]), np.array([False, False, True, True])
            ),
            0.875,
        )
        self.assertEqual(m.auroc(np.ones(4), np.array([False, False, True, True])), 0.5)

    def test_validation_rice_quantile_excludes_large_negative_scores(self):
        m = self.module("candidate_experiment")
        threshold, audit = m.rice_threshold(
            np.array([1.0, 2.0, 999.0]), np.array([False, False, True])
        )
        self.assertAlmostEqual(threshold, 1.98)
        self.assertEqual(audit["riceCount"], 2)

    def test_reliability_uses_open_left_closed_right_bins(self):
        m = self.module("candidate_evaluate")
        p = np.array([[0.5, 0.5], [1.0, 0.0]])
        bins = m.reliability_bins(p, np.array([0, 1]), bins=2)
        self.assertEqual([b["n"] for b in bins], [1, 1])
        self.assertEqual(bins[0]["accuracy"], 1.0)
        self.assertEqual(bins[1]["accuracy"], 0.0)

    def test_full_policy_risk_never_claims_unachievable_coverage(self):
        m = self.module("candidate_evaluate")
        result = m.risk_curve(
            np.array([0.9, 0.8, 0.7, 0.6]),
            np.array([True, False, True, True]),
            np.array([True, True, False, False]),
        )
        self.assertEqual(result["eligibleN"], 2)
        self.assertEqual(result["maximumCoverage"], 0.5)
        self.assertIsNone(result["at80"]["risk"])
        self.assertAlmostEqual(result["conditionalAURC"], 0.25)
        self.assertAlmostEqual(result["populationPartialArea"], 0.125)

    def test_perturbations_are_deterministic_and_gamma_darkens(self):
        m = self.module("candidate_robustness")
        image = Image.fromarray(np.full((8, 8, 3), 128, dtype=np.uint8))
        for name in m.CONDITIONS:
            a, b = m.perturb(image, name), m.perturb(image, name)
            self.assertEqual(a.size, (8, 8))
            np.testing.assert_array_equal(np.asarray(a), np.asarray(b))
        self.assertLess(np.asarray(m.perturb(image, "low_light_gamma_1.8")).mean(), 128)
        with self.assertRaises(ValueError):
            m.perturb(image, "unknown")

    def test_robustness_clean_preprocess_matches_existing_reference(self):
        m = self.module("candidate_robustness")
        from train_head import preprocess
        from pathlib import Path
        import json

        split = json.loads(
            Path("ml/data/split-manifest.json").read_text(encoding="utf-8")
        )
        for member in split["memberships"]["test"][:3]:
            with Image.open(member["path"]) as image:
                tensor = m.preprocess_image(m.perturb(image, "clean"))
            np.testing.assert_array_equal(tensor, preprocess(member["path"]))

    def test_independent_evaluator_dispatches_diagonal_and_rejects_unknown_method(self):
        m = self.module("candidate_evaluate")
        head = {
            "featureDim": 2,
            "ood": {
                "method": "diagonal_mahalanobis_rice",
                "diagonal": {"means": [[1.0, 2.0]], "variances": [[2.0, 4.0]]},
            },
        }
        np.testing.assert_allclose(
            m.score_ood(np.array([[3.0, 4.0], [1.0, 2.0]]), head), [1.5, 0.0]
        )
        head["ood"]["diagonal"]["variances"] = [[0.0, 4.0]]
        with self.assertRaises(ValueError):
            m.score_ood(np.array([[3.0, 4.0]]), head)
        head["ood"]["method"] = "unsupported"
        with self.assertRaises(ValueError):
            m.score_ood(np.array([[3.0, 4.0]]), head)

    def test_confidence_threshold_uses_validation_minimum_target_and_reports_fallback(
        self,
    ):
        m = self.module("candidate_experiment")
        p = np.tile([0.8, 0.2], (40, 1))
        threshold, audit = m.select_confidence(p, np.zeros(40, dtype=int))
        self.assertEqual(threshold, 0.30)
        self.assertTrue(audit["targetMet"])
        threshold, audit = m.select_confidence(p, np.ones(40, dtype=int))
        self.assertEqual(threshold, 0.30)
        self.assertFalse(audit["targetMet"])
        self.assertEqual(audit["selected"]["acceptedAccuracy"], 0.0)

    def test_frozen_cache_and_candidate_identity_reproduce_baseline_test_metrics(self):
        experiment = self.module("candidate_experiment")
        evaluator = self.module("candidate_evaluate")
        baseline, x, y, indices, _, identity = experiment.load_frozen()
        self.assertEqual(x.shape, (1057, 1280))
        self.assertEqual(
            [len(indices[s]) for s in ["train", "val", "test"]], [741, 158, 158]
        )
        test = indices["test"]
        scores = evaluator.metrics(x[test], y[test], baseline)
        for key, expected in [
            ("accuracy", 0.9241),
            ("macroF1", 0.9287),
            ("ece", 0.0582),
            ("coverage", 0.7785),
            ("acceptedAccuracy", 0.9268),
        ]:
            self.assertAlmostEqual(scores[key], expected, delta=0.0001)
        from pathlib import Path

        if Path("ml/candidate/head.json").exists():
            candidate, _ = evaluator.verify_candidate(baseline, identity)
            self.assertEqual(candidate["weights"], baseline["weights"])
            self.assertEqual(candidate["bias"], baseline["bias"])


if __name__ == "__main__":
    unittest.main()
