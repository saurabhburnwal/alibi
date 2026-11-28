"""Tests for live custom noir suspect portraits (zero spoiler prompt & HTTP caching)."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app import main, portrait_service
from app.schemas import CaseTruth


def _make_sample_case() -> CaseTruth:
    return CaseTruth.model_validate(
        {
            "title": "Midnight at the Conservatory",
            "setting": "A glass-domed botanical conservatory during a sleet storm.",
            "victim_name": "Dr. Alistair Vance",
            "victim_background": "Renowned botanist.",
            "crime_summary": "Found poisoned near the orchid vault.",
            "unreleased_method_detail": "Rare moonflower toxin injected into tea.",
            "recommended_first_suspect_id": "suspect_1",
            "true_culprit_id": "suspect_2",
            "motive": "Vance caught Bram stealing rare specimens.",
            "method": "Spiked the evening tea pot with moonflower toxin.",
            "timeline": [{"time": "22:00", "description": "Gates locked."}],
            "suspects": [
                {
                    "id": "suspect_1",
                    "name": "Clara Moreau",
                    "role": "Head Horticulturist",
                    "public_bio": "Forty-year-old specialist in tropical orchids.",
                    "opening_statement": "I stayed in the potting shed all evening.",
                    "avatar_archetype": "scientist",
                    "initially_available": True,
                    "unlocked_by_suspect_id": None,
                    "critical_clue_hint": "Greenhouse key left in Conservatory.",
                    "persona": "Guarded.",
                    "alibi": "I stayed in the potting shed all evening.",
                    "secret": "SECRET_BLACKMAIL_LEDGER",
                    "true_knowledge": ["Saw Bram near the gate."],
                    "lies": [
                        {
                            "id": "s1_l1",
                            "lie_type": "alibi_contradiction",
                            "claim": "I stayed in the potting shed all evening.",
                            "truth": "She visited the orchid vault.",
                        }
                    ],
                    "is_guilty": False,
                },
                {
                    "id": "suspect_2",
                    "name": "Bram Mercer",
                    "role": "Security Warden",
                    "public_bio": "Ex-marine night watchman.",
                    "opening_statement": "I walked the perimeter at ten.",
                    "avatar_archetype": "guard",
                    "initially_available": False,
                    "unlocked_by_suspect_id": "suspect_1",
                    "critical_clue_hint": "Brass lock pried open.",
                    "persona": "Curt.",
                    "alibi": "Perimeter walk.",
                    "secret": "CULPRIT_POISON_VIAL_SECRET",
                    "true_knowledge": [],
                    "lies": [
                        {
                            "id": "s2_l1",
                            "lie_type": "guilty_knowledge",
                            "claim": "No one touched the tea kettle or moonflower toxin.",
                            "truth": "Only the killer knew about moonflower toxin.",
                        }
                    ],
                    "is_guilty": True,
                },
            ],
            "evidence": [
                {
                    "id": "ev_1",
                    "title": "Muddy Bootprint",
                    "description": "Wet bootprint near the vault.",
                    "found_at": "Orchid Vault",
                    "category": "forensic",
                    "initially_unlocked": True,
                    "unlocked_by_suspect_id": None,
                    "discovery_note": "",
                    "contradicts_suspect_id": "suspect_1",
                    "contradicts_lie_id": "s1_l1",
                },
                {
                    "id": "ev_2",
                    "title": "Sealed Autopsy",
                    "description": "Confidential tea toxin report.",
                    "found_at": "Coroner",
                    "category": "document",
                    "initially_unlocked": True,
                    "unlocked_by_suspect_id": None,
                    "discovery_note": "",
                    "contradicts_suspect_id": "suspect_2",
                    "contradicts_lie_id": "s2_l1",
                },
                {
                    "id": "ev_3",
                    "title": "Spare Key",
                    "description": "Found behind planter.",
                    "found_at": "West Wing",
                    "category": "access",
                    "initially_unlocked": False,
                    "unlocked_by_suspect_id": "suspect_1",
                    "discovery_note": "Dropped by Clara.",
                    "contradicts_suspect_id": None,
                    "contradicts_lie_id": None,
                },
                {
                    "id": "ev_4",
                    "title": "Gate Log",
                    "description": "Keypad entry at 22:15.",
                    "found_at": "Gatehouse",
                    "category": "digital",
                    "initially_unlocked": False,
                    "unlocked_by_suspect_id": "suspect_2",
                    "discovery_note": "Pulled from gatehouse.",
                    "contradicts_suspect_id": None,
                    "contradicts_lie_id": None,
                },
                {
                    "id": "ev_5",
                    "title": "Pressed Petal",
                    "description": "Petal on table.",
                    "found_at": "Desk",
                    "category": "witness",
                    "initially_unlocked": False,
                    "unlocked_by_suspect_id": "suspect_1",
                    "discovery_note": "Handed over.",
                    "contradicts_suspect_id": None,
                    "contradicts_lie_id": None,
                },
            ],
        }
    )


def test_portrait_prompt_is_zero_spoiler_and_mood_sensitive() -> None:
    composed_prompt = portrait_service.build_portrait_prompt(
        name="Clara Moreau",
        role="Head Horticulturist",
        public_bio="Forty-year-old specialist in tropical orchids.",
        avatar_archetype="scientist",
        setting="Botanical conservatory",
        mood="composed",
    )
    shaken_prompt = portrait_service.build_portrait_prompt(
        name="Clara Moreau",
        role="Head Horticulturist",
        public_bio="Forty-year-old specialist in tropical orchids.",
        avatar_archetype="scientist",
        setting="Botanical conservatory",
        mood="shaken",
    )

    assert "Clara Moreau" in composed_prompt
    assert "Head Horticulturist" in composed_prompt
    assert "SECRET_BLACKMAIL_LEDGER" not in composed_prompt
    assert "guilty" not in composed_prompt.lower()
    assert composed_prompt != shaken_prompt
    assert "rattled" in shaken_prompt.lower()


def test_portrait_endpoint_caches_and_blocks_locked_suspect(tmp_path) -> None:
    case_truth = _make_sample_case()
    fake_store = SimpleNamespace(
        get_case_metadata_and_truth=lambda cid: (
            case_truth,
            {
                "detective_name": "Cat",
                "closed": False,
                "unlocked_evidence_ids": ["ev_1", "ev_2"],
                "unlocked_suspect_ids": ["suspect_1"],
            },
        )
    )

    mock_part = SimpleNamespace(
        inline_data=SimpleNamespace(mime_type="image/jpeg", data=b"\xff\xd8\xff\xe0FAKEJPG")
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = SimpleNamespace(parts=[mock_part])

    with (
        patch.object(main, "get_store", return_value=fake_store),
        patch.object(portrait_service, "get_client", return_value=mock_client),
        patch.object(portrait_service, "_PORTRAIT_CACHE_DIR", tmp_path),
    ):
        portrait_service._memory_cache.clear()
        client = TestClient(main.app)

        # Unlocked suspect portrait succeeds and caches on second request
        r1 = client.get("/cases/case_abc/suspects/suspect_1/portrait?mood=composed")
        r2 = client.get("/cases/case_abc/suspects/suspect_1/portrait?mood=composed")
        assert r1.status_code == 200
        assert r1.headers["content-type"] == "image/jpeg"
        assert r1.content == b"\xff\xd8\xff\xe0FAKEJPG"
        assert r2.status_code == 200
        assert mock_client.models.generate_content.call_count == 1

        # Locked suspect returns 400
        r_locked = client.get("/cases/case_abc/suspects/suspect_2/portrait?mood=composed")
        assert r_locked.status_code == 400


def test_idle_video_prompt_and_endpoint(tmp_path) -> None:
    idle_prompt = portrait_service.build_idle_video_prompt(
        name="Clara Moreau",
        role="Head Horticulturist",
        avatar_archetype="scientist",
    )
    assert "Clara Moreau" in idle_prompt
    assert "SECRET_BLACKMAIL_LEDGER" not in idle_prompt
    assert "guilty" not in idle_prompt.lower()

    case_truth = _make_sample_case()
    fake_store = SimpleNamespace(
        get_case_metadata_and_truth=lambda cid: (
            case_truth,
            {
                "detective_name": "Cat",
                "closed": False,
                "unlocked_evidence_ids": ["ev_1", "ev_2"],
                "unlocked_suspect_ids": ["suspect_1"],
            },
        )
    )

    with (
        patch.object(main, "get_store", return_value=fake_store),
        patch.object(portrait_service, "_PORTRAIT_CACHE_DIR", tmp_path),
    ):
        portrait_service._video_memory_cache.clear()
        client = TestClient(main.app)

        # Locked suspect blocked (zero spoiler leak)
        r_locked = client.get("/cases/case_abc/suspects/suspect_2/idle-video")
        assert r_locked.status_code == 400

        # Uncached unlocked suspect returns 202 warming non-blockingly
        r_miss = client.get("/cases/case_abc/suspects/suspect_1/idle-video")
        assert r_miss.status_code == 202
        assert r_miss.json()["status"] == "warming"

        # Cached video hits with 200 video/mp4
        (tmp_path / "case_abc__suspect_1__idle.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42FAKEMP4")
        r_hit = client.get("/cases/case_abc/suspects/suspect_1/idle-video")
        assert r_hit.status_code == 200
        assert r_hit.headers["content-type"] == "video/mp4"
        assert r_hit.content.startswith(b"\x00\x00\x00\x18ftypmp42")


def test_evidence_and_observation_photo_endpoints(tmp_path) -> None:
    case_truth = _make_sample_case()
    fake_store = SimpleNamespace(
        get_case_metadata_and_truth=lambda cid: (
            case_truth,
            {
                "detective_name": "Cat",
                "closed": False,
                "unlocked_evidence_ids": ["ev_1", "ev_2"],
                "unlocked_suspect_ids": ["suspect_1"],
            },
        )
    )

    mock_part = SimpleNamespace(
        inline_data=SimpleNamespace(mime_type="image/jpeg", data=b"\xff\xd8\xff\xe0MOCKIMG")
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = SimpleNamespace(parts=[mock_part])

    with (
        patch.object(main, "get_store", return_value=fake_store),
        patch.object(portrait_service, "get_client", return_value=mock_client),
        patch.object(portrait_service, "_PORTRAIT_CACHE_DIR", tmp_path),
    ):
        portrait_service._memory_cache.clear()
        client = TestClient(main.app)

        # Evidence endpoint: unlocked caches cleanly, locked blocked (400)
        r_ev1 = client.get("/cases/case_abc/evidence/ev_1/photo")
        r_ev1_cached = client.get("/cases/case_abc/evidence/ev_1/photo")
        assert r_ev1.status_code == 200
        assert r_ev1.content == b"\xff\xd8\xff\xe0MOCKIMG"
        assert r_ev1_cached.status_code == 200
        assert mock_client.models.generate_content.call_count == 1
        assert client.get("/cases/case_abc/evidence/ev_3/photo").status_code == 400

        # Observation endpoint: empty cue 400, locked suspect 400, unlocked caches cleanly
        assert client.get("/cases/case_abc/suspects/suspect_1/observation-photo").status_code == 400
        assert (
            client.get(
                "/cases/case_abc/suspects/suspect_2/observation-photo?cue=Fidgeting+with+velvet+button"
            ).status_code
            == 400
        )
        r_obs1 = client.get(
            "/cases/case_abc/suspects/suspect_1/observation-photo?cue=Fidgeting+with+velvet+button"
        )
        r_obs2 = client.get(
            "/cases/case_abc/suspects/suspect_1/observation-photo?cue=Fidgeting+with+velvet+button"
        )
        assert r_obs1.status_code == 200
        assert r_obs2.status_code == 200
        assert mock_client.models.generate_content.call_count == 2
