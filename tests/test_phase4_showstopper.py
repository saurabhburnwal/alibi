"""Deterministic unit tests for Phase 4: One-Suspect-in-Chair, Guilty Knowledge Traps, Lawyer-Up Strikes, and Gemini TTS."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.case_director import validate_case
from app.main import app
from app.schemas import (
    CaseTruth,
    EvidenceItem,
    SuspectLie,
    SuspectTruth,
    TimelineEvent,
    to_public_case_view,
)
from app.tts_service import synthesize_suspect_speech, wrap_pcm_as_wav
from scripts.demo_cli import FORBIDDEN_CLIENT_KEYS, _assert_no_ground_truth_leak
from tests.test_phase2 import _Phase2MemoryStore


def _showstopper_case() -> CaseTruth:
    return CaseTruth(
        title="The Silent Conservatory",
        hook_line="A patron collapses after curfew; cause of death is sealed while one nervous assistant waits in Room 01.",
        setting="Private botanical conservatory after midnight.",
        victim_name="Victor Sterling",
        victim_background="Wealthy orchid collector and foundation chair.",
        crime_summary="Victor Sterling was found dead in the glasshouse at 23:00. Exact cause of death is sealed pending autopsy.",
        unreleased_method_detail="Inhaled fast-acting almond-scented cyanide from a tampered misting diffuser.",
        timeline=[
            TimelineEvent(time="22:15", description="Doors locked for private evening viewing."),
            TimelineEvent(time="23:00", description="Sterling discovered collapsed beside the orchid misting bench."),
        ],
        recommended_first_suspect_id="s1",
        true_culprit_id="s2",
        motive="Sterling caught s2 embezzling endowment funds.",
        method="Loaded almond-scented cyanide into the orchid misting diffuser.",
        suspects=[
            SuspectTruth(
                id="s1",
                name="Elena Brooks",
                role="Junior Gardener",
                public_bio="Maintains night irrigation lines in the fern wing.",
                opening_statement="I never stepped near the misting bench after ten-fifteen, and Julian handles the valves anyway.",
                avatar_archetype="scientist",
                initially_available=True,
                unlocked_by_suspect_id=None,
                critical_clue_hint="The brass misting valve was twisted left-handed, and a silver cufflink lay under the grate.",
                persona="Nervous, eager to please, anxious.",
                alibi="Claims she never left the fern wing.",
                secret="She was sneaking rare orchid cuttings into her tote bag.",
                true_knowledge=["Julian Vance controls the main greenhouse misting valves."],
                lies=[
                    SuspectLie(
                        id="s1_lie_1",
                        lie_type="physical_detail",
                        claim="I never stepped near the misting bench after ten-fifteen.",
                        truth="Her muddy boot print sits beside the bench at 22:35.",
                    )
                ],
                is_guilty=False,
            ),
            SuspectTruth(
                id="s2",
                name="Julian Vance",
                role="Facilities Director",
                public_bio="Oversees HVAC, misting valves, and conservatory security.",
                opening_statement="Why assume he inhaled poison from that diffuser? I was in the boiler room all night.",
                avatar_archetype="financier",
                initially_available=False,
                unlocked_by_suspect_id="s1",
                critical_clue_hint="Boiler log shows manual override at 22:42.",
                persona="Smooth, arrogant, sharp under fire.",
                alibi="Claims he was in the basement boiler room.",
                secret="Embezzled forty thousand from the conservatory fund.",
                true_knowledge=["Marcus checked the main gate at 22:20."],
                lies=[
                    SuspectLie(
                        id="s2_lie_1",
                        lie_type="guilty_knowledge",
                        claim="Why assume he inhaled poison from that diffuser?",
                        truth="Forensics never released that poison in the diffuser killed Sterling—only the killer knew.",
                    ),
                    SuspectLie(
                        id="s2_lie_2",
                        lie_type="physical_detail",
                        claim="I lost my silver cufflink three days ago.",
                        truth="His monogrammed silver cufflink was dropped beside the misting grate tonight.",
                    ),
                ],
                is_guilty=True,
            ),
            SuspectTruth(
                id="s3",
                name="Marcus Thorne",
                role="Night Guard",
                public_bio="Patrols the outer perimeter gate after curfew.",
                opening_statement="I stayed inside the front gatehouse logging deliveries.",
                avatar_archetype="guard",
                initially_available=False,
                unlocked_by_suspect_id="s2",
                critical_clue_hint="Heard glass clink in the misting wing at 22:45.",
                persona="Stoic, clipped, protective of protocol.",
                alibi="In the front gatehouse.",
                secret="Fell asleep for ten minutes at 22:30.",
                true_knowledge=["Saw Julian enter the orchid wing."],
                lies=[],
                is_guilty=False,
            ),
        ],
        evidence=[
            EvidenceItem(
                id="ev_1",
                title="Muddy Boot Print",
                description="Fresh conservatory soil boot print matching Elena's size beside the misting bench.",
                found_at="Orchid bench",
                category="forensic",
                initially_unlocked=True,
                contradicts_suspect_id="s1",
                contradicts_lie_id="s1_lie_1",
            ),
            EvidenceItem(
                id="ev_2",
                title="Sealed Autopsy Memo",
                description="Toxicology confirms inhaled cyanide from the misting diffuser; explicitly withheld from press and suspects.",
                found_at="Coroner's packet",
                category="document",
                initially_unlocked=True,
                contradicts_suspect_id="s2",
                contradicts_lie_id="s2_lie_1",
            ),
            EvidenceItem(
                id="ev_3",
                title="Monogrammed Silver Cufflink",
                description="Freshly scratched JV cufflink wedged under the misting bench grate.",
                found_at="Misting grate",
                category="forensic",
                initially_unlocked=False,
                unlocked_by_suspect_id="s1",
                discovery_note="Elena pointed out the silver cufflink wedged under the grate!",
                contradicts_suspect_id="s2",
                contradicts_lie_id="s2_lie_2",
            ),
            EvidenceItem(
                id="ev_4",
                title="Boiler Override Log",
                description="Manual misting boost triggered from Julian's badge at 22:42.",
                found_at="Boiler console",
                category="digital",
                initially_unlocked=False,
                unlocked_by_suspect_id="s2",
                discovery_note="Maintenance log recovered from boiler room.",
                contradicts_suspect_id=None,
                contradicts_lie_id=None,
            ),
            EvidenceItem(
                id="ev_5",
                title="Gatehouse Clipboard",
                description="Evening patrol sheet signed by Marcus Thorne.",
                found_at="Gatehouse",
                category="document",
                initially_unlocked=False,
                unlocked_by_suspect_id="s3",
                discovery_note="Marcus turned over his gatehouse log.",
                contradicts_suspect_id=None,
                contradicts_lie_id=None,
            ),
        ],
    )


def test_chair_unlock_validation_and_turn0_visibility() -> None:
    case = _showstopper_case()
    assert validate_case(case, require_progressive=True, require_chair_unlock=True) == []

    view = to_public_case_view("case_s1", case)
    dump = view.model_dump()
    _assert_no_ground_truth_leak(dump)
    for key in FORBIDDEN_CLIENT_KEYS:
        assert key not in dump

    # Starts tiny: 1 suspect in chair, 2 starter clues on desk
    assert len(view.suspects) == 1
    assert view.suspects[0].id == "s1"
    assert view.locked_suspects_count == 2
    assert view.total_suspects_count == 3
    assert len(view.evidence) == 2
    assert "Julian Vance" not in str(dump)


def test_name_drop_chair_unlock_guilty_knowledge_trap_and_lawyer_up() -> None:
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

    def _fake_decisions(**kwargs):
        q = kwargs.get("questions", {})
        if "tell" in q:
            return SimpleNamespace(answers={"tell": SimpleNamespace(choice="eye_dart")})
        if "surfaced_lead" in q:
            return SimpleNamespace(
                answers={"surfaced_lead": SimpleNamespace(choice="no", confidence=0.8)}
            )
        # Confrontation evaluation: ev_2 vs s2 is guilty_knowledge crack; ev_1 vs s2 is held_firm!
        inp = kwargs.get("input", "")
        if "Sealed Autopsy Memo" in inp and "Julian Vance" in inp:
            return SimpleNamespace(
                answers={
                    "contradicts": SimpleNamespace(
                        choice="yes", confidence=0.95, probabilities={"yes": 0.95, "no": 0.05}
                    ),
                    "quote_relevant": SimpleNamespace(
                        choice="yes", confidence=0.92, probabilities={"yes": 0.92, "no": 0.08}
                    ),
                }
            )
        return SimpleNamespace(
            answers={
                "contradicts": SimpleNamespace(
                    choice="no", confidence=0.88, probabilities={"yes": 0.12, "no": 0.88}
                ),
                "quote_relevant": SimpleNamespace(
                    choice="no", confidence=0.85, probabilities={"yes": 0.15, "no": 0.85}
                ),
            }
        )

    fake_beta = SimpleNamespace(decisions=SimpleNamespace(create=_fake_decisions))

    with (
        patch("app.main.get_store", return_value=store),
        patch(
            "app.main.ask_suspect",
            return_value=("ix_1", "Check with Julian Vance—he controls the misting valves!"),
        ),
        patch("app.confrontation.get_beta_client", return_value=fake_beta),
        patch(
            "app.suspect_agent._run_interaction_turn",
            return_value=("ix_c", "I refuse to answer another word—call my lawyer!"),
        ),
    ):
        client = TestClient(app)

        # Cannot ask locked suspect s2 yet
        assert (
            client.post("/cases/c4/suspects/s2/ask", json={"question": "Where?"}).status_code
            == 400
        )

        # Asking s1 triggers name-drop unlock of Julian Vance (s2) + eye_dart tell!
        ask_s1 = client.post(
            "/cases/c4/suspects/s1/ask",
            json={"question": "Who controls the valves?"},
        )
        assert ask_s1.status_code == 200
        ask_json = ask_s1.json()
        assert ask_json["visual_tell"] == "eye_dart"
        assert [s["id"] for s in ask_json["newly_unlocked_suspects"]] == ["s2"]
        assert "s2" in unlocked_sus

        # Confronting s2 on his Turn-0 opening_statement with Sealed Autopsy Memo triggers GUILTY KNOWLEDGE TRAP
        gk_resp = client.post(
            "/cases/c4/suspects/s2/confront",
            json={
                "pinned_quote": "Why assume he inhaled poison from that diffuser?",
                "evidence_id": "ev_2",
            },
        )
        assert gk_resp.status_code == 200
        gk_json = gk_resp.json()
        assert gk_json["outcome"] == "cracked"
        assert gk_json["trap_type"] == "guilty_knowledge"
        assert gk_json["visual_tell"] == "rattled_crack"
        assert gk_json["patience_pips"] == 2

        # 1st wrong confrontation on s1 drains patience pip 2 -> 1
        bad_1 = client.post(
            "/cases/c4/suspects/s1/confront",
            json={
                "pinned_quote": "I never stepped near the misting bench after ten-fifteen, and Julian handles the valves anyway.",
                "evidence_id": "ev_2",
            },
        )
        assert bad_1.status_code == 200
        assert bad_1.json()["outcome"] == "held_firm"
        assert bad_1.json()["patience_pips"] == 1
        assert bad_1.json()["lawyered_up"] is False
        assert bad_1.json()["visual_tell"] == "defensive_glare"

        # 2nd wrong confrontation on s1 drains patience pip 1 -> 0 -> LAWYERED UP!
        bad_2 = client.post(
            "/cases/c4/suspects/s1/confront",
            json={
                "pinned_quote": "I never stepped near the misting bench after ten-fifteen, and Julian handles the valves anyway.",
                "evidence_id": "ev_2",
            },
        )
        assert bad_2.status_code == 200
        assert bad_2.json()["patience_pips"] == 0
        assert bad_2.json()["lawyered_up"] is True
        assert bad_2.json()["visual_tell"] == "lawyered_up"

        # Subsequent ask on lawyered-up s1 is blocked with 409 Conflict
        blocked = client.post(
            "/cases/c4/suspects/s1/ask",
            json={"question": "One more question?"},
        )
        assert blocked.status_code == 409


def test_tts_wav_wrapping_and_endpoint() -> None:
    raw_pcm = b"\x00\x01" * 100
    wav = wrap_pcm_as_wav(raw_pcm)
    assert wav[:4] == b"RIFF"
    assert wav[8:12] == b"WAVE"
    assert len(wav) == 44 + len(raw_pcm)
    assert wrap_pcm_as_wav(wav) == wav

    fake_tts_client = SimpleNamespace(
        models=SimpleNamespace(
            generate_content=lambda **kw: SimpleNamespace(
                candidates=[
                    SimpleNamespace(
                        content=SimpleNamespace(
                            parts=[SimpleNamespace(inline_data=SimpleNamespace(data=raw_pcm))]
                        )
                    )
                ]
            )
        )
    )

    with patch("app.tts_service.get_client", return_value=fake_tts_client):
        audio_bytes = synthesize_suspect_speech("I was in the boiler room.", "financier", "eye_dart")
    assert audio_bytes[:4] == b"RIFF"

    case = _showstopper_case()
    store = _Phase2MemoryStore(case)
    with (
        patch("app.main.get_store", return_value=store),
        patch("app.main.synthesize_suspect_speech", return_value=wav),
    ):
        client = TestClient(app)
        resp = client.post(
            "/cases/c4/suspects/s1/tts",
            json={"text": "I never left the fern wing.", "visual_tell": "eye_dart"},
        )
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "audio/wav"
    assert resp.content[:4] == b"RIFF"


def test_verification_proof_and_zero_leak() -> None:
    case = _showstopper_case()
    view = to_public_case_view(
        "case_vp",
        case,
        case_model="gemini-4-neon",
        repair_attempts_used=1,
    )
    dump = view.model_dump()
    _assert_no_ground_truth_leak(dump)
    for key in FORBIDDEN_CLIENT_KEYS:
        assert key not in dump

    proof = view.verification_proof
    assert proof.solver_passed is True
    assert proof.single_culprit_verified is True
    assert proof.acyclic_unlock_dag_verified is True
    assert proof.contradiction_coverage_pct == 100
    assert proof.repair_attempts_used == 1
    assert proof.epistemic_isolation_active is True
    assert proof.decisions_gate_threshold == 0.60


def test_generate_case_with_stats_counts_repairs() -> None:
    from app.case_director import generate_case_with_stats

    broken = _showstopper_case()
    broken.unreleased_method_detail = ""
    valid = _showstopper_case()

    calls = {"n": 0}

    def _fake_director(prompt: str, model_id: str) -> CaseTruth:
        calls["n"] += 1
        return broken if calls["n"] == 1 else valid

    with patch("app.case_director._call_director", side_effect=_fake_director):
        case_out, model_used, repairs = generate_case_with_stats("Conservatory", max_attempts=3)

    assert calls["n"] == 2
    assert repairs == 1
    assert model_used
    assert case_out.title == valid.title


def test_parallel_ask_unlocks_turn1_lead_and_visual_tell() -> None:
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

    def _fake_decisions(**kwargs):
        q = kwargs.get("questions", {})
        if "tell" in q:
            return SimpleNamespace(answers={"tell": SimpleNamespace(choice="hand_tremor")})
        if "surfaced_lead" in q:
            return SimpleNamespace(
                answers={
                    "surfaced_lead": SimpleNamespace(
                        choice="yes", confidence=0.91, probabilities={"yes": 0.91, "no": 0.09}
                    )
                }
            )
        return SimpleNamespace(answers={})

    fake_beta = SimpleNamespace(decisions=SimpleNamespace(create=_fake_decisions))

    with (
        patch("app.main.get_store", return_value=store),
        patch(
            "app.main.ask_suspect",
            return_value=("ix_p", "Check the silver cufflink wedged under the misting grate!"),
        ),
        patch("app.confrontation.get_beta_client", return_value=fake_beta),
    ):
        client = TestClient(app)
        resp = client.post(
            "/cases/c_par/suspects/s1/ask",
            json={"question": "Did you drop anything by the misting grate?"},
        )

    assert resp.status_code == 200
    payload = resp.json()
    assert payload["visual_tell"] == "hand_tremor"
    assert [ev["id"] for ev in payload["newly_unlocked_evidence"]] == ["ev_3"]
    assert "ev_3" in unlocked_ev
