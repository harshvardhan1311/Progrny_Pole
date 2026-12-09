"""Offline photorealistic PBR texture & alpha botanical sprite generator.

Generates lightweight tileable albedo/normal/roughness textures, high-contrast
cutaway PCB/battery silkscreen atlas, and crisp supersampled alpha-masked crop &
neem foliage cards under `public/textures/`. Zero runtime network requests.
"""

from __future__ import annotations

import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
TEX_DIR = ROOT / "public/textures"


def _tileable_noise(size: int, grid: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    coarse = rng.random((grid, grid), dtype=np.float32)
    # Bilinear periodic upsampling with sub-pixel smoothstep
    coords = np.linspace(0, grid, size, endpoint=False, dtype=np.float32)
    iy0 = np.floor(coords).astype(np.int32) % grid
    iy1 = (iy0 + 1) % grid
    fy = coords - np.floor(coords)
    sy = fy * fy * (3.0 - 2.0 * fy)

    ix0 = iy0
    ix1 = iy1
    sx = sy

    top = coarse[iy0[:, None], ix0[None, :]] * (1.0 - sx[None, :]) + coarse[iy0[:, None], ix1[None, :]] * sx[None, :]
    bot = coarse[iy1[:, None], ix0[None, :]] * (1.0 - sx[None, :]) + coarse[iy1[:, None], ix1[None, :]] * sx[None, :]
    return top * (1.0 - sy[:, None]) + bot * sy[:, None]


def tileable_fbm(size: int, octaves: tuple[int, ...], weights: tuple[float, ...], seed: int) -> np.ndarray:
    acc = np.zeros((size, size), dtype=np.float32)
    total = 0.0
    for idx, (g, w) in enumerate(zip(octaves, weights)):
        acc += _tileable_noise(size, g, seed + idx * 101) * w
        total += w
    acc /= max(1e-6, total)
    mn, mx = float(acc.min()), float(acc.max())
    return (acc - mn) / max(1e-6, mx - mn)


def height_to_normal(height: np.ndarray, strength: float = 2.6) -> Image.Image:
    h = height.astype(np.float32)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = dy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack([nx * inv_len, ny * inv_len, nz * inv_len], axis=-1)
    u8 = np.clip((rgb * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(u8, mode="RGB")


def save_png(img: Image.Image, name: str) -> None:
    out = TEX_DIR / name
    img.save(out, format="PNG", optimize=True)


def generate_soil_and_concrete() -> None:
    size = 512
    # Alluvial loam soil topsoil: medium crumbs + organic chaff + small quartz flecks
    fbm_macro = tileable_fbm(size, (8, 16, 32, 64, 128), (0.42, 0.28, 0.16, 0.09, 0.05), seed=11)
    clods = np.power(fbm_macro, 1.15)
    fine = tileable_fbm(size, (48, 96, 192), (0.4, 0.35, 0.25), seed=77)
    height = np.clip(clods * 0.72 + fine * 0.28, 0.0, 1.0)

    r = 64 + height * 56 + (fine - 0.5) * 16
    g = 49 + height * 44 + (fine - 0.5) * 12
    b = 34 + height * 31 + (fine - 0.5) * 9

    # Organic mineral grit & dark humus crumbs
    rng = np.random.default_rng(404)
    albedo = np.stack([r, g, b], axis=-1)
    for _ in range(180):
        px = int(rng.integers(0, size))
        py = int(rng.integers(0, size))
        col = [118, 102, 78] if rng.random() > 0.5 else [38, 28, 20]
        albedo[py : py + 2, px : px + 2] = col

    save_png(Image.fromarray(np.clip(albedo, 0, 255).astype(np.uint8), mode="RGB"), "soil-top-albedo.png")
    save_png(height_to_normal(height, strength=4.0), "soil-top-normal.png")

    # Bt Subsoil horizon: warm compacted clay-loam with faint vertical root channels
    sub_h = tileable_fbm(size, (6, 14, 28, 64), (0.45, 0.3, 0.15, 0.1), seed=91)
    vert_streak = tileable_fbm(size, (32, 64), (0.6, 0.4), seed=120)
    sub_h = np.clip(sub_h * 0.8 + vert_streak[:, ::2].repeat(2, axis=1) * 0.2, 0.0, 1.0)
    sub_rgb = np.stack(
        [98 + sub_h * 52, 71 + sub_h * 40, 48 + sub_h * 27],
        axis=-1,
    )
    save_png(Image.fromarray(np.clip(sub_rgb, 0, 255).astype(np.uint8), mode="RGB"), "soil-sub-albedo.png")
    save_png(height_to_normal(sub_h, strength=3.4), "soil-sub-normal.png")

    # Cast field concrete plinth with mineral aggregate & trowel porosity
    conc_macro = tileable_fbm(size, (10, 24, 64, 140), (0.35, 0.3, 0.2, 0.15), seed=303)
    pits = np.where(tileable_fbm(size, (64, 128), (0.5, 0.5), seed=399) < 0.18, -0.22, 0.0)
    conc_h = np.clip(conc_macro + pits, 0.0, 1.0)
    base_v = 132 + conc_h * 46
    conc_rgb = np.stack([base_v + 4, base_v + 2, base_v - 4], axis=-1)
    save_png(Image.fromarray(np.clip(conc_rgb, 0, 255).astype(np.uint8), mode="RGB"), "concrete-albedo.png")
    save_png(height_to_normal(conc_h, strength=2.8), "concrete-normal.png")


def generate_galvanized_and_bark_and_coat() -> None:
    size = 512
    # Hot-dip galvanized steel crystal spangle via Voronoi facets
    rng = np.random.default_rng(88)
    n_cells = 140
    pts = rng.uniform(0, size, size=(n_cells, 2)).astype(np.float32)
    cell_shade = rng.uniform(0.32, 0.86, size=n_cells).astype(np.float32)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    best_dist = np.full((size, size), 1e9, dtype=np.float32)
    best_val = np.zeros((size, size), dtype=np.float32)

    for ox in (-size, 0, size):
        for oy in (-size, 0, size):
            dx = xx[:, :, None] - (pts[None, None, :, 0] + ox)
            dy = yy[:, :, None] - (pts[None, None, :, 1] + oy)
            d2 = dx * dx + dy * dy
            idx = np.argmin(d2, axis=2)
            md2 = np.take_along_axis(d2, idx[:, :, None], axis=2)[:, :, 0]
            mask = md2 < best_dist
            best_dist[mask] = md2[mask]
            best_val[mask] = cell_shade[idx[mask]]

    micro = tileable_fbm(size, (32, 64, 128), (0.5, 0.3, 0.2), seed=55)
    rough = np.clip(0.24 + (1.0 - best_val) * 0.32 + (micro - 0.5) * 0.1, 0.16, 0.72)
    rough_u8 = (rough * 255.0).astype(np.uint8)
    save_png(Image.fromarray(np.stack([rough_u8, rough_u8, rough_u8], axis=-1), mode="RGB"), "galvanized-roughness.png")
    save_png(height_to_normal(best_val * 0.55 + micro * 0.45, strength=1.5), "galvanized-normal.png")

    # Tree bark: deep vertical fissures + horizontal lenticels
    y_stretch = _tileable_noise(size, 20, seed=601)
    fissures = np.abs(tileable_fbm(size, (12, 32, 64), (0.5, 0.35, 0.15), seed=612) - 0.5) * 2.0
    bark_h = np.clip(0.35 * y_stretch + 0.65 * fissures, 0.0, 1.0)
    # Deep ridge valleys darker charcoal brown, sunlit outer bark warmer olive-brown
    bark_rgb = np.stack(
        [44 + bark_h * 68, 34 + bark_h * 52, 26 + bark_h * 34],
        axis=-1,
    )
    save_png(Image.fromarray(np.clip(bark_rgb, 0, 255).astype(np.uint8), mode="RGB"), "tree-bark-albedo.png")
    save_png(height_to_normal(bark_h, strength=4.8), "tree-bark-normal.png")

    # Nilgai short coat: directional slate-blue-grey fur texture
    fur_coarse = tileable_fbm(size, (16, 32, 64), (0.45, 0.35, 0.2), seed=701)
    fur_strands = tileable_fbm(size, (96, 192), (0.6, 0.4), seed=702)
    coat = np.clip(fur_coarse * 0.6 + fur_strands * 0.4, 0.0, 1.0)
    coat_rgb = np.stack([72 + coat * 40, 82 + coat * 42, 92 + coat * 44], axis=-1)
    save_png(Image.fromarray(np.clip(coat_rgb, 0, 255).astype(np.uint8), mode="RGB"), "nilgai-coat.png")


def generate_pcb_atlas() -> None:
    size = 1024
    img = Image.new("RGB", (size, size), "#0d4a34")
    d = ImageDraw.Draw(img)
    font_lg = ImageFont.load_default(size=24)
    font_sm = ImageFont.load_default(size=15)

    # Background solder mask copper pour & trace grid
    for y in range(16, size, 32):
        d.line([(0, y), (size, y)], fill="#146144", width=2)
    for x in range(16, size, 32):
        d.line([(x, 0), (x, size)], fill="#146144", width=2)

    cells = [
        (24, 24, 480, 320, "#125c3e", "#d4b362", "CN3791 MPPT", "PV IN 18V -> 12V CC/CV"),
        (520, 24, 992, 320, "#164d74", "#d9c278", "INA219 I2C", "0x40 BUS SHUNT R100"),
        (24, 356, 480, 668, "#143731", "#e5c66e", "ESP32-S3-CAM", "CSI-CAM · PSRAM · WIFI/BLE"),
        (520, 356, 992, 668, "#104c47", "#dec06a", "SX1262 IN865", "865-867 MHz +22dBm LORA"),
        (24, 700, 480, 996, "#185383", "#dce6ee", "LiFePO4 12.8V", "6 Ah / 58 Wh SOLAR PACK"),
        (520, 700, 992, 996, "#1f476f", "#d7bc6a", "ADS1115 + RELAY", "AIN0:15cm AIN1:45cm"),
    ]
    for x0, y0, x1, y1, bg, pad, title, sub in cells:
        d.rectangle([x0, y0, x1, y1], fill=bg, outline="#e8edf0", width=4)
        for k in range(8):
            tx = x0 + 28 + k * 50
            d.line([(tx, y0 + 22), (tx + 18, y0 + 82), (tx + 18, y1 - 36)], fill="#2b8c67", width=3)
            d.ellipse([tx - 7, y0 + 14, tx + 7, y0 + 28], fill=pad, outline="#826728", width=2)
            d.ellipse([tx - 7, y1 - 30, tx + 7, y1 - 16], fill=pad, outline="#826728", width=2)
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        d.rectangle([cx - 110, cy - 34, cx + 110, cy + 54], fill="#1b2025", outline="#a8b4bc", width=3)
        d.rectangle([x0 + 22, y0 + 44, x1 - 22, y0 + 112], fill="#0b1512")
        d.text((x0 + 34, y0 + 50), title, fill="#f6f1e7", font=font_lg)
        d.text((x0 + 34, y0 + 84), sub, fill="#9ee3bd", font=font_sm)

    save_png(img, "pcb-atlas.png")


def _draw_tapered_curve(
    d: ImageDraw.ImageDraw,
    pts: list[tuple[float, float]],
    w0: float,
    w1: float,
    color: tuple[int, int, int, int],
) -> None:
    n = len(pts)
    for i in range(n - 1):
        t = i / max(1, n - 2)
        w = max(1, int(round(w0 * (1.0 - t) + w1 * t)))
        d.line([pts[i], pts[i + 1]], fill=color, width=w)


def _bezier_pts(x0: float, y0: float, x1: float, y1: float, x2: float, y2: float, x3: float, y3: float, n: int = 26):
    pts = []
    for s in range(n):
        t = s / (n - 1)
        mt = 1.0 - t
        pts.append((
            mt**3 * x0 + 3 * mt**2 * t * x1 + 3 * mt * t**2 * x2 + t**3 * x3,
            mt**3 * y0 + 3 * mt**2 * t * y1 + 3 * mt * t**2 * y2 + t**3 * y3,
        ))
    return pts


def generate_botanical_sprites() -> None:
    hi = 1024
    lo = 512

    # 1. Rich multi-culm wheat clump with arched broad leaf blades & organic awned spikes
    w_img = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    wd = ImageDraw.Draw(w_img)
    rng = np.random.default_rng(101)
    for idx in range(16):
        root_x = 460 + int(rng.integers(-55, 56))
        side = -1 if idx % 2 == 0 else 1
        span = 110 + (idx % 5) * 85
        tip_y = 280 + (idx % 4) * 115
        bw = 26 + (idx % 3) * 6
        g_shift = int(rng.integers(-14, 18))
        pts = _bezier_pts(
            root_x,
            1022,
            root_x + side * span * 0.25,
            780,
            root_x + side * span * 0.72,
            tip_y + 120,
            root_x + side * span,
            tip_y,
        )
        _draw_tapered_curve(wd, pts, bw, 3.0, (66 + g_shift, 108 + g_shift, 44, 255))
        _draw_tapered_curve(wd, pts[:18], max(4, bw // 3), 2.0, (124 + g_shift, 162, 74, 210))

    # 5 organic golden-green bearded wheat ears
    for stem_x, tip_y, lean in [(405, 165, -45), (465, 105, -20), (520, 88, 12), (578, 130, 32), (632, 188, 48)]:
        stem_pts = _bezier_pts(512 + lean * 0.3, 1020, stem_x + lean * 0.2, 760, stem_x + lean * 0.1, 460, stem_x, tip_y + 195)
        _draw_tapered_curve(wd, stem_pts, 18, 9, (116, 146, 62, 255))
        for k in range(14):
            ky = tip_y + 215 - k * 14
            side = -1 if k % 2 == 0 else 1
            kx = stem_x + side * 12 + math.sin(k * 0.6) * 3
            shade = int(rng.integers(-14, 14))
            wd.polygon(
                [
                    (kx, ky + 6),
                    (kx + side * 24, ky - 14),
                    (kx + side * 14, ky - 38),
                    (kx - side * 6, ky - 22),
                ],
                fill=(182 + shade, 170 + shade, 82, 255),
                outline=(122, 114, 52, 255),
            )
            wd.line([(kx + side * 12, ky - 34), (kx + side * 18 + lean * 0.12, ky - 118)], fill=(208, 194, 116, 225), width=3)

    save_png(w_img.resize((lo, lo), Image.Resampling.LANCZOS), "wheat-blade-ear.png")

    # 2. Mustard: organic curved branches, lobed serrated basal leaves, siliquae & soft 4-petal yellow blossoms
    m_img = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    md = ImageDraw.Draw(m_img)
    branches = [
        (512, 1022, 505, 680, 514, 420, 508, 130, 26),
        (510, 790, 405, 650, 310, 520, 235, 395, 16),
        (514, 760, 625, 620, 725, 495, 795, 365, 16),
        (510, 595, 430, 470, 360, 355, 315, 225, 14),
        (514, 560, 600, 445, 670, 330, 715, 210, 14),
    ]
    for x0, y0, x1, y1, x2, y2, x3, y3, w in branches:
        pts = _bezier_pts(x0, y0, x1, y1, x2, y2, x3, y3)
        _draw_tapered_curve(md, pts, w, 6.0, (64, 104, 42, 255))
        _draw_tapered_curve(md, pts, max(3, w // 4), 2.0, (108, 148, 66, 200))

    # Rich broad basal & mid-stem leaves with irregular lobes and central midrib
    leaf_specs = [
        (492, 830, -175, -80, 145),
        (528, 800, 185, -90, 145),
        (430, 690, -165, -75, 120),
        (595, 665, 175, -82, 120),
        (465, 535, -135, -62, 95),
        (560, 515, 142, -68, 95),
    ]
    for lx, ly, dx, dy, sz in leaf_specs:
        cx, cy = lx + dx * 0.55, ly + dy * 0.55
        poly = [
            (lx, ly),
            (lx + dx * 0.25, ly + dy * 0.72 - sz * 0.22),
            (cx - sz * 0.14, cy - sz * 0.34),
            (lx + dx, ly + dy),
            (cx + sz * 0.22, cy + sz * 0.18),
            (lx + dx * 0.32, ly + dy * 0.12 + sz * 0.14),
        ]
        md.polygon(poly, fill=(58, 108, 42, 255), outline=(42, 78, 30, 255))
        md.line([(lx, ly), (lx + dx * 0.88, ly + dy * 0.88)], fill=(116, 158, 72, 210), width=4)

    # Ascending siliquae pods + natural cross-petal mustard florets
    for tx, ty in [(508, 130), (235, 395), (795, 365), (315, 225), (715, 210)]:
        for pd in range(5):
            pa = -1.57 + (pd - 2) * 0.35
            px = tx + math.cos(pa + math.pi) * (35 + pd * 16)
            py = ty + 68 + pd * 18
            _draw_tapered_curve(
                md,
                [(px, py), (px + math.cos(pa) * 44, py + math.sin(pa) * 44), (px + math.cos(pa - 0.15) * 92, py + math.sin(pa - 0.15) * 92)],
                10,
                3,
                (108, 146, 56, 255),
            )
        for fl in range(6):
            ox = int(rng.integers(-48, 49))
            oy = int(rng.integers(-36, 36))
            fx, fy = tx + ox, ty + oy
            for k in range(4):
                pa = fl * 0.7 + k * (math.pi / 2)
                px = fx + math.cos(pa) * 19
                py = fy + math.sin(pa) * 19
                md.polygon(
                    [
                        (fx, fy),
                        (fx + math.cos(pa - 0.34) * 20, fy + math.sin(pa - 0.34) * 20),
                        (px + math.cos(pa) * 12, py + math.sin(pa) * 12),
                        (fx + math.cos(pa + 0.34) * 20, fy + math.sin(pa + 0.34) * 20),
                    ],
                    fill=(238, 198, 42, 248),
                    outline=(184, 150, 30, 230),
                )
            md.ellipse([fx - 5, fy - 5, fx + 5, fy + 5], fill=(148, 122, 24, 255))

    save_png(m_img.resize((lo, lo), Image.Resampling.LANCZOS), "mustard-canopy.png")

    # 3. Paddy rice: rich arching tiller blades & organic drooping spikelet panicles
    p_img = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    pd_draw = ImageDraw.Draw(p_img)
    for k in range(17):
        spread = (k - 8) * 58.0
        col_g = 104 + (k % 4) * 14
        root_x = 512 + (k - 8) * 5
        pts = []
        for s in range(28):
            t = s / 27.0
            px = root_x + spread * t * 0.92 + (spread * 0.25) * (t * t)
            py = 1022 - (740 - abs(spread) * 0.42) * math.sin(t * math.pi * 0.58)
            pts.append((px, py))
        _draw_tapered_curve(pd_draw, pts, 26, 3, (52, col_g, 40, 255))
        _draw_tapered_curve(pd_draw, pts[:20], 7, 1, (104, col_g + 42, 66, 210))
        if 5 <= k <= 11:
            hx, hy = pts[-1]
            for gr in range(9):
                ang = (0.35 if spread >= 0 else 2.79) + gr * 0.06 * (1 if spread >= 0 else -1)
                gx = hx + math.cos(ang) * gr * 14
                gy = hy + gr * 15
                pd_draw.polygon(
                    [(gx - 4, gy - 8), (gx + 7, gy), (gx + 2, gy + 9), (gx - 7, gy + 1)],
                    fill=(178, 170, 78, 255),
                )

    save_png(p_img.resize((lo, lo), Image.Resampling.LANCZOS), "paddy-tiller.png")

    # 4. Dense central Neem compound foliage spray (rich natural leaf cluster, zero bald gaps)
    n_img = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    nd = ImageDraw.Draw(n_img)
    rng = np.random.default_rng(909)
    for spray in range(44):
        rad = float(rng.uniform(0, 220))
        theta = float(rng.uniform(0, math.pi * 2))
        cx = 512 + math.cos(theta) * rad
        cy = 512 + math.sin(theta) * rad
        ang = theta + float(rng.uniform(-0.85, 0.85))
        ex = cx + math.cos(ang) * 205
        ey = cy + math.sin(ang) * 205
        nd.line([(cx, cy), (ex, ey)], fill=(54, 66, 34, 255), width=5)
        for pair in range(7):
            t = 0.14 + pair * 0.13
            rx = cx + (ex - cx) * t
            ry = cy + (ey - cy) * t
            for side in (-1, 1):
                la = ang + side * (1.02 + float(rng.uniform(-0.18, 0.18)))
                lx = rx + math.cos(la) * 66
                ly = ry + math.sin(la) * 66
                lit = (512 - cy) * 0.04
                shade = int(rng.integers(-16, 20) + lit)
                l_col = (
                    max(22, min(132, 46 + shade)),
                    max(44, min(172, 92 + shade)),
                    max(18, min(84, 32 + shade // 2)),
                    255,
                )
                nd.polygon(
                    [
                        (rx, ry),
                        (rx + math.cos(la - 0.34) * 34, ry + math.sin(la - 0.34) * 34),
                        (lx, ly),
                        (rx + math.cos(la + 0.30) * 32, ry + math.sin(la + 0.30) * 32),
                    ],
                    fill=l_col,
                )

    save_png(n_img.resize((lo, lo), Image.Resampling.LANCZOS), "neem-foliage.png")


def main() -> None:
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    generate_soil_and_concrete()
    generate_galvanized_and_bark_and_coat()
    generate_pcb_atlas()
    generate_botanical_sprites()
    print(f"Generated 16 photoreal PBR textures & alpha botanical sprites -> {TEX_DIR}")


if __name__ == "__main__":
    main()
