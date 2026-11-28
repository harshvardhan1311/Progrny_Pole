"""ASGI entry point for hosts that run ``uvicorn main:app`` from the repo root."""
from backend.app.main import app

__all__ = ["app"]
