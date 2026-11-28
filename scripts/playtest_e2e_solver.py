#!/usr/bin/env python3
"""Live end-to-end playtest & solvability verifier against real Gemini 4 + Decisions + Firestore."""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.case_director import validate_case  # noqa: E402
from app.main import app, get_store  # noqa: E402
from scripts.demo_cli import _assert_no_ground_truth_leak  # noqa: E402


def _parse_sse_events(raw_text: str) -> dict[str, dict]:
    out: dict[str, dict] = {}
    deltas: list[str] = []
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
        payload = json.loads(data_str)
        if ev_name == "delta":
            deltas.append(payload.get("text", ""))
        else:
            out[ev_name] = payload
    out["_joined_deltas"] = {"text": "".join(deltas)}
    return out


def _split_sentences(text: str) -> list[str]:
    clean = " ".join((text or "").split()).strip()
    if not clean:
        return []
    parts = [
        p.strip()
        for p in re.findall(r'[^.!?]+[.!?]+["”\']?|[^.!?]+$', clean)
        if p.strip()
    ]
    return parts or [clean]


def _pick_best_quote(statements: list[str], target_claim: str) -> str:
    claim_words = {
        w for w in re.findall(r"[a-z0-9]+", target_claim.lower()) if len(w) >= 4
    }
    candidates: list[str] = []
    for st in statements:
        candidates.extend(_split_sentences(st))
    if not candidates:
        return ""
    best = max(
        candidates,
        key=lambda sent: (
            len(claim_words & set(re.findall(r"[a-z0-9]+", sent.lower()))),
            len(sent),
        ),
    )
    return best if len(best) >= 6 else statements[-1]


def run_playtest(theme: str | None = None, existing_case_id: str | None = None) -> int:
    t_start = time.monotonic()
    with TestClient(app) as client:
        if existing_case_id:
            print(f"=== [1/5] Loading Existing Live Case #{existing_case_id} from Firestore ===")
            sess_resp = client.get(f"/cases/{existing_case_id}")
            if sess_resp.status_code != 200:
                print(f"FAIL: GET /cases/{existing_case_id} returned {sess_resp.status_code}: {sess_resp.text}", file=sys.stderr)
                return 1
            sess = sess_resp.json()
            pub_case = sess["case"]
            existing_transcripts = sess.get("transcripts", {})
            _assert_no_ground_truth_leak(pub_case)
            case_id = pub_case["case_id"]
        else:
            existing_transcripts = {}
            print("=== [1/5] Generating Live Case via Gemini 4 Neon + Solver ===")
            req_body = {"detective_name": "Det. Vance", "theme": theme} if theme else {"detective_name": "Det. Vance"}
            t0 = time.monotonic()
            resp = client.post("/cases", json=req_body)
            if resp.status_code != 201:
                print(f"FAIL: POST /cases returned {resp.status_code}: {resp.text}", file=sys.stderr)
                return 1

            pub_case = resp.json()
            _assert_no_ground_truth_leak(pub_case)
            case_id = pub_case["case_id"]
            print(f"Case #{case_id}: {pub_case['title']} (generated in {time.monotonic() - t0:.1f}s)")
        print(f"  Setting: {pub_case['setting']}")
        print(f"  Victim:  {pub_case['victim_name']} — {pub_case['victim_background']}")
        print(f"  Hook:    {pub_case['hook_line']}")
        print(f"  Summary: {pub_case['crime_summary']}")
        print(f"  Proof:   {pub_case['verification_proof']}")

        # Load server-side ground truth ONLY to audit world-building & verify full playability
        truth = get_store().get_case_truth(case_id)
        val_errors = validate_case(truth, require_progressive=True, require_chair_unlock=True)
        if val_errors:
            print(f"FAIL: validate_case errors: {val_errors}", file=sys.stderr)
            return 1

        print("\n=== [2/5] World-Building & Solvability Graph Audit ===")
        print(f"  Sealed Method Detail: {truth.unreleased_method_detail}")
        print(f"  True Culprit: {truth.true_culprit_id} | Motive: {truth.motive}")
        for s in truth.suspects:
            print(
                f"  Suspect {s.id} ({s.name}, {s.role}) | start={s.initially_available} "
                f"| unlocked_by={s.unlocked_by_suspect_id} | guilty={s.is_guilty} | lies={len(s.lies)}"
            )
        for ev in truth.evidence:
            print(
                f"  Clue {ev.id} ({ev.title} @ {ev.found_at}) | start={ev.initially_unlocked} "
                f"| unlocked_by={ev.unlocked_by_suspect_id} | contradicts=({ev.contradicts_suspect_id}, {ev.contradicts_lie_id})"
            )

        unlocked_suspects = {s["id"]: s for s in pub_case["suspects"]}
        unlocked_evidence = {e["id"]: e for e in pub_case["evidence"]}
        spoken_by_suspect: dict[str, list[str]] = {}
        visited_turns: dict[str, int] = {}
        for s in pub_case["suspects"]:
            sid = s["id"]
            lines = [s["opening_statement"]] if s.get("opening_statement") else []
            t_list = existing_transcripts.get(sid, [])
            for t in t_list:
                if t.get("reply"):
                    lines.append(t["reply"])
            spoken_by_suspect[sid] = lines
            visited_turns[sid] = len(t_list)

        print("\n=== [3/5] Progressive Interrogation (Unlocking All Chairs & Clues via SSE) ===")
        suspects_by_id = {s.id: s for s in truth.suspects}
        # Question each unlocked suspect up to 2 turns until all suspects and clues are unlocked
        safety_loops = 0
        while (
            len(unlocked_suspects) < len(truth.suspects)
            or len(unlocked_evidence) < len(truth.evidence)
        ) and safety_loops < 12:
            safety_loops += 1
            progressed = False
            for sid in list(unlocked_suspects.keys()):
                cnt = visited_turns.get(sid, 0)
                if cnt >= 2:
                    continue
                s_truth = suspects_by_id[sid]
                q = (
                    "Walk me through where you were, who else had access nearby, and what physical detail stood out at the scene."
                    if cnt == 0
                    else "Pressing you on that—what exact physical detail did you notice, and where were you really?"
                )
                sse_resp = client.post(
                    f"/cases/{case_id}/suspects/{sid}/ask/stream",
                    json={"question": q},
                )
                if sse_resp.status_code != 200:
                    print(f"FAIL: /ask/stream on {sid}: {sse_resp.status_code} {sse_resp.text}", file=sys.stderr)
                    return 1
                events = _parse_sse_events(sse_resp.text)
                comp = events["complete"]
                reply = comp["reply"]
                visited_turns[sid] = cnt + 1
                spoken_by_suspect.setdefault(sid, []).append(reply)
                print(f"  [{s_truth.name} Turn {comp['turn_number']}] ({comp['visual_tell']}): {reply}")

                for ne in comp.get("newly_unlocked_evidence", []):
                    unlocked_evidence[ne["id"]] = ne
                    print(f"    + UNLOCKED CLUE: {ne['id']} — {ne['title']}")
                for ns in comp.get("newly_unlocked_suspects", []):
                    unlocked_suspects[ns["id"]] = ns
                    if ns.get("opening_statement"):
                        spoken_by_suspect.setdefault(ns["id"], []).append(ns["opening_statement"])
                    print(f"    + UNLOCKED CHAIR: {ns['id']} — {ns['name']} ({ns['role']})")
                progressed = True
            if not progressed:
                break

        # Ensure culprit has at least 2 spoken turns so their guilty_knowledge slip + cover claim surface
        culprit_id = truth.true_culprit_id
        culprit_truth = suspects_by_id[culprit_id]
        while visited_turns.get(culprit_id, 0) < 2:
            turn_idx = visited_turns.get(culprit_id, 0)
            q = (
                f"Explain your whereabouts and what you know about how {truth.victim_name} died."
                if turn_idx == 0
                else "Stand by your exact alibi for the record—did you touch anything near the scene?"
            )
            sse_resp = client.post(
                f"/cases/{case_id}/suspects/{culprit_id}/ask/stream",
                json={"question": q},
            )
            if sse_resp.status_code != 200:
                print(f"FAIL: culprit /ask/stream: {sse_resp.status_code} {sse_resp.text}", file=sys.stderr)
                return 1
            comp = _parse_sse_events(sse_resp.text)["complete"]
            visited_turns[culprit_id] = turn_idx + 1
            spoken_by_suspect.setdefault(culprit_id, []).append(comp["reply"])
            print(f"  [{culprit_truth.name} Turn {comp['turn_number']}] ({comp['visual_tell']}): {comp['reply']}")
            for ne in comp.get("newly_unlocked_evidence", []):
                unlocked_evidence[ne["id"]] = ne
            for ns in comp.get("newly_unlocked_suspects", []):
                unlocked_suspects[ns["id"]] = ns

        print(
            f"  Unlocked {len(unlocked_suspects)}/{len(truth.suspects)} chairs and "
            f"{len(unlocked_evidence)}/{len(truth.evidence)} clues."
        )
        if culprit_id not in unlocked_suspects:
            print("FAIL: True culprit chair was never unlocked!", file=sys.stderr)
            return 1

        print("\n=== [4/5] Confronting Culprit via Decisions API (/confront/stream) ===")
        culprit_clues = [
            ev for ev in truth.evidence
            if ev.contradicts_suspect_id == culprit_id and ev.id in unlocked_evidence
        ]
        if not culprit_clues:
            print("FAIL: No culprit-contradicting clues unlocked!", file=sys.stderr)
            return 1

        cracked_any = False
        lies_by_id = {lie.id: lie for lie in culprit_truth.lies}
        for ev in culprit_clues:
            target_lie = lies_by_id.get(ev.contradicts_lie_id or "")
            if not target_lie:
                continue
            quote = _pick_best_quote(spoken_by_suspect.get(culprit_id, []), target_lie.claim)
            print(f"  Pinning quote: \"{quote}\" vs Clue [{ev.title}] (lie_type={target_lie.lie_type})")
            c_resp = client.post(
                f"/cases/{case_id}/suspects/{culprit_id}/confront/stream",
                json={"pinned_quote": quote, "evidence_id": ev.id},
            )
            if c_resp.status_code != 200:
                print(f"FAIL: /confront/stream returned {c_resp.status_code}: {c_resp.text}", file=sys.stderr)
                return 1
            c_events = _parse_sse_events(c_resp.text)
            comp = c_events["complete"]
            print(
                f"  -> Outcome: {comp['outcome'].upper()} "
                f"(confidence={comp['decision_confidence']}, trap={comp['trap_type']}): {comp['reply']}"
            )
            spoken_by_suspect[culprit_id].append(comp["reply"])
            if comp["outcome"] == "cracked":
                cracked_any = True
                break

        if not cracked_any:
            print("WARN: First confrontation held firm; proceeding to test Warrant scoring.")

        print("\n=== [5/5] Filing Arrest Warrant (/accuse) ===")
        cite_ids = [ev.id for ev in culprit_clues]
        accuse_resp = client.post(
            f"/cases/{case_id}/accuse",
            json={
                "suspect_id": culprit_id,
                "evidence_ids": cite_ids,
                "motive_theory": f"{culprit_truth.name} killed {truth.victim_name} because {truth.motive} Method: {truth.method}",
                "detective_name": "Det. Vance",
            },
        )
        if accuse_resp.status_code != 200:
            print(f"FAIL: /accuse returned {accuse_resp.status_code}: {accuse_resp.text}", file=sys.stderr)
            return 1

        report = accuse_resp.json()
        print(f"  Verdict: {report['verdict_banner']}")
        print(
            f"  Score:   {report['total_score']}/100 "
            f"(Culprit={report['culprit_score']}/45, Evidence={report['evidence_score']}/40, Reasoning={report['reasoning_score']}/15)"
        )
        print(f"  Rank:    {report['detective_rank']}")
        print(f"  Chief:   {report['chief_inspector_review']}")
        print(f"\nPLAYTEST PASSED in {time.monotonic() - t_start:.1f}s!")

        if not report["correct_culprit"] or report["total_score"] < 85:
            print("FAIL: Expected correct culprit and score >= 85!", file=sys.stderr)
            return 1
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Run full live solvability playtest.")
    parser.add_argument("--theme", default=None, help="Optional mystery setting theme.")
    parser.add_argument("--case-id", default=None, help="Resume & finish solving an existing live Firestore case.")
    args = parser.parse_args()
    raise SystemExit(run_playtest(theme=args.theme, existing_case_id=args.case_id))


if __name__ == "__main__":
    main()
