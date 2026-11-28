"""Unit tests for Phase 5 SSE streaming, lead handoff, subpoena anti-softlock, and React bundle serving."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.suspect_agent import build_suspect_system_instruction
from app.firestore_store import SuspectThreadState
from tests.test_phase4_showstopper import _showstopper_case
from tests.test_phase2 import _Phase2MemoryStore


def _parse_sse(raw_text: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in raw_text.strip().split("\n\n"):
        if not block.strip():
            continue
        ev_name = "message"
        data_str = "{}"
        for line in block.splitlines():
            if line.startswith("event:"):
                ev_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_str = line.split(":", 1)[1].strip()
        events.append((ev_name, json.loads(data_str)))
    return events


def test_lead_handoff_appears_only_while_dependent_is_locked() -> None:
    case = _showstopper_case()
    elena = case.suspects[0]  # s1 unlocks s2 (Julian Vance)
    thread = SuspectThreadState(suspect_id="s1")

    prompt_locked = build_suspect_system_instruction(
        case, elena, thread, unlocked_suspect_ids={"s1"}
    )
    assert "LEAD HANDOFF" in prompt_locked
    assert "Julian Vance" in prompt_locked

    prompt_unlocked = build_suspect_system_instruction(
        case, elena, thread, unlocked_suspect_ids={"s1", "s2"}
    )
    assert "LEAD HANDOFF" not in prompt_unlocked


def test_ask_stream_emits_deltas_complete_unlocks_and_probes() -> None:
    case = _showstopper_case()
    store = _Phase2MemoryStore(case)
    unlocked_ev = ["ev_1", "ev_2"]
    unlocked_sus = ["s1"]

    orig_get_meta = store.get_case_metadata_and_truth

    def _get_meta(cid: str):
        truth, meta = orig_get_meta(cid)
        meta["unlocked_evidence_ids"] = list(unlocked_ev)
        meta["unlocked_suspect_ids"] = list(unlocked_sus)
        return truth, meta

    store.get_case_metadata_and_truth = _get_meta  # type: ignore[method-assign]
    store.unlock_evidence = lambda cid, ids: unlocked_ev.extend(  # type: ignore[attr-defined]
        eid for eid in ids if eid not in unlocked_ev
    )
    store.unlock_suspects = lambda cid, ids: unlocked_sus.extend(  # type: ignore[attr-defined]
        sid for sid in ids if sid not in unlocked_sus
    )

    def _fake_stream_ask(**kwargs):
        on_delta = kwargs["on_delta"]
        on_delta("Check with ")
        on_delta("Julian Vance — he handles the misting valves.")
        return "ix_s1", "Check with Julian Vance — he handles the misting valves."

    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: SimpleNamespace(
                answers={
                    "tell": SimpleNamespace(choice="eye_dart"),
                    "surfaced_lead": SimpleNamespace(choice="no", confidence=0.8),
                }
            )
        )
    )

    with (
        patch("app.main.get_store", return_value=store),
        patch("app.main.ask_suspect_stream", side_effect=_fake_stream_ask),
        patch("app.confrontation.get_beta_client", return_value=fake_beta),
        patch(
            "app.main.generate_tactical_probes",
            return_value=("Her eyes dart toward the boiler corridor.", ["Probe A", "Probe B", "Probe C"]),
        ),
    ):
        client = TestClient(app)
        resp = client.post(
            "/cases/c_sse/suspects/s1/ask/stream",
            json={"question": "Who controls the valves?"},
        )

    assert resp.status_code == 200
    events = _parse_sse(resp.text)
    names = [name for name, _ in events]
    assert names[0] == "delta"
    assert "complete" in names
    assert "probes" in names
    assert names[-1] == "done"

    complete_payload = dict(events)[ "complete" ]
    assert complete_payload["visual_tell"] == "eye_dart"
    assert [s["id"] for s in complete_payload["newly_unlocked_suspects"]] == ["s2"]
    assert dict(events)["probes"]["probes"] == ["Probe A", "Probe B", "Probe C"]


def test_confront_stream_emits_verdict_and_subpoenas_on_lawyer_up() -> None:
    case = _showstopper_case()
    store = _Phase2MemoryStore(case)
    unlocked_ev = ["ev_1", "ev_2"]
    unlocked_sus = ["s1"]

    orig_get_meta = store.get_case_metadata_and_truth

    def _get_meta(cid: str):
        truth, meta = orig_get_meta(cid)
        meta["unlocked_evidence_ids"] = list(unlocked_ev)
        meta["unlocked_suspect_ids"] = list(unlocked_sus)
        return truth, meta

    store.get_case_metadata_and_truth = _get_meta  # type: ignore[method-assign]
    store.unlock_evidence = lambda cid, ids: unlocked_ev.extend(  # type: ignore[attr-defined]
        eid for eid in ids if eid not in unlocked_ev
    )
    store.unlock_suspects = lambda cid, ids: unlocked_sus.extend(  # type: ignore[attr-defined]
        sid for sid in ids if sid not in unlocked_sus
    )
    # Pre-drain s1 down to 1 patience pip so next bad confront triggers lawyer_up + subpoena
    store.threads["s1"] = {
        "last_interaction_id": "ix_0",
        "turn_number": 1,
        "revealed_lie_ids": [],
        "secret_revealed": False,
        "patience_pips": 1,
        "lawyered_up": False,
        "visual_tell": "defensive_glare",
        "in_flight": False,
        "lock_owner": None,
        "lock_expires_at": None,
    }

    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: SimpleNamespace(
                answers={
                    "contradicts": SimpleNamespace(
                        choice="no", confidence=0.88, probabilities={"yes": 0.12, "no": 0.88}
                    ),
                }
            )
        )
    )

    def _fake_stream_confront(**kwargs):
        kwargs["on_delta"]("I'm done talking—call my lawyer.")
        return "ix_c2", "I'm done talking—call my lawyer.", [], False

    with (
        patch("app.main.get_store", return_value=store),
        patch("app.confrontation.get_beta_client", return_value=fake_beta),
        patch("app.main.confront_suspect_stream", side_effect=_fake_stream_confront),
    ):
        client = TestClient(app)
        resp = client.post(
            "/cases/c_sse2/suspects/s1/confront/stream",
            json={
                "pinned_quote": "I never stepped near the misting bench after ten-fifteen, and Julian handles the valves anyway.",
                "evidence_id": "ev_2",
            },
        )

    assert resp.status_code == 200
    events = _parse_sse(resp.text)
    assert events[0][0] == "verdict"
    assert events[0][1]["lawyered_up"] is True
    assert events[0][1]["patience_pips"] == 0

    complete_payload = dict(events)["complete"]
    # Subpoena anti-softlock must release ev_3 (held by s1) AND unlock s2!
    assert [e["id"] for e in complete_payload["newly_unlocked_evidence"]] == ["ev_3"]
    assert "Precinct Subpoena" in complete_payload["newly_unlocked_evidence"][0]["discovery_note"]
    assert [s["id"] for s in complete_payload["newly_unlocked_suspects"]] == ["s2"]
