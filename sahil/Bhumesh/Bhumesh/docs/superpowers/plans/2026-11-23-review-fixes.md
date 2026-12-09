# Review Corrections Implementation Plan

**Goal:** Correct verified safety, persistence, attribution and evaluation blockers in the approved local software prototype.

**Architecture:** Keep existing UI and SQLite/ONNX architecture. Shared strict mutation schemas enforce wire contracts; a small browser persistence helper tracks thumbnail and diagnosis saves independently. Exact-content deduplication and a persisted hash split audit underpin one fixed-parameter retrain.

**Tech Stack:** Next 16.4.6, React 19, TypeScript, Zod 3, SQLite, numpy, ONNX Runtime.

**Spec:** Parent session's numbered review corrections and duplicate-data audit.

## Constraints
- No auth expansion, hardware/firmware work, purchases, source-image deletion, or redesign.
- Do not edit existing test files or run Next build while baseline testing runs.
- Retrain once: lambda .01, seed 7. No tuning from test results.

## Tasks
1. Add distinct review regression tests for latest-per-plot disease evidence, compatible hosts, timer resets and malformed mutations. Correct twin/engine and validate APIs before writes; explicitly reject unsupported crop diagnoses.
2. Add independently tracked thumbnail/save retry helper with stable diagnosis IDs. Integrate into Presenter, Capture and Diagnosis; preserve inference results on failures and block wheat/mustard capture.
3. Correct synthetic hardware/map/privacy claims and loopback scripts, without changing presentation design.
4. Add Python exact-content dedup/split utilities and distinct tests; reject conflicting labels and stale split/cache/head identities. Persist audit and memberships. Retrain once, evaluate exported head, generate source-linked fixture credits and accurately labelled validation/test policies.
5. Run focused Vitest, Python unittest and TypeScript checks. Parent handles full build/browser/review.
