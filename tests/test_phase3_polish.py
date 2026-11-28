"""Deterministic unit tests for Phase 3 progressive discovery, Turn-0 pinning, tactical probes, and Chief Inspector review."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from google.genai.errors import APIError

from app.case_director import validate_case
from app.main import app
from app.models import MODEL_IDS
from app.schemas import (
    AccuseRequest,
    CaseTruth,
    EvidenceItem,
    SuspectLie,
    SuspectTruth,
    TimelineEvent,
    to_public_case_view,
)
from app.scoring import score_accusation
from scripts.demo_cli import FORBIDDEN_CLIENT_KEYS, _assert_no_ground_truth_leak
from tests.test_milestone1 import _sample_case
from tests.test_phase2 import _Phase2MemoryStore


def _progressive_case() -> CaseTruth:
    return CaseTruth(
        title="Last Call at the Bistro",
        hook_line="A Michelin chef collapses beside a locked wine cellar; three staff members hide the truth.",
        setting="A dimly lit Parisian bistro after closing hours.",
        victim_name="Chef Henri Moreau",
        victim_background="Acclaimed head chef known for ruthless kitchen standards.",
        crime_summary="Chef Moreau was found dead near the wine cellar at 23:15.",
        timeline=[
            TimelineEvent(time="22:30", description="Last diners depart the bistro."),
            TimelineEvent(time="23:15", description="Sous-chef finds Chef Moreau collapsed by the cellar."),
        ],
        recommended_first_suspect_id="s2",
        true_culprit_id="s1",
        motive="Moreau threatened to report s1 for skimming vintage cellar stock.",
        method="Struck Moreau with a cast-iron skillet and staged the cellar door.",
        suspects=[
            SuspectTruth(
                id="s1",
                name="Lucie Laurent",
                role="Sommelier",
                public_bio="Curates the cellar and handles private distributor orders.",
                opening_statement="I locked the cellar at ten-thirty sharp and never touched the kitchen prep counter.",
                avatar_archetype="curator",
                critical_clue_hint="She noticed the cellar padlock key hanging crooked on the wall hook.",
                persona="Cool, crisp, measured under pressure.",
                alibi="Claims she spent 22:30 to 23:15 auditing invoices in the front office.",
                secret="She sold rare bottles off the books.",
                true_knowledge=["Saw Marcus carrying crates near the back alley at 22:45."],
                lies=[
                    SuspectLie(
                        id="s1_lie_1",
                        claim="I locked the cellar at ten-thirty sharp.",
                        truth="Her keycard unlocked the cellar again at 23:04.",
                    ),
                    SuspectLie(
                        id="s1_lie_2",
                        claim="I never touched the kitchen prep counter.",
                        truth="She washed blood off the cast-iron skillet in the prep sink at 23:08.",
                    ),
                ],
                is_guilty=True,
            ),
            SuspectTruth(
                id="s2",
                name="Marcus Bell",
                role="Line Cook",
                public_bio="Works late prep shifts and handles deliveries.",
                opening_statement="I was out back smoking by the alley dumpsters the entire time after closing.",
                avatar_archetype="guard",
                critical_clue_hint="The cast-iron skillet by the stove was placed handle-left and still wet in the sink trap.",
                persona="Blunt, restless, eager to clear his name.",
                alibi="Claims he stayed outside by the dumpsters.",
                secret="He was pocketing leftover truffle oil for a rival pop-up.",
                true_knowledge=["Heard the prep sink faucet run at 23:08."],
                lies=[
                    SuspectLie(
                        id="s2_lie_1",
                        claim="I was out back smoking by the alley dumpsters the entire time.",
                        truth="He slipped into the pantry to stash two bottles of truffle oil.",
                    )
                ],
                is_guilty=False,
            ),
            SuspectTruth(
                id="s3",
                name="Claire Deneuve",
                role="Pastry Chef",
                public_bio="Prepares morning doughs and desserts before midnight.",
                opening_statement="I stayed at the pastry marble station kneading brioche until eleven-fifteen.",
                avatar_archetype="artist",
                critical_clue_hint="The prep sink drain trap held crushed cellar wax.",
                persona="Quiet, observant, anxious.",
                alibi="Working at the pastry marble station.",
                secret="She was interviewing at another restaurant.",
                true_knowledge=["Saw Lucie hurry past the pastry pass at 23:09."],
                lies=[],
                is_guilty=False,
            ),
        ],
        evidence=[
            EvidenceItem(
                id="ev_1",
                title="Alley Motion Sensor Log",
                description="Back-alley camera triggered zero motion between 22:40 and 23:20, while the pantry latch opened at 22:55.",
                found_at="Security tablet",
                category="digital",
                initially_unlocked=True,
                contradicts_suspect_id="s2",
                contradicts_lie_id="s2_lie_1",
            ),
            EvidenceItem(
                id="ev_2",
                title="Cellar Keycard Audit",
                description="Sommelier keycard #02 reopened the wine cellar at 23:04.",
                found_at="Cellar door reader",
                category="access",
                initially_unlocked=True,
                contradicts_suspect_id="s1",
                contradicts_lie_id="s1_lie_1",
            ),
            EvidenceItem(
                id="ev_3",
                title="Bistro Closing Sheet",
                description="Signed shift roster listing all three staff still on premises at 22:45.",
                found_at="Host stand",
                category="document",
                initially_unlocked=True,
                contradicts_suspect_id=None,
                contradicts_lie_id=None,
            ),
            EvidenceItem(
                id="ev_4",
                title="Damp Skillet & Sink Trap Wax",
                description="Heavy cast-iron skillet placed handle-left with cellar sealing wax inside the prep sink drain.",
                found_at="Prep sink",
                category="weapon",
                initially_unlocked=False,
                unlocked_by_suspect_id="s2",
                discovery_note="Marcus revealed how the skillet was washed and positioned in the prep sink!",
                contradicts_suspect_id="s1",
                contradicts_lie_id="s1_lie_2",
            ),
            EvidenceItem(
                id="ev_5",
                title="Torn Invoice Slip",
                description="Crumpled distributor invoice missing three reserve bottles.",
                found_at="Front office bin",
                category="document",
                initially_unlocked=False,
                unlocked_by_suspect_id="s3",
                discovery_note="Claire pointed out the torn cellar invoice behind the counter.",
                contradicts_suspect_id=None,
                contradicts_lie_id=None,
            ),
        ],
    )


def test_progressive_validation_and_backward_compatibility() -> None:
    # Old Milestone 1 sample case remains valid when require_progressive=False
    assert validate_case(_sample_case()) == []

    prog = _progressive_case()
    assert validate_case(prog, require_progressive=True) == []

    # Reject progressive case if guilty culprit is marked as recommended_first_suspect_id
    bad_rec = _progressive_case()
    bad_rec.recommended_first_suspect_id = "s1"
    assert any("innocent starter witness" in e for e in validate_case(bad_rec, require_progressive=True))

    # Reject progressive case if no locked clue contradicts guilty culprit
    no_locked_culprit = _progressive_case()
    no_locked_culprit.evidence[3].initially_unlocked = True
    no_locked_culprit.evidence[3].unlocked_by_suspect_id = None
    assert any("locked crucial clue" in e for e in validate_case(no_locked_culprit, require_progressive=True))


def test_public_case_view_filters_locked_clues_with_zero_leaks() -> None:
    case = _progressive_case()
    public_view = to_public_case_view("case_prog", case)
    dump = public_view.model_dump()

    _assert_no_ground_truth_leak(dump)
    for key in FORBIDDEN_CLIENT_KEYS:
        assert key not in dump

    unlocked_ids = {e.id for e in public_view.evidence}
    assert unlocked_ids == {"ev_1", "ev_2", "ev_3"}
    assert "ev_4" not in unlocked_ids
    assert "ev_5" not in unlocked_ids
    assert public_view.total_evidence_count == 5
    assert len(public_view.locked_leads) == 2

    serialized = str(dump)
    assert "Damp Skillet" not in serialized
    assert "cast-iron skillet" not in serialized
    assert "skimming vintage" not in serialized


def test_turn0_opening_statement_confront_and_progressive_unlock_flow() -> None:
    case = _progressive_case()
    store = _Phase2MemoryStore(case)
    unlocked_tracker: list[str] = ["ev_1", "ev_2", "ev_3"]

    orig_get_meta = store.get_case_metadata_and_truth

    def _get_meta(cid: str):
        truth, meta = orig_get_meta(cid)
        meta["unlocked_evidence_ids"] = list(unlocked_tracker)
        return truth, meta

    store.get_case_metadata_and_truth = _get_meta  # type: ignore[method-assign]
    store.unlock_evidence = lambda cid, ids: unlocked_tracker.extend(  # type: ignore[attr-defined]
        eid for eid in ids if eid not in unlocked_tracker
    )

    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: SimpleNamespace(
                answers={
                    "contradicts": SimpleNamespace(
                        choice="yes", confidence=0.92, probabilities={"yes": 0.92, "no": 0.08}
                    ),
                    "quote_relevant": SimpleNamespace(
                        choice="yes", confidence=0.90, probabilities={"yes": 0.90, "no": 0.10}
                    ),
                    "surfaced_lead": SimpleNamespace(
                        choice="no", confidence=0.80, probabilities={"yes": 0.20, "no": 0.80}
                    ),
                    "reasoning": SimpleNamespace(score=3.0),
                }
            )
        )
    )

    with (
        patch("app.main.get_store", return_value=store),
        patch("app.main.ask_suspect", return_value=("ix_a", "I stayed out back by the alley the whole time.")),
        patch("app.confrontation.get_beta_client", return_value=fake_beta),
        patch("app.scoring.get_beta_client", return_value=fake_beta),
        patch(
            "app.suspect_agent._run_interaction_turn",
            return_value=("ix_c1", "Fine! I slipped into the pantry for truffle oil, nothing more!"),
        ),
    ):
        client = TestClient(app)

        # Locked clue cannot be cited before discovery
        locked_confront = client.post(
            "/cases/c_prog/suspects/s1/confront",
            json={
                "pinned_quote": "I never touched the kitchen prep counter.",
                "evidence_id": "ev_4",
            },
        )
        assert locked_confront.status_code == 400

        # Pin a quote straight from Marcus's Turn-0 opening_statement (0 chat turns!)
        turn0_confront = client.post(
            "/cases/c_prog/suspects/s2/confront",
            json={
                "pinned_quote": "I was out back smoking by the alley dumpsters the entire time after closing.",
                "evidence_id": "ev_1",
            },
        )
        assert turn0_confront.status_code == 200
        confront_json = turn0_confront.json()
        assert confront_json["outcome"] == "cracked"
        # Cracking s2 immediately unlocks s2's locked crucial clue ev_4!
        assert [e["id"] for e in confront_json["newly_unlocked_evidence"]] == ["ev_4"]
        assert "ev_4" in unlocked_tracker

        # Asking Claire (s3) twice unlocks her locked clue ev_5 at Turn 2
        r1 = client.post("/cases/c_prog/suspects/s3/ask", json={"question": "What did you see?"})
        assert r1.status_code == 200
        assert r1.json()["newly_unlocked_evidence"] == []

        r2 = client.post("/cases/c_prog/suspects/s3/ask", json={"question": "Check the office?"})
        assert r2.status_code == 200
        assert [e["id"] for e in r2.json()["newly_unlocked_evidence"]] == ["ev_5"]


def test_tactical_probes_endpoint_and_chief_review_fallback() -> None:
    case = _progressive_case()
    store = _Phase2MemoryStore(case)

    fake_flash_lite = SimpleNamespace(
        models=SimpleNamespace(
            generate_content=lambda **kw: SimpleNamespace(
                parsed={
                    "demeanor_tell": "She taps her pen nervously against the ledger.",
                    "probes": [
                        "Who else had a cellar keycard after ten-thirty?",
                        "Did you step near the prep sink at all?",
                        "Why were invoices missing from the front office?",
                    ],
                },
                text=None,
            )
        )
    )

    with (
        patch("app.main.get_store", return_value=store),
        patch("app.tactical_ai.get_client", return_value=fake_flash_lite),
    ):
        client = TestClient(app)
        probes_resp = client.get("/cases/c_prog/suspects/s1/probes")
        assert probes_resp.status_code == 200
        payload = probes_resp.json()
        assert "taps her pen" in payload["demeanor_tell"]
        assert len(payload["probes"]) == 3

    # Verify Chief Inspector review tries gemini-4-carbon first and falls back to gemini-4-neon on APIError
    called_models: list[str] = []

    def _mock_generate_content(**kwargs):
        called_models.append(kwargs["model"])
        if kwargs["model"] == MODEL_IDS["frontier_deep"]:
            raise APIError(403, {"error": {"message": "No Carbon access"}})
        return SimpleNamespace(
            parsed={"review": "Sharp detective work linking the cellar keycard to the washed skillet."},
            text=None,
        )

    fake_beta = SimpleNamespace(
        decisions=SimpleNamespace(
            create=lambda **kw: SimpleNamespace(
                answers={"reasoning": SimpleNamespace(score=3.0)}
            )
        )
    )
    fake_client = SimpleNamespace(
        models=SimpleNamespace(generate_content=_mock_generate_content)
    )

    with (
        patch("app.scoring.get_beta_client", return_value=fake_beta),
        patch("app.scoring.get_client", return_value=fake_client),
    ):
        report = score_accusation(
            "c_prog",
            case,
            AccuseRequest(
                suspect_id="s1",
                evidence_ids=["ev_2", "ev_4"],
                motive_theory="Lucie struck Moreau with the skillet to hide cellar theft.",
            ),
            include_chief_review=True,
        )

    assert called_models == [MODEL_IDS["frontier_deep"], MODEL_IDS["frontier_fast"]]
    assert report.detective_rank == "Chief Inspector"
    assert "Sharp detective work" in report.chief_inspector_review
