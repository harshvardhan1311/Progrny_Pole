"""ASGI entry point for hosts that run ``uvicorn main:app`` from the repo root."""
import sys
from pathlib import Path

# Some hosts start uvicorn from a shared environment but install project
# dependencies into a workspace-local pixi environment. Make those packages
# importable when this shim is loaded, without affecting normal local runs.
ROOT = Path(__file__).resolve().parent
for site_packages in ROOT.glob(".pixi/envs/*/lib/python*/site-packages"):
    candidate = str(site_packages)
    if candidate not in sys.path:
        sys.path.insert(0, candidate)

from backend.app.main import app  # noqa: E402

__all__ = ["app"]
