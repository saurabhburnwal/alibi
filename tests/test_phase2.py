"""Deterministic unit tests for Phase 2 confrontation, scoring, case locking, and API routes."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.confrontation import evaluate_confrontation, verify_quote_in_turns
from app.firestore_store import CaseClosedError, SuspectThreadState, ThreadBusyError
from app.main import app
from app.schemas import AccuseRequest
from app.scoring import score_accusation
from app.suspect_agent import confront_suspect
from tests.test_milestone1 import _sample_case


def _fake_choice_response(
    contradicts_choice: str,
    contradicts_conf: float,
    rel_choice: str = "yes",
    rel_conf: float = 0.9,
):
    yes_prob = contradicts_conf if contradicts_choice == "yes" else 1.0 - contradicts_conf
    return SimpleNamespace(
        answers={
            "contradicts": SimpleNamespace(
                choice=contradicts_choice,
                confidence=contradicts_conf,
                probabilities={"yes": yes_prob, "no": 1.0 - yes_prob},
            ),
            "quote_relevant": SimpleNamespace(
                choice=rel_choice,
                confidence=rel_conf,
                probabilities={"yes": rel_conf, "no": 1.0 - rel_conf},
            ),
        }
    )


def test_verify_quote_in_turns_accepts_verbatim_and_rejects_fabricated() -> None:
    turns = [
        {
            "turn_number": 1,
            "reply": "I never entered the tea prep room all evening. Check the corridor cameras if you doubt me.",
        }
    ]
    assert (
        verify_quote_in_turns("I never entered the   tea prep room all evening.", turns)
        == "I never entered the   tea prep room all evening."
    )
    with pytest.raises(ValueError, match="does not match"):
        verify_quote_in_turns("I poisoned the chamomile tea myself.", turns)


def test_evaluate_confrontation_high_and_low_confidence() -> None:
    case = _sample_case()
    clara = case.suspects[0]
    ev_1 = case.evidence[0]  # linked to s1 / s1_lie_1

    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: _fake_choice_response("yes", 0.88, "yes", 0.92)
        )
    )
    with patch("app.confrontation.get_beta_client", return_value=fake_beta):
        cracked, conf, target_lie = evaluate_confrontation(
            clara, ev_1, "I never entered the tea prep room all evening."
        )
    assert cracked is True
    assert conf == 0.88
    assert target_lie is not None and target_lie.id == "s1_lie_1"

    low_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: _fake_choice_response("yes", 0.42, "yes", 0.92)
        )
    )
    with patch("app.confrontation.get_beta_client", return_value=low_beta):
        cracked_low, conf_low, _ = evaluate_confrontation(
            clara, ev_1, "I never entered the tea prep room all evening."
        )
    assert cracked_low is False
    assert conf_low == 0.42


def test_evaluate_confrontation_rejects_clue_for_different_suspect() -> None:
    case = _sample_case()
    clara = case.suspects[0]  # s1
    ev_3 = case.evidence[2]   # linked to s2 (Marcus), NOT Clara

    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: _fake_choice_response("yes", 0.95)
        )
    )
    with patch("app.confrontation.get_beta_client", return_value=fake_beta):
        cracked, _, target_lie = evaluate_confrontation(
            clara, ev_3, "I never left the atrium podium."
        )
    assert cracked is False
    assert target_lie is None


def test_innocent_suspect_cracked_reveals_personal_secret() -> None:
    case = _sample_case()
    marcus = case.suspects[1]  # innocent, 1 lie
    ev_3 = case.evidence[2]    # linked to s2_lie_1
    thread = SuspectThreadState(suspect_id="s2", last_interaction_id="ix_1", turn_number=1)

    with patch(
        "app.suspect_agent._run_interaction_turn",
        return_value=("ix_2", "Fine, I was in the coatroom checking debt notices, not on the terrace!"),
    ):
        ix_id, reply, updated_lies, secret_revealed = confront_suspect(
            case_truth=case,
            suspect=marcus,
            thread=thread,
            pinned_quote="I was arguing with my broker on the terrace.",
            evidence=ev_3,
            cracked=True,
            target_lie=marcus.lies[0],
            detective_name="Det. Nora Vance",
        )

    assert ix_id == "ix_2"
    assert "coatroom" in reply
    assert updated_lies == ["s2_lie_1"]
    assert secret_revealed is True


def test_score_accusation_breaks_down_proved_and_missed_clues() -> None:
    case = _sample_case()
    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: SimpleNamespace(
                answers={"reasoning": SimpleNamespace(score=2.8)}
            )
        )
    )
    req = AccuseRequest(
        suspect_id="s1",
        evidence_ids=["ev_1", "ev_3", "ev_4"],  # 1 guilty hit, 1 innocent lie, 1 contextual; missed ev_2
        motive_theory="Clara forged orchid certificates and laced Dr. Vale's tea in the prep room.",
        detective_name="Det. Nora Vance",
    )

    with patch("app.scoring.get_beta_client", return_value=fake_beta):
        report = score_accusation("case_1", case, req)

    assert report.correct_culprit is True
    assert report.culprit_score == 45
    assert report.evidence_score == 15  # round(30 * 1/2) + max(0, 10 - 5*2)
    assert report.reasoning_score == 14
    assert report.total_score == 74
    assert [c.category for c in report.clues_proved] == [
        "proved_culprit_lie",
        "exposed_innocent_secret",
        "contextual_clue",
    ]
    assert [m.evidence_id for m in report.clues_missed] == ["ev_2"]
    assert report.detective_name == "Det. Nora Vance"


def test_score_accusation_wrong_culprit_caps_reasoning() -> None:
    case = _sample_case()
    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: SimpleNamespace(
                answers={"reasoning": SimpleNamespace(score=2.5)}
            )
        )
    )
    req = AccuseRequest(
        suspect_id="s2",
        evidence_ids=["ev_3"],
        motive_theory="Marcus killed him over debts.",
    )
    with patch("app.scoring.get_beta_client", return_value=fake_beta):
        report = score_accusation("case_2", case, req, default_detective_name="Det. Vance")

    assert report.correct_culprit is False
    assert report.culprit_score == 0
    assert report.reasoning_score <= 5
    assert "WRONGFUL ACCUSATION" in report.verdict_banner
    assert {m.evidence_id for m in report.clues_missed} == {"ev_1", "ev_2"}


class _Phase2MemoryStore:
    def __init__(self, truth) -> None:
        self.truth = truth
        self.meta = {"detective_name": "Det. Nora Vance", "generation_ms": 1234, "closed": False}
        self.threads: dict[str, dict[str, Any]] = {}
        self.turns: dict[str, list[dict[str, Any]]] = {s.id: [] for s in truth.suspects}
        self.accusation = None

    def get_case_metadata_and_truth(self, case_id: str):
        return self.truth, dict(self.meta)

    def list_suspect_turns(self, case_id: str, suspect_id: str):
        return list(self.turns.get(suspect_id, []))

    def acquire_suspect_thread(self, case_id: str, suspect_id: str, lock_owner: str, lease_seconds: int = 90):
        rec = self.threads.setdefault(
            suspect_id,
            {
                "last_interaction_id": None,
                "turn_number": 0,
                "revealed_lie_ids": [],
                "secret_revealed": False,
                "in_flight": False,
                "lock_owner": None,
                "lock_expires_at": None,
            },
        )
        now = datetime.now(timezone.utc)
        if rec["in_flight"] and rec["lock_expires_at"] and rec["lock_expires_at"] > now:
            raise ThreadBusyError("busy")
        rec["in_flight"] = True
        rec["lock_owner"] = lock_owner
        rec["lock_expires_at"] = now + timedelta(seconds=lease_seconds)
        return SuspectThreadState(
            suspect_id=suspect_id,
            last_interaction_id=rec["last_interaction_id"],
            turn_number=rec["turn_number"],
            revealed_lie_ids=list(rec["revealed_lie_ids"]),
            secret_revealed=rec["secret_revealed"],
            patience_pips=int(rec.get("patience_pips", 2)),
            lawyered_up=bool(rec.get("lawyered_up", False)),
            visual_tell=str(rec.get("visual_tell") or "calm"),
        )

    def commit_suspect_thread(
        self,
        case_id: str,
        suspect_id: str,
        lock_owner: str,
        expected_turn: int,
        new_interaction_id: str,
        question: str | None,
        reply: str,
        **kwargs,
    ) -> int:
        rec = self.threads[suspect_id]
        next_turn = expected_turn + 1
        rec["last_interaction_id"] = new_interaction_id
        rec["turn_number"] = next_turn
        rec["in_flight"] = False
        rec["lock_owner"] = None
        rec["lock_expires_at"] = None
        if kwargs.get("revealed_lie_ids") is not None:
            rec["revealed_lie_ids"] = list(kwargs["revealed_lie_ids"])
        if kwargs.get("secret_revealed") is not None:
            rec["secret_revealed"] = bool(kwargs["secret_revealed"])
        if kwargs.get("patience_pips") is not None:
            rec["patience_pips"] = int(kwargs["patience_pips"])
        if kwargs.get("lawyered_up") is not None:
            rec["lawyered_up"] = bool(kwargs["lawyered_up"])
        if kwargs.get("visual_tell") is not None:
            rec["visual_tell"] = kwargs["visual_tell"]
        turn_doc = {
            "turn_number": next_turn,
            "entry_type": kwargs.get("entry_type", "ask"),
            "question": question,
            "reply": reply,
            "pinned_quote": kwargs.get("pinned_quote"),
            "evidence_id": kwargs.get("evidence_id"),
            "evidence_title": kwargs.get("evidence_title"),
            "outcome": kwargs.get("outcome"),
            "decision_confidence": kwargs.get("decision_confidence"),
            "visual_tell": kwargs.get("visual_tell"),
            "trap_type": kwargs.get("trap_type"),
        }
        self.turns[suspect_id].append(turn_doc)
        return next_turn

    def release_suspect_thread(self, case_id: str, suspect_id: str, lock_owner: str) -> None:
        rec = self.threads.get(suspect_id)
        if rec and rec["lock_owner"] == lock_owner:
            rec["in_flight"] = False
            rec["lock_owner"] = None

    def close_case_with_accusation(self, case_id: str, report_data: dict[str, Any]) -> None:
        if self.meta["closed"]:
            raise CaseClosedError("already closed")
        self.meta["closed"] = True
        self.accusation = report_data


def test_full_api_round_and_case_lock_after_accuse() -> None:
    case = _sample_case()
    fake_store = _Phase2MemoryStore(case)
    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: SimpleNamespace(
                answers={
                    "contradicts": SimpleNamespace(
                        choice="yes", confidence=0.91, probabilities={"yes": 0.91, "no": 0.09}
                    ),
                    "quote_relevant": SimpleNamespace(
                        choice="yes", confidence=0.89, probabilities={"yes": 0.89, "no": 0.11}
                    ),
                    "reasoning": SimpleNamespace(score=3.0),
                }
            )
        )
    )

    with (
        patch("app.main.get_store", return_value=fake_store),
        patch("app.main.ask_suspect", return_value=("ix_1", "I never entered the tea prep room all evening.")),
        patch("app.confrontation.get_beta_client", return_value=fake_beta),
        patch("app.scoring.get_beta_client", return_value=fake_beta),
        patch(
            "app.suspect_agent._run_interaction_turn",
            return_value=("ix_2", "Alright, I stepped inside the prep room, though only briefly!"),
        ),
    ):
        client = TestClient(app)
        home = client.get("/")
        assert home.status_code == 200
        assert "ALIBI" in home.text

        ask_resp = client.post(
            "/cases/c1/suspects/s1/ask",
            json={"question": "Did you enter the prep room?"},
        )
        assert ask_resp.status_code == 200

        confront_resp = client.post(
            "/cases/c1/suspects/s1/confront",
            json={
                "pinned_quote": "I never entered the tea prep room all evening.",
                "evidence_id": "ev_1",
            },
        )
        assert confront_resp.status_code == 200
        assert confront_resp.json()["outcome"] == "cracked"

        session_resp = client.get("/cases/c1")
        assert session_resp.status_code == 200
        assert len(session_resp.json()["transcripts"]["s1"]) == 2

        accuse_resp = client.post(
            "/cases/c1/accuse",
            json={
                "suspect_id": "s1",
                "evidence_ids": ["ev_1", "ev_2"],
                "motive_theory": "She forged orchid certificates and poisoned the tea.",
            },
        )
        assert accuse_resp.status_code == 200
        assert accuse_resp.json()["total_score"] == 100

        # Case is now sealed: ask, confront, and second accuse must all return 409
        assert client.post("/cases/c1/suspects/s1/ask", json={"question": "More?"}).status_code == 409
        assert (
            client.post(
                "/cases/c1/suspects/s1/confront",
                json={"pinned_quote": "I never entered the tea prep room all evening.", "evidence_id": "ev_1"},
            ).status_code
            == 409
        )
        assert (
            client.post(
                "/cases/c1/accuse",
                json={"suspect_id": "s1", "evidence_ids": ["ev_1"]},
            ).status_code
            == 409
        )
