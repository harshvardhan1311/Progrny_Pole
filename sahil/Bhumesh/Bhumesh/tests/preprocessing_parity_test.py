"""Actual production preprocessing parity and real Chromium/WASM predictions.

Transpiles the CURRENT TypeScript source to expose its private preprocessing
functions for observation; the sampler itself is never copied. Predictions run
through the built production UI. Assertions are separate for decoded bytes,
sampler bytes, tensor normalization, and CPU versus production WASM probability.
JPEG decode equality is asserted only for these frozen release fixtures.
"""

import argparse
import io
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image
from playwright.sync_api import expect, sync_playwright

from release_snapshot import ROOT, DEFAULT_ARTIFACTS, snapshot


def transpile(path, suffix=""):
    js = "const fs=require('fs'),ts=require('typescript'); const source=fs.readFileSync(process.argv[1],'utf8')+process.argv[2];console.log(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)"
    return subprocess.run(
        ["node", "-e", js, str(path), suffix],
        cwd=ROOT,
        check=True,
        text=True,
        capture_output=True,
    ).stdout


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:3000")
    parser.add_argument("--artifacts", default=str(DEFAULT_ARTIFACTS))
    args = parser.parse_args()
    base = args.base_url.rstrip("/")
    artifacts = Path(args.artifacts)
    before = snapshot(base)
    head = json.loads((ROOT / "public/models/head.json").read_text(encoding="utf-8"))
    fixtures = json.loads(
        (ROOT / "public/fixtures/credits.json").read_text(encoding="utf-8")
    )
    helper = transpile(ROOT / "src/lib/ml/preprocess.ts")
    inference = transpile(
        ROOT / "src/lib/ml/inference.ts",
        "\nexport { toCanvas as testCanvas, tensorFromCanvas as testTensor };\n",
    )
    session = ort.InferenceSession(
        str(ROOT / "public/models/mobilenetv2-features.onnx"),
        providers=["CPUExecutionProvider"],
    )
    weights = np.asarray(head["weights"], dtype=np.float32)
    bias = np.asarray(head["bias"], dtype=np.float32)
    codes = [c["code"] for c in head["classes"]]
    size = head["inputSize"]
    records = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        page.goto(base + "/demo")
        page.wait_for_load_state("networkidle")
        expect(
            page.locator('button:has(img[src="/fixtures/paddy-blast-1.jpg"])')
        ).to_be_enabled()
        page.evaluate(
            """({helper, inference}) => {
          const sampler = {exports:{}};
          new Function('exports', helper)(sampler.exports);
          const module = {exports:{}};
          const require = name => { if(name === './preprocess') return sampler.exports; throw Error('Unneeded import: ' + name); };
          new Function('exports','require',inference)(module.exports,require);
          window.__productionPreprocessing = module.exports;
        }""",
            {"helper": helper, "inference": inference},
        )
        for fixture in fixtures:
            file = fixture["file"]
            with Image.open(ROOT / "public/fixtures" / file) as image:
                image = image.convert("RGB")
                width, height = image.size
                decoded_pil = np.asarray(image)
                side = min(width, height)
                left, top = (width - side) // 2, (height - side) // 2
                reference = np.asarray(
                    image.crop((left, top, left + side, top + side)).resize(
                        (size, size), Image.Resampling.BILINEAR
                    )
                )
            observed = page.evaluate(
                """async ({file, head}) => {
              const img = new Image(); img.src='/fixtures/'+file; await img.decode();
              const native=document.createElement('canvas'); native.width=img.naturalWidth; native.height=img.naturalHeight;
              const ctx=native.getContext('2d',{willReadFrequently:true}); ctx.drawImage(img,0,0);
              const decoded=Array.from(ctx.getImageData(0,0,native.width,native.height).data).filter((_,i)=>i%4!==3);
              const output=window.__productionPreprocessing.testCanvas(img,head.inputSize);
              const rgb=Array.from(output.getContext('2d').getImageData(0,0,output.width,output.height).data).filter((_,i)=>i%4!==3);
              const tensor=Array.from(window.__productionPreprocessing.testTensor(output,head));
              return {decoded,rgb,tensor};
            }""",
                {"file": file, "head": head},
            )
            decoded_browser = np.asarray(observed["decoded"], dtype=np.uint8).reshape(
                height, width, 3
            )
            resized_browser = np.asarray(observed["rgb"], dtype=np.uint8).reshape(
                size, size, 3
            )
            assert np.array_equal(decoded_pil, decoded_browser), (
                f"Release fixture JPEG decode differs: {file}"
            )
            assert np.array_equal(reference, resized_browser), (
                f"Production sampler differs bytewise: {file}"
            )
            mean = np.asarray(head["preprocess"]["mean"], dtype=np.float32)
            std = np.asarray(head["preprocess"]["std"], dtype=np.float32)
            tensor_ref = np.transpose(
                (reference.astype(np.float32) * head["preprocess"]["scale"] - mean)
                / std,
                (2, 0, 1),
            )[None, ...]
            tensor_actual = np.asarray(observed["tensor"], dtype=np.float32).reshape(
                tensor_ref.shape
            )
            tensor_delta = float(np.max(np.abs(tensor_ref - tensor_actual)))
            assert tensor_delta <= 1e-6, (file, "tensor normalization", tensor_delta)
            features = session.run(None, {session.get_inputs()[0].name: tensor_ref})[
                0
            ].reshape(-1)
            logits = (weights @ features + bias) / head["temperature"]
            exp = np.exp(logits - logits.max())
            probs = exp / exp.sum()
            with page.expect_response(
                lambda r: (
                    r.url.endswith("/api/diagnose") and r.request.method == "POST"
                ),
                timeout=90000,
            ) as saved:
                # Harder fixtures are intentionally tucked into a details list,
                # not all represented by thumbnail buttons. Exercise the real
                # upload path for every fixture without assuming old markup.
                expect(
                    page.get_by_role("button", name="Reset demo", exact=True)
                ).to_be_enabled()
                page.locator('input[type="file"]').first.set_input_files(
                    str(ROOT / "public/fixtures" / file)
                )
            response = saved.value
            assert response.status == 200, response.text()
            diagnosis = response.json()["diagnosis"]
            deltas = [
                abs(rank["p"] - float(probs[codes.index(rank["classCode"])]))
                for rank in diagnosis["top3"]
            ]
            probability_delta = max(deltas)
            assert probability_delta <= 1e-4, (
                file,
                "CPU/WASM probability",
                probability_delta,
            )
            assert diagnosis["classCode"] == codes[int(probs.argmax())], (
                file,
                diagnosis,
            )
            expected_abstained = (
                diagnosis["classCode"] == 6
                or float(probs.max()) < head["decision"]["acceptProb"]
                or diagnosis["oodScore"] > head["ood"]["threshold"]
            )
            assert diagnosis["abstained"] == expected_abstained
            record = {
                "file": file,
                "dimensions": [width, height],
                "decode_byte_equal": True,
                "sampler_byte_equal": True,
                "tensor_max_abs_delta": tensor_delta,
                "cpu_wasm_probability_max_abs_delta": probability_delta,
                "cpu_confidence": float(probs.max()),
                "diagnosis": diagnosis,
            }
            records.append(record)
            print(
                f"PASS {file}: bytes exact, tensor {tensor_delta:.3g}, probabilities {probability_delta:.3g}, class {diagnosis['classCode']}, p={diagnosis['confidence']:.8f}",
                flush=True,
            )
        browser.close()
    after = snapshot(base)
    assert after == before, "Release changed during parity run"
    artifacts.mkdir(parents=True, exist_ok=True)
    report = {
        "passed": len(records),
        "failed": 0,
        "accept_floor": head["decision"]["acceptProb"],
        "scope": "Frozen release fixtures only; not universal JPEG decode or phone performance",
        "records": records,
    }
    (artifacts / "parity-report.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )
    print(
        f"PASS {len(records)} release fixtures; actual production helper, tensor and WASM; release hashes unchanged"
    )


if __name__ == "__main__":
    main()
