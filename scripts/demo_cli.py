"""Terminal E2E runner against the live FastAPI endpoints, Gemini API, and Firestore."""

from __future__ import annotations

import argparse
import socket
import subprocess
import sys
import time
from typing import Any, Optional

import httpx

FORBIDDEN_CLIENT_KEYS = {
    "true_culprit_id",
    "motive",
    "method",
    "is_guilty",
    "secret",
    "lies",
    "true_knowledge",
    "contradicts_suspect_id",
    "contradicts_lie_id",
}


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _assert_no_ground_truth_leak(obj: Any, path: str = "root") -> None:
    if isinstance(obj, dict):
        for key, value in obj.items():
            if key in FORBIDDEN_CLIENT_KEYS:
                raise AssertionError(
                    f"Ground-truth leak detected at {path}.{key}!"
                )
            _assert_no_ground_truth_leak(value, f"{path}.{key}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            _assert_no_ground_truth_leak(item, f"{path}[{idx}]")


def _wait_for_server(
    base_url: str,
    proc: Optional[subprocess.Popen[str]] = None,
    timeout_s: float = 15.0,
) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if proc is not None and proc.poll() is not None:
            stderr = proc.stderr.read() if proc.stderr else ""
            raise RuntimeError(
                f"Uvicorn exited early (code {proc.returncode}).\n{stderr.strip()}"
            )
        try:
            resp = httpx.get(f"{base_url}/health", timeout=2.0)
            if resp.status_code == 200:
                return
        except httpx.HTTPError:
            pass
        time.sleep(0.25)
    raise RuntimeError(f"FastAPI server at {base_url} did not become ready within {timeout_s}s.")


def run_demo(base_url: str, theme: Optional[str] = None) -> int:
    with httpx.Client(base_url=base_url, timeout=180.0) as client:
        health = client.get("/health")
        health.raise_for_status()
        print("Health:", health.json())

        print("\n[1/3] POST /cases — generating live case via Gemini & saving to Firestore...")
        body = {"theme": theme} if theme else {}
        case_resp = client.post("/cases", json=body)
        if case_resp.status_code != 201:
            print(f"FAILED ({case_resp.status_code}): {case_resp.text}", file=sys.stderr)
            return 1

        case_data = case_resp.json()
        _assert_no_ground_truth_leak(case_data)

        case_id = case_data["case_id"]
        print(f"Case ID: {case_id}")
        print(f"Title:   {case_data['title']}")
        print(f"Setting: {case_data['setting']}")
        print(f"Victim:  {case_data['victim_name']} — {case_data['victim_background']}")
        print(f"Summary: {case_data['crime_summary']}")
        print("\nSuspects:")
        for s in case_data["suspects"]:
            print(f"  - [{s['id']}] {s['name']} ({s['role']}): {s['public_bio']}")
        print("\nEvidence:")
        for e in case_data["evidence"]:
            print(f"  - [{e['id']}] {e['title']} (at {e['found_at']}): {e['description']}")

        suspect = case_data["suspects"][0]
        suspect_id = suspect["id"]
        suspect_name = suspect["name"]

        q1 = (
            "Please walk me through your exact whereabouts and what you noticed "
            "around the time of the crime."
        )
        print(f"\n[2/3] POST /cases/{case_id}/suspects/{suspect_id}/ask (Turn 1 -> {suspect_name})")
        print(f"Detective: {q1}")
        r1 = client.post(
            f"/cases/{case_id}/suspects/{suspect_id}/ask",
            json={"question": q1},
        )
        if r1.status_code != 200:
            print(f"FAILED Turn 1 ({r1.status_code}): {r1.text}", file=sys.stderr)
            return 1
        d1 = r1.json()
        print(f"{suspect_name} (turn {d1['turn_number']}): {d1['reply']}")

        q2 = (
            "Hold on — about what you just told me, who can verify that exact part "
            "of your account, and what detail are you glossing over?"
        )
        print(f"\n[3/3] POST /cases/{case_id}/suspects/{suspect_id}/ask (Turn 2 -> {suspect_name})")
        print(f"Detective: {q2}")
        r2 = client.post(
            f"/cases/{case_id}/suspects/{suspect_id}/ask",
            json={"question": q2},
        )
        if r2.status_code != 200:
            print(f"FAILED Turn 2 ({r2.status_code}): {r2.text}", file=sys.stderr)
            return 1
        d2 = r2.json()
        print(f"{suspect_name} (turn {d2['turn_number']}): {d2['reply']}")

        if d1["turn_number"] != 1 or d2["turn_number"] != 2:
            print("Unexpected turn numbers!", file=sys.stderr)
            return 1

        print("\nSUCCESS: Live case generation, Firestore persistence, and 2-turn suspect questioning passed.")
        return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Alibi Milestone 1 end-to-end against FastAPI.")
    parser.add_argument(
        "--base-url",
        default=None,
        help="Running FastAPI base URL (e.g. http://127.0.0.1:8000). If omitted, spawns uvicorn temporarily.",
    )
    parser.add_argument(
        "--theme",
        default=None,
        help="Optional mystery theme/setting hint.",
    )
    args = parser.parse_args()

    proc: Optional[subprocess.Popen[str]] = None
    try:
        if args.base_url:
            base_url = args.base_url.rstrip("/")
        else:
            port = _find_free_port()
            base_url = f"http://127.0.0.1:{port}"
            proc = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "app.main:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(port),
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            _wait_for_server(base_url, proc=proc)

        return run_demo(base_url, theme=args.theme)
    finally:
        if proc is not None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


if __name__ == "__main__":
    raise SystemExit(main())
