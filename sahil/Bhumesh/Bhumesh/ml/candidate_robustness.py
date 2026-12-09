"""Measurement-only PIL corruptions; partial checkpoints persist actual results.
Run python ml/candidate_robustness.py. No tuning, fitting, or source image writes.
"""

from __future__ import annotations

import argparse
import io
import json
import time

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageEnhance, ImageFilter

from candidate_experiment import OUT, load_frozen, write_json
from candidate_evaluate import verify_candidate, metrics, write_summary
from train_head import BACKBONE, FEATURE_TENSOR, INPUT_SIZE, MEAN, STD

CONDITIONS = [
    "clean",
    "brightness_0.7",
    "brightness_1.3",
    "contrast_0.7",
    "gaussian_blur_1.5",
    "jpeg_quality_40",
    "low_light_gamma_1.8",
]


def perturb(image, condition):
    image = image.convert("RGB")
    if condition == "clean":
        return image.copy()
    if condition.startswith("brightness_") and condition in CONDITIONS:
        return ImageEnhance.Brightness(image).enhance(float(condition.split("_")[-1]))
    if condition == "contrast_0.7":
        return ImageEnhance.Contrast(image).enhance(0.7)
    if condition == "gaussian_blur_1.5":
        return image.filter(ImageFilter.GaussianBlur(radius=1.5))
    if condition == "jpeg_quality_40":
        buffer = io.BytesIO()
        image.save(
            buffer,
            format="JPEG",
            quality=40,
            subsampling=2,
            optimize=False,
            progressive=False,
        )
        buffer.seek(0)
        with Image.open(buffer) as jpeg:
            return jpeg.convert("RGB")
    if condition == "low_light_gamma_1.8":
        lut = [int(round(255 * (i / 255.0) ** 1.8)) for i in range(256)]
        return image.point(lut * 3)
    raise ValueError("unknown deterministic perturbation: " + condition)


def preprocess_image(image):
    """Exact operations of train_head.preprocess, accepting perturbed RGB pixels."""
    w, h = image.size
    side = min(w, h)
    image = image.crop(
        ((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2)
    )
    image = image.resize((INPUT_SIZE, INPUT_SIZE), Image.Resampling.BILINEAR)
    array = np.asarray(image, dtype=np.float32) / 255.0
    return np.transpose((array - MEAN) / STD, (2, 0, 1))[None].astype(np.float32)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--threads", type=int, default=1)
    parser.add_argument(
        "--batch-size",
        type=int,
        default=16,
        help="used only if the frozen backbone supports dynamic batches",
    )
    args = parser.parse_args()
    if args.threads < 1 or args.batch_size < 1:
        raise ValueError("positive threads/batch required")
    baseline, cached, y, idx, items, identity = load_frozen()
    candidate, selection = verify_candidate(baseline, identity)
    evaluation = json.loads((OUT / "evaluation.json").read_text(encoding="utf-8"))
    if evaluation["candidateHeadSha256"] != selection["candidateHeadSha256"]:
        raise ValueError("evaluation candidate mismatch")
    options = ort.SessionOptions()
    options.intra_op_num_threads = args.threads
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(
        BACKBONE, sess_options=options, providers=["CPUExecutionProvider"]
    )
    input_meta = session.get_inputs()[0]
    shape = input_meta.shape
    batch = shape[0] if isinstance(shape[0], int) else args.batch_size
    test = idx["test"]
    started = time.perf_counter()
    result = {
        "status": "partial",
        "identity": identity,
        "candidateHeadSha256": selection["candidateHeadSha256"],
        "inputShape": shape,
        "batchSize": batch,
        "threads": args.threads,
        "versions": {
            "numpy": np.__version__,
            "onnxruntime": ort.__version__,
            "Pillow": Image.__version__,
        },
        "expectedNPerCondition": len(test),
        "conditions": {},
        "elapsedSeconds": 0.0,
        "transformContract": "RGB full original source image before exact baseline center crop / PIL bilinear 224 / ImageNet normalization; brightness factors .7,1.3; contrast .7; Gaussian radius 1.5 source pixels; JPEG q40 subsampling2; gamma byte LUT round(255*(v/255)^1.8)",
        "caveat": "Synthetic stress test, not field accuracy. Measurement only; settings frozen before any corruption inference; no test-set tuning.",
    }

    def checkpoint():
        result["elapsedSeconds"] = time.perf_counter() - started
        write_json(OUT / "robustness.json", result)
        write_summary(evaluation, result)

    checkpoint()
    try:
        for condition in CONDITIONS:
            features = []
            for start in range(0, len(test), batch):
                members = test[start : start + batch]
                arrays = []
                for i in members:
                    with Image.open(items[i][0]) as source:
                        image = perturb(source.convert("RGB"), condition)
                        arrays.append(preprocess_image(image))
                # Pad a final fixed batch if needed; this model is fixed batch 1.
                while len(arrays) < batch:
                    arrays.append(arrays[-1])
                output = session.run(
                    [FEATURE_TENSOR], {input_meta.name: np.concatenate(arrays)}
                )[0]
                vector = np.asarray(output, dtype=np.float32).reshape(batch, -1)[
                    : len(members)
                ]
                if vector.shape[1] != 1280 or not np.isfinite(vector).all():
                    raise ValueError("invalid backbone features")
                features.extend(vector)
                xx, yy = np.stack(features), y[test[: len(features)]]
                # Checkpoint every 32 images and at end; never pretend a partial n is 158.
                if len(features) % 32 == 0 or len(features) == len(test):
                    result["conditions"][condition] = {
                        "complete": len(features) == len(test),
                        "heads": {
                            "baseline": metrics(xx, yy, baseline),
                            "candidate": metrics(xx, yy, candidate),
                        },
                    }
                    if condition == "clean":
                        result["conditions"][condition][
                            "cacheFeatureMaxAbsDifference"
                        ] = float(np.max(np.abs(xx - cached[test[: len(features)]])))
                    checkpoint()
                    print(
                        f"{condition}: {len(features)}/{len(test)}; elapsed {result['elapsedSeconds']:.1f}s",
                        flush=True,
                    )
        result["status"] = "complete"
        checkpoint()
    except BaseException as error:
        result["status"] = "partial_failure"
        result["error"] = f"{type(error).__name__}: {error}"
        checkpoint()
        raise


if __name__ == "__main__":
    main()
