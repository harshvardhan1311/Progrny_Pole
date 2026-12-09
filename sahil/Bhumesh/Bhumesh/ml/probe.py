"""One-off probe of the MobileNetV2 ONNX graph: inputs, outputs, preprocessing."""

import onnx

m = onnx.load("ml/models/mobilenetv2-7.onnx")
print("opset", [(o.domain, o.version) for o in m.opset_import])
print(
    "inputs",
    [
        (i.name, [d.dim_value or d.dim_param for d in i.type.tensor_type.shape.dim])
        for i in m.graph.input
    ],
)
print(
    "outputs",
    [
        (o.name, [d.dim_value or d.dim_param for d in o.type.tensor_type.shape.dim])
        for o in m.graph.output
    ],
)
print("n nodes", len(m.graph.node))
for n in m.graph.node[:4]:
    print(" first:", n.op_type, n.name, list(n.input), "->", list(n.output))
    for a in n.attribute:
        print("   attr", a.name, onnx.helper.get_attribute_value(a))
print("last 8:")
for n in m.graph.node[-8:]:
    print(" ", n.op_type, n.name, list(n.input), "->", list(n.output))
    for a in n.attribute:
        print("   attr", a.name, onnx.helper.get_attribute_value(a))
