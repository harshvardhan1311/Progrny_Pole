"""Offline organic GLB 2.0 sculptor for BHUMESH 3D field simulator.

Builds two contoured anatomical / botanical multi-part GLBs without any external
asset downloads:
  1. `public/cad/neem-tree.glb` (`tree_trunk`, `tree_canopy`)
  2. `public/cad/nilgai.glb`    (`body_torso`, `neck_head`, `leg_fl`, `leg_fr`, `leg_bl`, `leg_br`, `tail`)
"""

from __future__ import annotations

import json
import math
import struct
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CAD_DIR = ROOT / "public/cad"


def _pad4(buf: bytearray, fill: bytes = b"\x00") -> None:
    rem = len(buf) % 4
    if rem:
        buf.extend(fill * (4 - rem))


class MeshBuilder:
    def __init__(self) -> None:
        self.pos: list[tuple[float, float, float]] = []
        self.uv: list[tuple[float, float]] = []
        self.col: list[tuple[float, float, float]] = []
        self.idx: list[int] = []

    def add_loft(
        self,
        rings: list[tuple[np.ndarray, np.ndarray, float, float, float, tuple[float, float, float]]],
        radial_segs: int = 12,
        v_scale: float = 1.0,
    ) -> None:
        """Lofts elliptical/organic cross-sections along a 3D spine.

        Each ring tuple: `(center3, tangent3, rx_side, ry_up, v_coord, color_rgb)`
        Note: for each ring, constructs a smooth local frame around `tangent3`.
        """
        base = len(self.pos)
        ring_verts = radial_segs + 1
        prev_right: np.ndarray | None = None

        for r_i, (center, tangent, rx, ry, v_coord, col) in enumerate(rings):
            t_vec = tangent / max(1e-6, float(np.linalg.norm(tangent)))
            ref = np.array([0.0, 1.0, 0.0], dtype=np.float64)
            if abs(float(np.dot(t_vec, ref))) > 0.94:
                ref = np.array([1.0, 0.0, 0.0], dtype=np.float64)
            side = np.cross(ref, t_vec)
            side_norm = float(np.linalg.norm(side))
            side = side / max(1e-6, side_norm)
            if prev_right is not None and float(np.dot(side, prev_right)) < 0:
                side = -side
            prev_right = side
            up = np.cross(t_vec, side)
            up /= max(1e-6, float(np.linalg.norm(up)))

            for s in range(ring_verts):
                u = s / radial_segs
                ang = u * math.pi * 2.0
                c, sn = math.cos(ang), math.sin(ang)
                pt = center + side * (c * rx) + up * (sn * ry)
                self.pos.append((float(pt[0]), float(pt[1]), float(pt[2])))
                self.uv.append((u, v_coord * v_scale))
                self.col.append(col)

            if r_i > 0:
                r0 = base + (r_i - 1) * ring_verts
                r1 = base + r_i * ring_verts
                for s in range(radial_segs):
                    a, b, c_i, d = r0 + s, r0 + s + 1, r1 + s, r1 + s + 1
                    self.idx.extend([a, c_i, b, b, c_i, d])

    def add_cambered_quad(
        self,
        center: np.ndarray,
        u_axis: np.ndarray,
        v_axis: np.ndarray,
        half_w: float,
        half_h: float,
        camber: float,
        col: tuple[float, float, float] = (1.0, 1.0, 1.0),
    ) -> None:
        """Adds a 3x3 gently domed quad for organic foliage canopy clusters."""
        nrm_dir = np.cross(u_axis, v_axis)
        nrm_dir /= max(1e-6, float(np.linalg.norm(nrm_dir)))
        base = len(self.pos)
        grid = 3
        for j in range(grid):
            v = j / (grid - 1)
            vv = v * 2.0 - 1.0
            for i in range(grid):
                u = i / (grid - 1)
                uu = u * 2.0 - 1.0
                arch = camber * (1.0 - 0.55 * (uu * uu + vv * vv))
                pt = center + u_axis * (uu * half_w) + v_axis * (vv * half_h) + nrm_dir * arch
                self.pos.append((float(pt[0]), float(pt[1]), float(pt[2])))
                self.uv.append((u, 1.0 - v))
                self.col.append(col)
        for j in range(grid - 1):
            for i in range(grid - 1):
                a = base + j * grid + i
                b = a + 1
                c_i = a + grid
                d = c_i + 1
                self.idx.extend([a, b, c_i, b, d, c_i])

    def build_smooth_normals(self) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        pos_arr = np.asarray(self.pos, dtype=np.float32)
        uv_arr = np.asarray(self.uv, dtype=np.float32)
        col_arr = np.asarray(self.col, dtype=np.float32)
        idx_arr = np.asarray(self.idx, dtype=np.uint32)
        nrm_acc = np.zeros_like(pos_arr, dtype=np.float64)

        tris = idx_arr.reshape(-1, 3)
        v0 = pos_arr[tris[:, 0]].astype(np.float64)
        v1 = pos_arr[tris[:, 1]].astype(np.float64)
        v2 = pos_arr[tris[:, 2]].astype(np.float64)
        fn = np.cross(v1 - v0, v2 - v0)
        for k in range(3):
            np.add.at(nrm_acc, tris[:, k], fn)

        # Stitch coincident seam vertices (u=0 and u=1) so lofted tubes shade smoothly
        quant = np.round(pos_arr, 4)
        buckets: dict[tuple[float, float, float], list[int]] = {}
        for vi, q in enumerate(quant):
            buckets.setdefault((float(q[0]), float(q[1]), float(q[2])), []).append(vi)
        for grp in buckets.values():
            if len(grp) > 1:
                avg = nrm_acc[grp].sum(axis=0)
                nrm_acc[grp] = avg

        norms = np.linalg.norm(nrm_acc, axis=1, keepdims=True)
        nrm_out = (nrm_acc / np.maximum(1e-6, norms)).astype(np.float32)
        return pos_arr, nrm_out, uv_arr, col_arr, idx_arr


def _write_glb(nodes_spec: list[dict], out_path: Path, generator: str) -> dict:
    bin_buf = bytearray()
    buffer_views = []
    accessors = []
    meshes = []
    nodes = []
    manifest = {}

    for item in nodes_spec:
        mb: MeshBuilder = item["builder"]
        pos, nrm, uv, col, idx = mb.build_smooth_normals()
        vcount = len(pos)

        def pack_vec(arr: np.ndarray, vtype: str, compute_bounds: bool = False) -> int:
            nonlocal bin_buf
            off = len(bin_buf)
            bin_buf.extend(arr.astype("<f4").tobytes())
            ln = len(bin_buf) - off
            _pad4(bin_buf)
            bv = len(buffer_views)
            buffer_views.append({"buffer": 0, "byteOffset": off, "byteLength": ln, "target": 34962})
            acc = {
                "bufferView": bv,
                "componentType": 5126,
                "count": vcount,
                "type": vtype,
            }
            if compute_bounds:
                acc["min"] = [float(x) for x in pos.min(axis=0)]
                acc["max"] = [float(x) for x in pos.max(axis=0)]
            a_idx = len(accessors)
            accessors.append(acc)
            return a_idx

        pos_acc = pack_vec(pos, "VEC3", compute_bounds=True)
        nrm_acc = pack_vec(nrm, "VEC3")
        uv_acc = pack_vec(uv, "VEC2")
        col_acc = pack_vec(col, "VEC3")

        idx_off = len(bin_buf)
        use_u32 = int(idx.max()) > 65535
        idx_typed = idx.astype("<u4" if use_u32 else "<u2")
        bin_buf.extend(idx_typed.tobytes())
        idx_len = len(bin_buf) - idx_off
        _pad4(bin_buf)
        idx_bv = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": idx_off, "byteLength": idx_len, "target": 34963})
        idx_acc = len(accessors)
        accessors.append({
            "bufferView": idx_bv,
            "componentType": 5125 if use_u32 else 5123,
            "count": len(idx),
            "type": "SCALAR",
        })

        mesh_idx = len(meshes)
        meshes.append({
            "name": item["name"],
            "primitives": [{
                "attributes": {
                    "POSITION": pos_acc,
                    "NORMAL": nrm_acc,
                    "TEXCOORD_0": uv_acc,
                    "COLOR_0": col_acc,
                },
                "indices": idx_acc,
            }],
        })
        node_entry: dict = {"name": item["name"], "mesh": mesh_idx}
        if "translation" in item:
            node_entry["translation"] = [float(v) for v in item["translation"]]
        if "children" in item:
            node_entry["children"] = item["children"]
        nodes.append(node_entry)
        manifest[item["name"]] = {"vertices": vcount, "triangles": len(idx) // 3}

    root_idx = len(nodes)
    root_children = [i for i, it in enumerate(nodes_spec) if not it.get("child_only")]
    nodes.append({"name": out_path.stem.replace("-", "_"), "children": root_children})

    gltf = {
        "asset": {"version": "2.0", "generator": generator},
        "scene": 0,
        "scenes": [{"name": out_path.stem, "nodes": [root_idx]}],
        "nodes": nodes,
        "meshes": meshes,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    json_bytes = bytearray(json.dumps(gltf, separators=(",", ":")).encode("utf-8"))
    _pad4(json_bytes, b" ")
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    glb = bytearray()
    glb.extend(struct.pack("<4sII", b"glTF", 2, total_len))
    glb.extend(struct.pack("<I4s", len(json_bytes), b"JSON"))
    glb.extend(json_bytes)
    glb.extend(struct.pack("<I4s", len(bin_buf), b"BIN\x00"))
    glb.extend(bin_buf)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(glb)
    return {"bytes": len(glb), "nodes": manifest}


def _catmull_branch(pts: list[tuple[float, float, float]], r0: float, r1: float, steps: int = 8):
    arr = np.asarray(pts, dtype=np.float64)
    rings = []
    for i in range(steps):
        u = i / (steps - 1)
        pos_f = u * (len(arr) - 1)
        i0 = min(len(arr) - 2, int(pos_f))
        t = pos_f - i0
        p = arr[i0] * (1.0 - t) + arr[i0 + 1] * t
        tang = arr[min(len(arr) - 1, i0 + 1)] - arr[max(0, i0)]
        rad = r0 * (1.0 - u) + r1 * u
        shade = 0.85 + 0.15 * u
        rings.append((p, tang, rad, rad * 0.96, u * 2.5, (shade, shade, shade)))
    return rings


def generate_neem_tree() -> dict:
    trunk = MeshBuilder()
    canopy = MeshBuilder()

    # Main gnarled trunk from flared roots up to primary fork
    trunk_pts = [(0.0, 0.0, 0.0), (0.04, 0.45, 0.02), (0.07, 1.05, -0.02), (0.02, 1.65, 0.01), (0.0, 2.05, 0.0)]
    trunk_rings = []
    for i, p in enumerate(trunk_pts):
        u = i / (len(trunk_pts) - 1)
        rad = 0.28 if i == 0 else (0.19 - 0.06 * u)
        # Keep root base ring perpendicular to world +Y so min_y stays flush at ground y >= 0
        tang = (
            np.array([0.0, 1.0, 0.0], dtype=np.float64)
            if i == 0
            else np.array(trunk_pts[min(len(trunk_pts) - 1, i + 1)]) - np.array(trunk_pts[max(0, i - 1)])
        )
        trunk_rings.append((np.array(p, dtype=np.float64), tang, rad, rad * 0.95, u * 2.2, (0.95, 0.94, 0.92)))
    trunk.add_loft(trunk_rings, radial_segs=10)

    # 5 primary scaffold limbs + secondary tips + overlapping curved foliage crown cards
    rng = np.random.default_rng(77)
    limb_tips = []
    for k in range(5):
        ang = (k / 5.0) * math.pi * 2.0 + 0.3
        dx, dz = math.cos(ang), math.sin(ang)
        mid = (dx * 0.55, 2.55 + (k % 2) * 0.18, dz * 0.55)
        tip = (dx * 1.18, 3.12 + (k % 3) * 0.16, dz * 1.18)
        trunk.add_loft(_catmull_branch([(0.0, 1.88, 0.0), mid, tip], 0.105, 0.036, steps=6), radial_segs=7)
        limb_tips.append(np.array(tip, dtype=np.float64))
        for sub in (-1, 1):
            sang = ang + sub * 0.52
            stip = (mid[0] + math.cos(sang) * 0.72, tip[1] + 0.34, mid[2] + math.sin(sang) * 0.72)
            trunk.add_loft(_catmull_branch([mid, stip], 0.058, 0.022, steps=4), radial_segs=6)
            limb_tips.append(np.array(stip, dtype=np.float64))

    # Apex crown leader
    limb_tips.append(np.array([0.05, 3.65, -0.04], dtype=np.float64))
    trunk.add_loft(_catmull_branch([(0.0, 1.9, 0.0), (0.04, 2.85, -0.02), (0.05, 3.55, -0.04)], 0.095, 0.03, steps=5), radial_segs=7)

    # Intersecting domed neem leaf-spray cards centered at crown limb tips
    for anchor in limb_tips:
        for card_idx in range(3):
            yaw = card_idx * (math.pi / 3.0) + float(rng.uniform(-0.25, 0.25))
            pitch = float(rng.uniform(-0.38, 0.38))
            u_ax = np.array([math.cos(yaw), math.sin(pitch) * 0.35, math.sin(yaw)], dtype=np.float64)
            u_ax /= np.linalg.norm(u_ax)
            v_ax = np.array([-math.sin(yaw) * 0.28, 0.92, math.cos(yaw) * 0.28], dtype=np.float64)
            v_ax /= np.linalg.norm(v_ax)
            sz = float(rng.uniform(0.68, 0.96))
            offset = np.array([float(rng.uniform(-0.18, 0.18)), float(rng.uniform(-0.08, 0.22)), float(rng.uniform(-0.18, 0.18))])
            brightness = 0.84 + float(anchor[1] - 2.6) * 0.12
            shade = max(0.75, min(1.0, brightness))
            canopy.add_cambered_quad(anchor + offset, u_ax, v_ax, sz, sz * 0.85, camber=0.14, col=(shade * 0.95, shade, shade * 0.92))

    return _write_glb(
        [{"name": "tree_trunk", "builder": trunk}, {"name": "tree_canopy", "builder": canopy}],
        CAD_DIR / "neem-tree.glb",
        "bhumesh-organic-glb.py",
    )


def _limb_segment(
    mb: MeshBuilder,
    pts_radii: list[tuple[tuple[float, float, float], float, float, tuple[float, float, float]]],
    radial_segs: int = 10,
) -> None:
    rings = []
    for i, (pt, rx, rz, col) in enumerate(pts_radii):
        p = np.array(pt, dtype=np.float64)
        p_next = np.array(pts_radii[min(len(pts_radii) - 1, i + 1)][0], dtype=np.float64)
        p_prev = np.array(pts_radii[max(0, i - 1)][0], dtype=np.float64)
        tang = p_next - p_prev
        rings.append((p, tang, rx, rz, i / max(1, len(pts_radii) - 1), col))
    mb.add_loft(rings, radial_segs=radial_segs)


def generate_nilgai() -> dict:
    coat = (0.92, 0.94, 0.97)
    chest = (0.68, 0.72, 0.77)
    white = (1.0, 0.99, 0.96)  # crisp bright throat bib & white fetlocks within [0, 1] glTF range
    hoof = (0.36, 0.34, 0.32)
    horn = (0.32, 0.31, 0.30)

    # 1. Torso aligned along +X (rump -0.64 -> proud nilgai shoulder hump +0.34)
    torso = MeshBuilder()
    torso_stations = [
        ((-0.66, 0.97, 0.0), 0.04, 0.04, coat),
        ((-0.58, 0.98, 0.0), 0.17, 0.14, coat),
        ((-0.42, 0.99, 0.0), 0.25, 0.19, coat),
        ((-0.18, 0.98, 0.0), 0.24, 0.19, coat),
        ((0.06, 1.00, 0.0), 0.29, 0.21, chest),
        ((0.25, 1.04, 0.0), 0.31, 0.20, chest),
        ((0.39, 1.06, 0.0), 0.23, 0.16, chest),
        ((0.46, 1.07, 0.0), 0.08, 0.06, chest),
    ]
    _limb_segment(torso, torso_stations, radial_segs=14)

    # 2. Pivoted neck + sculpted head + white throat bib + erect ears + curved conical bull horns
    neck_head = MeshBuilder()
    neck_stations = [
        ((-0.04, -0.05, 0.0), 0.14, 0.13, chest),
        ((0.08, 0.10, 0.0), 0.125, 0.11, coat),
        ((0.18, 0.25, 0.0), 0.105, 0.09, white),  # characteristic white throat bib collar
        ((0.25, 0.38, 0.0), 0.095, 0.085, coat),
        ((0.31, 0.43, 0.0), 0.085, 0.075, coat),  # cranium base
        ((0.41, 0.39, 0.0), 0.058, 0.054, coat),  # nasal bridge
        ((0.50, 0.35, 0.0), 0.036, 0.034, hoof),  # dark rhinarium muzzle tip
        ((0.52, 0.34, 0.0), 0.012, 0.012, hoof),
    ]
    _limb_segment(neck_head, neck_stations, radial_segs=12)

    # Erect leaf-like ears & slight forward/upward conical bull horns
    for side in (-1.0, 1.0):
        _limb_segment(
            neck_head,
            [
                ((0.26, 0.45, side * 0.055), 0.025, 0.016, coat),
                ((0.21, 0.54, side * 0.115), 0.032, 0.012, white),
                ((0.16, 0.61, side * 0.155), 0.008, 0.006, coat),
            ],
            radial_segs=8,
        )
        _limb_segment(
            neck_head,
            [
                ((0.29, 0.48, side * 0.038), 0.018, 0.018, horn),
                ((0.31, 0.57, side * 0.045), 0.012, 0.012, horn),
                ((0.35, 0.64, side * 0.038), 0.004, 0.004, horn),
            ],
            radial_segs=8,
        )

    # 3. Four articulated anatomical legs (ground foot rests at y = 0 in torso frame)
    def build_leg(hip_y: float, bend_x: float) -> MeshBuilder:
        leg = MeshBuilder()
        _limb_segment(
            leg,
            [
                ((0.0, 0.05, 0.0), 0.085, 0.078, coat),
                ((bend_x * 0.4, -hip_y * 0.32, 0.0), 0.056, 0.052, coat),
                ((bend_x, -hip_y * 0.56, 0.0), 0.042, 0.040, chest),
                ((0.02, -hip_y * 0.84, 0.0), 0.032, 0.032, white),   # crisp white fetlock stocking band
                ((0.03, -hip_y * 0.93, 0.0), 0.034, 0.032, hoof),
                ((0.04, -hip_y, 0.0), 0.036, 0.030, hoof),
            ],
            radial_segs=10,
        )
        return leg

    leg_fl = build_leg(0.84, -0.02)
    leg_fr = build_leg(0.84, -0.02)
    leg_bl = build_leg(0.82, -0.06)
    leg_br = build_leg(0.82, -0.06)

    # 4. Articulated tufted tail
    tail = MeshBuilder()
    _limb_segment(
        tail,
        [
            ((0.0, 0.0, 0.0), 0.028, 0.028, coat),
            ((-0.07, -0.18, 0.0), 0.022, 0.022, coat),
            ((-0.09, -0.36, 0.0), 0.030, 0.030, hoof),
            ((-0.10, -0.45, 0.0), 0.008, 0.008, hoof),
        ],
        radial_segs=8,
    )

    return _write_glb(
        [
            {"name": "body_torso", "builder": torso, "children": [1, 2, 3, 4, 5, 6]},
            {"name": "neck_head", "builder": neck_head, "translation": [0.35, 1.12, 0.0], "child_only": True},
            {"name": "leg_fl", "builder": leg_fl, "translation": [0.25, 0.84, 0.13], "child_only": True},
            {"name": "leg_fr", "builder": leg_fr, "translation": [0.25, 0.84, -0.13], "child_only": True},
            {"name": "leg_bl", "builder": leg_bl, "translation": [-0.47, 0.82, 0.14], "child_only": True},
            {"name": "leg_br", "builder": leg_br, "translation": [-0.47, 0.82, -0.14], "child_only": True},
            {"name": "tail", "builder": tail, "translation": [-0.63, 1.00, 0.0], "child_only": True},
        ],
        CAD_DIR / "nilgai.glb",
        "bhumesh-organic-glb.py",
    )


def main() -> None:
    tree_info = generate_neem_tree()
    nilgai_info = generate_nilgai()
    print(f"neem-tree.glb: {tree_info}")
    print(f"nilgai.glb:    {nilgai_info}")


if __name__ == "__main__":
    main()
