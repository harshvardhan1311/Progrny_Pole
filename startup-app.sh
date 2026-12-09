#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR/backend"

PORT="${PORT:-8000}"
mkdir -p uploads backups

# Uppcoder clones the repo into the app folder and starts this script. Install
# here because a custom start command replaces the platform's default runner.
python -m pip install --disable-pip-version-check --no-cache-dir -r requirements.txt

exec python -m uvicorn app.main:app --host 0.0.0.0 --port "$PORT" --workers 1
