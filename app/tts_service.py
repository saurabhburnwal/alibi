"""Gemini TTS service (gemini-3.8-flash-lite-tts) for voiced suspect interrogation replies."""

from __future__ import annotations

import struct

from google.genai import types

from app.models import get_client, get_tts_model

VOICE_BY_ARCHETYPE: dict[str, str] = {
    "curator": "Kore",
    "financier": "Charon",
    "scientist": "Leda",
    "heiress": "Aoede",
    "archivist": "Orus",
    "physician": "Zephyr",
    "guard": "Fenrir",
    "artist": "Puck",
}

STYLE_BY_TELL: dict[str, str] = {
    "calm": "measured, calm, slightly guarded noir suspect",
    "eye_dart": "hesitant and evasive, watching the door nervously",
    "hand_tremor": "tense, brittle, holding back a nervous tremor",
    "sweat_nervous": "flustered and strained under questioning",
    "defensive_glare": "sharp, clipped, indignant and defensive",
    "rattled_crack": "shaken, breathless, caught off guard in a lie",
    "lawyered_up": "icy, final, cutting off the interrogation",
}


def wrap_pcm_as_wav(
    pcm_bytes: bytes,
    sample_rate: int = 24000,
    channels: int = 1,
    bits_per_sample: int = 16,
) -> bytes:
    """Return valid RIFF/WAVE bytes; wrap raw PCM16 if no RIFF header is present."""
    if pcm_bytes[:4] == b"RIFF":
        return pcm_bytes

    byte_rate = sample_rate * channels * (bits_per_sample // 8)
    block_align = channels * (bits_per_sample // 8)
    data_size = len(pcm_bytes)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        channels,
        sample_rate,
        byte_rate,
        block_align,
        bits_per_sample,
        b"data",
        data_size,
    )
    return header + pcm_bytes


def synthesize_suspect_speech(
    text: str,
    avatar_archetype: str = "curator",
    visual_tell: str = "calm",
) -> bytes:
    """Synthesize WAV audio bytes for a suspect's spoken reply via Gemini TTS."""
    clean_text = " ".join((text or "").split()).strip()
    if not clean_text:
        raise ValueError("Cannot synthesize empty suspect speech text.")

    voice_name = VOICE_BY_ARCHETYPE.get(avatar_archetype, "Kore")
    style = STYLE_BY_TELL.get(visual_tell, STYLE_BY_TELL["calm"])

    client = get_client()
    response = client.models.generate_content(
        model=get_tts_model(),
        contents=[
            types.Content(
                role="user",
                parts=[
                    types.Part(
                        text=clean_text,
                        speech_metadata=types.SpeechMetadata(style=style),
                    )
                ],
            )
        ],
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=voice_name
                    )
                )
            ),
        ),
    )

    candidates = getattr(response, "candidates", None) or []
    for cand in candidates:
        content = getattr(cand, "content", None)
        parts = getattr(content, "parts", None) or []
        for part in parts:
            inline_data = getattr(part, "inline_data", None)
            if inline_data and getattr(inline_data, "data", None):
                raw = inline_data.data
                if isinstance(raw, (bytes, bytearray)):
                    return wrap_pcm_as_wav(bytes(raw))

    raise RuntimeError("Gemini TTS response contained no audio payload.")
