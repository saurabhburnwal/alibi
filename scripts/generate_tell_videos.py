#!/usr/bin/env python3
"""Generate pre-cached 35mm neo-noir physical micro-tell MP4 cutaways via gemini-omni-1.2-flash."""

from __future__ import annotations

import argparse
import base64
import sys
import time
from pathlib import Path

from google.genai import interactions

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.models import get_beta_client  # noqa: E402

REF_IMAGE_PATH = ROOT_DIR / "frontend" / "src" / "assets" / "noir" / "game-screen.jpeg"
OUT_DIR = ROOT_DIR / "frontend" / "src" / "assets" / "noir" / "tells"
OMNI_MODEL = "gemini-omni-1.2-flash"

TELL_PROMPTS: dict[str, str] = {
    "hand_tremor": (
        "Extreme close-up macro 35mm neo-noir shot of dark wool coat cuffs and trembling hands "
        "resting on a dark wooden interrogation chair rail under a warm overhead tungsten cone light; "
        "fingers twitch and tap nervously against the polished wood grain, shallow depth of field, "
        "dark concrete background, no text."
    ),
    "eye_dart": (
        "Cinematic 35mm neo-noir close-up of a clear glass of water on a dark wood interrogation table "
        "beside a brass ashtray; overhead tungsten light casts Venetian blind shadows shifting sharply "
        "across the table while a dark blurred silhouette glances toward the heavy steel interrogation "
        "room door latch in the background, subtle water ripples, no text."
    ),
    "sweat_nervous": (
        "Extreme close-up macro 35mm neo-noir shot of restless hands in dark sleeves crumpling a white "
        "linen handkerchief beside a glass of water beaded with trickling condensation droplets on a dark "
        "wood interrogation table under warm tungsten spotlight, shallow depth of field, no text."
    ),
    "defensive_glare": (
        "Extreme close-up 35mm neo-noir shot of hands in dark tailored sleeves pressing down and clenching "
        "into tight white-knuckled fists gripping the metal-trimmed edge of a dark wood interrogation table "
        "under harsh overhead tungsten light, floating dust motes, no text."
    ),
    "rattled_crack": (
        "Dramatic 35mm neo-noir macro close-up of a hand jolting against a dark wood interrogation table "
        "under warm tungsten and faint crimson light, sending strong concentric ripples shaking across a "
        "half-full glass of water, shallow depth of field, no text."
    ),
}


def _extract_video_bytes(interaction: object) -> bytes | None:
    steps = getattr(interaction, "steps", None) or []
    candidates = []
    for step in steps:
        if getattr(step, "type", None) == "model_output":
            candidates.extend(getattr(step, "content", None) or [])
    for item in getattr(interaction, "outputs", None) or []:
        candidates.append(item)

    for c in candidates:
        if getattr(c, "type", None) != "video":
            continue
        data = getattr(c, "data", None)
        if not data:
            continue
        if isinstance(data, (bytes, bytearray)):
            return bytes(data)
        if isinstance(data, str):
            return base64.b64decode(data)
    return None


def generate_clip(name: str, prompt: str, force: bool = False) -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / f"{name}.mp4"
    if not force and out_path.is_file() and out_path.stat().st_size > 10_240:
        print(f"[skip] {name}: already exists ({out_path.stat().st_size} bytes)")
        return out_path

    beta_client = get_beta_client()
    ref_b64 = (
        base64.b64encode(REF_IMAGE_PATH.read_bytes()).decode("ascii")
        if REF_IMAGE_PATH.is_file()
        else ""
    )

    attempts: list[tuple[str, object]] = []
    if ref_b64:
        attempts.append(
            (
                "reference_to_video",
                [
                    {"type": "text", "text": prompt},
                    {"type": "image", "mime_type": "image/jpeg", "data": ref_b64},
                ],
            )
        )
    attempts.append(("text_to_video", prompt))

    last_err: Exception | None = None
    for task_name, input_payload in attempts:
        try:
            print(f"[gen] {name} via {OMNI_MODEL} ({task_name})...")
            t0 = time.monotonic()
            res = beta_client.interactions.create(
                model=OMNI_MODEL,
                input=input_payload,
                generation_config=interactions.GenerationConfig(
                    video_config=interactions.VideoConfig(task=task_name)
                ),
                response_format=interactions.VideoResponseFormat(
                    aspect_ratio="16:9",
                    duration="3s",
                    resolution="360p",
                ),
            )
            while getattr(res, "status", None) in ("in_progress", "queued"):
                time.sleep(5)
                res = beta_client.interactions.get(id=res.id)

            raw = _extract_video_bytes(res)
            if not raw or len(raw) <= 10_240:
                raise RuntimeError(
                    f"Empty or too-small video payload for {name} (status={getattr(res, 'status', None)}, len={len(raw) if raw else 0})"
                )

            tmp_path = out_path.with_suffix(".mp4.tmp")
            tmp_path.write_bytes(raw)
            tmp_path.replace(out_path)
            has_ftyp = b"ftyp" in raw[:32]
            print(
                f"[ok] {name}: {len(raw)} bytes, ftyp={has_ftyp}, elapsed={time.monotonic() - t0:.1f}s -> {out_path}"
            )
            return out_path
        except Exception as exc:
            last_err = exc
            print(f"[warn] {name} ({task_name}) failed: {exc}", file=sys.stderr)

    raise RuntimeError(f"Failed generating tell video '{name}': {last_err}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate bundled tell cutaway MP4 clips.")
    parser.add_argument(
        "--only",
        default="",
        help="Comma-separated list of tell names to generate (default: all 5).",
    )
    parser.add_argument("--force", action="store_true", help="Overwrite existing clips.")
    args = parser.parse_args()

    selected = (
        [x.strip() for x in args.only.split(",") if x.strip()]
        if args.only.strip()
        else list(TELL_PROMPTS.keys())
    )
    for name in selected:
        if name not in TELL_PROMPTS:
            raise SystemExit(f"Unknown tell name '{name}'. Valid: {', '.join(TELL_PROMPTS)}")
        generate_clip(name, TELL_PROMPTS[name], force=args.force)


if __name__ == "__main__":
    main()
