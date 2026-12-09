"""Regression tests for summary generation edge cases.

Run `python -m unittest discover -s ml -p '*test.py'` from the repo root.
These cover two defects found in review: a zero-eligible risk curve crashed the
summary writer, and re-running evaluation erased both a completed robustness
table and the hand-written interpretation section.
"""

import json
import tempfile
import unittest
from pathlib import Path

import candidate_evaluate


def selection_fixture():
    return {
        "candidateHeadSha256": "c" * 64,
        "candidateHeadBytes": 240267,
        "calibration": {
            "criterion": "validation-only ECE",
            "baseline": {"temperature": 1.0, "ece": 0.05, "nll": 0.2},
            "selected": {"temperature": 1.1, "ece": 0.04, "nll": 0.21},
        },
        "oodSelection": {
            "criterion": "rice",
            "comparisons": {},
            "selectedMethod": "rice",
        },
        "confidencePolicy": {"criterion": "floor", "selected": {"threshold": 0.5}},
    }


def evaluation_fixture(conditional_aurc):
    return {
        "identity": {
            "baselineHeadSha256": "b" * 64,
            "backboneSha256": "d" * 64,
            "splitSha256": "e" * 64,
            "splitFileSha256": "f" * 64,
        },
        "splits": {},
        "riskCoverage": {
            "baseline": {
                "all_classes_full_policy": {
                    "populationN": 158,
                    "eligibleN": 0,
                    "maximumCoverage": 0.0,
                    "conditionalAURC": conditional_aurc,
                    "at80": {"risk": None, "selectedN": 0},
                    "at90": {"risk": None, "selectedN": 0},
                }
            }
        },
    }


class SummaryTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.out = Path(self._tmp.name)
        self._original_out = candidate_evaluate.OUT
        candidate_evaluate.OUT = self.out
        self.addCleanup(self._restore)
        (self.out / "selection.json").write_text(
            json.dumps(selection_fixture()), encoding="utf-8"
        )

    def _restore(self):
        candidate_evaluate.OUT = self._original_out

    def test_zero_eligible_risk_curve_renders_na(self):
        candidate_evaluate.write_summary(evaluation_fixture(None))
        summary = (self.out / "summary.md").read_text(encoding="utf-8")
        self.assertIn(
            "| baseline / all_classes_full_policy | 158 / 0 | 0.000000 | n/a |", summary
        )
        self.assertNotIn("None", summary)

    def test_finite_conditional_aurc_still_formats_as_number(self):
        candidate_evaluate.write_summary(evaluation_fixture(0.014253))
        summary = (self.out / "summary.md").read_text(encoding="utf-8")
        self.assertIn("0.014253", summary)
        self.assertNotIn("| n/a |", summary)

    def test_regeneration_preserves_manual_interpretation(self):
        manual = (
            "## Interpretation and verification\n\n"
            "Candidate ECE was worse than baseline on every perturbation.\n"
        )
        (self.out / "summary.md").write_text(
            "# Isolated frozen-head candidate experiment\n\n" + manual, encoding="utf-8"
        )
        candidate_evaluate.write_summary(evaluation_fixture(0.1))
        summary = (self.out / "summary.md").read_text(encoding="utf-8")
        self.assertIn("## Interpretation and verification", summary)
        self.assertIn("worse than baseline on every perturbation", summary)
        self.assertTrue(summary.rstrip().endswith("perturbation."))
        self.assertEqual(summary.count("## Interpretation and verification"), 1)

    def test_missing_manual_section_does_not_invent_one(self):
        (self.out / "summary.md").write_text("# old\n", encoding="utf-8")
        candidate_evaluate.write_summary(evaluation_fixture(0.1))
        summary = (self.out / "summary.md").read_text(encoding="utf-8")
        self.assertNotIn("## Interpretation and verification", summary)

    def test_reuses_only_complete_robustness_for_same_candidate(self):
        sha = selection_fixture()["candidateHeadSha256"]
        (self.out / "robustness.json").write_text(
            json.dumps({"status": "complete", "candidateHeadSha256": sha}),
            encoding="utf-8",
        )
        self.assertEqual(
            candidate_evaluate.load_existing_robustness(sha)["status"], "complete"
        )
        self.assertIsNone(candidate_evaluate.load_existing_robustness("a" * 64))

        (self.out / "robustness.json").write_text(
            json.dumps({"status": "running", "candidateHeadSha256": sha}),
            encoding="utf-8",
        )
        self.assertIsNone(candidate_evaluate.load_existing_robustness(sha))

        (self.out / "robustness.json").write_text("{not json", encoding="utf-8")
        self.assertIsNone(candidate_evaluate.load_existing_robustness(sha))

    def test_absent_robustness_file_is_not_an_error(self):
        self.assertIsNone(candidate_evaluate.load_existing_robustness("c" * 64))


if __name__ == "__main__":
    unittest.main()
