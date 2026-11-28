"""Shared Gemini model registry and SDK client factories."""

from __future__ import annotations

import os
from functools import lru_cache

from dotenv import load_dotenv
from google import genai

load_dotenv()

MODEL_IDS: dict[str, str] = {
    "frontier_deep": "gemini-4-carbon",
    "frontier_fast": "gemini-4-neon",
    "fast_workhorse": "gemini-4-hydrogen",
    "text_fast_lite": "gemini-3.5-flash-lite",
    "decisions": "gemini-decision-1",
    "tts_fast": "gemini-3.8-flash-lite-tts",
    "image_fast": "gemini-3.1-flash-lite-image",
    "video_audio": "gemini-omni-1.2-flash",
    "music_song": "lyria-3.5",
    "music_loop": "lyria-3-clip-preview",
}

_PLACEHOLDER_KEY = "your_gemini_api_key_here"


def get_case_director_model() -> str:
    """Resolve the model ID for the case director.

    Defaults to Gemini 4 Neon (MODEL_IDS["frontier_fast"]).
    Set ALIBI_CASE_MODEL to a MODEL_IDS key (e.g. "fast_workhorse") or model ID
    (e.g. "gemini-4-hydrogen") to override when an API key lacks Neon access.
    """
    raw = os.getenv("ALIBI_CASE_MODEL", "").strip()
    if not raw:
        return MODEL_IDS["frontier_fast"]

    if raw in MODEL_IDS:
        resolved = MODEL_IDS[raw]
    elif raw in MODEL_IDS.values():
        resolved = raw
    else:
        valid = ", ".join(sorted(set(MODEL_IDS.keys()) | set(MODEL_IDS.values())))
        raise ValueError(
            f"Unsupported ALIBI_CASE_MODEL '{raw}'. Valid options: {valid}"
        )

    if resolved in (
        MODEL_IDS["decisions"],
        MODEL_IDS["tts_fast"],
        MODEL_IDS["image_fast"],
        MODEL_IDS["video_audio"],
        MODEL_IDS["music_song"],
        MODEL_IDS["music_loop"],
    ):
        raise ValueError(
            "ALIBI_CASE_MODEL cannot be set to a Decisions, TTS, Image, Video, or Music model."
        )
    return resolved


def get_suspect_model() -> str:
    """Return the Gemini model ID used for suspect interrogation turns."""
    return MODEL_IDS["fast_workhorse"]


def get_tactical_model() -> str:
    """Return the lightweight Gemini model ID for live tactical interrogation probes."""
    return MODEL_IDS["text_fast_lite"]


def get_tts_model() -> str:
    """Return the low-latency Gemini TTS model ID for suspect voice synthesis."""
    return MODEL_IDS["tts_fast"]


def get_image_model() -> str:
    """Return the fast Gemini image model ID for noir interrogation portraits."""
    return MODEL_IDS["image_fast"]


def get_video_model() -> str:
    """Return the fast Gemini video model ID for suspect idle animations and tells."""
    return MODEL_IDS["video_audio"]


def get_music_model() -> str:
    """Return the Lyria instrumental loop model ID for noir game soundtrack generation."""
    return MODEL_IDS["music_loop"]


def get_chief_inspector_model() -> str:
    """Resolve the deep frontier model ID used for post-accusation Chief Inspector reviews."""
    raw = os.getenv("ALIBI_CHIEF_MODEL", "").strip()
    if not raw:
        return MODEL_IDS["frontier_deep"]

    if raw in MODEL_IDS:
        resolved = MODEL_IDS[raw]
    elif raw in MODEL_IDS.values():
        resolved = raw
    else:
        valid = ", ".join(sorted(set(MODEL_IDS.keys()) | set(MODEL_IDS.values())))
        raise ValueError(
            f"Unsupported ALIBI_CHIEF_MODEL '{raw}'. Valid options: {valid}"
        )

    if resolved in (
        MODEL_IDS["decisions"],
        MODEL_IDS["tts_fast"],
        MODEL_IDS["image_fast"],
        MODEL_IDS["video_audio"],
        MODEL_IDS["music_song"],
        MODEL_IDS["music_loop"],
    ):
        raise ValueError(
            "ALIBI_CHIEF_MODEL cannot be set to a Decisions, TTS, Image, Video, or Music model."
        )
    return resolved


def _require_gemini_api_key() -> None:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key or key == _PLACEHOLDER_KEY:
        raise RuntimeError(
            "GEMINI_API_KEY is missing or still set to the placeholder value. "
            "Add your real Google AI Studio key to .env before calling Gemini."
        )


@lru_cache(maxsize=1)
def get_client() -> genai.Client:
    """Return the stable Google Gen AI SDK client (used for generate_content and Interactions API)."""
    _require_gemini_api_key()
    return genai.Client()


@lru_cache(maxsize=1)
def get_beta_client() -> genai.Client:
    """Return the v1beta Google Gen AI SDK client (reserved for the Decisions API)."""
    _require_gemini_api_key()
    return genai.Client(http_options={"api_version": "v1beta"})
