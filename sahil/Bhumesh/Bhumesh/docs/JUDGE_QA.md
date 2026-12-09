# BHUMESH — judge Q&A

**Opening:** “This is a zero-purchase software demo: zero connected ESP32s and three labelled software twins. Browser ML, codec, gateway, SQLite history, live events and decision engine execute. Hardware integration and field validation are later.”

References: [README](../README.md), [runbook](DEMO_RUNBOOK.md), [model card](../ml/MODEL_CARD.md), [evaluation](../ml/evaluation.json), [split manifest](../ml/data/split-manifest.json), [scheme facts](SCHEME_FACTS.md), [fixture credits](../public/fixtures/credits.json).

## Delivery

### What exactly did you create and use?

A Next.js/React/TypeScript local app with dashboard, presenter, capture, farmer and expert views; validated HTTP gateway, 24-byte CRC codec, SQLite and SSE; three frame-level twins; agronomy arithmetic; and a CPU-trained head over a frozen ONNX backbone, running in-browser. Used: laptop, open-source packages, public rice/Wikimedia images and generated model/WASM assets. No paid inference or hardware purchase required. Existing ESP32, buzzer, flashlight and battery are **not connected/verified parts of today's loop**.

### What does the farmer app actually do?

Five tabs — **Today, Water, Crop, Guard, More** — in **English, Hindi and Dogri**. Today summarises alerts and field state; Water shows the FAO-56 water balance, the recommended application and the command state; Crop runs the in-browser diagnosis and a crop-stage plan; Guard is the deterrence remote; More holds scheme readiness and the market snapshot. Start and Stop are guarded by a shared 5-minute freshness window and a server-side stale-input check, Stop stays reachable when the gateway is unknown, and a superseded response is never rendered under a newly selected field. **Dogri is a first-pass Hindi-based draft, visibly disclosed, not native-speaker-verified**; voice uses browser/OS speech synthesis with a Hindi/default fallback, not a Dogri ASR engine.

### Is the animal-deterrence remote real?

The **command path is real software; the output is emulated**. Presets, pattern, a live countdown, server-authoritative expiry and an event log are implemented, and a Stop is honoured. There is **no PIR sensor, no connected siren or flashlight, and no animal-outcome claim**. Do not present a successful “Start confirmed” as an animal having been deterred.

### Is ESP32 doing AI? Where are valve, siren and mesh?

No. Inference runs in laptop/optional phone browser. **No firmware file exists.** All three poles, sensor values, battery/radio metadata are synthetic. Commands change stored/simulated state. No calibrated probe, physical valve/buzzer, solar system, ESP32 Wi-Fi transport or LoRa mesh is verified.

### What is novel versus integration?

The demo integrates an inspectable decision loop: plot-associated abstention, saved-image expert queue, moisture-driven recalculation and directional geometry. FAO methods, MobileNet transfer learning, SQLite and device TTS are established. Field-calibrated abstention, validated wind-aware alerts and on-pole federated learning remain research targets. This demo proves neither priority nor successful federated deployment.

### Is it zero budget and offline?

The prepared build uses local model/WASM/fixture/gallery assets; core laptop presentation needs no venue internet or paid service. Existing parts need not be wired. Optional cameras, phones and voices have permission, secure-context, network and OS limits. A phone cannot connect to laptop loopback.

## Model

### Real inference or canned answers?

Images are preprocessed and run through frozen MobileNetV2-7 ONNX's 1,280-feature embedding in browser WASM. A NumPy-trained logistic-regression head produces probabilities. Outcomes are not hardcoded, but curated clear/hard fixtures are non-representative. This is not end-to-end backbone training or ESP32 INT8 inference.

### What classes/data were trained?

Healthy rice (0), paddy blast (3), bacterial blight (4), brown spot (7), not-leaf (6). **1,103 raw files → 1,057 eligible unique images: 863 rice (CC-BY-4.0) + 194 Wikimedia negatives (per-file licences)**. Seed-7 split: **741/158/158**. Frozen backbone, λ=0.01; temperature 1.061, floor 0.63, centroid OOD threshold 0.384. The head was trained once after deduplication.

### Did you prevent leakage?

Collapsed 44 exact-byte duplicate aliases, excluded 2 cross-label-conflicting files, retained sources. Recorded split SHA256 overlap is zero. **Near-duplicate, parent-photo and field-group audits were not done.** This is not a complete leakage audit; old non-deduplicated metrics are superseded. Independent field evaluation is needed.

### What is accuracy? Can I quote 95%?

On 158 held-out public-data test images: **92.41% all-class accuracy**, macro F1 **0.9287**, calibrated ECE **0.0582**. Full browser policy accepts **77.85%**, with **92.68% accuracy among accepted cases**. These are dataset, not field results.

The 95% target selects a **confidence-only validation policy including negatives**: 95.2% accepted accuracy at 91.8% coverage. It is not a test/full-policy/field guarantee.

### Did calibration improve?

Not by ECE: validation ECE **worsened 0.0342 → 0.0483**. Temperature scaling fits validation negative log-likelihood, not ECE directly. “Temperature-scaled probabilities” does not prove reliable field confidence.

### You tried a better-calibrated head — why not ship it?

We did evaluate one. A separate temperature-scaling candidate lowered validation ECE **0.0483 → 0.0308** and test ECE **0.0582 → 0.0440** with accuracy and macro-F1 unchanged, but it **accepted fewer test cases (123 → 118 of 158)** and its calibration was **worse under all six robustness perturbations**. A lower ECE that comes from abstaining more, and that degrades under perturbation, is not an honest improvement. So the shipped head stays **frozen at `8637ea1d…`**, and the candidate (`8bb4412a…`) is kept only as private evidence. We are not claiming a model upgrade we cannot defend.

### Why refuse a confident wall and an uncertain leaf?

Rules: **top class not-leaf → abstain; confidence <63% → abstain; OOD >0.384 → abstain**. A wall's >99.9% P(not-leaf) means crop diagnosis is impossible. The genuine uncertain leaf has about 47% tentative top probability. Test 3 uses the leaf, not the wall.

### Does OOD protect unsupported crops?

Not reliably. Untrained wheat/mustard can get confident rice labels; capture is manually restricted to paddy. Negatives/centroid OOD are not universal crop detectors. Unseen disease, lighting, clutter, mixed leaves and cameras remain risks. This is triage, not an agronomist.

### How close are Python and browser preprocessing?

The production RGB centre-crop/bilinear helper is checked against Pillow, including the 13 release fixtures; Chromium/WASM is compared with CPU outputs. This does not guarantee arbitrary JPEG decoder, orientation/colour, browser or floating-point equality. Show current browser results, not fixture metadata as exact UI predictions.

### Where are credits and identities?

`public/fixtures/credits.json` and `.jpg.json` sidecars contain provenance, licences, transformations and alias metadata. Unknown individual attribution is stated, not invented. Evaluation/split files record hashes; frozen head begins **8637ea1d**. Preserve attribution obligations. Curated examples are not accuracy evidence.

### Why is first load slower than photo latency?

Runtime/model loading and session creation are setup. `/demo` warms the session; the photo timer starts **after** head/session loading and includes preprocessing, backbone, head and policy. It excludes image loading and gateway saves. Final accepted/uncertain timings were 84/62 ms, with earlier runs at 287/196 ms. These are laptop rehearsal, not cold-start or ESP32 benchmarks.

## Decisions and simulations

### Is irrigation just a “wet soil” banner?

No: latest synthetic relative wetness is converted using soil/root-zone parameters to storage; the engine calculates deficit, net/gross litres and minutes. **Plot A: 41 mm stored, 45 mm threshold → 4 mm deficit**. On **0.02 ha**, **800 L net / 40 min at 20 L/min**, or rounded **888 L gross / 44.4 min at 90% efficiency**. Virtual pour raises storage to roughly 68.9 mm and returns HOLD. **No physical probe or field-scale 2 L experiment produced this.**

### Why not use the proposed NDVI equation unchanged?

`Kc = 5.204 × NDVI − 0.3499` can exceed the 0.1–1.3 envelope. The helper clamps/warns; the engine uses stage-table fallback. Plot C exposes this. Seeded soil/weather/NDVI are not measured field inputs.

### What about recommendations over 120 minutes?

The bounded API maximum is **1,440 minutes**, accepting Plot C's **240 min / 6,000 L** rather than the old inconsistent cap. This is simulated actuation, not unattended physical-operation approval. Real integration needs independent limits, flow verification and fault handling.

### Are the government schemes and MSP prices live or guaranteed?

No. Schemes are **six curated entries** checked against a **dated snapshot** (see [scheme facts](SCHEME_FACTS.md)); answers produce a **readiness checklist with official links**, never an eligibility or payment promise — the administering authority decides. **PMFBY, PM-KUSUM and KCC stay “check” even with all-favourable answers**, and Jammu crop notifications and J&K cut-offs are **unverified**. Market shows **eight dated MSP procurement prices, not live mandi rates**; `mandi` is reported unavailable rather than inventing a price. Revenue and input cost are explicitly nullable and never shown as zero. No sale forecast is implied.

### What does the water ledger record, and is it a measurement?

The ledger keeps **scheduled and applied as separate rows that are never added together**. A running command is a **pure elapsed-time projection** labelled emulated; Stop or expiry writes **exactly one final row** per run (a partial unique index prevents duplicates), and reads never accrue litres. **No flow meter measured any of it.** A read may finalise an already-scheduled expiry once (a bounded reconciliation, silent, with no live event), so that an emulated output cannot stay logically “on” after its timer.

### Does the wind map prove spread?

No: host filtering plus directional geometry, with synthetic farms, weather and source example. Geometric overlap is not confirmed exposure or calibrated infection probability. No spore-transport/epidemiological/field-outcome validation exists. Do not describe overlaps as proven avoided false alarms or infections.

### Why did operational alerts disappear after Test 3?

Latest healthy/unknown/abstained results suspend older evidence per plot. **`/#alerts-demo`** explicitly selects an independent synthetic scenario, not restored evidence. It is not persisted and creates no operational alert/command. `/#alerts` remains operational.

### Is yield AquaCrop, DSSAT or trained ML?

No: labelled FAO-33 water response with transparent heat/disease heuristics and synthetic seasons. It is scenario comparison, not measured harvest, validated prediction or savings. AquaCrop/DSSAT/residual learning remain targets.

### Are Grad-CAM and federated learning implemented?

The inference module has **occlusion saliency** (25 patch-cover passes at 5×5), not Grad-CAM. The expert demo shows saved image/ranking, not a verified Grad-CAM heatmap. No deployed federated learning, differential-privacy guarantee or on-pole continual learning. Verdicts do not retrain the head.

### Are packets and LoRa airtimes real?

Real software codec: **24 bytes**, magic `0xB7`, version 1, little-endian fields, **CRC-16/CCITT-FALSE over bytes 0–21**, stored in 22–23. Class/confidence use one byte each. Gateway accepts contiguous or strict byte-pair hex, checks CRC; CLI tests HTTP ingestion. Radio metadata is synthetic. For 50 B, 125 kHz, CR 4/5, 8-symbol preamble, explicit header/CRC, SF7/SF12 are **97.5 / 2,302 ms by formula**, not measured radio performance or certified compliance.

## Privacy and next evidence

### Do images leave the device? Is it secure?

Inference is in-browser; **a 320×320 JPEG thumbnail is sent/saved at the gateway**, original not uploaded. Phone thumbnails cross LAN. `.data/shots` survives reset. This is **unauthenticated loopback-default software**, not a secure public service. Do not expose it or share personal databases/images/screenshots. Public deployment needs authentication/authorisation, HTTPS, request-origin and storage/access/retention controls.

### Is voice Bhashini or Dogri ASR?

No: Hindi/Dogri text with browser/OS speech synthesis and Hindi/default-voice fallback. Text remains authoritative. No dependable Dogri voice, IVR, Bhashini API or Dogri ASR is verified.

### What tests support this, and what remains?

Final verification — 26 November 2026: **364 unit tests (30 files), 19 production browser checks, 20 farmer browser checks, 13 fixture parity checks and 22 Python ML tests passed**; type checking and the build exited 0. The three browser/parity suites ran against an isolated server on port 3001 with a temporary database. The complete sequence, synthetic/operational map separation, actual CLI frame formats, 240-minute command, validation and persistence retries, five-tab trilingual farmer flows, Guard expiry/disarm/field-race handling, scheme readiness and market honesty were tested. All 33 release hashes stayed unchanged. Independent review: **APPROVE_WITH_NITS — no P0/P1/P2; three P3 nits fixed and re-verified**. These tests establish checked software behaviour, not field/hardware performance. Logs/screenshots are in `C:\Users\sharm\AppData\Local\Temp\opencode`.

Next evidence: firmware, calibrated real-node integration, transport/power/actuation safety tests, independent field-grouped ML evaluation, prospective agronomist review and measured crop/water/disease outcomes. Keep that separate from today's zero-purchase software demonstration.
