"""Live noir suspect portrait and idle-video generation and persistent caching."""

from __future__ import annotations

import base64
import hashlib
import os
import re
import threading
import time
from functools import lru_cache
from pathlib import Path

from google.genai import interactions, types

from app.models import get_beta_client, get_client, get_image_model, get_video_model

_ROOT_DIR = Path(__file__).resolve().parent.parent
_REF_PORTRAIT_PATH = _ROOT_DIR / "frontend" / "src" / "assets" / "noir" / "game-screen.jpeg"
_LEGACY_PORTRAIT_CACHE_DIR = Path("/tmp/alibi_portraits")


def _resolve_media_cache_dir() -> Path:
    env_dir = os.getenv("ALIBI_MEDIA_CACHE_DIR", "").strip()
    candidates = [
        Path(env_dir) if env_dir else _ROOT_DIR / ".cache" / "alibi_media",
        _LEGACY_PORTRAIT_CACHE_DIR,
    ]
    for path in candidates:
        try:
            path.mkdir(parents=True, exist_ok=True)
            probe = path / ".write_test"
            probe.write_bytes(b"ok")
            probe.unlink(missing_ok=True)
            return path
        except OSError:
            continue
    return _LEGACY_PORTRAIT_CACHE_DIR


_DEFAULT_CACHE_DIR = _resolve_media_cache_dir()
_PORTRAIT_CACHE_DIR = _DEFAULT_CACHE_DIR

_cache_guard = threading.Lock()
_memory_cache: dict[str, tuple[str, bytes]] = {}
_video_memory_cache: dict[str, tuple[str, bytes]] = {}
_key_locks: dict[str, threading.Lock] = {}
_video_gen_semaphore = threading.Semaphore(1)


@lru_cache(maxsize=1)
def _load_reference_room_bytes() -> bytes:
    if _REF_PORTRAIT_PATH.is_file():
        return _REF_PORTRAIT_PATH.read_bytes()
    return b""


def _get_key_lock(cache_key: str) -> threading.Lock:
    with _cache_guard:
        lock = _key_locks.get(cache_key)
        if lock is None:
            lock = threading.Lock()
            _key_locks[cache_key] = lock
        return lock


def _sanitize_slug(raw: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]+", "_", raw).strip("_") or "item"


def _atomic_write_bytes(target: Path, data: bytes) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(target.suffix + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(target)


def build_portrait_prompt(
    name: str,
    role: str,
    public_bio: str,
    avatar_archetype: str,
    setting: str,
    mood: str = "composed",
) -> str:
    """Construct a zero-spoiler cinematic casting prompt matching game-screen.jpeg's room grammar."""
    normalized_mood = "shaken" if mood == "shaken" else "composed"
    expression_cue = (
        "visibly rattled, flushed with subtle perspiration, wide alert eyes looking slightly aside, "
        "knuckles clutching the wooden chair spindle tightly under sudden pressure"
        if normalized_mood == "shaken"
        else "guarded, composed, watchful posture resting calmly against the wooden spindle chair, "
        "steady scrutinizing gaze across the dark interrogation room"
    )
    return (
        "Generate a 16:9 photorealistic cinematic neo-noir interrogation room film still that matches "
        "the exact dark concrete interrogation room walls, warm overhead tungsten cone spotlight, "
        "wooden spindle chair on the center-left, shallow depth of field (f/1.8), 35mm film grain, "
        "and dark out-of-focus silhouette of a detective's right shoulder in the extreme right foreground "
        "of the attached reference image.\n\n"
        f"Replace the person seated in the chair with a completely new, distinct actor cast as:\n"
        f"- Witness Name: {name}\n"
        f"- Occupation / Role: {role}\n"
        f"- Public Description: {public_bio}\n"
        f"- Archetype Style: {avatar_archetype}\n"
        f"- Story Setting Context: {setting}\n\n"
        f"Infer natural age, gender presentation, facial structure, and realistic muted dark clothing "
        f"from their name, occupation, and description. Keep them {expression_cue}. "
        "Strictly NO text, NO typography, NO HUD overlays, and NO frames."
    )


def build_idle_video_prompt(name: str, role: str, avatar_archetype: str) -> str:
    """Construct a zero-spoiler 3-second cinemagraph idle prompt matching the suspect portrait."""
    return (
        f"Subtle 3-second 35mm cinema still animation of {name} ({role}, {avatar_archetype} style) "
        "seated calmly in soft warm indoor studio lighting: natural shallow breathing, one calm realistic "
        "eye blink, tiny dust motes drifting in the warm light cone, locked tripod camera, identical appearance, no text."
    )


def get_or_generate_portrait(
    case_id: str,
    suspect_id: str,
    name: str,
    role: str,
    public_bio: str,
    avatar_archetype: str,
    setting: str,
    mood: str = "composed",
) -> tuple[str, bytes]:
    """Return cached or freshly generated (mime_type, image_bytes) for a suspect portrait."""
    normalized_mood = "shaken" if mood == "shaken" else "composed"
    effective_case_id = "tutorial_darkroom" if case_id.startswith("tutorial") else case_id
    cache_key = f"{_sanitize_slug(effective_case_id)}__{_sanitize_slug(suspect_id)}__{normalized_mood}"

    with _cache_guard:
        cached = _memory_cache.get(cache_key)
        if cached is not None:
            return cached

    lock = _get_key_lock(cache_key)
    with lock:
        with _cache_guard:
            cached = _memory_cache.get(cache_key)
            if cached is not None:
                return cached

        cache_dir = _PORTRAIT_CACHE_DIR
        cache_dir.mkdir(parents=True, exist_ok=True)
        disk_jpg = cache_dir / f"{cache_key}.jpg"
        disk_png = cache_dir / f"{cache_key}.png"

        # Migrate pre-existing /tmp portraits seamlessly when running with default persistent cache dir
        if not disk_jpg.is_file() and not disk_png.is_file() and cache_dir == _DEFAULT_CACHE_DIR:
            legacy_jpg = _LEGACY_PORTRAIT_CACHE_DIR / f"{cache_key}.jpg"
            legacy_png = _LEGACY_PORTRAIT_CACHE_DIR / f"{cache_key}.png"
            if legacy_jpg.is_file():
                _atomic_write_bytes(disk_jpg, legacy_jpg.read_bytes())
            elif legacy_png.is_file():
                _atomic_write_bytes(disk_png, legacy_png.read_bytes())

        if disk_jpg.is_file():
            payload = ("image/jpeg", disk_jpg.read_bytes())
            with _cache_guard:
                _memory_cache[cache_key] = payload
            return payload
        if disk_png.is_file():
            payload = ("image/png", disk_png.read_bytes())
            with _cache_guard:
                _memory_cache[cache_key] = payload
            return payload

        prompt = build_portrait_prompt(
            name=name,
            role=role,
            public_bio=public_bio,
            avatar_archetype=avatar_archetype,
            setting=setting,
            mood=normalized_mood,
        )
        ref_bytes = _load_reference_room_bytes()
        contents: list = [prompt]
        if ref_bytes:
            contents.append(types.Part.from_bytes(data=ref_bytes, mime_type="image/jpeg"))

        client = get_client()
        response = client.models.generate_content(
            model=get_image_model(),
            contents=contents,
            config=types.GenerateContentConfig(
                image_config=types.ImageConfig(aspect_ratio="16:9", image_size="1K")
            ),
        )

        for part in getattr(response, "parts", None) or []:
            inline_data = getattr(part, "inline_data", None)
            if inline_data and getattr(inline_data, "data", None):
                mime = getattr(inline_data, "mime_type", None) or "image/jpeg"
                raw = bytes(inline_data.data)
                target_file = disk_png if "png" in mime.lower() else disk_jpg
                _atomic_write_bytes(target_file, raw)
                payload = (mime, raw)
                with _cache_guard:
                    _memory_cache[cache_key] = payload
                return payload

        raise RuntimeError("Gemini image response contained no image payload.")


def _extract_video_bytes(interaction: object) -> tuple[str, bytes] | None:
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
        mime = getattr(c, "mime_type", None) or "video/mp4"
        if isinstance(data, (bytes, bytearray)):
            return mime, bytes(data)
        if isinstance(data, str):
            return mime, base64.b64decode(data)
    return None


def get_cached_idle_video(case_id: str, suspect_id: str) -> tuple[str, bytes] | None:
    """Fast non-blocking lookup for a cached suspect idle MP4 loop."""
    cache_key = f"{_sanitize_slug(case_id)}__{_sanitize_slug(suspect_id)}__idle"
    with _cache_guard:
        cached = _video_memory_cache.get(cache_key)
        if cached is not None:
            return cached

    disk_mp4 = _PORTRAIT_CACHE_DIR / f"{cache_key}.mp4"
    if disk_mp4.is_file():
        payload = ("video/mp4", disk_mp4.read_bytes())
        with _cache_guard:
            _video_memory_cache[cache_key] = payload
        return payload
    return None


def generate_and_cache_idle_video(
    case_id: str,
    suspect_id: str,
    name: str,
    role: str,
    public_bio: str,
    avatar_archetype: str,
    setting: str,
) -> tuple[str, bytes] | None:
    """Generate and persist a 3s subtle idle MP4 loop for a suspect, or return None on failure."""
    existing = get_cached_idle_video(case_id, suspect_id)
    if existing is not None:
        return existing

    cache_key = f"{_sanitize_slug(case_id)}__{_sanitize_slug(suspect_id)}__idle"
    lock = _get_key_lock(cache_key)
    with lock:
        existing = get_cached_idle_video(case_id, suspect_id)
        if existing is not None:
            return existing

        try:
            img_mime, img_bytes = get_or_generate_portrait(
                case_id=case_id,
                suspect_id=suspect_id,
                name=name,
                role=role,
                public_bio=public_bio,
                avatar_archetype=avatar_archetype,
                setting=setting,
                mood="composed",
            )
            prompt = build_idle_video_prompt(name=name, role=role, avatar_archetype=avatar_archetype)
            neutral_prompt = (
                "Gentle subtle ambient motion: tiny warm dust motes drifting through soft indoor lighting, "
                "slow natural breathing and calm eye blink, locked camera."
            )
            img_b64 = base64.b64encode(img_bytes).decode("ascii")

            extracted: tuple[str, bytes] | None = None
            with _video_gen_semaphore:
                beta_client = get_beta_client()
                for prompt_text in (prompt, neutral_prompt):
                    try:
                        res = beta_client.interactions.create(
                            model=get_video_model(),
                            input=[
                                {"type": "text", "text": prompt_text},
                                {"type": "image", "mime_type": img_mime, "data": img_b64},
                            ],
                            generation_config=interactions.GenerationConfig(
                                video_config=interactions.VideoConfig(task="image_to_video")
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

                        candidate = _extract_video_bytes(res)
                        if candidate is not None and len(candidate[1]) > 10_240:
                            extracted = candidate
                            break
                    except Exception:
                        continue

            if extracted is None:
                return None

            mime, raw = extracted
            target = _PORTRAIT_CACHE_DIR / f"{cache_key}.mp4"
            _atomic_write_bytes(target, raw)
            payload = (mime, raw)
            with _cache_guard:
                _video_memory_cache[cache_key] = payload
            return payload
        except Exception:
            return None


def build_evidence_photo_prompt(
    title: str,
    description: str,
    found_at: str,
    category: str,
    setting: str,
) -> str:
    """Construct a zero-spoiler crime-scene evidence photograph prompt."""
    return (
        f"Gritty 35mm neo-noir forensic crime-scene close-up photograph of physical evidence "
        f"'{title}' ({category}): {description}. Photographed at {found_at} ({setting}). "
        "Warm directional flashlight and tungsten shadows, shallow depth of field, aged 35mm film grain, "
        "tactile worn surfaces, strictly NO people's faces and NO text or labels."
    )


def build_observation_photo_prompt(
    cue: str,
    role: str,
    avatar_archetype: str,
    setting: str,
) -> str:
    """Construct a zero-spoiler macro observation close-up focusing on hands/wardrobe/prop cues."""
    clean_cue = cue.strip()[:160]
    return (
        f"Extreme close-up macro 35mm neo-noir detective observation photograph focusing tightly on "
        f"hands, sleeve cuff, lapel button, or tabletop prop: '{clean_cue}' "
        f"({role}, {avatar_archetype} wardrobe, {setting}). "
        "Warm overhead tungsten spotlight, shallow depth of field, dark concrete background, "
        "strictly NO recognizable face and NO text."
    )


def _generate_and_cache_image_key(cache_key: str, contents: list[object]) -> tuple[str, bytes]:
    """Generate and persist an image payload once per cache key."""
    with _cache_guard:
        cached = _memory_cache.get(cache_key)
        if cached is not None:
            return cached

    lock = _get_key_lock(cache_key)
    with lock:
        with _cache_guard:
            cached = _memory_cache.get(cache_key)
            if cached is not None:
                return cached

        cache_dir = _PORTRAIT_CACHE_DIR
        cache_dir.mkdir(parents=True, exist_ok=True)
        disk_jpg = cache_dir / f"{cache_key}.jpg"
        disk_png = cache_dir / f"{cache_key}.png"

        if disk_jpg.is_file():
            payload = ("image/jpeg", disk_jpg.read_bytes())
            with _cache_guard:
                _memory_cache[cache_key] = payload
            return payload
        if disk_png.is_file():
            payload = ("image/png", disk_png.read_bytes())
            with _cache_guard:
                _memory_cache[cache_key] = payload
            return payload

        client = get_client()
        response = client.models.generate_content(
            model=get_image_model(),
            contents=contents,
            config=types.GenerateContentConfig(
                image_config=types.ImageConfig(aspect_ratio="16:9", image_size="1K")
            ),
        )

        for part in getattr(response, "parts", None) or []:
            inline_data = getattr(part, "inline_data", None)
            if inline_data and getattr(inline_data, "data", None):
                mime = getattr(inline_data, "mime_type", None) or "image/jpeg"
                raw = bytes(inline_data.data)
                target_file = disk_png if "png" in mime.lower() else disk_jpg
                _atomic_write_bytes(target_file, raw)
                payload = (mime, raw)
                with _cache_guard:
                    _memory_cache[cache_key] = payload
                return payload

        raise RuntimeError("Gemini image response contained no image payload.")


def get_or_generate_evidence_photo(
    case_id: str,
    evidence_id: str,
    title: str,
    description: str,
    found_at: str,
    category: str,
    setting: str,
) -> tuple[str, bytes]:
    """Return cached or freshly generated (mime_type, image_bytes) for an unlocked exhibit."""
    effective_case_id = "tutorial_darkroom" if case_id.startswith("tutorial") else case_id
    cache_key = f"ev__{_sanitize_slug(effective_case_id)}__{_sanitize_slug(evidence_id)}"
    prompt = build_evidence_photo_prompt(
        title=title,
        description=description,
        found_at=found_at,
        category=category,
        setting=setting,
    )
    return _generate_and_cache_image_key(cache_key, [prompt])


def get_or_generate_observation_photo(
    case_id: str,
    suspect_id: str,
    cue: str,
    role: str,
    avatar_archetype: str,
    setting: str,
) -> tuple[str, bytes]:
    """Return cached or freshly generated macro close-up photo for an observed suspect cue."""
    effective_case_id = "tutorial_darkroom" if case_id.startswith("tutorial") else case_id
    norm_cue = cue.lower().strip()
    cue_hash = hashlib.sha256(norm_cue.encode("utf-8")).hexdigest()[:10]
    cache_key = f"obs__{_sanitize_slug(effective_case_id)}__{_sanitize_slug(suspect_id)}__{cue_hash}"
    prompt = build_observation_photo_prompt(
        cue=cue,
        role=role,
        avatar_archetype=avatar_archetype,
        setting=setting,
    )
    return _generate_and_cache_image_key(cache_key, [prompt])
