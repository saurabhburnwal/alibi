# ALIBI

**A replayable, solver-verified noir interrogation game powered by Gemini 4 & Cloud Firestore.**

![Gemini 4](https://img.shields.io/badge/Gemini%204-Multi--Model-4285F4?style=flat-square)
![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.12%2B-009688?style=flat-square)
![React 19](https://img.shields.io/badge/React%2019-TypeScript%20%2B%20Tailwind%20v4-38bdf8?style=flat-square)
![Firestore](https://img.shields.io/badge/Cloud%20Firestore-Ground%20Truth-ffca28?style=flat-square)

Every mystery in **Alibi** is generated fresh at runtime—no hand-written scripts, no repeated cases, and no unsolvable AI plot holes. Before Turn 0 begins, a deterministic constraint solver verifies that **exactly one suspect is guilty**, **every culprit lie can be disproved**, and **every locked clue or witness chair has a clean unlock path**.

You sit across the oak table on a borderless *L.A. Noire*-inspired interrogation stage: speak to suspects in your own words, watch their physical micro-tells give away nerves, pin their exact spoken lies in your Manila folder, and slam contradicting evidence down before their patience runs out.

---

## How to Play in 60 Seconds

1. **Pick a Setting & Watch the Opening Reel**
   Choose a noir preset (like *Midnight Bistro*) or type your own setting. The Case Director creates a brand-new mystery in Firestore and plays a short 3-shot opening reel while briefing you on the crime—**without spoiling the sealed cause of death or killer**.
2. **Start Small: One Suspect, Two Clues**
   No walls of text to read first. Room 01 opens with **1 starter witness** in the chair and **2 starter exhibits** on your desk.
3. **Interrogate by Probe, Text, or Voice**
   Click one of the **3 live Tactical Probes** (`1`, `2`, `3`), press `/` to type any question in your own words, or click **Speak** to question the suspect out loud using your microphone.
4. **Watch Micro-Tells & Unlock Hidden Chairs**
   Pay attention to live behavioral cues (`eye_dart`, `hand_tremor`, `sweat_nervous`, `defensive_glare`, `rattled_crack`). Pressing witnesses on physical details or hearing them name-drop someone else unlocks **new suspect Polaroids** and **sealed forensic drops**.
5. **Pin the Lie, Confront with Evidence, & Sign the Warrant**
   Spot a suspect contradicting an exhibit—or slipping up with a forensic detail only the killer could know? Click the underlined sentence to pin it inside your **Bi-Fold Manila Case Folder (`E`)**, pair a clue, and hit **Confront**. When you have the culprit cornered, open **`W` Warrant**, attach your proof, explain the motive, and lock the case.

---

## Controls & Keyboard Shortcuts

| Input | Action |
| :--- | :--- |
| **`1`** **`2`** **`3`** | Fire one of the 3 context-aware Quick Probes |
| **`/`** or **Ask bar** | Type a custom question in your own words |
| **Speak button** | Interrogate aloud via browser Web Speech microphone |
| **Click any underlined line** | Pin that exact spoken sentence to your Manila Folder for Confrontation |
| **`E`** or **`T`** | Toggle **Bi-Fold Manila Case Folder** (pinned quote + exhibits + stenographer log) |
| **`B`** | Toggle full-screen **Corkboard Wall** (map suspects, exhibits & clues) |
| **`W`** | Open **Arrest Warrant** modal to accuse the culprit and close the case |
| **`Esc`** | Open/close **Pause Menu** (Voice TTS, rain ambience, SFX, Intro replay & Verification Proof) |

---

## Detective Playbook (Pro Tips)

- **Catch Direct Contradictions:** Pin a specific claim from the transcript (even Turn 0's arrival statement!) and pair it with a physical, digital, or document exhibit that proves otherwise.
- **Spring "Guilty Knowledge" Traps:** Police withhold certain forensic facts in public briefings (sealed in the Autopsy Note). If a suspect blurts out how the victim died before anyone mentioned it, pin that exact slip and slam them with the forensic note.
- **Guard Their `◆ ◆` Patience Pips:** Every suspect starts with **2 Patience Pips**. Presenting irrelevant evidence drains 1 pip; losing both makes the suspect **Lawyer Up** (`SILENT`), locking their seat permanently.
- **Zero Softlocks (Precinct Subpoena):** If a witness lawyers up while still holding a crucial hidden exhibit, an **Emergency Precinct Subpoena** automatically releases it onto your desk so the mystery stays solvable.
- **Tag Your Hunches:** Click the label beneath any suspect's Polaroid to cycle **`?`** -> **`PRIME`** -> **`SUSPECT`** -> **`CLEARED`**.

---

## Scoring & Detective Ranks (`100` Points)

When you sign the Arrest Warrant, backend scoring evaluates your case against Firestore ground truth:

| Category | Max Points | How It's Scored |
| :--- | :---: | :--- |
| **Correct Culprit** | **45** | Deterministic match against `true_culprit_id` |
| **Cited Evidence** | **40** | **30** pts recall of culprit-disproving clues + **10** pts precision (minus extraneous clues) |
| **Motive & Method Reasoning** | **15** | Rubric evaluation via `gemini-decision-1` Decisions API (`ScoreQuestion`) |

| Total Score (Correct Culprit) | Rank Awarded |
| :---: | :--- |
| **90 – 100** | **Chief Inspector** |
| **75 – 89** | **Senior Detective** |
| **0 – 74** | **Field Detective** |
| Wrongful Accusation | **Desk Duty** *(reasoning capped at 5 pts)* |

---

## How Alibi Works (Architecture & Gemini Models)

```mermaid
flowchart LR
    U["Player UI (React 19 + Tailwind v4)"] -->|POST /cases| D["Case Director (gemini-4-neon, HIGH)"]
    D -->|validate_case DAG + repair| FS[("Cloud Firestore (Ground Truth)")]
    U -->|SSE /ask/stream| S["Suspect Agent (gemini-4-hydrogen Interactions API)"]
    S -->|isolated turn state| FS
    U -->|SSE /confront/stream| J["Verdict Gate (gemini-decision-1)"]
    J -->|confidence >= 0.60| S
    U -->|GET /probes & /tts| F["Probes + Portrait + Voice (3.5 Flash-Lite / Image / TTS)"]
    U -->|POST /accuse| SC["Scoring + Debrief (gemini-decision-1 + gemini-4-carbon)"]
```

| Role | Model (`app/models.py`) | Purpose |
| :--- | :--- | :--- |
| **Case Director** | `gemini-4-neon` (`ThinkingLevel.HIGH`) | Generates progressive cases: 1 starter suspect, 2 starter clues, 3+ locked drops, a Witness Clue Drop, and a killer `guilty_knowledge` slip-up. |
| **Suspect Interrogation** | `gemini-4-hydrogen` (`Interactions API`) | Stateful 1–2 sentence spoken replies chained via `previous_interaction_id` with strictly isolated suspect-only knowledge. |
| **Suspect Portraits** | `gemini-3.1-flash-lite-image` | Generates zero-spoiler composed and shaken interrogation-room portraits per suspect (`GET /cases/{case_id}/suspects/{suspect_id}/portrait`). |
| **Suspect Motion & Tells** | `gemini-omni-1.2-flash` | Powers `0ms` pre-cached tell cutaway MP4s (`hand_tremor`, `eye_dart`, `sweat_nervous`, `defensive_glare`, `rattled_crack`) + async `3s` idle loops. |
| **Tactical Quick Probes** | `gemini-3.5-flash-lite` | Live 1-click follow-up questions generated strictly from player-safe context. |
| **Contradiction, Tells & Traps** | `gemini-decision-1` (`v1beta` Decisions API) | Dual-gate confrontation verdicts (`contradicts >= 0.60` + `quote_relevant >= 0.50`), micro-tell selection, Turn-1 lead discovery, and reasoning rubric. |
| **Suspect Voice Synthesis** | `gemini-3.8-flash-lite-tts` | Low-latency archetype-matched WAV audio tuned to each suspect's current visual tell (with Web Speech fallback). |
| **Chief Inspector Review** | `gemini-4-carbon` (`ThinkingLevel.LOW`, Neon fallback) | Writes a 2-sentence Chief Inspector post-mortem on the Signed Case Report. |

---

## Hackathon Compliance & 3-Minute Live Demo Runbook

> Every mystery, suspect turn, tactical probe, confrontation ruling, voice clip, and post-mortem is generated live via Gemini + Cloud Firestore. No mocked cases, no client-side secrets, and zero legacy SDKs or forbidden parameters (`temperature`, `top_p`, `top_k`, and `thinking_level="minimal"` are never passed to Gemini 4 models).

- **Specific User:** Built for **solo deduction-mystery players** and **mystery streamers** frustrated by one-and-done hand-written mysteries and unsolvable AI roleplay chats.
- **Verification Loop:** `validate_case()` proves sole culprit, acyclic unlock DAG, and 100% guilty-lie coverage before Turn 0; `confrontation.py` enforces verbatim transcript quote checks before calling `gemini-decision-1`.
- **Human-in-Control:** Suspect patience pips warn before counsel lock, and Arrest Warrant submission requires human review and confirmation before closing the Firestore case.

1. **`0:00 – 0:25` Live Case Generation:** Select a mission chip (e.g., *Midnight Bistro*) and launch **Start New Investigation** -> `gemini-4-neon` + `validate_case` saves a verified mystery to Firestore.
2. **`0:25 – 0:50` Solver Certificate:** Press **`Esc`** -> inspect the **Verification & Safety Certificate** (sole culprit proof, acyclic DAG, zero-leak server boundary).
3. **`0:50 – 1:45` Voice / Probe Interrogation & Unlock:** Enable **Suspect Voice TTS**, fire `[1]` / `[2]` / `[3]` or **Speak**, watch portrait shifts + tell cutaways, and unlock a waiting suspect Polaroid and sealed clue.
4. **`1:45 – 2:25` Pin Quote & Guilty-Knowledge Trap:** Click an underlined subtitle line to open the Manila Case Folder (`E`), pair an exhibit, and **Confront** (`gemini-decision-1`).
5. **`2:25 – 3:00` Arrest Warrant & Debrief:** Press **`W`**, file the warrant with your proof + motive theory, and review the `0–100` breakdown and `gemini-4-carbon` Chief Inspector debrief.

---

## Local Setup & Running Locally

### Prerequisites
1. **Gemini API Key:** Generate a key in [Google AI Studio](https://aistudio.google.com/apikey), copy `.env.example` to `.env`, and set `GEMINI_API_KEY`.
2. **Cloud Firestore:** Create a `(default)` Firestore database (production mode) in your GCP/Firebase project (recommended region: `us-central1`).
3. **Local GCP Credentials (ADC):**
   ```bash
   gcloud auth application-default login
   gcloud auth application-default set-quota-project YOUR_PROJECT_ID
   ```
   Set `GOOGLE_CLOUD_PROJECT=YOUR_PROJECT_ID` in `.env` (or set `GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json`).

### Build Frontend & Start Server
FastAPI serves the compiled React bundle directly from `app/static_dist/`.

```bash
# 1. Build React + Tailwind frontend into app/static_dist/
cd frontend && npm install && npm run build && cd ..

# 2. Set up Python environment & run FastAPI
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8080
```

Open **`http://127.0.0.1:8080`** in Chrome or Edge for live **Speak** mic input, and enable **Suspect Voice TTS** in the **`Esc`** menu.

---

## Tests & Google Cloud Run Deployment

```bash
# Run deterministic backend unit tests
pytest -v

# Run terminal end-to-end check against live Gemini + Firestore
python scripts/demo_cli.py

# Deploy multi-stage container to Google Cloud Run
chmod +x scripts/deploy_cloud_run.sh
./scripts/deploy_cloud_run.sh
```
