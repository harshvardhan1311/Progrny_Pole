"""Create a consistent database backup.

SQLite backups use the online backup API. PostgreSQL backups use pg_dump from
the client environment. The database URL is never printed.
"""
from __future__ import annotations

import argparse
import os
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy.engine import make_url

from app.config import settings


def backup_database(output_dir: Path) -> Path:
    url = make_url(settings.database_url)
    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    if url.get_backend_name() == "sqlite":
        import sqlite3

        source_path = Path(url.database or "progeny.db")
        if not source_path.is_absolute():
            source_path = Path.cwd() / source_path
        if not source_path.exists():
            raise FileNotFoundError(f"SQLite database not found: {source_path}")
        target = output_dir / f"progeny-{stamp}.db"
        source = sqlite3.connect(source_path)
        try:
            destination = sqlite3.connect(target)
            try:
                source.backup(destination)
            finally:
                destination.close()
        finally:
            source.close()
        return target

    if url.get_backend_name() == "postgresql":
        target = output_dir / f"progeny-{stamp}.dump"
        command = [
            "pg_dump",
            "-d",
            url.render_as_string(hide_password=False),
            "-Fc",
            "-f",
            str(target),
        ]
        try:
            subprocess.run(command, check=True)
        except FileNotFoundError as exc:
            raise RuntimeError("pg_dump is not installed in this environment") from exc
        return target

    raise RuntimeError(f"Automatic backup is not implemented for {url.get_backend_name()}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Back up the Project Progeny database")
    parser.add_argument(
        "--output-dir",
        default=os.getenv("BACKUP_DIR", "backups"),
        help="Directory for backup files (default: BACKUP_DIR or ./backups)",
    )
    args = parser.parse_args()
    target = backup_database(Path(args.output_dir))
    print(f"Backup created: {target}")


if __name__ == "__main__":
    main()
