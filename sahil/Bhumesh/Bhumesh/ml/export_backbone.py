"""
Export a feature extractor from MobileNetV2-7 (ONNX model zoo).

The zoo model ends in a 1000-way ImageNet classifier. BHUMESH does not need
ImageNet labels: it needs the 1280-d pooled embedding that the classifier reads.
This script trims the graph at `mobilenetv20_features_pool0_fwd`, drops the
classifier and the weight inputs that were declared as graph inputs, and writes
`public/models/mobilenetv2-features.onnx`.

Run: python ml/export_backbone.py
"""

from __future__ import annotations

import os

import numpy as np
import onnx
import onnxruntime as ort
from onnx import TensorProto, helper

SRC = "ml/models/mobilenetv2-7.onnx"
DST = "public/models/mobilenetv2-features.onnx"
FEATURE_TENSOR = "mobilenetv20_features_pool0_fwd"


def main() -> None:
    model = onnx.load(SRC)

    # 1. Make the pooled embedding the graph output.
    feature_vi = helper.make_tensor_value_info(
        FEATURE_TENSOR, TensorProto.FLOAT, [1, 1280, 1, 1]
    )
    model.graph.output.clear()
    model.graph.output.append(feature_vi)

    # 2. Drop everything the new output does not depend on.
    needed = {FEATURE_TENSOR}
    keep = []
    for node in reversed(model.graph.node):
        if any(out in needed for out in node.output):
            keep.append(node)
            needed.update(node.input)
    keep.reverse()
    del model.graph.node[:]
    model.graph.node.extend(keep)

    # 3. Opset 7 requires every initializer to also appear in graph.input, so
    #    they stay. ONNX Runtime reports only true inputs from get_inputs().

    # 4. Trim unused initializers so the file stays small, and drop their
    #    dangling graph.input declarations with them.
    used = set()
    for node in model.graph.node:
        used.update(node.input)
    kept_inits = [init for init in model.graph.initializer if init.name in used]
    del model.graph.initializer[:]
    model.graph.initializer.extend(kept_inits)

    kept_names = {init.name for init in kept_inits}
    kept_inputs = [
        i for i in model.graph.input if i.name == "data" or i.name in kept_names
    ]
    del model.graph.input[:]
    model.graph.input.extend(kept_inputs)

    model = onnx.shape_inference.infer_shapes(model)
    onnx.checker.check_model(model)
    os.makedirs(os.path.dirname(DST), exist_ok=True)
    onnx.save(model, DST)

    size_mb = os.path.getsize(DST) / 1e6
    print(f"wrote {DST} ({size_mb:.1f} MB, {len(model.graph.node)} nodes)")

    session = ort.InferenceSession(DST, providers=["CPUExecutionProvider"])
    inputs = [(i.name, i.shape) for i in session.get_inputs()]
    outputs = [(o.name, o.shape) for o in session.get_outputs()]
    print("inputs", inputs)
    print("outputs", outputs)
    assert inputs[0][0] == "data", f"unexpected first input {inputs[0]}"
    assert len(inputs) == 1, f"expected a single input, got {inputs}"

    rng = np.random.default_rng(0)
    x = rng.random((1, 3, 224, 224), dtype=np.float32)
    y = session.run(None, {"data": x})[0]
    print("smoke test output", y.shape, "norm", float(np.linalg.norm(y)))
    assert y.size == 1280, y.shape


if __name__ == "__main__":
    main()
