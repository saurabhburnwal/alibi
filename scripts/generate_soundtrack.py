#!/usr/bin/env python3
"""Generate instrumental neo-noir game soundtrack loops via Lyria (google-genai)."""

from __future__ import annotations

import argparse
import base64
import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.models import MODEL_IDS, get_beta_client, get_client  # noqa: E402

OUT_DIR = ROOT_DIR / "frontend" / "src" / "assets" / "noir" / "music"

CANDIDATE_MODELS: list[str] = [
    MODEL_IDS["music_loop"],
    MODEL_IDS["music_song"],
    "lyria-3-pro-preview",
]

TRACK_PROMPTS: dict[str, str] = {
    "investigation_loop": (
        "Instrumental 1950s neo-noir detective mystery game soundtrack loop, 72 BPM, "
        "warm upright walking double bass, smoky felt piano and Rhodes minor ninth chords, "
        "soft brushed jazz snare, distant lonely muted trumpet melody, late-night rain-slicked "
        "city mood, understated so spoken dialogue sits clearly on top, seamless loopable "
        "instrumental, strictly no vocals, no singing, no spoken words."
    ),
    "tension_loop": (
        "Instrumental dark neo-noir interrogation suspense game soundtrack loop, 88 BPM, "
        "taut pulsing upright bass ostinato, shadowy minor Rhodes chords, subtle ticking "
        "percussion, low cello tension swell, detective courtroom confrontation atmosphere, "
        "clean mix leaving room for dialogue, seamless loopable instrumental, strictly no "
        "vocals, no singing, no spoken words."
    ),
}


def _extract_audio_bytes(interaction: object) -> tuple[bytes | None, str]:
    steps = getattr(interaction, "steps", None) or []
    candidates = []
    for step in steps:
        if getattr(step, "type", None) == "model_output":
            candidates.extend(getattr(step, "content", None) or [])
    for item in getattr(interaction, "outputs", None) or []:
        candidates.append(item)

    for c in candidates:
        c_type = getattr(c, "type", None)
        if c_type != "audio":
            continue
        mime = str(getattr(c, "mime_type", None) or "audio/mp3")
        data = getattr(c, "data", None)
        if not data:
            continue
        if isinstance(data, (bytes, bytearray)):
            return bytes(data), mime
        if isinstance(data, str):
            return base64.b64decode(data), mime
    return None, ""


def generate_track(name: str, prompt: str, force: bool = False) -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_mp3 = OUT_DIR / f"{name}.mp3"
    if not force and out_mp3.is_file() and out_mp3.stat().st_size > 16_384:
        print(f"[skip] {name}: already exists ({out_mp3.stat().st_size} bytes)")
        return out_mp3

    clients = [
        ("v1beta", get_beta_client()),
        ("v1", get_client()),
    ]

    last_err: Exception | None = None
    for model_id in CANDIDATE_MODELS:
        for api_label, client in clients:
            try:
                print(f"[gen] {name} via {model_id} ({api_label})...")
                t0 = time.monotonic()
                res = client.interactions.create(
                    model=model_id,
                    input=prompt,
                )
                while getattr(res, "status", None) in ("in_progress", "queued"):
                    time.sleep(3)
                    res = client.interactions.get(id=res.id)

                raw, mime = _extract_audio_bytes(res)
                if not raw or len(raw) <= 16_384:
                    raise RuntimeError(
                        f"Audio payload missing or too small for {name} "
                        f"(status={getattr(res, 'status', None)}, len={len(raw) if raw else 0})"
                    )

                tmp = out_mp3.with_suffix(".mp3.tmp")
                tmp.write_bytes(raw)
                tmp.replace(out_mp3)
                print(
                    f"[ok] {name}: {len(raw)} bytes ({mime}), "
                    f"elapsed={time.monotonic() - t0:.1f}s -> {out_mp3}"
                )
                return out_mp3
            except Exception as exc:
                last_err = exc
                print(f"[warn] {name} ({model_id}/{api_label}) failed: {exc}", file=sys.stderr)

    raise RuntimeError(f"Failed generating soundtrack '{name}': {last_err}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate bundled Lyria noir soundtrack MP3 tracks.")
    parser.add_argument(
        "--only",
        default="",
        help="Comma-separated track names to generate (default: all).",
    )
    parser.add_argument("--force", action="store_true", help="Overwrite existing tracks.")
    args = parser.parse_args()

    selected = (
        [x.strip() for x in args.only.split(",") if x.strip()]
        if args.only.strip()
        else list(TRACK_PROMPTS.keys())
    )
    for name in selected:
        if name not in TRACK_PROMPTS:
            raise SystemExit(f"Unknown track '{name}'. Valid: {', '.join(TRACK_PROMPTS)}")
        generate_track(name, TRACK_PROMPTS[name], force=args.force)


if __name__ == "__main__":
    main()
