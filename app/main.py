"""FastAPI backend for Alibi (progressive chair unlocks, guilty-knowledge traps, patience strikes, TTS, and static UI)."""

from __future__ import annotations

import asyncio
import inspect
import json
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Response, status
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from google.auth.exceptions import DefaultCredentialsError
from google.genai.errors import APIError

from app.case_director import CaseValidationError, generate_case, generate_case_with_stats
from app.tutorial_case import (
    build_tutorial_case_truth,
    get_tutorial_confront_override,
    get_tutorial_probes,
    is_tutorial_case_id,
)
from app.confrontation import (
    compute_suspect_composure,
    evaluate_confrontation,
    evaluate_lead_discovery_on_ask,
    evaluate_suspect_unlocks,
    select_visual_tell_on_ask,
    verify_quote_in_turns,
)
from app.firestore_store import (
    CaseClosedError,
    CaseNotFoundError,
    FirestoreStore,
    ThreadBusyError,
)
from app.models import (
    get_case_director_model,
    get_chief_inspector_model,
    get_image_model,
    get_suspect_model,
    get_tactical_model,
    get_tts_model,
    get_video_model,
)
from app.portrait_service import (
    generate_and_cache_idle_video,
    get_cached_idle_video,
    get_or_generate_evidence_photo,
    get_or_generate_observation_photo,
    get_or_generate_portrait,
)
from app.schemas import (
    AccuseRequest,
    AccuseResponse,
    AskRequest,
    AskResponse,
    CaseSessionView,
    CaseTruth,
    ConfrontRequest,
    ConfrontResponse,
    CreateCaseRequest,
    PublicCaseView,
    PublicSuspect,
    RecentCaseSummary,
    TTSRequest,
    TacticalProbesResponse,
    TranscriptTurnView,
    build_locked_leads,
    to_public_case_view,
    to_public_evidence,
    to_public_suspect,
)
from app.scoring import score_accusation
from app.suspect_agent import (
    ask_suspect,
    ask_suspect_stream,
    confront_suspect,
    confront_suspect_stream,
)
from app.tactical_ai import generate_tactical_probes
from app.tts_service import synthesize_suspect_speech

DIST_DIR = Path(__file__).resolve().parent / "static_dist"

app = FastAPI(title="Alibi Detective API", version="0.5.0")

_store = FirestoreStore()
_thread_locks: dict[tuple[str, str], asyncio.Lock] = {}
_thread_locks_guard = asyncio.Lock()
_portrait_prewarm_tasks: set[asyncio.Task[Any]] = set()


def _schedule_idle_video_prewarm(
    store: Any,
    case_id: str,
    case_truth: CaseTruth,
    suspect_ids: list[str],
) -> None:
    """Warm cached 3s idle videos asynchronously without blocking HTTP handlers."""
    if not isinstance(store, FirestoreStore) or not suspect_ids:
        return
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return

    suspect_map = {s.id: s for s in case_truth.suspects}

    async def _worker() -> None:
        for sid in suspect_ids:
            suspect = suspect_map.get(sid)
            if suspect is None:
                continue
            try:
                await asyncio.to_thread(
                    generate_and_cache_idle_video,
                    case_id,
                    suspect.id,
                    suspect.name,
                    suspect.role,
                    suspect.public_bio,
                    suspect.avatar_archetype,
                    case_truth.setting,
                )
            except Exception:
                pass

    task = asyncio.create_task(_worker())
    _portrait_prewarm_tasks.add(task)
    task.add_done_callback(_portrait_prewarm_tasks.discard)


def _schedule_evidence_photo_prewarm(
    store: Any,
    case_id: str,
    case_truth: CaseTruth,
    evidence_ids: list[str],
) -> None:
    """Warm live unique crime-scene exhibit photos asynchronously without blocking handlers."""
    if not isinstance(store, FirestoreStore) or not evidence_ids:
        return
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return

    ev_map = {e.id: e for e in case_truth.evidence}

    async def _worker() -> None:
        for eid in evidence_ids:
            ev = ev_map.get(eid)
            if ev is None:
                continue
            try:
                await asyncio.to_thread(
                    get_or_generate_evidence_photo,
                    case_id,
                    ev.id,
                    ev.title,
                    ev.description,
                    ev.found_at,
                    ev.category,
                    case_truth.setting,
                )
            except Exception:
                pass

    task = asyncio.create_task(_worker())
    _portrait_prewarm_tasks.add(task)
    task.add_done_callback(_portrait_prewarm_tasks.discard)


def _schedule_portrait_prewarm(
    store: Any,
    case_id: str,
    case_truth: CaseTruth,
    suspect_ids: list[str],
    include_shaken: bool = False,
) -> None:
    """Warm live custom noir portraits asynchronously without blocking HTTP handlers."""
    if not isinstance(store, FirestoreStore) or not suspect_ids:
        return
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return

    suspect_map = {s.id: s for s in case_truth.suspects}

    async def _worker() -> None:
        for sid in suspect_ids:
            suspect = suspect_map.get(sid)
            if suspect is None:
                continue
            moods = ["composed", "shaken"] if include_shaken else ["composed"]
            for mood in moods:
                try:
                    await asyncio.to_thread(
                        get_or_generate_portrait,
                        case_id,
                        suspect.id,
                        suspect.name,
                        suspect.role,
                        suspect.public_bio,
                        suspect.avatar_archetype,
                        case_truth.setting,
                        mood,
                    )
                except Exception:
                    pass
        if not include_shaken:
            _schedule_idle_video_prewarm(store, case_id, case_truth, suspect_ids)

    task = asyncio.create_task(_worker())
    _portrait_prewarm_tasks.add(task)
    task.add_done_callback(_portrait_prewarm_tasks.discard)


def get_store() -> FirestoreStore:
    """Return the active FirestoreStore (overridable in tests)."""
    return _store


async def _get_thread_lock(case_id: str, suspect_id: str) -> asyncio.Lock:
    key = (case_id, suspect_id)
    async with _thread_locks_guard:
        lock = _thread_locks.get(key)
        if lock is None:
            lock = asyncio.Lock()
            _thread_locks[key] = lock
        return lock


def _load_case_and_meta(store: FirestoreStore, case_id: str) -> tuple[CaseTruth, dict]:
    if hasattr(store, "get_case_metadata_and_truth"):
        case_truth, meta = store.get_case_metadata_and_truth(case_id)
    else:
        case_truth = store.get_case_truth(case_id)
        meta = {
            "detective_name": "Detective",
            "generation_ms": None,
            "closed": False,
        }
    if "unlocked_evidence_ids" not in meta or meta["unlocked_evidence_ids"] is None:
        meta["unlocked_evidence_ids"] = [
            e.id for e in case_truth.evidence if e.initially_unlocked
        ]
    if "unlocked_suspect_ids" not in meta or meta["unlocked_suspect_ids"] is None:
        starter = [s.id for s in case_truth.suspects if s.initially_available]
        if not starter and case_truth.suspects:
            starter = [case_truth.recommended_first_suspect_id or case_truth.suspects[0].id]
        meta["unlocked_suspect_ids"] = starter
    return case_truth, meta


def _unlocked_set(case_truth: CaseTruth, meta: dict) -> set[str]:
    base = {e.id for e in case_truth.evidence if e.initially_unlocked}
    extra = set(meta.get("unlocked_evidence_ids") or [])
    return base | extra


def _unlocked_suspect_set(case_truth: CaseTruth, meta: dict) -> set[str]:
    base = {s.id for s in case_truth.suspects if s.initially_available}
    extra = set(meta.get("unlocked_suspect_ids") or [])
    combined = base | extra
    if not combined and case_truth.suspects:
        combined = {case_truth.recommended_first_suspect_id or case_truth.suspects[0].id}
    return combined


def _load_turns_safe(store: FirestoreStore, case_id: str, suspect_id: str) -> list[dict]:
    if hasattr(store, "list_suspect_turns"):
        return store.list_suspect_turns(case_id, suspect_id)
    return []


def _get_suspect_state_safe(
    store: FirestoreStore,
    case_id: str,
    suspect_id: str,
    turns: list[dict],
) -> dict[str, Any]:
    if hasattr(store, "get_suspect_thread_snapshot"):
        snap = store.get_suspect_thread_snapshot(case_id, suspect_id)
        return {
            "patience_pips": snap.patience_pips,
            "lawyered_up": snap.lawyered_up,
            "visual_tell": snap.visual_tell,
        }
    threads = getattr(store, "threads", None)
    if isinstance(threads, dict) and suspect_id in threads:
        rec = threads[suspect_id]
        return {
            "patience_pips": int(rec.get("patience_pips", 2)),
            "lawyered_up": bool(rec.get("lawyered_up", False)),
            "visual_tell": rec.get("visual_tell") or "calm",
        }
    # Derive from turns if store only tracks turn history
    failed_confronts = sum(
        1 for t in turns if t.get("entry_type") == "confront" and t.get("outcome") != "cracked"
    )
    pips = max(0, 2 - failed_confronts)
    return {
        "patience_pips": pips,
        "lawyered_up": pips == 0,
        "visual_tell": (turns[-1].get("visual_tell") if turns else None) or "calm",
    }


def _supports_kwarg(fn: Any, name: str) -> bool:
    if hasattr(fn, "assert_called"):
        return False
    try:
        sig = inspect.signature(fn)
    except (TypeError, ValueError):
        return False
    return name in sig.parameters or any(
        p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
    )


def _to_transcript_turn_view(raw: dict) -> TranscriptTurnView:
    entry_type = raw.get("entry_type") or "ask"
    if entry_type not in ("ask", "confront"):
        entry_type = "ask"
    outcome = raw.get("outcome")
    if outcome not in ("cracked", "held_firm"):
        outcome = None
    trap_type = raw.get("trap_type")
    if trap_type not in ("contradiction", "guilty_knowledge"):
        trap_type = None
    return TranscriptTurnView(
        turn_number=int(raw.get("turn_number", 0)),
        entry_type=entry_type,
        question=raw.get("question"),
        pinned_quote=raw.get("pinned_quote"),
        evidence_id=raw.get("evidence_id"),
        evidence_title=raw.get("evidence_title"),
        outcome=outcome,
        decision_confidence=raw.get("decision_confidence"),
        visual_tell=raw.get("visual_tell"),
        trap_type=trap_type,
        reply=str(raw.get("reply") or ""),
    )


def _all_unlocked_lawyered_up(
    store: FirestoreStore,
    case_id: str,
    case_truth: CaseTruth,
    unlocked_suspect_set: set[str],
    override_suspect_id: Optional[str] = None,
    override_lawyered: bool = False,
) -> bool:
    for s in case_truth.suspects:
        if s.id not in unlocked_suspect_set:
            continue
        if override_suspect_id == s.id:
            if not override_lawyered:
                return False
            continue
        turns = _load_turns_safe(store, case_id, s.id)
        st = _get_suspect_state_safe(store, case_id, s.id, turns)
        if not st["lawyered_up"]:
            return False
    return True


def _build_unlocked_public_suspects(
    case_truth: CaseTruth,
    new_suspects: list,
    unlocked_evidence_set: set[str],
) -> list[PublicSuspect]:
    recommended_id = case_truth.recommended_first_suspect_id
    out: list[PublicSuspect] = []
    for s in new_suspects:
        hidden_rem = sum(
            1
            for ev in case_truth.evidence
            if not ev.initially_unlocked
            and ev.id not in unlocked_evidence_set
            and ev.unlocked_by_suspect_id == s.id
        )
        out.append(
            to_public_suspect(
                s,
                recommended_id=recommended_id,
                hidden_leads_remaining=hidden_rem,
            )
        )
    return out


def _sse_frame(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


def _subpoena_evidence_copy(ev: Any, via_subpoena: bool):
    pub = to_public_evidence(ev)
    if via_subpoena:
        note = pub.discovery_note or f"{pub.title} seized under emergency precinct warrant."
        pub.discovery_note = f"Precinct Subpoena (Counsel Invoked): {note}"
    return pub


@app.get("/", include_in_schema=False, response_model=None)
async def serve_index() -> Response:
    dist_index = DIST_DIR / "index.html"
    if dist_index.is_file():
        return FileResponse(dist_index)
    return HTMLResponse(
        "<!doctype html><html><head><title>ALIBI</title></head>"
        "<body><h1>ALIBI</h1><p>Run cd frontend &amp;&amp; npm run build to compile the UI.</p></body></html>"
    )


@app.get("/assets/{asset_path:path}", include_in_schema=False)
async def serve_dist_asset(asset_path: str) -> FileResponse:
    assets_root = (DIST_DIR / "assets").resolve()
    if not assets_root.is_dir():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")
    candidate = (assets_root / asset_path).resolve()
    if not candidate.is_relative_to(assets_root) or not candidate.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")
    return FileResponse(candidate)


@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "ok",
        "case_model": get_case_director_model(),
        "suspect_model": get_suspect_model(),
        "tactical_model": get_tactical_model(),
        "chief_model": get_chief_inspector_model(),
        "tts_model": get_tts_model(),
        "image_model": get_image_model(),
        "video_model": get_video_model(),
    }


@app.get("/cases", response_model=list[RecentCaseSummary])
async def list_recent_cases_endpoint() -> list[RecentCaseSummary]:
    """Return recent live-generated Firestore case summaries (player-safe only)."""
    store = get_store()
    if not hasattr(store, "list_recent_cases"):
        return []
    try:
        rows = await asyncio.to_thread(store.list_recent_cases, 6)
    except DefaultCredentialsError:
        return []
    except Exception:
        return []
    return [RecentCaseSummary.model_validate(row) for row in rows]


@app.post(
    "/cases",
    response_model=PublicCaseView,
    status_code=status.HTTP_201_CREATED,
)
async def create_case(payload: Optional[CreateCaseRequest] = None) -> PublicCaseView:
    """Generate a live mystery case via Gemini, store ground truth in Firestore, return player-safe view."""
    theme = payload.theme if payload else None
    detective_name = (
        (payload.detective_name or "").strip() if payload else ""
    ) or "Detective"
    store = get_store()

    started = time.perf_counter()
    try:
        case_truth, model_used, repairs_used = await asyncio.to_thread(
            generate_case_with_stats, theme
        )
    except CaseValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini API error during case generation: {exc}",
        ) from exc
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    generation_ms = round((time.perf_counter() - started) * 1000)

    case_id = uuid.uuid4().hex[:12]
    try:
        save_kwargs: dict[str, Any] = {}
        if _supports_kwarg(store.save_case, "repair_attempts_used"):
            save_kwargs["repair_attempts_used"] = repairs_used
        await asyncio.to_thread(
            store.save_case,
            case_id,
            case_truth,
            model_used,
            detective_name,
            generation_ms,
            **save_kwargs,
        )
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to persist case to Firestore: {exc}",
        ) from exc

    pub = to_public_case_view(
        case_id,
        case_truth,
        detective_name=detective_name,
        generation_ms=generation_ms,
        closed=False,
        case_model=model_used,
        repair_attempts_used=repairs_used,
    )
    _schedule_portrait_prewarm(
        store,
        case_id,
        case_truth,
        [s.id for s in pub.suspects],
        include_shaken=False,
    )
    _schedule_evidence_photo_prewarm(
        store,
        case_id,
        case_truth,
        [e.id for e in pub.evidence],
    )
    return pub


@app.post(
    "/cases/tutorial",
    response_model=PublicCaseView,
    status_code=status.HTTP_201_CREATED,
)
async def create_tutorial_case(
    payload: Optional[CreateCaseRequest] = None,
) -> PublicCaseView:
    """Create a fresh 2-suspect guided tutorial case in Firestore with 0s generation wait."""
    detective_name = (
        (payload.detective_name or "").strip() if payload else ""
    ) or "Detective"
    store = get_store()
    case_truth = build_tutorial_case_truth()
    case_id = f"tutorial_{uuid.uuid4().hex[:6]}"
    model_used = get_case_director_model()

    try:
        save_kwargs: dict[str, Any] = {}
        if _supports_kwarg(store.save_case, "repair_attempts_used"):
            save_kwargs["repair_attempts_used"] = 0
        await asyncio.to_thread(
            store.save_case,
            case_id,
            case_truth,
            model_used,
            detective_name,
            12,
            **save_kwargs,
        )
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to persist tutorial case to Firestore: {exc}",
        ) from exc

    return to_public_case_view(
        case_id,
        case_truth,
        detective_name=detective_name,
        generation_ms=12,
        closed=False,
        case_model=model_used,
        repair_attempts_used=0,
    )


@app.get("/cases/{case_id}", response_model=CaseSessionView)
async def get_case_session(case_id: str) -> CaseSessionView:
    """Fetch player-safe case dossier and all suspect interrogation transcripts."""
    store = get_store()
    try:
        case_truth, meta = await asyncio.to_thread(
            _load_case_and_meta, store, case_id
        )
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    try:
        turn_lists = await asyncio.gather(
            *[
                asyncio.to_thread(_load_turns_safe, store, case_id, s.id)
                for s in case_truth.suspects
            ]
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load transcripts from Firestore: {exc}",
        ) from exc

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    unlocked_set = _unlocked_set(case_truth, meta)

    transcripts = {
        suspect.id: [_to_transcript_turn_view(t) for t in raw_turns]
        for suspect, raw_turns in zip(case_truth.suspects, turn_lists)
        if suspect.id in unlocked_suspect_set
    }
    suspect_composure = {
        suspect.id: compute_suspect_composure(suspect, raw_turns)
        for suspect, raw_turns in zip(case_truth.suspects, turn_lists)
    }
    suspect_states = {
        suspect.id: _get_suspect_state_safe(store, case_id, suspect.id, raw_turns)
        for suspect, raw_turns in zip(case_truth.suspects, turn_lists)
    }

    _schedule_portrait_prewarm(
        store,
        case_id,
        case_truth,
        list(unlocked_suspect_set),
        include_shaken=False,
    )
    _schedule_evidence_photo_prewarm(
        store,
        case_id,
        case_truth,
        list(unlocked_set),
    )

    return CaseSessionView(
        case=to_public_case_view(
            case_id,
            case_truth,
            detective_name=meta.get("detective_name", "Detective"),
            generation_ms=meta.get("generation_ms"),
            closed=bool(meta.get("closed", False)),
            unlocked_evidence_ids=unlocked_set,
            suspect_composure=suspect_composure,
            unlocked_suspect_ids=unlocked_suspect_set,
            suspect_states=suspect_states,
            case_model=meta.get("case_model"),
            repair_attempts_used=int(meta.get("repair_attempts_used") or 0),
        ),
        transcripts=transcripts,
    )


@app.get(
    "/cases/{case_id}/suspects/{suspect_id}/probes",
    response_model=TacticalProbesResponse,
)
async def get_suspect_probes(case_id: str, suspect_id: str) -> TacticalProbesResponse:
    """Return a live behavioral tell and 3 tactical question suggestions using gemini-3.5-flash-lite."""
    store = get_store()
    try:
        case_truth, meta = await asyncio.to_thread(
            _load_case_and_meta, store, case_id
        )
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    suspect_truth = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect_truth is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    if suspect_truth.id not in unlocked_suspect_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Suspect '{suspect_id}' has not been brought to the interrogation chair yet.",
        )

    raw_turns = await asyncio.to_thread(_load_turns_safe, store, case_id, suspect_id)
    turn_views = [_to_transcript_turn_view(t) for t in raw_turns]
    composure, composure_label = compute_suspect_composure(suspect_truth, raw_turns)
    unlocked_set = _unlocked_set(case_truth, meta)
    st = _get_suspect_state_safe(store, case_id, suspect_id, raw_turns)

    case_view = to_public_case_view(
        case_id,
        case_truth,
        detective_name=meta.get("detective_name", "Detective"),
        generation_ms=meta.get("generation_ms"),
        closed=bool(meta.get("closed", False)),
        unlocked_evidence_ids=unlocked_set,
        suspect_composure={suspect_id: (composure, composure_label)},
        unlocked_suspect_ids=unlocked_suspect_set,
        suspect_states={suspect_id: st},
        case_model=meta.get("case_model"),
        repair_attempts_used=int(meta.get("repair_attempts_used") or 0),
    )
    public_suspect = next(s for s in case_view.suspects if s.id == suspect_id)
    if is_tutorial_case_id(case_id):
        demeanor_tell, probes = get_tutorial_probes(suspect_truth, turn_views)
    else:
        demeanor_tell, probes = await asyncio.to_thread(
            generate_tactical_probes, case_view, public_suspect, turn_views
        )

    return TacticalProbesResponse(
        case_id=case_id,
        suspect_id=suspect_id,
        demeanor_tell=demeanor_tell,
        probes=probes,
        composure=composure,
        composure_label=composure_label,
    )


@app.post("/cases/{case_id}/suspects/{suspect_id}/tts")
async def synthesize_suspect_tts_endpoint(
    case_id: str,
    suspect_id: str,
    payload: TTSRequest,
) -> Response:
    """Synthesize WAV audio for a suspect's spoken reply via gemini-3.8-flash-lite-tts."""
    store = get_store()
    try:
        case_truth, _ = await asyncio.to_thread(_load_case_and_meta, store, case_id)
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    suspect = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    try:
        wav_bytes = await asyncio.to_thread(
            synthesize_suspect_speech,
            payload.text,
            suspect.avatar_archetype,
            payload.visual_tell,
        )
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini TTS error: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"TTS synthesis unavailable: {exc}",
        ) from exc

    return Response(content=wav_bytes, media_type="audio/wav")


@app.get("/cases/{case_id}/suspects/{suspect_id}/portrait")
async def get_suspect_portrait_endpoint(
    case_id: str,
    suspect_id: str,
    mood: str = "composed",
) -> Response:
    """Generate or return a cached custom noir portrait for an unlocked suspect."""
    store = get_store()
    try:
        case_truth, meta = await asyncio.to_thread(_load_case_and_meta, store, case_id)
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    suspect = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    if suspect.id not in unlocked_suspect_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Suspect '{suspect.name}' has not entered the interrogation room yet.",
        )

    try:
        mime_type, img_bytes = await asyncio.to_thread(
            get_or_generate_portrait,
            case_id,
            suspect.id,
            suspect.name,
            suspect.role,
            suspect.public_bio,
            suspect.avatar_archetype,
            case_truth.setting,
            mood,
        )
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini image API error: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Portrait generation unavailable: {exc}",
        ) from exc

    return Response(
        content=img_bytes,
        media_type=mime_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.get("/cases/{case_id}/suspects/{suspect_id}/idle-video")
async def get_suspect_idle_video_endpoint(
    case_id: str,
    suspect_id: str,
) -> Response:
    """Return cached 3s idle video for an unlocked suspect, or trigger async prewarm (202)."""
    store = get_store()
    try:
        case_truth, meta = await asyncio.to_thread(_load_case_and_meta, store, case_id)
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    suspect = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    if suspect.id not in unlocked_suspect_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Suspect '{suspect.name}' has not entered the interrogation room yet.",
        )

    cached = await asyncio.to_thread(get_cached_idle_video, case_id, suspect.id)
    if cached is not None:
        mime_type, video_bytes = cached
        return Response(
            content=video_bytes,
            media_type=mime_type,
            headers={"Cache-Control": "public, max-age=86400"},
        )

    _schedule_idle_video_prewarm(store, case_id, case_truth, [suspect.id])
    return JSONResponse(status_code=status.HTTP_202_ACCEPTED, content={"status": "warming"})


@app.get("/cases/{case_id}/evidence/{evidence_id}/photo")
async def get_evidence_photo_endpoint(
    case_id: str,
    evidence_id: str,
) -> Response:
    """Generate or return a cached crime-scene photograph for an unlocked exhibit."""
    store = get_store()
    try:
        case_truth, meta = await asyncio.to_thread(_load_case_and_meta, store, case_id)
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    ev = next((e for e in case_truth.evidence if e.id == evidence_id), None)
    if ev is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Evidence '{evidence_id}' not found in case '{case_id}'.",
        )

    unlocked_set = _unlocked_set(case_truth, meta)
    if ev.id not in unlocked_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Evidence '{ev.title}' is still sealed.",
        )

    try:
        mime_type, img_bytes = await asyncio.to_thread(
            get_or_generate_evidence_photo,
            case_id,
            ev.id,
            ev.title,
            ev.description,
            ev.found_at,
            ev.category,
            case_truth.setting,
        )
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini image API error: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Evidence photo unavailable: {exc}",
        ) from exc

    return Response(
        content=img_bytes,
        media_type=mime_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.get("/cases/{case_id}/suspects/{suspect_id}/observation-photo")
async def get_suspect_observation_photo_endpoint(
    case_id: str,
    suspect_id: str,
    cue: str = "",
) -> Response:
    """Generate or return a cached macro close-up photo for an observed behavioral cue."""
    clean_cue = cue.strip()
    if not clean_cue:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Query parameter 'cue' must be non-empty.",
        )

    store = get_store()
    try:
        case_truth, meta = await asyncio.to_thread(_load_case_and_meta, store, case_id)
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    suspect = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    if suspect.id not in unlocked_suspect_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Suspect '{suspect.name}' has not entered the interrogation room yet.",
        )

    try:
        mime_type, img_bytes = await asyncio.to_thread(
            get_or_generate_observation_photo,
            case_id,
            suspect.id,
            clean_cue,
            suspect.role,
            suspect.avatar_archetype,
            case_truth.setting,
        )
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini image API error: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Observation photo unavailable: {exc}",
        ) from exc

    return Response(
        content=img_bytes,
        media_type=mime_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.post(
    "/cases/{case_id}/suspects/{suspect_id}/ask",
    response_model=AskResponse,
)
async def ask_suspect_endpoint(
    case_id: str,
    suspect_id: str,
    payload: AskRequest,
) -> AskResponse:
    """Ask a suspect one question in their isolated stateful Interactions API conversation."""
    store = get_store()

    try:
        case_truth, meta = await asyncio.to_thread(
            _load_case_and_meta, store, case_id
        )
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    if meta.get("closed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Case has already been closed with a signed report.",
        )

    suspect = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    if suspect.id not in unlocked_suspect_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Suspect '{suspect.name}' is not in the interrogation room yet.",
        )

    lock = await _get_thread_lock(case_id, suspect_id)
    lock_owner = uuid.uuid4().hex
    detective_name = meta.get("detective_name", "Detective")
    unlocked_set = _unlocked_set(case_truth, meta)

    async with lock:
        try:
            thread_state = await asyncio.to_thread(
                store.acquire_suspect_thread,
                case_id,
                suspect_id,
                lock_owner,
            )
        except ThreadBusyError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Failed to lock suspect thread in Firestore: {exc}",
            ) from exc

        if getattr(thread_state, "lawyered_up", False):
            await asyncio.to_thread(
                store.release_suspect_thread, case_id, suspect_id, lock_owner
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{suspect.name} invoked legal counsel and refuses further questions.",
            )

        committed = False
        visual_tell = "calm"
        newly_unlocked_items: list = []
        locked_for_suspect = [
            ev
            for ev in case_truth.evidence
            if not ev.initially_unlocked
            and ev.id not in unlocked_set
            and ev.unlocked_by_suspect_id == suspect.id
        ]
        try:
            ask_kwargs: dict[str, Any] = {}
            if _supports_kwarg(ask_suspect, "unlocked_suspect_ids"):
                ask_kwargs["unlocked_suspect_ids"] = unlocked_suspect_set
            ask_args = (
                (case_truth, suspect, thread_state, payload.question, detective_name)
                if detective_name != "Detective"
                else (case_truth, suspect, thread_state, payload.question)
            )
            (interaction_id, reply), prior_turns = await asyncio.gather(
                asyncio.to_thread(ask_suspect, *ask_args, **ask_kwargs),
                asyncio.to_thread(_load_turns_safe, store, case_id, suspect_id),
            )

            next_turn_num = thread_state.turn_number + 1
            est_composure, _ = compute_suspect_composure(
                suspect,
                [*prior_turns, {"turn_number": next_turn_num, "entry_type": "ask"}],
                revealed_lie_ids=thread_state.revealed_lie_ids,
                secret_revealed=thread_state.secret_revealed,
            )
            visual_tell, newly_unlocked_items = await asyncio.gather(
                asyncio.to_thread(
                    select_visual_tell_on_ask,
                    suspect,
                    next_turn_num,
                    payload.question,
                    reply,
                    est_composure,
                    thread_state.revealed_lie_ids,
                ),
                asyncio.to_thread(
                    evaluate_lead_discovery_on_ask,
                    suspect,
                    locked_for_suspect,
                    next_turn_num,
                    payload.question,
                    reply,
                ),
            )

            commit_kwargs: dict[str, Any] = {}
            if _supports_kwarg(store.commit_suspect_thread, "visual_tell"):
                commit_kwargs["visual_tell"] = visual_tell

            turn_number = await asyncio.to_thread(
                store.commit_suspect_thread,
                case_id,
                suspect_id,
                lock_owner,
                thread_state.turn_number,
                interaction_id,
                payload.question,
                reply,
                **commit_kwargs,
            )
            committed = True
        except ThreadBusyError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc
        except APIError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Gemini Interactions API error: {exc}",
            ) from exc
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Unexpected error during suspect turn: {exc}",
            ) from exc
        finally:
            if not committed:
                try:
                    await asyncio.to_thread(
                        store.release_suspect_thread,
                        case_id,
                        suspect_id,
                        lock_owner,
                    )
                except Exception:
                    pass

    if newly_unlocked_items:
        new_ids = [ev.id for ev in newly_unlocked_items]
        unlocked_set.update(new_ids)
        if hasattr(store, "unlock_evidence"):
            await asyncio.to_thread(store.unlock_evidence, case_id, new_ids)

    newly_unlocked_suspect_objs = evaluate_suspect_unlocks(
        case_truth=case_truth,
        current_suspect=suspect,
        unlocked_suspect_set=unlocked_suspect_set,
        reply=reply,
        turn_number=turn_number,
        cracked=False,
        lawyered_up=False,
    )
    if newly_unlocked_suspect_objs:
        new_sids = [s.id for s in newly_unlocked_suspect_objs]
        unlocked_suspect_set.update(new_sids)
        if hasattr(store, "unlock_suspects"):
            await asyncio.to_thread(store.unlock_suspects, case_id, new_sids)
        _schedule_portrait_prewarm(store, case_id, case_truth, new_sids, include_shaken=False)

    raw_turns = await asyncio.to_thread(_load_turns_safe, store, case_id, suspect_id)
    if not raw_turns:
        raw_turns = [{"turn_number": turn_number, "entry_type": "ask"}]
    composure, composure_label = compute_suspect_composure(
        suspect,
        raw_turns,
        revealed_lie_ids=thread_state.revealed_lie_ids,
        secret_revealed=thread_state.secret_revealed,
    )
    patience_pips = int(getattr(thread_state, "patience_pips", 2))
    lawyered_up = bool(getattr(thread_state, "lawyered_up", False))

    if newly_unlocked_items:
        _schedule_evidence_photo_prewarm(
            store, case_id, case_truth, [ev.id for ev in newly_unlocked_items]
        )

    return AskResponse(
        case_id=case_id,
        suspect_id=suspect.id,
        suspect_name=suspect.name,
        reply=reply,
        turn_number=turn_number,
        composure=composure,
        composure_label=composure_label,
        visual_tell=visual_tell,  # type: ignore[arg-type]
        patience_pips=patience_pips,
        lawyered_up=lawyered_up,
        newly_unlocked_evidence=[to_public_evidence(ev) for ev in newly_unlocked_items],
        remaining_locked_leads=build_locked_leads(
            case_truth, unlocked_set, unlocked_suspect_set
        ),
        newly_unlocked_suspects=_build_unlocked_public_suspects(
            case_truth, newly_unlocked_suspect_objs, unlocked_set
        ),
        locked_suspects_count=max(
            0, len(case_truth.suspects) - len(unlocked_suspect_set)
        ),
    )


@app.post(
    "/cases/{case_id}/suspects/{suspect_id}/confront",
    response_model=ConfrontResponse,
)
async def confront_suspect_endpoint(
    case_id: str,
    suspect_id: str,
    payload: ConfrontRequest,
) -> ConfrontResponse:
    """Confront a suspect with a pinned transcript quote paired with a discovered clue."""
    store = get_store()

    try:
        case_truth, meta = await asyncio.to_thread(
            _load_case_and_meta, store, case_id
        )
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    if meta.get("closed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Case has already been closed with a signed report.",
        )

    suspect = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    if suspect.id not in unlocked_suspect_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Suspect '{suspect.name}' is not in the interrogation room yet.",
        )

    evidence = next((e for e in case_truth.evidence if e.id == payload.evidence_id), None)
    if evidence is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Evidence '{payload.evidence_id}' not found in case '{case_id}'.",
        )

    unlocked_set = _unlocked_set(case_truth, meta)
    if evidence.id not in unlocked_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Evidence '{evidence.id}' has not been discovered yet.",
        )

    lock = await _get_thread_lock(case_id, suspect_id)
    lock_owner = uuid.uuid4().hex
    detective_name = meta.get("detective_name", "Detective")

    async with lock:
        try:
            thread_state = await asyncio.to_thread(
                store.acquire_suspect_thread,
                case_id,
                suspect_id,
                lock_owner,
            )
        except ThreadBusyError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Failed to lock suspect thread in Firestore: {exc}",
            ) from exc

        if getattr(thread_state, "lawyered_up", False):
            await asyncio.to_thread(
                store.release_suspect_thread, case_id, suspect_id, lock_owner
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{suspect.name} invoked legal counsel and refuses further confrontations.",
            )

        committed = False
        try:
            turns = await asyncio.to_thread(
                _load_turns_safe, store, case_id, suspect_id
            )
            verified_quote = verify_quote_in_turns(
                payload.pinned_quote,
                turns,
                suspect.opening_statement or suspect.alibi,
            )
        except ValueError as exc:
            await asyncio.to_thread(
                store.release_suspect_thread, case_id, suspect_id, lock_owner
            )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc

        try:
            tut_override = (
                get_tutorial_confront_override(suspect, evidence, verified_quote)
                if is_tutorial_case_id(case_id)
                else None
            )
            if tut_override is not None:
                cracked, confidence, target_lie, tut_reply = tut_override
            else:
                tut_reply = None
                cracked, confidence, target_lie = await asyncio.to_thread(
                    evaluate_confrontation,
                    suspect,
                    evidence,
                    verified_quote,
                )
            current_pips = int(getattr(thread_state, "patience_pips", 2))
            if cracked:
                new_pips = current_pips
                new_lawyered = False
                visual_tell = "rattled_crack"
                trap_type = (
                    "guilty_knowledge"
                    if target_lie and target_lie.lie_type == "guilty_knowledge"
                    else "contradiction"
                )
            else:
                new_pips = max(0, current_pips - 1)
                new_lawyered = new_pips == 0
                visual_tell = "lawyered_up" if new_lawyered else "defensive_glare"
                trap_type = "contradiction"

            if tut_reply is not None:
                interaction_id = thread_state.last_interaction_id or f"tut_{uuid.uuid4().hex[:8]}"
                reply = tut_reply
                updated_lies = list(thread_state.revealed_lie_ids)
                if target_lie and target_lie.id not in updated_lies:
                    updated_lies.append(target_lie.id)
                updated_secret_revealed = bool(thread_state.secret_revealed or not suspect.is_guilty)
            elif new_lawyered:
                (
                    interaction_id,
                    reply,
                    updated_lies,
                    updated_secret_revealed,
                ) = await asyncio.to_thread(
                    confront_suspect,
                    case_truth,
                    suspect,
                    thread_state,
                    verified_quote,
                    evidence,
                    cracked,
                    target_lie,
                    detective_name,
                    lawyered_up_now=True,
                )
            else:
                (
                    interaction_id,
                    reply,
                    updated_lies,
                    updated_secret_revealed,
                ) = await asyncio.to_thread(
                    confront_suspect,
                    case_truth,
                    suspect,
                    thread_state,
                    verified_quote,
                    evidence,
                    cracked,
                    target_lie,
                    detective_name,
                )

            outcome = "cracked" if cracked else "held_firm"
            commit_kwargs: dict[str, Any] = {
                "entry_type": "confront",
                "pinned_quote": verified_quote,
                "evidence_id": evidence.id,
                "evidence_title": evidence.title,
                "outcome": outcome,
                "decision_confidence": confidence,
                "revealed_lie_ids": updated_lies,
                "secret_revealed": updated_secret_revealed,
            }
            if _supports_kwarg(store.commit_suspect_thread, "patience_pips"):
                commit_kwargs["patience_pips"] = new_pips
            if _supports_kwarg(store.commit_suspect_thread, "lawyered_up"):
                commit_kwargs["lawyered_up"] = new_lawyered
            if _supports_kwarg(store.commit_suspect_thread, "visual_tell"):
                commit_kwargs["visual_tell"] = visual_tell
            if _supports_kwarg(store.commit_suspect_thread, "trap_type"):
                commit_kwargs["trap_type"] = trap_type

            turn_number = await asyncio.to_thread(
                store.commit_suspect_thread,
                case_id,
                suspect_id,
                lock_owner,
                thread_state.turn_number,
                interaction_id,
                f'Confronted with "{verified_quote}" vs [{evidence.title}]',
                reply,
                **commit_kwargs,
            )
            committed = True
        except ThreadBusyError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc
        except APIError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Gemini API error during confrontation: {exc}",
            ) from exc
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Unexpected error during confrontation: {exc}",
            ) from exc
        finally:
            if not committed:
                try:
                    await asyncio.to_thread(
                        store.release_suspect_thread,
                        case_id,
                        suspect_id,
                        lock_owner,
                    )
                except Exception:
                    pass

    newly_unlocked_items = []
    unlocked_via_subpoena = False
    if cracked or new_lawyered:
        newly_unlocked_items = [
            ev
            for ev in case_truth.evidence
            if not ev.initially_unlocked
            and ev.id not in unlocked_set
            and ev.unlocked_by_suspect_id == suspect.id
        ]
        unlocked_via_subpoena = bool(new_lawyered and not cracked and newly_unlocked_items)
        if newly_unlocked_items:
            new_ids = [ev.id for ev in newly_unlocked_items]
            unlocked_set.update(new_ids)
            if hasattr(store, "unlock_evidence"):
                await asyncio.to_thread(store.unlock_evidence, case_id, new_ids)

    all_locked_now = _all_unlocked_lawyered_up(
        store,
        case_id,
        case_truth,
        unlocked_suspect_set,
        override_suspect_id=suspect.id,
        override_lawyered=new_lawyered,
    )
    newly_unlocked_suspect_objs = evaluate_suspect_unlocks(
        case_truth=case_truth,
        current_suspect=suspect,
        unlocked_suspect_set=unlocked_suspect_set,
        reply=reply,
        turn_number=turn_number,
        cracked=cracked,
        lawyered_up=new_lawyered,
        all_unlocked_lawyered_up=all_locked_now,
    )
    if newly_unlocked_suspect_objs:
        new_sids = [s.id for s in newly_unlocked_suspect_objs]
        unlocked_suspect_set.update(new_sids)
        if hasattr(store, "unlock_suspects"):
            await asyncio.to_thread(store.unlock_suspects, case_id, new_sids)
        _schedule_portrait_prewarm(store, case_id, case_truth, new_sids, include_shaken=False)

    raw_turns = await asyncio.to_thread(_load_turns_safe, store, case_id, suspect_id)
    if not raw_turns:
        raw_turns = [
            {"turn_number": turn_number, "entry_type": "confront", "outcome": outcome}
        ]
    if cracked:
        _schedule_portrait_prewarm(
            store, case_id, case_truth, [suspect.id], include_shaken=True
        )
    composure, composure_label = compute_suspect_composure(
        suspect,
        raw_turns,
        revealed_lie_ids=updated_lies,
        secret_revealed=updated_secret_revealed,
    )

    if newly_unlocked_items:
        _schedule_evidence_photo_prewarm(
            store, case_id, case_truth, [ev.id for ev in newly_unlocked_items]
        )

    return ConfrontResponse(
        case_id=case_id,
        suspect_id=suspect.id,
        suspect_name=suspect.name,
        turn_number=turn_number,
        pinned_quote=verified_quote,
        evidence_id=evidence.id,
        evidence_title=evidence.title,
        outcome=outcome,
        decision_confidence=confidence,
        reply=reply,
        composure=composure,
        composure_label=composure_label,
        visual_tell=visual_tell,  # type: ignore[arg-type]
        trap_type=trap_type,  # type: ignore[arg-type]
        patience_pips=new_pips,
        lawyered_up=new_lawyered,
        newly_unlocked_evidence=[
            _subpoena_evidence_copy(ev, unlocked_via_subpoena)
            for ev in newly_unlocked_items
        ],
        remaining_locked_leads=build_locked_leads(
            case_truth, unlocked_set, unlocked_suspect_set
        ),
        newly_unlocked_suspects=_build_unlocked_public_suspects(
            case_truth, newly_unlocked_suspect_objs, unlocked_set
        ),
        locked_suspects_count=max(
            0, len(case_truth.suspects) - len(unlocked_suspect_set)
        ),
    )


@app.post(
    "/cases/{case_id}/accuse",
    response_model=AccuseResponse,
)
async def accuse_endpoint(
    case_id: str,
    payload: AccuseRequest,
) -> AccuseResponse:
    """Score the detective's final accusation, close the case, and return the signed report."""
    store = get_store()

    try:
        case_truth, meta = await asyncio.to_thread(
            _load_case_and_meta, store, case_id
        )
    except CaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    if meta.get("closed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Case has already been closed with a signed report.",
        )

    unlocked_set = _unlocked_set(case_truth, meta)
    locked_cited = [eid for eid in payload.evidence_ids if eid not in unlocked_set]
    if locked_cited:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cite undiscovered locked evidence: {', '.join(locked_cited)}.",
        )

    try:
        report = await asyncio.to_thread(
            score_accusation,
            case_id,
            case_truth,
            payload,
            meta.get("detective_name", "Detective"),
            isinstance(store, FirestoreStore),
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini Decisions API error during accusation scoring: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to score accusation: {exc}",
        ) from exc

    try:
        await asyncio.to_thread(
            store.close_case_with_accusation,
            case_id,
            report.model_dump(mode="json"),
        )
    except CaseClosedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to close case in Firestore: {exc}",
        ) from exc

    return report


def _build_probes_for_suspect(
    store: FirestoreStore,
    case_id: str,
    case_truth: CaseTruth,
    meta: dict[str, Any],
    suspect_id: str,
    unlocked_set: set[str],
    unlocked_suspect_set: set[str],
) -> TacticalProbesResponse:
    suspect_truth = next(s for s in case_truth.suspects if s.id == suspect_id)
    raw_turns = _load_turns_safe(store, case_id, suspect_id)
    turn_views = [_to_transcript_turn_view(t) for t in raw_turns]
    composure, composure_label = compute_suspect_composure(suspect_truth, raw_turns)
    st = _get_suspect_state_safe(store, case_id, suspect_id, raw_turns)
    case_view = to_public_case_view(
        case_id,
        case_truth,
        detective_name=meta.get("detective_name", "Detective"),
        generation_ms=meta.get("generation_ms"),
        closed=bool(meta.get("closed", False)),
        unlocked_evidence_ids=unlocked_set,
        suspect_composure={suspect_id: (composure, composure_label)},
        unlocked_suspect_ids=unlocked_suspect_set,
        suspect_states={suspect_id: st},
        case_model=meta.get("case_model"),
        repair_attempts_used=int(meta.get("repair_attempts_used") or 0),
    )
    public_suspect = next(s for s in case_view.suspects if s.id == suspect_id)
    if is_tutorial_case_id(case_id):
        demeanor_tell, probes = get_tutorial_probes(suspect_truth, turn_views)
    else:
        demeanor_tell, probes = generate_tactical_probes(case_view, public_suspect, turn_views)
    return TacticalProbesResponse(
        case_id=case_id,
        suspect_id=suspect_id,
        demeanor_tell=demeanor_tell,
        probes=probes,
        composure=composure,
        composure_label=composure_label,
    )


@app.post("/cases/{case_id}/suspects/{suspect_id}/ask/stream")
async def ask_suspect_stream_endpoint(
    case_id: str,
    suspect_id: str,
    payload: AskRequest,
) -> StreamingResponse:
    """Stream one suspect interrogation turn via SSE (deltas -> complete -> probes -> done)."""
    store = get_store()

    try:
        case_truth, meta = await asyncio.to_thread(_load_case_and_meta, store, case_id)
    except CaseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    if meta.get("closed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Case has already been closed with a signed report.",
        )

    suspect = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    if suspect.id not in unlocked_suspect_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Suspect '{suspect.name}' is not in the interrogation room yet.",
        )

    unlocked_set = _unlocked_set(case_truth, meta)
    detective_name = meta.get("detective_name", "Detective")

    async def _event_stream():
        lock = await _get_thread_lock(case_id, suspect_id)
        lock_owner = uuid.uuid4().hex
        loop = asyncio.get_running_loop()

        async with lock:
            try:
                thread_state = await asyncio.to_thread(
                    store.acquire_suspect_thread,
                    case_id,
                    suspect_id,
                    lock_owner,
                )
            except ThreadBusyError as exc:
                yield _sse_frame("error", {"detail": str(exc)})
                return
            except Exception as exc:
                yield _sse_frame("error", {"detail": f"Failed to lock thread: {exc}"})
                return

            if getattr(thread_state, "lawyered_up", False):
                await asyncio.to_thread(
                    store.release_suspect_thread, case_id, suspect_id, lock_owner
                )
                yield _sse_frame(
                    "error",
                    {
                        "detail": f"{suspect.name} invoked legal counsel and refuses further questions."
                    },
                )
                return

            committed = False
            try:
                queue: asyncio.Queue[Optional[str]] = asyncio.Queue()

                def _run_stream() -> tuple[str, str]:
                    try:
                        return ask_suspect_stream(
                            case_truth=case_truth,
                            suspect=suspect,
                            thread=thread_state,
                            question=payload.question,
                            on_delta=lambda chunk: loop.call_soon_threadsafe(
                                queue.put_nowait, chunk
                            ),
                            detective_name=detective_name,
                            unlocked_suspect_ids=unlocked_suspect_set,
                        )
                    finally:
                        loop.call_soon_threadsafe(queue.put_nowait, None)

                prior_turns_task = asyncio.create_task(
                    asyncio.to_thread(_load_turns_safe, store, case_id, suspect_id)
                )
                stream_task = asyncio.create_task(asyncio.to_thread(_run_stream))

                while True:
                    chunk = await queue.get()
                    if chunk is None:
                        break
                    yield _sse_frame("delta", {"text": chunk})

                interaction_id, reply = await stream_task
                prior_turns = await prior_turns_task

                next_turn_num = thread_state.turn_number + 1
                est_composure, _ = compute_suspect_composure(
                    suspect,
                    [*prior_turns, {"turn_number": next_turn_num, "entry_type": "ask"}],
                    revealed_lie_ids=thread_state.revealed_lie_ids,
                    secret_revealed=thread_state.secret_revealed,
                )
                locked_for_suspect = [
                    ev
                    for ev in case_truth.evidence
                    if not ev.initially_unlocked
                    and ev.id not in unlocked_set
                    and ev.unlocked_by_suspect_id == suspect.id
                ]
                visual_tell, newly_unlocked_items = await asyncio.gather(
                    asyncio.to_thread(
                        select_visual_tell_on_ask,
                        suspect,
                        next_turn_num,
                        payload.question,
                        reply,
                        est_composure,
                        thread_state.revealed_lie_ids,
                    ),
                    asyncio.to_thread(
                        evaluate_lead_discovery_on_ask,
                        suspect,
                        locked_for_suspect,
                        next_turn_num,
                        payload.question,
                        reply,
                    ),
                )

                commit_kwargs: dict[str, Any] = {}
                if _supports_kwarg(store.commit_suspect_thread, "visual_tell"):
                    commit_kwargs["visual_tell"] = visual_tell

                turn_number = await asyncio.to_thread(
                    store.commit_suspect_thread,
                    case_id,
                    suspect_id,
                    lock_owner,
                    thread_state.turn_number,
                    interaction_id,
                    payload.question,
                    reply,
                    **commit_kwargs,
                )
                committed = True
            except Exception as exc:
                yield _sse_frame("error", {"detail": str(exc)})
                return
            finally:
                if not committed:
                    try:
                        await asyncio.to_thread(
                            store.release_suspect_thread,
                            case_id,
                            suspect_id,
                            lock_owner,
                        )
                    except Exception:
                        pass

        if newly_unlocked_items:
            new_ids = [ev.id for ev in newly_unlocked_items]
            unlocked_set.update(new_ids)
            if hasattr(store, "unlock_evidence"):
                await asyncio.to_thread(store.unlock_evidence, case_id, new_ids)

        newly_unlocked_suspect_objs = evaluate_suspect_unlocks(
            case_truth=case_truth,
            current_suspect=suspect,
            unlocked_suspect_set=unlocked_suspect_set,
            reply=reply,
            turn_number=turn_number,
            cracked=False,
            lawyered_up=False,
        )
        if newly_unlocked_suspect_objs:
            new_sids = [s.id for s in newly_unlocked_suspect_objs]
            unlocked_suspect_set.update(new_sids)
            if hasattr(store, "unlock_suspects"):
                await asyncio.to_thread(store.unlock_suspects, case_id, new_sids)
            _schedule_portrait_prewarm(
                store, case_id, case_truth, new_sids, include_shaken=False
            )

        raw_turns = await asyncio.to_thread(_load_turns_safe, store, case_id, suspect_id)
        if not raw_turns:
            raw_turns = [{"turn_number": turn_number, "entry_type": "ask"}]
        composure, composure_label = compute_suspect_composure(
            suspect,
            raw_turns,
            revealed_lie_ids=thread_state.revealed_lie_ids,
            secret_revealed=thread_state.secret_revealed,
        )
        if newly_unlocked_items:
            _schedule_evidence_photo_prewarm(
                store, case_id, case_truth, [ev.id for ev in newly_unlocked_items]
            )
        ask_resp = AskResponse(
            case_id=case_id,
            suspect_id=suspect.id,
            suspect_name=suspect.name,
            reply=reply,
            turn_number=turn_number,
            composure=composure,
            composure_label=composure_label,
            visual_tell=visual_tell,  # type: ignore[arg-type]
            patience_pips=int(getattr(thread_state, "patience_pips", 2)),
            lawyered_up=bool(getattr(thread_state, "lawyered_up", False)),
            newly_unlocked_evidence=[
                to_public_evidence(ev) for ev in newly_unlocked_items
            ],
            remaining_locked_leads=build_locked_leads(
                case_truth, unlocked_set, unlocked_suspect_set
            ),
            newly_unlocked_suspects=_build_unlocked_public_suspects(
                case_truth, newly_unlocked_suspect_objs, unlocked_set
            ),
            locked_suspects_count=max(
                0, len(case_truth.suspects) - len(unlocked_suspect_set)
            ),
        )
        yield _sse_frame("complete", ask_resp.model_dump(mode="json"))

        try:
            probes_resp = await asyncio.to_thread(
                _build_probes_for_suspect,
                store,
                case_id,
                case_truth,
                meta,
                suspect_id,
                unlocked_set,
                unlocked_suspect_set,
            )
            yield _sse_frame("probes", probes_resp.model_dump(mode="json"))
        except Exception:
            pass
        yield _sse_frame("done", {})

    return StreamingResponse(
        _event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/cases/{case_id}/suspects/{suspect_id}/confront/stream")
async def confront_suspect_stream_endpoint(
    case_id: str,
    suspect_id: str,
    payload: ConfrontRequest,
) -> StreamingResponse:
    """Stream a confrontation via SSE (verdict -> deltas -> complete -> probes -> done)."""
    store = get_store()

    try:
        case_truth, meta = await asyncio.to_thread(_load_case_and_meta, store, case_id)
    except CaseNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DefaultCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Firestore ADC credentials missing: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to load case from Firestore: {exc}",
        ) from exc

    if meta.get("closed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Case has already been closed with a signed report.",
        )

    suspect = next((s for s in case_truth.suspects if s.id == suspect_id), None)
    if suspect is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Suspect '{suspect_id}' not found in case '{case_id}'.",
        )

    unlocked_suspect_set = _unlocked_suspect_set(case_truth, meta)
    if suspect.id not in unlocked_suspect_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Suspect '{suspect.name}' is not in the interrogation room yet.",
        )

    evidence = next((e for e in case_truth.evidence if e.id == payload.evidence_id), None)
    if evidence is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Evidence '{payload.evidence_id}' not found in case '{case_id}'.",
        )

    unlocked_set = _unlocked_set(case_truth, meta)
    if evidence.id not in unlocked_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Evidence '{evidence.id}' has not been discovered yet.",
        )

    try:
        pre_turns = await asyncio.to_thread(_load_turns_safe, store, case_id, suspect_id)
        verify_quote_in_turns(
            payload.pinned_quote,
            pre_turns,
            suspect.opening_statement or suspect.alibi,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    detective_name = meta.get("detective_name", "Detective")

    async def _event_stream():
        lock = await _get_thread_lock(case_id, suspect_id)
        lock_owner = uuid.uuid4().hex
        loop = asyncio.get_running_loop()

        async with lock:
            try:
                thread_state = await asyncio.to_thread(
                    store.acquire_suspect_thread,
                    case_id,
                    suspect_id,
                    lock_owner,
                )
            except ThreadBusyError as exc:
                yield _sse_frame("error", {"detail": str(exc)})
                return
            except Exception as exc:
                yield _sse_frame("error", {"detail": f"Failed to lock thread: {exc}"})
                return

            if getattr(thread_state, "lawyered_up", False):
                await asyncio.to_thread(
                    store.release_suspect_thread, case_id, suspect_id, lock_owner
                )
                yield _sse_frame(
                    "error",
                    {
                        "detail": f"{suspect.name} invoked legal counsel and refuses further confrontations."
                    },
                )
                return

            committed = False
            try:
                turns = await asyncio.to_thread(
                    _load_turns_safe, store, case_id, suspect_id
                )
                verified_quote = verify_quote_in_turns(
                    payload.pinned_quote,
                    turns,
                    suspect.opening_statement or suspect.alibi,
                )
                tut_override = (
                    get_tutorial_confront_override(suspect, evidence, verified_quote)
                    if is_tutorial_case_id(case_id)
                    else None
                )
                if tut_override is not None:
                    cracked, confidence, target_lie, tut_reply = tut_override
                else:
                    tut_reply = None
                    cracked, confidence, target_lie = await asyncio.to_thread(
                        evaluate_confrontation,
                        suspect,
                        evidence,
                        verified_quote,
                    )
                current_pips = int(getattr(thread_state, "patience_pips", 2))
                if cracked:
                    new_pips = current_pips
                    new_lawyered = False
                    visual_tell = "rattled_crack"
                    trap_type = (
                        "guilty_knowledge"
                        if target_lie and target_lie.lie_type == "guilty_knowledge"
                        else "contradiction"
                    )
                else:
                    new_pips = max(0, current_pips - 1)
                    new_lawyered = new_pips == 0
                    visual_tell = "lawyered_up" if new_lawyered else "defensive_glare"
                    trap_type = "contradiction"

                outcome = "cracked" if cracked else "held_firm"
                yield _sse_frame(
                    "verdict",
                    {
                        "outcome": outcome,
                        "decision_confidence": confidence,
                        "trap_type": trap_type,
                        "patience_pips": new_pips,
                        "lawyered_up": new_lawyered,
                        "visual_tell": visual_tell,
                    },
                )

                if tut_reply is not None:
                    yield _sse_frame("delta", {"text": tut_reply})
                    interaction_id = thread_state.last_interaction_id or f"tut_{uuid.uuid4().hex[:8]}"
                    reply = tut_reply
                    updated_lies = list(thread_state.revealed_lie_ids)
                    if target_lie and target_lie.id not in updated_lies:
                        updated_lies.append(target_lie.id)
                    updated_secret_revealed = bool(thread_state.secret_revealed or not suspect.is_guilty)
                else:
                    queue: asyncio.Queue[Optional[str]] = asyncio.Queue()

                    def _run_stream():
                        try:
                            return confront_suspect_stream(
                                case_truth=case_truth,
                                suspect=suspect,
                                thread=thread_state,
                                pinned_quote=verified_quote,
                                evidence=evidence,
                                cracked=cracked,
                                target_lie=target_lie,
                                on_delta=lambda chunk: loop.call_soon_threadsafe(
                                    queue.put_nowait, chunk
                                ),
                                detective_name=detective_name,
                                lawyered_up_now=new_lawyered,
                                unlocked_suspect_ids=unlocked_suspect_set,
                            )
                        finally:
                            loop.call_soon_threadsafe(queue.put_nowait, None)

                    stream_task = asyncio.create_task(asyncio.to_thread(_run_stream))
                    while True:
                        chunk = await queue.get()
                        if chunk is None:
                            break
                        yield _sse_frame("delta", {"text": chunk})

                    (
                        interaction_id,
                        reply,
                        updated_lies,
                        updated_secret_revealed,
                    ) = await stream_task

                commit_kwargs: dict[str, Any] = {
                    "entry_type": "confront",
                    "pinned_quote": verified_quote,
                    "evidence_id": evidence.id,
                    "evidence_title": evidence.title,
                    "outcome": outcome,
                    "decision_confidence": confidence,
                    "revealed_lie_ids": updated_lies,
                    "secret_revealed": updated_secret_revealed,
                }
                if _supports_kwarg(store.commit_suspect_thread, "patience_pips"):
                    commit_kwargs["patience_pips"] = new_pips
                if _supports_kwarg(store.commit_suspect_thread, "lawyered_up"):
                    commit_kwargs["lawyered_up"] = new_lawyered
                if _supports_kwarg(store.commit_suspect_thread, "visual_tell"):
                    commit_kwargs["visual_tell"] = visual_tell
                if _supports_kwarg(store.commit_suspect_thread, "trap_type"):
                    commit_kwargs["trap_type"] = trap_type

                turn_number = await asyncio.to_thread(
                    store.commit_suspect_thread,
                    case_id,
                    suspect_id,
                    lock_owner,
                    thread_state.turn_number,
                    interaction_id,
                    f'Confronted with "{verified_quote}" vs [{evidence.title}]',
                    reply,
                    **commit_kwargs,
                )
                committed = True
            except Exception as exc:
                yield _sse_frame("error", {"detail": str(exc)})
                return
            finally:
                if not committed:
                    try:
                        await asyncio.to_thread(
                            store.release_suspect_thread,
                            case_id,
                            suspect_id,
                            lock_owner,
                        )
                    except Exception:
                        pass

        newly_unlocked_items = []
        unlocked_via_subpoena = False
        if cracked or new_lawyered:
            newly_unlocked_items = [
                ev
                for ev in case_truth.evidence
                if not ev.initially_unlocked
                and ev.id not in unlocked_set
                and ev.unlocked_by_suspect_id == suspect.id
            ]
            unlocked_via_subpoena = bool(
                new_lawyered and not cracked and newly_unlocked_items
            )
            if newly_unlocked_items:
                new_ids = [ev.id for ev in newly_unlocked_items]
                unlocked_set.update(new_ids)
                if hasattr(store, "unlock_evidence"):
                    await asyncio.to_thread(store.unlock_evidence, case_id, new_ids)

        all_locked_now = _all_unlocked_lawyered_up(
            store,
            case_id,
            case_truth,
            unlocked_suspect_set,
            override_suspect_id=suspect.id,
            override_lawyered=new_lawyered,
        )
        newly_unlocked_suspect_objs = evaluate_suspect_unlocks(
            case_truth=case_truth,
            current_suspect=suspect,
            unlocked_suspect_set=unlocked_suspect_set,
            reply=reply,
            turn_number=turn_number,
            cracked=cracked,
            lawyered_up=new_lawyered,
            all_unlocked_lawyered_up=all_locked_now,
        )
        if newly_unlocked_suspect_objs:
            new_sids = [s.id for s in newly_unlocked_suspect_objs]
            unlocked_suspect_set.update(new_sids)
            if hasattr(store, "unlock_suspects"):
                await asyncio.to_thread(store.unlock_suspects, case_id, new_sids)
            _schedule_portrait_prewarm(
                store, case_id, case_truth, new_sids, include_shaken=False
            )

        raw_turns = await asyncio.to_thread(_load_turns_safe, store, case_id, suspect_id)
        if not raw_turns:
            raw_turns = [
                {"turn_number": turn_number, "entry_type": "confront", "outcome": outcome}
            ]
        if cracked:
            _schedule_portrait_prewarm(
                store, case_id, case_truth, [suspect.id], include_shaken=True
            )
        composure, composure_label = compute_suspect_composure(
            suspect,
            raw_turns,
            revealed_lie_ids=updated_lies,
            secret_revealed=updated_secret_revealed,
        )
        if newly_unlocked_items:
            _schedule_evidence_photo_prewarm(
                store, case_id, case_truth, [ev.id for ev in newly_unlocked_items]
            )
        confront_resp = ConfrontResponse(
            case_id=case_id,
            suspect_id=suspect.id,
            suspect_name=suspect.name,
            turn_number=turn_number,
            pinned_quote=verified_quote,
            evidence_id=evidence.id,
            evidence_title=evidence.title,
            outcome=outcome,
            decision_confidence=confidence,
            reply=reply,
            composure=composure,
            composure_label=composure_label,
            visual_tell=visual_tell,  # type: ignore[arg-type]
            trap_type=trap_type,  # type: ignore[arg-type]
            patience_pips=new_pips,
            lawyered_up=new_lawyered,
            newly_unlocked_evidence=[
                _subpoena_evidence_copy(ev, unlocked_via_subpoena)
                for ev in newly_unlocked_items
            ],
            remaining_locked_leads=build_locked_leads(
                case_truth, unlocked_set, unlocked_suspect_set
            ),
            newly_unlocked_suspects=_build_unlocked_public_suspects(
                case_truth, newly_unlocked_suspect_objs, unlocked_set
            ),
            locked_suspects_count=max(
                0, len(case_truth.suspects) - len(unlocked_suspect_set)
            ),
        )
        yield _sse_frame("complete", confront_resp.model_dump(mode="json"))

        if not new_lawyered:
            try:
                probes_resp = await asyncio.to_thread(
                    _build_probes_for_suspect,
                    store,
                    case_id,
                    case_truth,
                    meta,
                    suspect_id,
                    unlocked_set,
                    unlocked_suspect_set,
                )
                yield _sse_frame("probes", probes_resp.model_dump(mode="json"))
            except Exception:
                pass
        yield _sse_frame("done", {})

    return StreamingResponse(
        _event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
