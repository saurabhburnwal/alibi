"""Deterministic unit tests for Milestone 1 validation, secret isolation, model config, and concurrency."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.case_director import validate_case
from app.firestore_store import SuspectThreadState, ThreadBusyError
from app.main import app
from app.models import MODEL_IDS, get_case_director_model
from app.schemas import (
    CaseTruth,
    EvidenceItem,
    SuspectLie,
    SuspectTruth,
    TimelineEvent,
    to_public_case_view,
)
from app.suspect_agent import build_suspect_system_instruction


def _sample_case() -> CaseTruth:
    return CaseTruth(
        title="Midnight at the Conservatory",
        setting="A glass botanical conservatory during a winter gala.",
        victim_name="Dr. Arthur Vale",
        victim_background="Renowned botanist and conservatory director.",
        crime_summary="Dr. Vale was found dead in the orchid wing at 21:30.",
        timeline=[
            TimelineEvent(time="20:30", description="Gala toast concludes in the atrium."),
            TimelineEvent(time="21:30", description="Body discovered in the orchid wing."),
        ],
        true_culprit_id="s1",
        motive="Victim discovered s1 was forging rare specimen certificates.",
        method="Poisoned the victim's chamomile tea in the prep room.",
        suspects=[
            SuspectTruth(
                id="s1",
                name="Clara Vance",
                role="Head Curator",
                public_bio="Managed the conservatory catalog for ten years.",
                persona="Composed, precise, subtly defensive.",
                alibi="Claims she never left the atrium podium between 20:45 and 21:30.",
                secret="She secretly sold three forged orchid certificates to a collector.",
                true_knowledge=["Saw Marcus carrying a ledger near the east door at 20:50."],
                lies=[
                    SuspectLie(
                        id="s1_lie_1",
                        claim="I never entered the tea prep room all evening.",
                        truth="She slipped into the prep room at 21:05 to lace the tea.",
                    ),
                    SuspectLie(
                        id="s1_lie_2",
                        claim="My greenhouse keycard has been lost since Tuesday.",
                        truth="She used her keycard on the orchid wing door at 21:10.",
                    ),
                ],
                is_guilty=True,
            ),
            SuspectTruth(
                id="s2",
                name="Marcus Holt",
                role="Financial Donor",
                public_bio="Major benefactor funding the north wing renovation.",
                persona="Blunt, impatient, protective of his reputation.",
                alibi="Claims he was taking an urgent phone call on the terrace.",
                secret="His company is facing quiet insolvency.",
                true_knowledge=["Heard the orchid wing latch click around 21:10."],
                lies=[
                    SuspectLie(
                        id="s2_lie_1",
                        claim="I was arguing with my broker on the terrace.",
                        truth="He was reviewing debt notices alone in the coatroom.",
                    )
                ],
                is_guilty=False,
            ),
            SuspectTruth(
                id="s3",
                name="Nadia Chen",
                role="Night Botanist",
                public_bio="Oversees climate controls and rare plant propagation.",
                persona="Quiet, observant, nervous around authority.",
                alibi="Monitoring humidity gauges in the fern room.",
                secret="She had been taking cuttings home to start her own nursery.",
                true_knowledge=["Smelled bitter almonds near the prep room sink at 21:20."],
                lies=[],
                is_guilty=False,
            ),
        ],
        evidence=[
            EvidenceItem(
                id="ev_1",
                title="Prep Room Apron Thread",
                description="A silver thread matching a curator's blazer cuff caught on the kettle handle.",
                found_at="Tea prep room",
                contradicts_suspect_id="s1",
                contradicts_lie_id="s1_lie_1",
            ),
            EvidenceItem(
                id="ev_2",
                title="Orchid Wing Access Log",
                description="Badge #04 unlocked the orchid wing interior door at 21:10.",
                found_at="Security console",
                contradicts_suspect_id="s1",
                contradicts_lie_id="s1_lie_2",
            ),
            EvidenceItem(
                id="ev_3",
                title="Coatroom Phone Signal Drop",
                description="Cellular logs show Marcus's phone lost terrace signal and connected to the coatroom repeater.",
                found_at="Network log",
                contradicts_suspect_id="s2",
                contradicts_lie_id="s2_lie_1",
            ),
            EvidenceItem(
                id="ev_4",
                title="Cracked Teacup",
                description="Porcelain cup with pale sediment near Dr. Vale's desk.",
                found_at="Orchid wing desk",
                contradicts_suspect_id=None,
                contradicts_lie_id=None,
            ),
            EvidenceItem(
                id="ev_5",
                title="Winter Gala Guest List",
                description="Printed roster confirming all three staff and donors signed in by 19:45.",
                found_at="Atrium desk",
                contradicts_suspect_id=None,
                contradicts_lie_id=None,
            ),
        ],
    )


def test_validate_case_accepts_valid_case() -> None:
    assert validate_case(_sample_case()) == []


def test_validate_case_rejects_cross_suspect_lie_ownership() -> None:
    case = _sample_case()
    # Point ev_3 at suspect s2, but reference a lie owned by s1!
    case.evidence[2].contradicts_suspect_id = "s2"
    case.evidence[2].contradicts_lie_id = "s1_lie_1"
    errors = validate_case(case)
    assert any("NOT owned by suspect 's2'" in err for err in errors)


def test_validate_case_rejects_uncovered_guilty_lie() -> None:
    case = _sample_case()
    case.evidence[1].contradicts_suspect_id = None
    case.evidence[1].contradicts_lie_id = None
    errors = validate_case(case)
    assert any("s1_lie_2" in err and "no supporting contradicting evidence" in err for err in errors)


def test_validate_case_rejects_multiple_guilty_suspects() -> None:
    case = _sample_case()
    case.suspects[1].is_guilty = True
    errors = validate_case(case)
    assert any("Exactly one suspect" in err for err in errors)


def test_public_case_view_strips_all_ground_truth() -> None:
    case = _sample_case()
    public_dict = to_public_case_view("case123", case).model_dump()
    serialized = str(public_dict)
    assert "true_culprit_id" not in public_dict
    assert "motive" not in public_dict
    assert "method" not in public_dict
    assert "forged orchid certificates" not in serialized
    assert "lace the tea" not in serialized
    assert "contradicts_suspect_id" not in serialized
    assert "is_guilty" not in serialized


def test_suspect_prompt_omits_unrevealed_secrets_and_other_suspects_secrets() -> None:
    case = _sample_case()
    clara = case.suspects[0]
    thread = SuspectThreadState(suspect_id="s1")
    prompt = build_suspect_system_instruction(case, clara, thread)

    # Contains her cover story and safe firsthand knowledge
    assert clara.alibi in prompt
    assert clara.lies[0].claim in prompt
    assert clara.true_knowledge[0] in prompt

    # Does NOT contain her unrevealed secret, lie truths, motive, method, or others' secrets
    assert clara.secret not in prompt
    assert clara.lies[0].truth not in prompt
    assert clara.lies[1].truth not in prompt
    assert case.motive not in prompt
    assert case.method not in prompt
    assert case.suspects[1].secret not in prompt
    assert case.suspects[2].secret not in prompt


def test_suspect_prompt_includes_only_explicitly_revealed_lie_truth() -> None:
    case = _sample_case()
    clara = case.suspects[0]
    thread = SuspectThreadState(
        suspect_id="s1",
        revealed_lie_ids=["s1_lie_1"],
        secret_revealed=False,
    )
    prompt = build_suspect_system_instruction(case, clara, thread)
    assert clara.lies[0].truth in prompt
    assert clara.lies[1].truth not in prompt
    assert clara.secret not in prompt


def test_case_model_config_defaults_to_neon_and_supports_hydrogen(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ALIBI_CASE_MODEL", raising=False)
    assert get_case_director_model() == MODEL_IDS["frontier_fast"] == "gemini-4-neon"

    monkeypatch.setenv("ALIBI_CASE_MODEL", "gemini-4-hydrogen")
    assert get_case_director_model() == "gemini-4-hydrogen"

    monkeypatch.setenv("ALIBI_CASE_MODEL", "fast_workhorse")
    assert get_case_director_model() == "gemini-4-hydrogen"


class _InMemoryStore:
    """Fake store implementing the exact transactional lease contract to test concurrent asks."""

    def __init__(self, truth: CaseTruth) -> None:
        self.truth = truth
        self.threads: dict[str, dict[str, Any]] = {}
        self.commit_history: list[tuple[str, int, str]] = []

    def get_case_truth(self, case_id: str) -> CaseTruth:
        return self.truth

    def acquire_suspect_thread(
        self,
        case_id: str,
        suspect_id: str,
        lock_owner: str,
        lease_seconds: int = 90,
    ) -> SuspectThreadState:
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
        )

    def commit_suspect_thread(
        self,
        case_id: str,
        suspect_id: str,
        lock_owner: str,
        expected_turn: int,
        new_interaction_id: str,
        question: str,
        reply: str,
    ) -> int:
        rec = self.threads[suspect_id]
        if rec["lock_owner"] != lock_owner or rec["turn_number"] != expected_turn:
            raise ThreadBusyError("concurrent modification")
        rec["last_interaction_id"] = new_interaction_id
        rec["turn_number"] = expected_turn + 1
        rec["in_flight"] = False
        rec["lock_owner"] = None
        rec["lock_expires_at"] = None
        self.commit_history.append((suspect_id, rec["turn_number"], new_interaction_id))
        return rec["turn_number"]

    def release_suspect_thread(self, case_id: str, suspect_id: str, lock_owner: str) -> None:
        rec = self.threads.get(suspect_id)
        if rec and rec["lock_owner"] == lock_owner:
            rec["in_flight"] = False
            rec["lock_owner"] = None
            rec["lock_expires_at"] = None


def test_concurrent_asks_serialize_without_overwriting_thread() -> None:
    import httpx

    case = _sample_case()
    fake_store = _InMemoryStore(case)
    seen_prev_ids: list[Any] = []

    def _fake_ask(case_truth, suspect, thread, question):
        import time

        seen_prev_ids.append(thread.last_interaction_id)
        time.sleep(0.05)
        next_id = f"ix_{thread.turn_number + 1}"
        return next_id, f"Answer to: {question}"

    async def _run_concurrent():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await asyncio.gather(
                client.post("/cases/c1/suspects/s1/ask", json={"question": "First?"}),
                client.post("/cases/c1/suspects/s1/ask", json={"question": "Second?"}),
            )

    with (
        patch("app.main.get_store", return_value=fake_store),
        patch("app.main.ask_suspect", side_effect=_fake_ask),
    ):
        r1, r2 = asyncio.run(_run_concurrent())

    assert r1.status_code == 200
    assert r2.status_code == 200
    turns = sorted([r1.json()["turn_number"], r2.json()["turn_number"]])
    assert turns == [1, 2]
    assert seen_prev_ids == [None, "ix_1"]
    assert fake_store.threads["s1"]["last_interaction_id"] == "ix_2"


def test_cross_instance_busy_thread_returns_409() -> None:
    case = _sample_case()
    fake_store = _InMemoryStore(case)
    # Simulate another Cloud Run instance holding the Firestore lease
    fake_store.acquire_suspect_thread("c1", "s1", lock_owner="other_instance")

    with patch("app.main.get_store", return_value=fake_store):
        client = TestClient(app)
        resp = client.post("/cases/c1/suspects/s1/ask", json={"question": "Where were you?"})

    assert resp.status_code == 409
