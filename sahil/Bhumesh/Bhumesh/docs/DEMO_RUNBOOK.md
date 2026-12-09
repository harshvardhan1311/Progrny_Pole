# BHUMESH demo runbook

**Present the software that runs, not the hardware that is planned: zero connected ESP32s; all three poles are software twins.** The three tests follow the intent of Section 13.2/Figure 17. Test 2 is a **simulated pour, not a physical soil-probe test**.

See [README](../README.md) for setup and [judge Q&A](JUDGE_QA.md) for evidence. Buy no parts. Existing ESP32, buzzer, flashlight and battery may be shown as **unconnected future-integration props**, not proof of sensing/actuation. Household dry/wet/leaf props are optional, not required or counted as used hardware.

## Before judges arrive

1. Retain the supplied head/backbone, local WASM assets and 13 fixtures. Do not fetch/retrain at the venue.
2. Run `npm run start` if no server is running. Open <http://127.0.0.1:3000/demo>. Do not also run `npm run sim`.
3. Open `/demo`, `/expert`, `/`, and optionally `/farmer`. Allow the 3-second twin cadence to produce frames; verify three SIM poles.
4. Use **Reset demo**. It resets/reseeds the database and presenter results, but **does not erase image files**.
5. Wait for enabled model controls; run a fixture once to confirm WASM inference. Reset immediately before presentation. Model/session setup and warm-up are not the displayed photo latency.
6. Rehearse the sequence. Read actual results, not memorised probabilities/timings. Say “queued” only after thumbnail and diagnosis saves succeed.
7. Rehearse without venue internet using local fixtures. Text is the fallback for unavailable voices; live camera is optional.

**Release gate passed — 26 November 2026:** 364 unit tests (30 files), 19 production browser checks, 20 farmer browser checks, 13 fixture parity checks and 22 Python ML tests passed; type checking and the production build exited 0. Final independent review: **APPROVE_WITH_NITS — no P0/P1/P2; the three P3 nits were fixed and re-verified**. All suites ran against an isolated server on port 3001 with a temporary database, so a port-3000 demo server and its data were never touched. The complete sequence below was tested without resetting between Test 3 and Simulation B.

## Three minutes, six beats

| Time | Action | Say/show |
|---|---|---|
| 0:00–0:30 | Show `/demo`, frame counter and SIM poles | “The software decision loop runs. No ESP32 is connected. Model, codec, database and calculations are real; field inputs and actuation are simulated.” |
| 0:30–1:15 | **Test 1:** click `paddy-blast-1.jpg` | “This public-dataset rice leaf is classified now in-browser.” Show accepted label, probabilities and latency. Association: **paddy Plot C / pole 3**, not wheat Plot A. Thumbnail saved at gateway; original not uploaded. |
| 1:15–1:50 | **Test 2:** click **Pour 2 L into Pole A1** once | “This is a **virtual pour**, not a physical probe reading.” **Plot A / pole 1**: show wetness/storage rise and real engine's IRRIGATE → HOLD recalculation. |
| 1:50–2:25 | **Test 3:** click `low-confidence-rice-1.jpg`; open expert desk after saves succeed | Show tentative ranking and 63% floor. “This leaf is uncertain, not an accepted diagnosis.” Show saved photograph in `/expert`. |
| 2:25–2:45 | Open Simulation A, then Simulation B | Yield: `/#identity`; map: **`/#alerts-demo`**. “FAO-33 yield scenario and wind geometry are labelled simulations, not measured yield or confirmed exposure.” |
| 2:45–3:00 | Close with scope | “Integrated software runs locally without paid services. Firmware, calibrated sensing, transport, actuation and field validation are later.” |

### Expected results, not guarantees

Final local browser rehearsal measured **84 ms** accepted-leaf inference, **167 ms** virtual water update and **62 ms** low-confidence inference. Earlier runs were slower (287/260/196 ms respectively). These are laptop measurements, not ESP32/phone benchmarks, cold-start times or field guarantees. Show current rendered values.

The water example changed **41.0 → 68.9 mm**, **IRRIGATE → HOLD**, with approximately **0.42 → 0.54** shallow relative wetness. The button advances 14 twin steps after a virtual event. Drift/repeated pours change the baseline; reset before rehearsal.

The dedicated uncertain leaf produced about **47.04%** top probability in one browser run, below **63%**. Soil/wall/hand/sky are separate **high-confidence not-leaf** contrasts, not substitutes for the low-confidence-leaf beat.

### Operational evidence versus synthetic map

A latest healthy or abstained Plot C result suspends earlier disease evidence. `/#alerts` may correctly show **No active disease evidence**: safety behaviour, not failure.

Use **`/#alerts-demo`** for Simulation B. Its independent seed context has synthetic farms, weather/wind and source-infection example. It is **not persisted**, does not reinstate Test 1 evidence, create operational alerts or send commands. Return to `/#alerts` for the contrast. Do not record a verdict merely to make a map reappear.

## Optional exploration

- **Own image:** `/capture` defaults to paddy Plot C. Use a rice gallery image or permission-approved webcam. Wheat/mustard are unsupported; OOD is not a reliable crop guard. Inputs over 20 megapixels are rejected.
- **Expert loop:** show thumbnail/ranking. A presenter verdict is a demonstration, not an agronomist's confirmation; recording it does not retrain the head.
- **Water arithmetic:** Plot A, `/#water`: 41 mm stored, MAD 45 mm, 4 mm deficit. On 0.02 ha: **800 L net / 40 min at 20 L/min**; 90% efficiency: **888 L gross / 44.4 min**, rounded. No meter measured this.
- **Kc caveat:** `5.204 × NDVI − 0.3499` can exceed the 0.1–1.3 envelope. The helper clamps/exposes a warning; the engine uses stage-table fallback. Show Plot C's warning.
- **Commands:** simulated state only. Plot C's 240 min / 6,000 L recommendation is not a physical valve run.
- **Packets:** codec/CRC real software; radio metadata synthetic and airtime calculated.
- **Farmer:** `/farmer` has five tabs — Today, Water, Crop, Guard, More — in English, Hindi and Dogri (Dogri is a first-pass Hindi-based draft, clearly disclosed, not native-verified). Text and device voice fallback, not Bhashini/Dogri ASR.
- **Guard (deterrence):** the siren/strobe remote is **emulated** — presets, pattern, live countdown and an event log, but no PIR, no connected siren or flashlight and no animal-outcome claim. Say “the command path is real software; the output is simulated.”
- **Schemes:** six curated schemes with a dated snapshot, tri-state answers, official links and a read-only dataset gate. It is a **readiness checklist, not an eligibility or payment promise** — the administering authority decides. PMFBY, PM-KUSUM and KCC stay “check” even with favourable answers; Jammu crop notifications and UT cut-offs are unverified.
- **Market:** eight dated MSP rows (procurement prices, **not live mandi rates**), stored-water totals, historical yield and explicitly nullable revenue. No invented price; `mandi` is reported unavailable.

## Recovery

| Symptom | Recovery/honest explanation |
|---|---|
| Port 3000 occupied | Use the running demo or stop only your server with Ctrl+C; do not kill unidentified processes. |
| No frames | Open `/demo`, allow cadence, check `BHUMESH_TWIN` was not disabled. |
| Model unavailable | Restore public head/backbone, fixtures and ORT assets. npm restores runtime, **not** trained assets. Restore/rebuild before presenting. |
| Water already HOLD | Reset. Never describe virtual 2 L as field-scale 800 L irrigation. |
| Upload/save error | **Retry saving** retains the result and stable ID. Say “not queued yet” until both saves succeed. |
| Map absent after Test 3 | Expected operational abstention. Use independent `/#alerts-demo`. |
| Camera/voice blocked | Use local fixtures/gallery and on-screen text. |
| Two twins running | Stop your CLI, reset and rehearse with only the server twin. |
| Farmer Start disabled | The gateway output state or live reading is older than 5 min. Tap Retry; if a run is open, Stop first. Never describe Start as delivering water — it schedules an emulated run. |
| Guard shows “awaiting gateway confirmation” | The emulated timer elapsed; the gateway finalises on the next read. Wait one poll or tap Retry. A finished expiry appears only as secondary history, not as the current state. |

## Optional phone on a trusted isolated LAN

**Not required.** Default `start` binds loopback, so phones cannot connect. To opt in, stop your server and use a **trusted isolated hotspot without public exposure**:

```powershell
npm run start -- --hostname 0.0.0.0
```

This forwards a Next CLI hostname option; it is not authentication. Find the laptop hotspot IPv4 in Windows network settings. On the phone, open `http://<laptop-hotspot-ip>:3000/capture`; phone loopback means the phone itself. Firewall/device isolation can block access; do not globally weaken the firewall.

The app is **unauthenticated**: peers can read/mutate data. Use non-personal sample images. Phone thumbnails cross LAN to laptop. Live camera generally requires trusted HTTPS; plain-HTTP gallery is the fallback. Certificate provisioning is not supplied. Afterward stop LAN serving and return to plain `npm run start`.

## Optional external CLI — not the presenter path

For HTTP ingestion tests, disable automatic server production before starting:

```powershell
# Terminal 1
$env:BHUMESH_TWIN = "0"
npm run start
```

```powershell
# Terminal 2
$env:BHUMESH_URL = "http://127.0.0.1:3000"
$env:SIM_TICK_MS = "2000"
npm run sim
```

For one tick, set `$env:SIM_ONCE = "1"`. CLI frames use space-separated byte-pair hex; gateway also accepts contiguous hex and checks CRC. This proves software HTTP ingestion, **not ESP32 Wi-Fi or LoRa**.

Presenter pour explicitly advances server-side steps: do not use it during an external-producer test. Stop CLI/server before returning to the standard demo. In terminal 1: `Remove-Item Env:BHUMESH_TWIN`, restart normally, reset. Clear `SIM_ONCE` in terminal 2 before continuous simulation.
