import unittest
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TEX_DIR = ROOT / "public/textures"

REQUIRED_RGB_OR_RGBA = [
    "soil-top-albedo.png",
    "soil-top-normal.png",
    "soil-sub-albedo.png",
    "soil-sub-normal.png",
    "concrete-albedo.png",
    "concrete-normal.png",
    "galvanized-normal.png",
    "galvanized-roughness.png",
    "pcb-atlas.png",
    "tree-bark-albedo.png",
    "tree-bark-normal.png",
    "nilgai-coat.png",
]

ALPHA_SPRITES = [
    "wheat-blade-ear.png",
    "mustard-canopy.png",
    "paddy-tiller.png",
    "neem-foliage.png",
]


class PbrAssetsTests(unittest.TestCase):
    def test_required_pbr_textures_and_foliage_sprites(self):
        self.assertTrue(TEX_DIR.exists(), "missing public/textures directory")
        total_bytes = 0

        for name in REQUIRED_RGB_OR_RGBA:
            path = TEX_DIR / name
            self.assertTrue(path.exists(), f"missing PBR texture: {name}")
            total_bytes += path.stat().st_size
            with Image.open(path) as img:
                self.assertGreaterEqual(img.width, 512, f"{name} width too small: {img.width}")
                self.assertGreaterEqual(img.height, 512, f"{name} height too small: {img.height}")
                if "normal" in name:
                    arr = np.asarray(img.convert("RGB"), dtype=np.float32)
                    self.assertGreater(arr[:, :, 2].mean(), 180.0, f"{name} missing tangent-space +Z normal bias")

        for name in ALPHA_SPRITES:
            path = TEX_DIR / name
            self.assertTrue(path.exists(), f"missing alpha botanical sprite: {name}")
            total_bytes += path.stat().st_size
            with Image.open(path) as raw_img:
                img = raw_img.convert("RGBA")
                self.assertGreaterEqual(img.width, 512)
                self.assertGreaterEqual(img.height, 512)
                alpha = np.asarray(img, dtype=np.uint8)[:, :, 3]
                opaque_ratio = float((alpha > 180).mean())
                transparent_ratio = float((alpha < 20).mean())
                self.assertGreater(opaque_ratio, 0.10, f"{name} barely has opaque plant pixels ({opaque_ratio:.3f})")
                self.assertGreater(transparent_ratio, 0.25, f"{name} missing crisp alpha cutout background ({transparent_ratio:.3f})")

        self.assertLess(total_bytes, 3_500_000, f"public/textures total too heavy: {total_bytes} B")


if __name__ == "__main__":
    unittest.main()
