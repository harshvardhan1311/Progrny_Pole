"""Run requested production tests on a dedicated server/database, then STOP outputs.

Never modifies the user's port-3000 server or database. Only the child process
created here is terminated. The server's own twin is used; no simulator CLI.
"""

import argparse
import os
from pathlib import Path
import subprocess
import sys
import threading
import urllib.request
import json

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / "tests/artifacts/independent"
BASE = "http://127.0.0.1:3001"


def request(route, body=None):
    req = urllib.request.Request(
        BASE + route,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--only", choices=["farmer", "production", "all"], default="all"
    )
    parser.add_argument("--artifacts", default=str(ARTIFACTS))
    args = parser.parse_args()
    global_artifacts = Path(args.artifacts)
    # Module-level functions refer to the selected evidence directory.
    globals()["ARTIFACTS"] = global_artifacts
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    env = dict(
        os.environ, BHUMESH_DB=str(ARTIFACTS / "test.db"), PYTHONIOENCODING="utf-8"
    )
    ready = threading.Event()
    process = subprocess.Popen(
        [
            "node",
            "node_modules/next/dist/bin/next",
            "start",
            "--hostname",
            "127.0.0.1",
            "--port",
            "3001",
        ],
        cwd=ROOT,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
    )

    def log_server():
        with (ARTIFACTS / "server.log").open("w", encoding="utf-8") as log:
            for line in process.stdout:
                log.write(line)
                log.flush()
                if "Ready in" in line:
                    ready.set()

    thread = threading.Thread(target=log_server, daemon=True)
    thread.start()
    commands = []
    cleanup = []
    try:
        if not ready.wait(45):
            raise RuntimeError(
                "Dedicated server failed to become ready; see server.log"
            )
        request("/api/state")
        scripts = [
            [
                "tests/production_browser_test.py",
                "--base-url",
                BASE,
                "--artifacts",
                str(ARTIFACTS / "production"),
            ],
            [
                "tests/preprocessing_parity_test.py",
                "--base-url",
                BASE,
                "--artifacts",
                str(ARTIFACTS / "parity"),
            ],
            ["ml/review_fixes_test.py"],
            [
                "tests/farmer_independent_browser_test.py",
                "--base-url",
                BASE,
                "--artifacts",
                str(ARTIFACTS / "farmer"),
            ],
        ]
        if args.only != "all":
            scripts = [
                script for script in scripts if args.only + "_" in Path(script[0]).name
            ]
        for script in scripts:
            command = [sys.executable, *script]
            print("RUN", " ".join(command), flush=True)
            result = subprocess.run(
                command,
                cwd=ROOT,
                env=env,
                capture_output=True,
                text=True,
                encoding="utf-8",
            )
            name = Path(script[0]).stem
            (ARTIFACTS / (name + ".log")).write_text(
                result.stdout + result.stderr, encoding="utf-8"
            )
            print(result.stdout, result.stderr, flush=True)
            print("EXIT", result.returncode, flush=True)
            commands.append({"command": command, "exit": result.returncode})
    finally:
        # Command state belongs to this test DB only. Stop every output, disarm
        # automatic intent, and retain responses as evidence before killing child.
        if ready.is_set():
            for node in (1, 2, 3):
                for route, body in [
                    (
                        "/api/command",
                        {
                            "nodeId": node,
                            "valve": "close",
                            "siren": False,
                            "water": False,
                        },
                    ),
                    ("/api/deterrence", {"nodeId": node, "action": "stop"}),
                    (
                        "/api/deterrence",
                        {"nodeId": node, "action": "auto", "autoArmed": False},
                    ),
                ]:
                    try:
                        cleanup.append(
                            {
                                "route": route,
                                "body": body,
                                "response": request(route, body),
                            }
                        )
                    except Exception as error:
                        cleanup.append(
                            {"route": route, "body": body, "error": str(error)}
                        )
            (ARTIFACTS / "cleanup.json").write_text(
                json.dumps(cleanup, indent=2), encoding="utf-8"
            )
        subprocess.run(
            ["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True
        )
        process.wait(timeout=15)
        thread.join(timeout=2)
        (ARTIFACTS / "commands.json").write_text(
            json.dumps(commands, indent=2), encoding="utf-8"
        )
    return int(any(command["exit"] for command in commands))


if __name__ == "__main__":
    raise SystemExit(main())
