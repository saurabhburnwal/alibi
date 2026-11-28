"""Firestore persistence for ground-truth cases and concurrency-safe suspect threads."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Any, Optional

import firebase_admin
from dotenv import load_dotenv
from firebase_admin import credentials, firestore
from google.cloud.firestore_v1 import Client as FirestoreClient
from google.cloud.firestore_v1 import Transaction

from app.schemas import CaseTruth

load_dotenv()


class CaseNotFoundError(LookupError):
    """Raised when a case ID does not exist in Firestore."""


class SuspectNotFoundError(LookupError):
    """Raised when a suspect ID does not belong to the specified case."""


class ThreadBusyError(RuntimeError):
    """Raised when another ask is concurrently updating the same suspect thread."""


class CaseClosedError(RuntimeError):
    """Raised when attempting to question, confront, or re-accuse a closed case."""


@dataclass
class SuspectThreadState:
    suspect_id: str
    last_interaction_id: Optional[str] = None
    turn_number: int = 0
    revealed_lie_ids: list[str] = field(default_factory=list)
    secret_revealed: bool = False
    patience_pips: int = 2
    lawyered_up: bool = False
    visual_tell: str = "calm"


def _init_firebase_app() -> firebase_admin.App:
    """Initialize Firebase Admin SDK using ADC by default (optional service account JSON)."""
    try:
        return firebase_admin.get_app()
    except ValueError:
        pass

    creds_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
    if creds_path:
        cred = credentials.Certificate(creds_path)
    else:
        if "GOOGLE_APPLICATION_CREDENTIALS" in os.environ and not os.environ[
            "GOOGLE_APPLICATION_CREDENTIALS"
        ].strip():
            os.environ.pop("GOOGLE_APPLICATION_CREDENTIALS", None)
        cred = credentials.ApplicationDefault()

    options: dict[str, Any] = {}
    project_id = os.getenv("GOOGLE_CLOUD_PROJECT", "").strip()
    if project_id:
        options["projectId"] = project_id

    return firebase_admin.initialize_app(cred, options=options or None)


@lru_cache(maxsize=1)
def get_firestore_client() -> FirestoreClient:
    """Return a cached Firestore client using Admin SDK credentials."""
    app = _init_firebase_app()
    database_id = os.getenv("FIRESTORE_DATABASE_ID", "").strip()
    if database_id and database_id != "(default)":
        return firestore.client(app=app, database_id=database_id)
    return firestore.client(app=app)


class FirestoreStore:
    """Repository for cases (ground truth) and per-suspect interrogation threads."""

    def __init__(self, db: Optional[FirestoreClient] = None) -> None:
        self._db = db

    @property
    def db(self) -> FirestoreClient:
        if self._db is None:
            self._db = get_firestore_client()
        return self._db

    def save_case(
        self,
        case_id: str,
        truth: CaseTruth,
        case_model: str,
        detective_name: str = "Detective",
        generation_ms: Optional[int] = None,
        repair_attempts_used: int = 0,
    ) -> None:
        """Persist full mystery ground truth and metadata in Firestore."""
        doc_ref = self.db.collection("cases").document(case_id)
        starter_ids = [e.id for e in truth.evidence if e.initially_unlocked]
        starter_suspect_ids = [s.id for s in truth.suspects if s.initially_available]
        if not starter_suspect_ids and truth.suspects:
            starter_suspect_ids = [truth.recommended_first_suspect_id or truth.suspects[0].id]

        doc_ref.set(
            {
                "case_id": case_id,
                "case_model": case_model,
                "repair_attempts_used": int(repair_attempts_used or 0),
                "detective_name": detective_name or "Detective",
                "generation_ms": generation_ms,
                "closed": False,
                "title": truth.title,
                "hook_line": truth.hook_line or truth.crime_summary,
                "victim_name": truth.victim_name,
                "setting": truth.setting,
                "suspect_count": len(truth.suspects),
                "total_evidence_count": len(truth.evidence),
                "unlocked_evidence_ids": starter_ids,
                "unlocked_suspect_ids": starter_suspect_ids,
                "created_at": firestore.SERVER_TIMESTAMP,
                "truth": truth.model_dump(mode="json"),
            }
        )

    def get_case_metadata_and_truth(
        self, case_id: str
    ) -> tuple[CaseTruth, dict[str, Any]]:
        """Load full mystery ground truth and case metadata from Firestore (backend-only)."""
        snap = self.db.collection("cases").document(case_id).get()
        if not snap.exists:
            raise CaseNotFoundError(f"Case '{case_id}' was not found.")
        data = snap.to_dict() or {}
        truth_data = data.get("truth")
        if not truth_data:
            raise CaseNotFoundError(f"Case '{case_id}' is missing ground truth data.")
        truth = CaseTruth.model_validate(truth_data)
        default_unlocked = [e.id for e in truth.evidence if e.initially_unlocked]
        raw_unlocked = data.get("unlocked_evidence_ids")
        unlocked_ids = (
            list(raw_unlocked) if isinstance(raw_unlocked, list) else default_unlocked
        )
        default_suspects = [s.id for s in truth.suspects if s.initially_available]
        if not default_suspects and truth.suspects:
            default_suspects = [truth.recommended_first_suspect_id or truth.suspects[0].id]
        raw_suspects = data.get("unlocked_suspect_ids")
        unlocked_suspect_ids = (
            list(raw_suspects) if isinstance(raw_suspects, list) else default_suspects
        )
        meta = {
            "detective_name": data.get("detective_name") or "Detective",
            "generation_ms": data.get("generation_ms"),
            "case_model": data.get("case_model") or "gemini-4-neon",
            "repair_attempts_used": int(data.get("repair_attempts_used") or 0),
            "closed": bool(data.get("closed", False)),
            "unlocked_evidence_ids": unlocked_ids,
            "unlocked_suspect_ids": unlocked_suspect_ids,
        }
        return truth, meta

    def get_case_truth(self, case_id: str) -> CaseTruth:
        """Load full mystery ground truth from Firestore (backend-only)."""
        truth, _ = self.get_case_metadata_and_truth(case_id)
        return truth

    def unlock_evidence(self, case_id: str, new_ids: list[str]) -> None:
        """Persist newly discovered evidence IDs onto the case document."""
        clean_ids = [eid for eid in new_ids if eid]
        if not clean_ids:
            return
        self.db.collection("cases").document(case_id).set(
            {"unlocked_evidence_ids": firestore.ArrayUnion(clean_ids)},
            merge=True,
        )

    def unlock_suspects(self, case_id: str, new_suspect_ids: list[str]) -> None:
        """Persist newly unlocked suspect IDs onto the case document."""
        clean_ids = [sid for sid in new_suspect_ids if sid]
        if not clean_ids:
            return
        self.db.collection("cases").document(case_id).set(
            {"unlocked_suspect_ids": firestore.ArrayUnion(clean_ids)},
            merge=True,
        )

    def list_recent_cases(self, limit: int = 6) -> list[dict[str, Any]]:
        """Return recent cases with strictly player-safe summary fields only."""
        query = (
            self.db.collection("cases")
            .order_by("created_at", direction=firestore.Query.DESCENDING)
            .limit(limit)
        )
        summaries: list[dict[str, Any]] = []
        for snap in query.stream():
            data = snap.to_dict() or {}
            truth_data = data.get("truth") or {}
            case_id = data.get("case_id") or snap.id
            title = data.get("title") or truth_data.get("title")
            if not title:
                continue
            summaries.append(
                {
                    "case_id": case_id,
                    "title": title,
                    "hook_line": data.get("hook_line")
                    or truth_data.get("hook_line")
                    or truth_data.get("crime_summary")
                    or "",
                    "victim_name": data.get("victim_name")
                    or truth_data.get("victim_name")
                    or "Unknown Victim",
                    "setting": data.get("setting")
                    or truth_data.get("setting")
                    or "",
                    "detective_name": data.get("detective_name") or "Detective",
                    "closed": bool(data.get("closed", False)),
                    "suspect_count": int(
                        data.get("suspect_count")
                        or len(truth_data.get("suspects") or [])
                        or 3
                    ),
                    "total_evidence_count": int(
                        data.get("total_evidence_count")
                        or len(truth_data.get("evidence") or [])
                        or 5
                    ),
                }
            )
        return summaries

    def get_suspect_thread_snapshot(
        self, case_id: str, suspect_id: str
    ) -> SuspectThreadState:
        """Read current thread state (patience pips, lawyered_up, visual_tell) without locking."""
        snap = self._thread_ref(case_id, suspect_id).get()
        if not snap.exists:
            return SuspectThreadState(suspect_id=suspect_id)
        data = snap.to_dict() or {}
        return SuspectThreadState(
            suspect_id=suspect_id,
            last_interaction_id=data.get("last_interaction_id"),
            turn_number=int(data.get("turn_number", 0)),
            revealed_lie_ids=list(data.get("revealed_lie_ids", [])),
            secret_revealed=bool(data.get("secret_revealed", False)),
            patience_pips=int(data.get("patience_pips", 2)),
            lawyered_up=bool(data.get("lawyered_up", False)),
            visual_tell=str(data.get("visual_tell") or "calm"),
        )

    def list_suspect_turns(
        self, case_id: str, suspect_id: str
    ) -> list[dict[str, Any]]:
        """Return ordered transcript turn dictionaries for a suspect."""
        turns_ref = (
            self._thread_ref(case_id, suspect_id)
            .collection("turns")
            .order_by("turn_number")
        )
        return [doc.to_dict() or {} for doc in turns_ref.stream()]

    def _thread_ref(self, case_id: str, suspect_id: str):
        return (
            self.db.collection("cases")
            .document(case_id)
            .collection("threads")
            .document(suspect_id)
        )

    def acquire_suspect_thread(
        self,
        case_id: str,
        suspect_id: str,
        lock_owner: str,
        lease_seconds: int = 90,
    ) -> SuspectThreadState:
        """Transactionally acquire an exclusive lease on a suspect thread before calling Gemini."""
        thread_ref = self._thread_ref(case_id, suspect_id)
        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(seconds=lease_seconds)

        @firestore.transactional
        def _acquire(transaction: Transaction) -> SuspectThreadState:
            snap = thread_ref.get(transaction=transaction)
            data = snap.to_dict() if snap.exists else {}
            data = data or {}

            in_flight = bool(data.get("in_flight", False))
            existing_expiry = data.get("lock_expires_at")
            if isinstance(existing_expiry, datetime):
                if existing_expiry.tzinfo is None:
                    existing_expiry = existing_expiry.replace(tzinfo=timezone.utc)
                lease_active = existing_expiry > now
            else:
                lease_active = False

            if in_flight and lease_active:
                raise ThreadBusyError(
                    f"Suspect '{suspect_id}' is already responding to another question. Try again shortly."
                )

            state = SuspectThreadState(
                suspect_id=suspect_id,
                last_interaction_id=data.get("last_interaction_id"),
                turn_number=int(data.get("turn_number", 0)),
                revealed_lie_ids=list(data.get("revealed_lie_ids", [])),
                secret_revealed=bool(data.get("secret_revealed", False)),
                patience_pips=int(data.get("patience_pips", 2)),
                lawyered_up=bool(data.get("lawyered_up", False)),
                visual_tell=str(data.get("visual_tell") or "calm"),
            )

            transaction.set(
                thread_ref,
                {
                    "suspect_id": suspect_id,
                    "last_interaction_id": state.last_interaction_id,
                    "turn_number": state.turn_number,
                    "revealed_lie_ids": state.revealed_lie_ids,
                    "secret_revealed": state.secret_revealed,
                    "patience_pips": state.patience_pips,
                    "lawyered_up": state.lawyered_up,
                    "visual_tell": state.visual_tell,
                    "in_flight": True,
                    "lock_owner": lock_owner,
                    "lock_expires_at": expires_at,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )
            return state

        return _acquire(self.db.transaction())

    def commit_suspect_thread(
        self,
        case_id: str,
        suspect_id: str,
        lock_owner: str,
        expected_turn: int,
        new_interaction_id: str,
        question: Optional[str],
        reply: str,
        *,
        entry_type: str = "ask",
        pinned_quote: Optional[str] = None,
        evidence_id: Optional[str] = None,
        evidence_title: Optional[str] = None,
        outcome: Optional[str] = None,
        decision_confidence: Optional[float] = None,
        revealed_lie_ids: Optional[list[str]] = None,
        secret_revealed: Optional[bool] = None,
        patience_pips: Optional[int] = None,
        lawyered_up: Optional[bool] = None,
        visual_tell: Optional[str] = None,
        trap_type: Optional[str] = None,
    ) -> int:
        """Transactionally commit the new interaction ID, turn count, and turn log if lock still matches."""
        thread_ref = self._thread_ref(case_id, suspect_id)
        next_turn = expected_turn + 1
        turn_ref = thread_ref.collection("turns").document(f"{next_turn:04d}")

        @firestore.transactional
        def _commit(transaction: Transaction) -> int:
            snap = thread_ref.get(transaction=transaction)
            if not snap.exists:
                raise ThreadBusyError("Suspect thread state disappeared before commit.")
            data = snap.to_dict() or {}
            if data.get("lock_owner") != lock_owner or int(data.get("turn_number", 0)) != expected_turn:
                raise ThreadBusyError(
                    "Suspect thread was modified concurrently; refusing to overwrite."
                )

            thread_update: dict[str, Any] = {
                "last_interaction_id": new_interaction_id,
                "turn_number": next_turn,
                "in_flight": False,
                "lock_owner": None,
                "lock_expires_at": None,
                "updated_at": firestore.SERVER_TIMESTAMP,
            }
            if revealed_lie_ids is not None:
                thread_update["revealed_lie_ids"] = list(revealed_lie_ids)
            if secret_revealed is not None:
                thread_update["secret_revealed"] = bool(secret_revealed)
            if patience_pips is not None:
                thread_update["patience_pips"] = int(patience_pips)
            if lawyered_up is not None:
                thread_update["lawyered_up"] = bool(lawyered_up)
            if visual_tell is not None:
                thread_update["visual_tell"] = visual_tell

            transaction.set(thread_ref, thread_update, merge=True)

            turn_doc: dict[str, Any] = {
                "turn_number": next_turn,
                "entry_type": entry_type,
                "interaction_id": new_interaction_id,
                "question": question,
                "reply": reply,
                "visual_tell": visual_tell,
                "created_at": firestore.SERVER_TIMESTAMP,
            }
            if entry_type == "confront":
                turn_doc.update(
                    {
                        "pinned_quote": pinned_quote,
                        "evidence_id": evidence_id,
                        "evidence_title": evidence_title,
                        "outcome": outcome,
                        "decision_confidence": decision_confidence,
                        "trap_type": trap_type,
                    }
                )
            transaction.set(turn_ref, turn_doc)
            return next_turn

        return _commit(self.db.transaction())

    def close_case_with_accusation(
        self, case_id: str, report_data: dict[str, Any]
    ) -> None:
        """Atomically mark a case closed and persist the final signed report."""
        case_ref = self.db.collection("cases").document(case_id)
        acc_ref = case_ref.collection("accusations").document("final")

        @firestore.transactional
        def _close(transaction: Transaction) -> None:
            snap = case_ref.get(transaction=transaction)
            if not snap.exists:
                raise CaseNotFoundError(f"Case '{case_id}' was not found.")
            data = snap.to_dict() or {}
            if bool(data.get("closed", False)):
                raise CaseClosedError(
                    "Case has already been closed with a signed report."
                )
            transaction.set(
                case_ref,
                {
                    "closed": True,
                    "closed_at": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )
            transaction.set(
                acc_ref,
                {
                    **report_data,
                    "created_at": firestore.SERVER_TIMESTAMP,
                },
            )

        _close(self.db.transaction())

    def release_suspect_thread(
        self,
        case_id: str,
        suspect_id: str,
        lock_owner: str,
    ) -> None:
        """Release the exclusive lease on failure without touching another owner's lock."""
        thread_ref = self._thread_ref(case_id, suspect_id)

        @firestore.transactional
        def _release(transaction: Transaction) -> None:
            snap = thread_ref.get(transaction=transaction)
            if not snap.exists:
                return
            data = snap.to_dict() or {}
            if data.get("lock_owner") != lock_owner:
                return
            transaction.set(
                thread_ref,
                {
                    "in_flight": False,
                    "lock_owner": None,
                    "lock_expires_at": None,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )

        _release(self.db.transaction())
