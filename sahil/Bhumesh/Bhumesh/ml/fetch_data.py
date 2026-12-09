"""
Fetch the training images for the BHUMESH leaf model.

Two real, citable sources, both used as-is (resized only):

1. Project-AgML/rice_leaf_bacterial_fungal (Hugging Face, CC-BY-4.0)
   Rice leaves photographed in the field and lab, eight labelled classes.
   We keep four: Healthy Rice Leaf, Leaf Blast, Bacterial Leaf Blight, Brown Spot.

2. Wikimedia Commons (mixed free licences, recorded per file)
   Hard negatives for the `not_a_leaf` class: soil, hands, walls, sky. A model
   that only ever sees leaves cannot learn to refuse a photograph of a wall.

Run: python ml/fetch_data.py [--per-class 400] [--negatives 50]
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import time
import urllib.parse
import urllib.request
from typing import Any

from PIL import Image

HF = "https://datasets-server.huggingface.co"
RICE_DATASET = "Project-AgML/rice_leaf_bacterial_fungal"
RICE_CONFIG = "raw"
RICE_SPLIT = "train"

# dataset label -> BHUMESH class code
LABEL_MAP = {
    "Healthy Rice Leaf": 0,
    "Leaf Blast": 3,
    "Bacterial Leaf Blight": 4,
    "Brown Spot": 7,
}

UA = "BHUMESH-demo/0.1 (student project; contact: local)"
OUT = "ml/data"


def _open(url: str) -> bytes:
    """GET with retries: the Hugging Face datasets server returns 503 under load."""
    last: Exception | None = None
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as response:
                return response.read()
        except Exception as error:  # noqa: BLE001 - retried below, then raised
            last = error
            wait = min(30, 2**attempt)
            print(f"  retry {attempt + 1}/6 in {wait}s ({error})", flush=True)
            time.sleep(wait)
    raise RuntimeError(f"gave up on {url}: {last}")


def get_json(url: str) -> Any:
    return json.loads(_open(url).decode("utf-8"))


def get_bytes(url: str) -> bytes:
    return _open(url)


def save_image(data: bytes, path: str, size: int = 320) -> None:
    image = Image.open(io.BytesIO(data)).convert("RGB")
    image.thumbnail((size, size), Image.LANCZOS)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    image.save(path, "JPEG", quality=88, optimize=True)


def fetch_rice(per_class: int) -> dict[int, int]:
    """Scan the dataset once. Resumable: the file name is the row's index *within
    its class*, so an interrupted run picks up where it stopped instead of
    downloading everything again."""
    counts: dict[int, int] = {code: 0 for code in LABEL_MAP.values()}
    index_in_class: dict[int, int] = {code: 0 for code in LABEL_MAP.values()}
    offset = 0
    page = 100
    seen = 0
    while True:
        url = (
            f"{HF}/rows?dataset={urllib.parse.quote(RICE_DATASET)}"
            f"&config={RICE_CONFIG}&split={RICE_SPLIT}&offset={offset}&length={page}"
        )
        try:
            payload = get_json(url)
        except Exception as error:  # noqa: BLE001 - keep what we already downloaded
            print(f"  page at offset {offset} failed: {error}", flush=True)
            break
        rows = payload.get("rows", [])
        if not rows:
            break
        names = payload["features"][1]["type"]["names"]
        for row in rows:
            seen += 1
            label = names[row["row"]["label"]]
            code = LABEL_MAP.get(label)
            if code is None:
                continue
            slot = index_in_class[code]
            index_in_class[code] += 1
            if slot >= per_class:
                continue
            path = os.path.join(OUT, "rice", str(code), f"{slot:04d}.jpg")
            if os.path.exists(path):
                counts[code] += 1
                continue
            src = row["row"]["image"]["src"]
            try:
                save_image(get_bytes(src), path)
                counts[code] += 1
            except Exception as error:  # noqa: BLE001 - a single bad image must not stop the fetch
                print(f"  skip ({error})", flush=True)
        offset += page
        print(f"  scanned {seen} rows, downloaded {counts}", flush=True)
        if all(counts[c] >= per_class for c in counts) or seen >= payload.get(
            "num_rows_total", 0
        ):
            break
        time.sleep(0.2)
    return counts


# (Commons category, folder slug). Categories, not free-text search: a search for
# "soil" returns flowers and church doors, which would poison the negative class.
COMMONS_CATEGORIES = [
    ("Soil profiles", "soil"),
    ("Hands", "hand"),
    ("Brick walls", "brick-wall"),
    ("Sky", "sky"),
]
IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp")


def fetch_negatives(per_term: int) -> list[dict[str, str]]:
    manifest: list[dict[str, str]] = []
    for category, slug in COMMONS_CATEGORIES:
        term = category
        query = {
            "action": "query",
            "format": "json",
            "generator": "categorymembers",
            "gcmtitle": f"Category:{category}",
            "gcmtype": "file",
            "gcmlimit": "500",
            "prop": "imageinfo",
            "iiprop": "url|extmetadata",
            "iiurlwidth": "320",
        }
        url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(query)
        try:
            payload = get_json(url)
        except Exception as error:  # noqa: BLE001
            print(f"  commons '{category}' failed: {error}")
            continue
        pages = (payload.get("query") or {}).get("pages") or {}
        folder = os.path.join(OUT, "negatives", slug)
        existing = (
            len([n for n in os.listdir(folder) if n.endswith(".jpg")])
            if os.path.isdir(folder)
            else 0
        )
        index = 0
        kept = 0
        for page in pages.values():
            if index >= per_term:
                break
            title = page.get("title", "")
            if not title.lower().endswith(IMAGE_EXT):
                continue
            info = (page.get("imageinfo") or [{}])[0]
            thumb = info.get("thumburl") or info.get("url")
            if not thumb:
                continue
            path = os.path.join(folder, f"{index:03d}.jpg")
            if not os.path.exists(path):
                try:
                    save_image(get_bytes(thumb), path)
                except Exception as error:  # noqa: BLE001
                    print(f"  skip ({error})", flush=True)
                    index += 1
                    continue
            meta = info.get("extmetadata") or {}
            manifest.append(
                {
                    "path": path,
                    "title": title,
                    "term": term,
                    "license": (meta.get("LicenseShortName") or {}).get(
                        "value", "unknown"
                    ),
                    "artist": re.sub(
                        r"<[^>]+>", "", (meta.get("Artist") or {}).get("value", "")
                    ),
                    "source": info.get("descriptionurl", ""),
                }
            )
            index += 1
            kept += 1
        print(
            f"  commons '{category}': {kept} images ({existing} already on disk)",
            flush=True,
        )
        time.sleep(0.3)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--per-class", type=int, default=400)
    parser.add_argument("--negatives", type=int, default=50)
    args = parser.parse_args()

    print("rice leaves (Project-AgML/rice_leaf_bacterial_fungal)")
    rice_counts = fetch_rice(args.per_class)

    print("hard negatives (Wikimedia Commons)")
    negatives = fetch_negatives(args.negatives)

    os.makedirs(OUT, exist_ok=True)
    manifest = {
        "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "rice": {
            "dataset": RICE_DATASET,
            "config": RICE_CONFIG,
            "split": RICE_SPLIT,
            "license": "CC-BY-4.0",
            "url": f"https://huggingface.co/datasets/{RICE_DATASET}",
            "counts": rice_counts,
            "labelMap": LABEL_MAP,
        },
        "negatives": {
            "source": "Wikimedia Commons",
            "license": "mixed free licences (see per-file entry)",
            "count": len(negatives),
            "files": negatives,
        },
    }
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2)
    print("done:", rice_counts, "negatives:", len(negatives))


if __name__ == "__main__":
    main()
