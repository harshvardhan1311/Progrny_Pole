import onnx, json
m = onnx.load("public/models/mobilenetv2-12.onnx")
g = m.graph
print("opset", [(o.domain,o.version) for o in m.opset_import])
print("inputs", [(i.name,[d.dim_value or d.dim_param for d in i.type.tensor_type.shape.dim]) for i in g.input])
print("outputs", [(o.name,[d.dim_value or d.dim_param for d in o.type.tensor_type.shape.dim]) for o in g.output])
print("n_nodes", len(g.node))
print("--- last 12 nodes ---")
for n in g.node[-12:]:
    print(n.op_type, "|", list(n.input), "->", list(n.output))
print("--- find GAP / features ---")
for n in g.node:
    if n.op_type in ("GlobalAveragePool","AveragePool","ReduceMean"):
        print("POOL", n.op_type, list(n.input), "->", list(n.output))
