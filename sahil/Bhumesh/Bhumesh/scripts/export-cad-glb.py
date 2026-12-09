"""Offline Autodesk Fusion .f3d (OGS scene/mesh stream) to multi-part glTF 2.0 (.glb) exporter.

Reads `scripts/cad/bhumesh_cad.f3d`, extracts all 10 CAD bodies (2,798 triangles),
splits multi-face assemblies into 21 articulated semantic nodes, scales CAD decimeter
units to meters (`0.1`), centers rotary pivots cleanly, and writes `public/cad/bhumesh-pole.glb`
plus `public/cad/bhumesh-pole.manifest.json`.
"""

from __future__ import annotations

import json
import math
import re
import struct
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_F3D = ROOT / "scripts/cad/bhumesh_cad.f3d"
DEFAULT_GLB = ROOT / "public/cad/bhumesh-pole.glb"
DEFAULT_MANIFEST = ROOT / "public/cad/bhumesh-pole.manifest.json"

SCALE_M = 0.1
VERTEX_STRIDE = 56  # 14 floats: pos(3), normal(3), uv(2), tangent(3), bitangent(3)
HANDWHEEL_PIVOT = (0.078, 0.57, 0.078)


def _pad4(buf: bytearray, fill: bytes = b"\x00") -> None:
    rem = len(buf) % 4
    if rem:
        buf.extend(fill * (4 - rem))


def _classify_face(
    body_idx: int,
    face_idx: int,
    pts: list[tuple[float, float, float]],
    nrms: list[tuple[float, float, float]],
) -> str:
    mn = [min(p[a] for p in pts) for a in range(3)]
    mx = [max(p[a] for p in pts) for a in range(3)]
    avg_ny = sum(n[1] for n in nrms) / max(1, len(nrms))

    if body_idx == 0:
        return "base_plate"
    if body_idx == 1:
        return "mast"
    if body_idx == 2:
        span_x = mx[0] - mn[0]
        if avg_ny > 0.80 and span_x < 4.0:
            return "solar_cells"
        if (
            mx[1] <= 24.75
            and mn[0] >= -1.52
            and mx[0] <= 1.52
            and mx[2] <= 1.48
            and mn[2] >= -1.39
        ):
            return "solar_collar"
        return "solar_frame"
    if body_idx == 3:
        if face_idx == 1:
            return "camera_lens_glass"
        if mn[2] >= 3.4:
            return "camera_hood"
        if mn[1] >= 20.58:
            return "pir_module"
        return "camera_body"
    if body_idx == 4:
        if mx[1] <= 18.42:
            return "beacon_bracket"
        if mx[1] <= 19.62:
            return "beacon_collar"
        return "beacon_dome"
    if body_idx == 5:
        if mn[2] >= 2.69:
            return "enclosure_door"
        return "enclosure_shell"
    if body_idx == 6:
        return "lora_antenna"
    if body_idx == 7:
        if mn[1] >= 5.58:
            return "valve_handwheel"
        if mn[0] >= 0.35 and mx[1] <= 5.60 and mn[1] >= 4.99:
            return "valve_stem"
        if mx[0] >= 1.80:
            return "valve_pipe"
        return "valve_body"
    if body_idx == 8:
        return "probe_left"
    if body_idx == 9:
        return "probe_right"
    raise ValueError(f"unexpected CAD body index: {body_idx}")


def _extract_node_meshes(f3d_path: Path) -> tuple[dict[str, dict], int]:
    with zipfile.ZipFile(f3d_path) as zf:
        world = zf.read("FusionAssetName[Active]/OGS.BlobFolder/OGS/DefaultScene/world")
        mesh_bin = zf.read("FusionAssetName[Active]/OGS.BlobFolder/OGS/DefaultScene/stream_mesh_000")

    body_tags = [m.start() for m in re.finditer(b"B\x00o\x00d\x00y\x00", world)]
    buckets: dict[str, dict] = defaultdict(
        lambda: {"positions": [], "normals": [], "uvs": [], "indices": []}
    )
    total_tris = 0

    for bi in range(0, len(body_tags) // 2):
        seg_start = body_tags[bi * 2]
        seg_end = body_tags[bi * 2 + 1] if bi * 2 + 1 < len(body_tags) else len(world)
        seg = world[seg_start:seg_end]
        idx_tags = [
            m.start()
            for m in re.finditer(
                b"A\x00I\x00n\x00d\x00e\x00x\x00B\x00u\x00f\x00f\x00e\x00r\x00", seg
            )
        ]

        for fi, tag in enumerate(idx_tags):
            v_off, v_len = struct.unpack_from("<II", seg, tag - 13)
            i_off, i_len = struct.unpack_from("<II", seg, tag + 65)
            if v_len % VERTEX_STRIDE != 0 or i_len % 12 != 0:
                raise ValueError(f"invalid OGS buffer alignment on body {bi} face {fi}")

            nverts = v_len // VERTEX_STRIDE
            ntris = i_len // 12
            total_tris += ntris

            pts: list[tuple[float, float, float]] = []
            nrms: list[tuple[float, float, float]] = []
            uvs: list[tuple[float, float]] = []
            for v in range(nverts):
                px, py, pz, nx, ny, nz, u, tv = struct.unpack_from(
                    "<8f", mesh_bin, v_off + v * VERTEX_STRIDE
                )
                for val in (px, py, pz, nx, ny, nz, u, tv):
                    if not math.isfinite(val):
                        raise ValueError(f"non-finite float in CAD mesh body {bi} face {fi}")
                pts.append((px, py, pz))
                nrm_len = math.sqrt(nx * nx + ny * ny + nz * nz)
                if nrm_len > 1e-6:
                    nrms.append((nx / nrm_len, ny / nrm_len, nz / nrm_len))
                else:
                    nrms.append((0.0, 1.0, 0.0))
                uvs.append((u, tv))

            node_name = _classify_face(bi, fi, pts, nrms)
            bucket = buckets[node_name]
            base_idx = len(bucket["positions"])

            pivot = HANDWHEEL_PIVOT if node_name == "valve_handwheel" else (0.0, 0.0, 0.0)
            for p, n, uv in zip(pts, nrms, uvs):
                bucket["positions"].append(
                    (
                        p[0] * SCALE_M - pivot[0],
                        p[1] * SCALE_M - pivot[1],
                        p[2] * SCALE_M - pivot[2],
                    )
                )
                bucket["normals"].append(n)
                bucket["uvs"].append(uv)

            raw_indices = struct.unpack_from(f"<{ntris * 3}I", mesh_bin, i_off)
            for ix in raw_indices:
                if ix >= nverts:
                    raise ValueError(f"out-of-range CAD index {ix} >= {nverts}")
                bucket["indices"].append(base_idx + ix)

    return dict(buckets), total_tris


def export_cad(
    f3d_path: Path = DEFAULT_F3D,
    glb_out: Path = DEFAULT_GLB,
    manifest_out: Path = DEFAULT_MANIFEST,
) -> dict:
    buckets, total_tris = _extract_node_meshes(f3d_path)
    bin_buf = bytearray()
    buffer_views: list[dict] = []
    accessors: list[dict] = []
    meshes: list[dict] = []
    nodes: list[dict] = []
    manifest_nodes: dict[str, dict] = {}
    total_verts = 0

    for name in sorted(buckets.keys()):
        data = buckets[name]
        pos = data["positions"]
        nrm = data["normals"]
        uv = data["uvs"]
        idx = data["indices"]
        vcount = len(pos)
        total_verts += vcount

        mn = [min(p[a] for p in pos) for a in range(3)]
        mx = [max(p[a] for p in pos) for a in range(3)]
        pivot = HANDWHEEL_PIVOT if name == "valve_handwheel" else (0.0, 0.0, 0.0)
        world_mn = [round(mn[a] + pivot[a], 4) for a in range(3)]
        world_mx = [round(mx[a] + pivot[a], 4) for a in range(3)]
        world_center = [round((world_mn[a] + world_mx[a]) * 0.5, 4) for a in range(3)]

        # POSITION
        pos_off = len(bin_buf)
        for p in pos:
            bin_buf.extend(struct.pack("<3f", *p))
        pos_len = len(bin_buf) - pos_off
        _pad4(bin_buf)
        pos_bv = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": pos_off, "byteLength": pos_len, "target": 34962})
        pos_acc = len(accessors)
        accessors.append({
            "bufferView": pos_bv,
            "componentType": 5126,
            "count": vcount,
            "type": "VEC3",
            "min": [round(v, 6) for v in mn],
            "max": [round(v, 6) for v in mx],
        })

        # NORMAL
        nrm_off = len(bin_buf)
        for n in nrm:
            bin_buf.extend(struct.pack("<3f", *n))
        nrm_len = len(bin_buf) - nrm_off
        _pad4(bin_buf)
        nrm_bv = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": nrm_off, "byteLength": nrm_len, "target": 34962})
        nrm_acc = len(accessors)
        accessors.append({
            "bufferView": nrm_bv,
            "componentType": 5126,
            "count": vcount,
            "type": "VEC3",
        })

        # TEXCOORD_0
        uv_off = len(bin_buf)
        for t in uv:
            bin_buf.extend(struct.pack("<2f", *t))
        uv_len = len(bin_buf) - uv_off
        _pad4(bin_buf)
        uv_bv = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": uv_off, "byteLength": uv_len, "target": 34962})
        uv_acc = len(accessors)
        accessors.append({
            "bufferView": uv_bv,
            "componentType": 5126,
            "count": vcount,
            "type": "VEC2",
        })

        # INDICES
        idx_off = len(bin_buf)
        use_u32 = max(idx) > 65535
        fmt = "<I" if use_u32 else "<H"
        for ix in idx:
            bin_buf.extend(struct.pack(fmt, ix))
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
            "name": name,
            "primitives": [{
                "attributes": {"POSITION": pos_acc, "NORMAL": nrm_acc, "TEXCOORD_0": uv_acc},
                "indices": idx_acc,
            }],
        })
        node_entry: dict = {"name": name, "mesh": mesh_idx}
        if name == "valve_handwheel":
            node_entry["translation"] = list(HANDWHEEL_PIVOT)
        nodes.append(node_entry)

        manifest_nodes[name] = {
            "vertices": vcount,
            "triangles": len(idx) // 3,
            "min": world_mn,
            "max": world_mx,
            "center": world_center,
        }

    root_idx = len(nodes)
    nodes.append({"name": "bhumesh_pole", "children": list(range(root_idx))})

    gltf = {
        "asset": {"version": "2.0", "generator": "bhumesh-export-cad-glb.py"},
        "scene": 0,
        "scenes": [{"name": "BhumeshPole", "nodes": [root_idx]}],
        "nodes": nodes,
        "meshes": meshes,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    json_bytes = bytearray(json.dumps(gltf, separators=(",", ":")).encode("utf-8"))
    _pad4(json_bytes, b" ")

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    glb_bytes = bytearray()
    glb_bytes.extend(struct.pack("<4sII", b"glTF", 2, total_len))
    glb_bytes.extend(struct.pack("<I4s", len(json_bytes), b"JSON"))
    glb_bytes.extend(json_bytes)
    glb_bytes.extend(struct.pack("<I4s", len(bin_buf), b"BIN\x00"))
    glb_bytes.extend(bin_buf)

    glb_out.parent.mkdir(parents=True, exist_ok=True)
    glb_out.write_bytes(glb_bytes)

    manifest = {
        "version": 1,
        "sourceCad": f3d_path.name,
        "scaleMetersPerCadUnit": SCALE_M,
        "totalVertices": total_verts,
        "totalTriangles": total_tris,
        "nodeCount": len(manifest_nodes),
        "nodes": manifest_nodes,
    }
    manifest_out.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    info = export_cad()
    print(
        f"Exported {info['nodeCount']} nodes, {info['totalVertices']} verts, {info['totalTriangles']} tris -> {DEFAULT_GLB}"
    )
