import json
import struct
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GLB = ROOT / "public/cad/bhumesh-pole.glb"
MANIFEST = ROOT / "public/cad/bhumesh-pole.manifest.json"
NEEM_GLB = ROOT / "public/cad/neem-tree.glb"
NILGAI_GLB = ROOT / "public/cad/nilgai.glb"
EXPECTED_NODES = {
    "base_plate",
    "mast",
    "solar_cells",
    "solar_frame",
    "solar_collar",
    "camera_body",
    "camera_hood",
    "camera_lens_glass",
    "pir_module",
    "beacon_bracket",
    "beacon_collar",
    "beacon_dome",
    "enclosure_shell",
    "enclosure_door",
    "lora_antenna",
    "valve_handwheel",
    "valve_stem",
    "valve_body",
    "valve_pipe",
    "probe_left",
    "probe_right",
}


class CadGlbTests(unittest.TestCase):
    def test_glb_and_manifest_match_cad_geometry(self):
        self.assertTrue(GLB.exists(), "missing public/cad/bhumesh-pole.glb")
        self.assertTrue(MANIFEST.exists(), "missing public/cad/bhumesh-pole.manifest.json")
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        self.assertEqual(manifest["totalTriangles"], 2808)
        self.assertEqual(set(manifest["nodes"].keys()), EXPECTED_NODES)
        self.assertGreaterEqual(manifest["nodes"]["base_plate"]["min"][1], -1e-4)
        self.assertLess(manifest["nodes"]["probe_left"]["min"][1], -0.25)
        self.assertLess(manifest["nodes"]["probe_right"]["min"][1], -0.25)

        raw = GLB.read_bytes()
        magic, version, length = struct.unpack_from("<4sII", raw, 0)
        self.assertEqual(magic, b"glTF")
        self.assertEqual(version, 2)
        self.assertEqual(length, len(raw))
        jlen, jtype = struct.unpack_from("<I4s", raw, 12)
        self.assertEqual(jtype, b"JSON")
        gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
        names = {n["name"] for n in gltf["nodes"]}
        self.assertTrue(EXPECTED_NODES.issubset(names))
        # Verify handwheel node carries a non-zero pivot translation around its stem axis
        handwheel = next(n for n in gltf["nodes"] if n["name"] == "valve_handwheel")
        self.assertIn("translation", handwheel)
        self.assertAlmostEqual(handwheel["translation"][0], 0.078, places=2)
        self.assertAlmostEqual(handwheel["translation"][2], 0.078, places=2)

    def _read_accessor_floats(self, gltf: dict, bin_chunk: bytes, acc_idx: int) -> list[tuple[float, ...]]:
        acc = gltf["accessors"][acc_idx]
        bv = gltf["bufferViews"][acc["bufferView"]]
        comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        fmt = f"<{comps}f"
        stride = bv.get("byteStride", comps * 4)
        return [struct.unpack_from(fmt, bin_chunk, off + i * stride) for i in range(acc["count"])]

    def _assert_glb_has_nodes(self, path: Path, required_nodes: set[str], pivoted_nodes: set[str]) -> dict:
        self.assertTrue(path.exists(), f"missing organic GLB: {path}")
        raw = path.read_bytes()
        self.assertLess(len(raw), 750_000, f"{path.name} exceeded 750 KB size cap: {len(raw)}")
        magic, version, length = struct.unpack_from("<4sII", raw, 0)
        self.assertEqual(magic, b"glTF")
        self.assertEqual(version, 2)
        self.assertEqual(length, len(raw))
        jlen, jtype = struct.unpack_from("<I4s", raw, 12)
        self.assertEqual(jtype, b"JSON")
        gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
        blen, btype = struct.unpack_from("<I4s", raw, 20 + jlen)
        self.assertEqual(btype, b"BIN\x00")
        bin_chunk = raw[28 + jlen : 28 + jlen + blen]

        nodes_by_name = {n["name"]: n for n in gltf["nodes"]}
        self.assertTrue(required_nodes.issubset(nodes_by_name.keys()))
        bounds: dict[str, tuple[list[float], list[float]]] = {}
        for name in required_nodes:
            node = nodes_by_name[name]
            mesh = gltf["meshes"][node["mesh"]]
            prim = mesh["primitives"][0]
            self.assertIn("POSITION", prim["attributes"])
            self.assertIn("NORMAL", prim["attributes"])
            self.assertIn("TEXCOORD_0", prim["attributes"])
            pos_acc = gltf["accessors"][prim["attributes"]["POSITION"]]
            idx_acc = gltf["accessors"][prim["indices"]]
            self.assertGreater(pos_acc["count"], 0)
            self.assertGreater(idx_acc["count"], 0)
            self.assertIn("min", pos_acc)
            self.assertIn("max", pos_acc)
            bounds[name] = (pos_acc["min"], pos_acc["max"])
            if "COLOR_0" in prim["attributes"]:
                cols = self._read_accessor_floats(gltf, bin_chunk, prim["attributes"]["COLOR_0"])
                for rgb in cols:
                    for ch in rgb:
                        self.assertGreaterEqual(ch, 0.0)
                        self.assertLessEqual(ch, 1.0)
        for pname in pivoted_nodes:
            self.assertIn("translation", nodes_by_name[pname], f"missing articulated pivot translation on {pname}")
        return bounds

    def test_organic_glbs_valid_nodes_and_bounds(self):
        neem_bounds = self._assert_glb_has_nodes(NEEM_GLB, {"tree_trunk", "tree_canopy"}, set())
        self.assertGreaterEqual(neem_bounds["tree_trunk"][0][1], -0.005)
        self.assertGreater(neem_bounds["tree_canopy"][1][1], 2.8)

        nilgai_bounds = self._assert_glb_has_nodes(
            NILGAI_GLB,
            {"body_torso", "neck_head", "leg_fl", "leg_fr", "leg_bl", "leg_br", "tail"},
            {"neck_head", "leg_fl", "leg_fr", "leg_bl", "leg_br", "tail"},
        )
        # Articulated legs in local frame extend down to ~y = -0.84 (matching leg pivot translations y = 0.82/0.84)
        self.assertGreaterEqual(nilgai_bounds["leg_fl"][0][1], -0.86)
        self.assertLessEqual(nilgai_bounds["leg_fl"][0][1], -0.80)


if __name__ == "__main__":
    unittest.main()
