"""Unit tests for world-building leak guards, full graph reachability, multi-lie progression, and Lyria models."""

from __future__ import annotations

import pytest

from app.case_director import validate_case
from app.firestore_store import SuspectThreadState
from app.models import MODEL_IDS, get_case_director_model, get_music_model
from app.suspect_agent import build_suspect_system_instruction
from tests.test_phase4_showstopper import _showstopper_case


def test_validate_case_rejects_duplicate_names_and_verbatim_method_leak() -> None:
    dup = _showstopper_case()
    dup.suspects[2].name = dup.suspects[0].name
    dup_errors = validate_case(dup, require_progressive=True, require_chair_unlock=True)
    assert any("distinct full name" in e for e in dup_errors)

    leaked = _showstopper_case()
    leaked.crime_summary = (
        f"Sterling collapsed at 23:00. {leaked.unreleased_method_detail}"
    )
    leak_errors = validate_case(leaked, require_progressive=True, require_chair_unlock=True)
    assert any("NOT leak unreleased_method_detail" in e for e in leak_errors)


def test_culprit_prompt_rotates_from_guilty_knowledge_to_cover_claim() -> None:
    case = _showstopper_case()
    culprit = case.suspects[1]  # s2 (Julian Vance, guilty with 2 lies)

    # Turn 2 (thread.turn_number == 1 before commit): weaves guilty_knowledge slip
    t1_state = SuspectThreadState(suspect_id="s2", turn_number=1)
    p_turn2 = build_suspect_system_instruction(case, culprit, t1_state)
    assert "DEFENSIVE SLIP-UP TO WEAVE IN" in p_turn2
    assert culprit.lies[0].claim in p_turn2

    # Turn 3 (thread.turn_number == 2 before commit): shifts to defending physical cover claim (lie 2)
    t2_state = SuspectThreadState(suspect_id="s2", turn_number=2)
    p_turn3 = build_suspect_system_instruction(case, culprit, t2_state)
    assert "COVER CLAIM TO DEFEND CLEARLY" in p_turn3
    assert culprit.lies[1].claim in p_turn3

    # If guilty_knowledge lie is already cracked on Turn 2, defends remaining lie immediately
    cracked_gk = SuspectThreadState(
        suspect_id="s2",
        turn_number=1,
        revealed_lie_ids=["s2_lie_1"],
    )
    p_after_crack = build_suspect_system_instruction(case, culprit, cracked_gk)
    assert "COVER CLAIM TO DEFEND CLEARLY" in p_after_crack
    assert culprit.lies[1].claim in p_after_crack


def test_music_models_registered_and_blocked_from_director_override(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert MODEL_IDS["music_song"] == "lyria-3.5"
    assert MODEL_IDS["music_loop"] == "lyria-3-clip-preview"
    assert get_music_model() == "lyria-3-clip-preview"

    monkeypatch.setenv("ALIBI_CASE_MODEL", "lyria-3.5")
    with pytest.raises(ValueError, match="Music model"):
        get_case_director_model()
