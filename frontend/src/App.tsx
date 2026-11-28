import { useCallback, useEffect, useMemo, useState } from "react";
import { CaseGenLoader } from "./components/CaseGenLoader";
import {
  CinemaSubtitleStage,
  type StreamingDraft,
} from "./components/CinemaSubtitleStage";
import { CornerPolaroidRack } from "./components/CornerPolaroidRack";
import { InterrogationSceneStage } from "./components/InterrogationSceneStage";
import { InvestigationBoardModal } from "./components/InvestigationBoardModal";
import { LandingDesk } from "./components/LandingDesk";
import { ManilaCaseFolder, type FolderMode } from "./components/ManilaCaseFolder";
import { PauseMenuOverlay } from "./components/PauseMenuOverlay";
import { SceneWalkthrough } from "./components/SceneWalkthrough";
import { SignedReportView } from "./components/SignedReportView";
import {
  TutorialCoachBanner,
  computeTutorialGuide,
} from "./components/TutorialCoachBanner";
import { UnlockToastStack } from "./components/UnlockToastStack";
import { WarrantModal } from "./components/WarrantModal";
import {
  createCase,
  createTutorialCase,
  getCaseSession,
  getSuspectProbes,
  listRecentCases,
  streamAskSuspect,
  streamConfrontSuspect,
  submitAccusation,
} from "./lib/api";
import { playSuspectVoice, sfx, stopSuspectVoice } from "./lib/audio";
import { useCasePortraitMap } from "./lib/useSuspectPortrait";
import type {
  AccuseRequest,
  AccuseResponse,
  ConfrontVerdictEvent,
  DeductionStatus,
  PublicCaseView,
  PublicEvidence,
  PublicSuspect,
  RecentCaseSummary,
  TranscriptTurnView,
  UnlockToast,
} from "./types/api";

type ScreenView = "landing" | "loading" | "walkthrough" | "desk" | "report";
type MobileTab = "room" | "folder";

const DEDUCTION_CYCLE: DeductionStatus[] = ["", "prime", "suspect", "cleared"];

export function App() {
  const [view, setView] = useState<ScreenView>("landing");
  const [recentCases, setRecentCases] = useState<RecentCaseSummary[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [landingError, setLandingError] = useState<string | null>(null);
  const [deskError, setDeskError] = useState<string | null>(null);

  const [caseData, setCaseData] = useState<PublicCaseView | null>(null);
  const [transcripts, setTranscripts] = useState<Record<string, TranscriptTurnView[]>>({});
  const [activeSuspectId, setActiveSuspectId] = useState<string | null>(null);
  const [deductions, setDeductions] = useState<Record<string, DeductionStatus>>({});

  const [pinnedQuote, setPinnedQuote] = useState<string | null>(null);
  const [pinnedSuspectId, setPinnedSuspectId] = useState<string | null>(null);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);

  const [probesBySuspect, setProbesBySuspect] = useState<Record<string, string[]>>({});
  const [tellsBySuspect, setTellsBySuspect] = useState<Record<string, string>>({});
  const [freshEvidenceIds, setFreshEvidenceIds] = useState<string[]>([]);
  const [toasts, setToasts] = useState<UnlockToast[]>([]);
  const [streaming, setStreaming] = useState<StreamingDraft | null>(null);
  const [lastVerdict, setLastVerdict] = useState<ConfrontVerdictEvent | null>(null);
  const [verdictKey, setVerdictKey] = useState(0);
  const [tellReplayNonce, setTellReplayNonce] = useState(0);
  const [busy, setBusy] = useState(false);

  const [mobileTab, setMobileTab] = useState<MobileTab>("room");
  const [folderMode, setFolderMode] = useState<FolderMode>("minimised");
  const [folderSideTab, setFolderSideTab] = useState<
    "exhibits" | "transcript" | "conflicts"
  >("exhibits");
  const [boardOpen, setBoardOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [warrantOpen, setWarrantOpen] = useState(false);
  const [warrantError, setWarrantError] = useState<string | null>(null);
  const [report, setReport] = useState<AccuseResponse | null>(null);

  const [caseGenMs, setCaseGenMs] = useState<number | null>(null);
  const [roundStartMs, setRoundStartMs] = useState<number | null>(null);
  const [roundElapsedMs, setRoundElapsedMs] = useState(0);

  const [sfxMuted, setSfxMuted] = useState(sfx.muted);
  const [ambienceOn, setAmbienceOn] = useState(sfx.ambienceOn);
  const [musicOn, setMusicOn] = useState(sfx.musicOn);
  const [voiceEnabled, setVoiceEnabled] = useState(
    localStorage.getItem("alibi_voice_enabled") === "1"
  );

  const pushToast = useCallback(
    (kind: UnlockToast["kind"], title: string, detail: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, kind, title, detail }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 7500);
    },
    []
  );

  const loadRecent = useCallback(async () => {
    setLoadingRecent(true);
    try {
      const rows = await listRecentCases();
      setRecentCases(rows);
    } finally {
      setLoadingRecent(false);
    }
  }, []);

  const syncUrlCase = (caseId: string | null) => {
    const url = new URL(window.location.href);
    if (caseId) {
      url.searchParams.set("case", caseId);
    } else {
      url.searchParams.delete("case");
    }
    window.history.replaceState({}, "", url.toString());
  };

  const loadProbesFor = useCallback(async (caseId: string, suspectId: string) => {
    try {
      const resp = await getSuspectProbes(caseId, suspectId);
      setProbesBySuspect((prev) => ({ ...prev, [suspectId]: resp.probes }));
      setTellsBySuspect((prev) => ({ ...prev, [suspectId]: resp.demeanor_tell }));
    } catch {
      // Optional probe refresh
    }
  }, []);

  const openExistingCase = useCallback(
    async (caseId: string) => {
      setLandingError(null);
      try {
        const session = await getCaseSession(caseId);
        const c = session.case;
        const totalTurns = Object.values(session.transcripts).reduce(
          (sum, list) => sum + list.length,
          0
        );
        const initialSuspectId =
          c.recommended_first_suspect_id || c.suspects[0]?.id || null;

        setCaseData(c);
        setCaseGenMs(c.generation_ms);
        setTranscripts(session.transcripts);
        setActiveSuspectId(initialSuspectId);
        setPinnedQuote(null);
        setPinnedSuspectId(null);
        setSelectedEvidenceId(null);
        setFreshEvidenceIds([]);
        setLastVerdict(null);
        setFolderMode("minimised");
        setBoardOpen(false);
        setPauseOpen(false);
        setReport(null);
        setDeskError(null);
        syncUrlCase(c.case_id);
        setRoundStartMs(performance.now());
        setRoundElapsedMs(0);
        setView(totalTurns === 0 ? "walkthrough" : "desk");

        if (initialSuspectId) {
          void loadProbesFor(c.case_id, initialSuspectId);
        }
      } catch (err) {
        setLandingError(err instanceof Error ? err.message : String(err));
        syncUrlCase(null);
        setView("landing");
      }
    },
    [loadProbesFor]
  );

  useEffect(() => {
    void loadRecent();
    const caseParam = new URLSearchParams(window.location.search).get("case");
    if (caseParam) {
      void openExistingCase(caseParam);
    }
  }, [loadRecent, openExistingCase]);

  useEffect(() => {
    const unlock = () => {
      sfx.unlockOnGesture();
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (view !== "desk" && view !== "walkthrough") return;
    if (roundStartMs === null) return;
    const id = window.setInterval(() => {
      setRoundElapsedMs(performance.now() - roundStartMs);
    }, 500);
    return () => window.clearInterval(id);
  }, [view, roundStartMs]);

  useEffect(() => {
    if (!lastVerdict) return;
    const id = window.setTimeout(() => setLastVerdict(null), 5000);
    return () => window.clearTimeout(id);
  }, [verdictKey, lastVerdict]);

  // Game shortcuts: [E]/[T] Folder, [B] Corkboard, [W] Warrant, [R] Rain, [M] SFX, [Esc] Pause
  useEffect(() => {
    if (view !== "desk") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (e.key === "Escape") {
        e.preventDefault();
        if (warrantOpen) {
          setWarrantOpen(false);
        } else if (boardOpen) {
          setBoardOpen(false);
        } else if (folderMode !== "minimised") {
          setFolderMode("minimised");
        } else {
          setPauseOpen((v) => !v);
        }
      } else if (key === "e") {
        e.preventDefault();
        setBoardOpen(false);
        setPauseOpen(false);
        setFolderSideTab("exhibits");
        setFolderMode((m) => (m === "minimised" ? "side" : "minimised"));
      } else if (key === "t") {
        e.preventDefault();
        setBoardOpen(false);
        setPauseOpen(false);
        setFolderSideTab("transcript");
        setFolderMode((m) => (m === "minimised" ? "side" : "minimised"));
      } else if (key === "b") {
        e.preventDefault();
        setFolderMode("minimised");
        setPauseOpen(false);
        setBoardOpen((v) => !v);
      } else if (key === "w") {
        e.preventDefault();
        setFolderMode("minimised");
        setBoardOpen(false);
        setPauseOpen(false);
        setWarrantError(null);
        setWarrantOpen(true);
      } else if (key === "j") {
        e.preventDefault();
        setMusicOn(sfx.toggleMusic());
      } else if (key === "r") {
        e.preventDefault();
        setAmbienceOn(sfx.toggleAmbience());
      } else if (key === "m") {
        e.preventDefault();
        setSfxMuted(sfx.toggle());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view, warrantOpen, boardOpen, folderMode]);

  const handleCreateCase = async (detectiveName: string, theme: string) => {
    setLandingError(null);
    setView("loading");
    const t0 = performance.now();
    try {
      const created = await createCase({
        detective_name: detectiveName || null,
        theme: theme || null,
      });
      const elapsed = created.generation_ms ?? Math.round(performance.now() - t0);
      const emptyTranscripts: Record<string, TranscriptTurnView[]> = {};
      created.suspects.forEach((s) => {
        emptyTranscripts[s.id] = [];
      });
      const firstId =
        created.recommended_first_suspect_id || created.suspects[0]?.id || null;

      setCaseData(created);
      setCaseGenMs(elapsed);
      setTranscripts(emptyTranscripts);
      setActiveSuspectId(firstId);
      setDeductions({});
      setPinnedQuote(null);
      setPinnedSuspectId(null);
      setSelectedEvidenceId(null);
      setProbesBySuspect({});
      setTellsBySuspect({});
      setFreshEvidenceIds([]);
      setLastVerdict(null);
      setFolderMode("minimised");
      setBoardOpen(false);
      setPauseOpen(false);
      setReport(null);
      setDeskError(null);
      syncUrlCase(created.case_id);
      setRoundStartMs(performance.now());
      setRoundElapsedMs(0);
      setView("walkthrough");

      if (firstId) {
        void loadProbesFor(created.case_id, firstId);
      }
    } catch (err) {
      setLandingError(err instanceof Error ? err.message : String(err));
      setView("landing");
    }
  };

  const handleStartTutorial = async (detectiveName = "") => {
    setLandingError(null);
    stopSuspectVoice();
    try {
      const created = await createTutorialCase({
        detective_name: detectiveName || null,
      });
      const emptyTranscripts: Record<string, TranscriptTurnView[]> = {};
      created.suspects.forEach((s) => {
        emptyTranscripts[s.id] = [];
      });
      const firstId =
        created.recommended_first_suspect_id || created.suspects[0]?.id || null;

      setCaseData(created);
      setCaseGenMs(created.generation_ms ?? 12);
      setTranscripts(emptyTranscripts);
      setActiveSuspectId(firstId);
      setDeductions({});
      setPinnedQuote(null);
      setPinnedSuspectId(null);
      setSelectedEvidenceId(null);
      setProbesBySuspect({});
      setTellsBySuspect({});
      setFreshEvidenceIds([]);
      setLastVerdict(null);
      setFolderMode("minimised");
      setBoardOpen(false);
      setPauseOpen(false);
      setWarrantOpen(false);
      setReport(null);
      setDeskError(null);
      syncUrlCase(created.case_id);
      setRoundStartMs(performance.now());
      setRoundElapsedMs(0);
      setView("desk");

      if (firstId) {
        void loadProbesFor(created.case_id, firstId);
      }
    } catch (err) {
      setLandingError(err instanceof Error ? err.message : String(err));
      setView("landing");
    }
  };

  const activeSuspect = useMemo(
    () => caseData?.suspects.find((s) => s.id === activeSuspectId),
    [caseData, activeSuspectId]
  );

  // Dynamically shift soundtrack between calm investigation and high-pressure tension
  useEffect(() => {
    const isTense =
      view === "desk" &&
      (Boolean(pinnedQuote) ||
        warrantOpen ||
        (activeSuspect?.composure ?? 100) < 62 ||
        lastVerdict?.outcome === "cracked");
    sfx.setMusicMood(isTense ? "tension" : "investigation");
  }, [view, pinnedQuote, warrantOpen, activeSuspect?.composure, lastVerdict]);

  const activeChairIndex = useMemo(() => {
    if (!caseData || !activeSuspect) return 0;
    return Math.max(
      0,
      caseData.suspects.findIndex((s) => s.id === activeSuspect.id)
    );
  }, [caseData, activeSuspect]);

  const portraitMap = useCasePortraitMap(caseData?.case_id, caseData?.suspects);

  const selectedEvidence = useMemo(
    () => caseData?.evidence.find((e) => e.id === selectedEvidenceId),
    [caseData, selectedEvidenceId]
  );

  const { testedIds, provenIds } = useMemo(() => {
    const tested = new Set<string>();
    const proven = new Set<string>();
    Object.values(transcripts).forEach((list) => {
      list.forEach((t) => {
        if (t.entry_type === "confront" && t.evidence_id) {
          tested.add(t.evidence_id);
          if (t.outcome === "cracked") {
            proven.add(t.evidence_id);
          }
        }
      });
    });
    return {
      testedIds: Array.from(tested),
      provenIds: Array.from(proven),
    };
  }, [transcripts]);

  const applyUnlockDelta = useCallback(
    (
      newEvidence: PublicEvidence[],
      newSuspects: PublicSuspect[],
      remainingLeads: PublicCaseView["locked_leads"],
      lockedSuspectsCount: number
    ) => {
      setCaseData((prev) => {
        if (!prev) return prev;
        const existingEv = new Set(prev.evidence.map((e) => e.id));
        const mergedEv = [
          ...prev.evidence,
          ...newEvidence.filter((e) => !existingEv.has(e.id)),
        ];
        const existingSus = new Set(prev.suspects.map((s) => s.id));
        const mergedSus = [
          ...prev.suspects,
          ...newSuspects.filter((s) => !existingSus.has(s.id)),
        ];
        return {
          ...prev,
          evidence: mergedEv,
          suspects: mergedSus,
          locked_leads: remainingLeads,
          locked_suspects_count: lockedSuspectsCount,
        };
      });

      if (newSuspects.length > 0) {
        sfx.chairUnlock();
        setTranscripts((prev) => {
          const next = { ...prev };
          newSuspects.forEach((s) => {
            if (!next[s.id]) next[s.id] = [];
          });
          return next;
        });
        newSuspects.forEach((s) => {
          pushToast(
            "suspect",
            `${s.name} Summoned`,
            `${s.role} is now seated in a chair.`
          );
        });
      }

      if (newEvidence.length > 0) {
        sfx.paperFlip();
        setFreshEvidenceIds((prev) => [
          ...prev,
          ...newEvidence.map((e) => e.id),
        ]);
        newEvidence.forEach((ev) => {
          const isSubpoena = ev.discovery_note.startsWith("Precinct Subpoena");
          pushToast(
            isSubpoena ? "subpoena" : "evidence",
            ev.title,
            ev.discovery_note || `Discovered at ${ev.found_at}.`
          );
        });
      }
    },
    [pushToast]
  );

  const handleSelectSuspect = (suspectId: string) => {
    if (suspectId === activeSuspectId || busy) return;
    stopSuspectVoice();
    sfx.paperFlip();
    setActiveSuspectId(suspectId);
    setPinnedQuote(null);
    setPinnedSuspectId(null);
    setSelectedEvidenceId(null);
    setLastVerdict(null);
    setMobileTab("room");
    if (caseData && !probesBySuspect[suspectId]) {
      void loadProbesFor(caseData.case_id, suspectId);
    }
  };

  const handlePinQuote = (sentence: string) => {
    if (!activeSuspect) return;
    sfx.pinLock();
    setPinnedQuote(sentence);
    setPinnedSuspectId(activeSuspect.id);
    if (!selectedEvidenceId) {
      if (window.innerWidth < 768) {
        setMobileTab("folder");
      } else {
        setFolderSideTab("exhibits");
        setFolderMode((m) => (m === "minimised" ? "side" : m));
      }
    }
  };

  const handleAsk = async (question: string) => {
    if (!caseData || !activeSuspect || busy || activeSuspect.lawyered_up) return;
    setDeskError(null);
    setBusy(true);
    setLastVerdict(null);
    const sid = activeSuspect.id;

    setStreaming({
      mode: "ask",
      suspectId: sid,
      question,
      text: "",
    });

    try {
      await streamAskSuspect(caseData.case_id, sid, question, {
        onDelta: (chunk) => {
          sfx.typeTick();
          setStreaming((prev) =>
            prev && prev.suspectId === sid
              ? { ...prev, text: prev.text + chunk }
              : prev
          );
        },
        onComplete: (res) => {
          setStreaming(null);
          setTranscripts((prev) => ({
            ...prev,
            [sid]: [
              ...(prev[sid] || []),
              {
                turn_number: res.turn_number,
                entry_type: "ask",
                question,
                visual_tell: res.visual_tell,
                reply: res.reply,
              },
            ],
          }));
          setCaseData((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              suspects: prev.suspects.map((s) =>
                s.id === sid
                  ? {
                      ...s,
                      composure: res.composure,
                      composure_label: res.composure_label,
                      visual_tell: res.visual_tell,
                      patience_pips: res.patience_pips,
                      lawyered_up: res.lawyered_up,
                    }
                  : s
              ),
            };
          });
          applyUnlockDelta(
            res.newly_unlocked_evidence,
            res.newly_unlocked_suspects,
            res.remaining_locked_leads,
            res.locked_suspects_count
          );
          if (voiceEnabled) {
            void playSuspectVoice(caseData.case_id, sid, res.reply, res.visual_tell);
          }
        },
        onProbes: (probes) => {
          setProbesBySuspect((prev) => ({ ...prev, [sid]: probes.probes }));
          setTellsBySuspect((prev) => ({ ...prev, [sid]: probes.demeanor_tell }));
        },
      });
    } catch (err) {
      setStreaming(null);
      setDeskError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfront = async () => {
    if (
      !caseData ||
      !pinnedQuote ||
      !pinnedSuspectId ||
      !selectedEvidence ||
      busy
    ) {
      return;
    }
    setDeskError(null);
    setBusy(true);
    setFolderMode("minimised");
    setMobileTab("room");
    const sid = pinnedSuspectId;
    const ev = selectedEvidence;
    const quote = pinnedQuote;

    setStreaming({
      mode: "confront",
      suspectId: sid,
      pinnedQuote: quote,
      evidenceTitle: ev.title,
      text: "",
    });

    try {
      await streamConfrontSuspect(caseData.case_id, sid, quote, ev.id, {
        onVerdict: (verdict) => {
          if (verdict.outcome === "cracked") {
            sfx.stampSlam();
          } else if (verdict.lawyered_up) {
            sfx.lawyerUp();
          } else {
            sfx.heldFirm();
          }
          setLastVerdict(verdict);
          setVerdictKey((k) => k + 1);
          setStreaming((prev) =>
            prev && prev.suspectId === sid ? { ...prev, verdict } : prev
          );
        },
        onDelta: (chunk) => {
          sfx.typeTick();
          setStreaming((prev) =>
            prev && prev.suspectId === sid
              ? { ...prev, text: prev.text + chunk }
              : prev
          );
        },
        onComplete: (res) => {
          setStreaming(null);
          setTranscripts((prev) => ({
            ...prev,
            [sid]: [
              ...(prev[sid] || []),
              {
                turn_number: res.turn_number,
                entry_type: "confront",
                pinned_quote: res.pinned_quote,
                evidence_id: res.evidence_id,
                evidence_title: res.evidence_title,
                outcome: res.outcome,
                decision_confidence: res.decision_confidence,
                visual_tell: res.visual_tell,
                trap_type: res.trap_type,
                reply: res.reply,
              },
            ],
          }));
          setCaseData((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              suspects: prev.suspects.map((s) =>
                s.id === sid
                  ? {
                      ...s,
                      composure: res.composure,
                      composure_label: res.composure_label,
                      visual_tell: res.visual_tell,
                      patience_pips: res.patience_pips,
                      lawyered_up: res.lawyered_up,
                    }
                  : s
              ),
            };
          });
          setPinnedQuote(null);
          setPinnedSuspectId(null);
          setSelectedEvidenceId(null);
          applyUnlockDelta(
            res.newly_unlocked_evidence,
            res.newly_unlocked_suspects,
            res.remaining_locked_leads,
            res.locked_suspects_count
          );
          if (voiceEnabled) {
            void playSuspectVoice(caseData.case_id, sid, res.reply, res.visual_tell);
          }
        },
        onProbes: (probes) => {
          setProbesBySuspect((prev) => ({ ...prev, [sid]: probes.probes }));
          setTellsBySuspect((prev) => ({ ...prev, [sid]: probes.demeanor_tell }));
        },
      });
    } catch (err) {
      setStreaming(null);
      setDeskError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitWarrant = async (payload: AccuseRequest) => {
    if (!caseData) return;
    setWarrantError(null);
    setBusy(true);
    try {
      const res = await submitAccusation(caseData.case_id, payload);
      stopSuspectVoice();
      sfx.stampSlam();
      if (roundStartMs !== null) {
        setRoundElapsedMs(performance.now() - roundStartMs);
      }
      setWarrantOpen(false);
      setReport(res);
      setView("report");
    } catch (err) {
      setWarrantError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResetToMenu = () => {
    stopSuspectVoice();
    syncUrlCase(null);
    setCaseData(null);
    setReport(null);
    setWarrantOpen(false);
    setFolderMode("minimised");
    setBoardOpen(false);
    setPauseOpen(false);
    setView("landing");
    void loadRecent();
  };

  if (view === "loading") {
    return <CaseGenLoader />;
  }

  if (view === "walkthrough" && caseData) {
    return (
      <SceneWalkthrough
        caseData={caseData}
        onComplete={() => {
          setRoundStartMs((prev) => prev ?? performance.now());
          setView("desk");
        }}
      />
    );
  }

  if (view === "report" && report) {
    return (
      <SignedReportView
        report={report}
        caseGenMs={caseGenMs}
        roundElapsedMs={roundElapsedMs}
        onPlayAgain={handleResetToMenu}
      />
    );
  }

  if (view === "desk" && caseData && activeSuspect) {
    const tutorialGuide = computeTutorialGuide(
      caseData,
      activeSuspect.id,
      transcripts,
      pinnedQuote,
      pinnedSuspectId,
      selectedEvidenceId,
      provenIds,
      warrantOpen
    );

    const cycleDeduction = (sid: string) => {
      sfx.paperFlip();
      setDeductions((prev) => {
        const curr = prev[sid] || "";
        const next =
          DEDUCTION_CYCLE[
            (DEDUCTION_CYCLE.indexOf(curr) + 1) % DEDUCTION_CYCLE.length
          ];
        return { ...prev, [sid]: next };
      });
    };

    return (
      <div className="relative flex min-h-screen flex-col overflow-x-clip bg-obsidian text-parchment md:h-dvh md:w-screen md:overflow-hidden">
        {tutorialGuide && <TutorialCoachBanner guide={tutorialGuide} />}

        {/* Diegetic Corner Polaroid Tabs, Top-Right Slate & Bottom-Right Folder Corner */}
        <CornerPolaroidRack
          caseData={caseData}
          activeSuspectId={activeSuspect.id}
          portraitMap={portraitMap}
          deductions={deductions}
          freshEvidenceCount={freshEvidenceIds.length}
          folderMinimised={folderMode === "minimised"}
          musicOn={musicOn}
          ambienceOn={ambienceOn}
          sfxMuted={sfxMuted}
          tutorialHighlightSuspectId={tutorialGuide?.highlightSuspectTabId}
          tutorialHighlightWarrantBtn={tutorialGuide?.highlightWarrantBtn}
          onSelectSuspect={handleSelectSuspect}
          onCycleDeduction={cycleDeduction}
          onToggleMusic={() => setMusicOn(sfx.toggleMusic())}
          onToggleAmbience={() => setAmbienceOn(sfx.toggleAmbience())}
          onToggleSfx={() => setSfxMuted(sfx.toggle())}
          onOpenFolder={() => {
            sfx.paperFlip();
            setFolderSideTab("exhibits");
            setFolderMode("side");
          }}
          onOpenBoard={() => {
            sfx.paperFlip();
            setBoardOpen(true);
          }}
          onOpenWarrant={() => {
            setWarrantError(null);
            setWarrantOpen(true);
          }}
          onOpenMenu={() => setPauseOpen(true)}
        />

        {/* Mobile View Switcher */}
        <nav
          aria-label="Investigation sections"
          className="relative z-30 mt-2 grid grid-cols-4 gap-1.5 px-3 py-2 font-mono text-xs font-bold uppercase md:hidden"
        >
          <button
            type="button"
            onClick={() => setMobileTab("room")}
            className={`border px-2 py-2 ${
              mobileTab === "room"
                ? "border-gold bg-gold text-obsidian"
                : "border-charcoal-border bg-charcoal text-parchment"
            }`}
          >
            Room
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("folder")}
            className={`border px-2 py-2 ${
              mobileTab === "folder"
                ? "border-gold bg-gold text-obsidian"
                : "border-charcoal-border bg-charcoal text-parchment"
            }`}
          >
            Folder ({caseData.evidence.length})
          </button>
          <button
            type="button"
            onClick={() => setBoardOpen(true)}
            className="border border-charcoal-border bg-charcoal px-2 py-2 text-parchment"
          >
            Board
          </button>
          <button
            type="button"
            onClick={() => setWarrantOpen(true)}
            className="border border-oxblood-border bg-oxblood px-2 py-2 text-white"
          >
            Warrant
          </button>
        </nav>

        {deskError && (
          <div className="relative z-30 mx-auto mt-2 w-full max-w-3xl px-4">
            <div
              role="alert"
              className="border border-oxblood-border bg-oxblood/30 px-4 py-2 font-serif text-base text-white"
            >
              {deskError}
            </div>
          </div>
        )}

        {/* Borderless Full-Screen Cinema Room (Desktop 100dvh, Mobile Room) */}
        <main
          className={`relative flex-1 flex-col justify-end overflow-hidden ${
            mobileTab === "room" ? "flex min-h-[76vh] md:h-full" : "hidden md:flex md:h-full"
          }`}
        >
          <InterrogationSceneStage
            caseId={caseData.case_id}
            suspect={activeSuspect}
            chairIndex={activeChairIndex}
            portraitOverride={portraitMap[activeSuspect.id]}
            demeanorCue={tellsBySuspect[activeSuspect.id] || null}
            lastVerdict={lastVerdict}
            verdictKey={verdictKey}
            turnTriggerKey={`${activeSuspect.id}-${(transcripts[activeSuspect.id] || []).length}-${verdictKey}`}
            turnsCount={(transcripts[activeSuspect.id] || []).length}
            tellReplayNonce={tellReplayNonce}
            sfxMuted={sfxMuted}
            suppressedCutaway={false}
            sideFolderOpen={folderMode === "side"}
            isStreaming={Boolean(
              streaming && streaming.suspectId === activeSuspect.id
            )}
            onTriggerObserve={() => setTellReplayNonce((n) => n + 1)}
          />

          <CinemaSubtitleStage
            suspect={activeSuspect}
            allSuspects={caseData.suspects}
            turns={transcripts[activeSuspect.id] || []}
            demeanorTell={tellsBySuspect[activeSuspect.id] || null}
            probes={probesBySuspect[activeSuspect.id] || []}
            pinnedQuote={pinnedQuote}
            pinnedSuspectId={pinnedSuspectId}
            streaming={streaming}
            sideFolderOpen={folderMode === "side"}
            tutorialHighlightSentence={tutorialGuide?.highlightSentence}
            busy={busy}
            onPinQuote={handlePinQuote}
            onAsk={(q) => void handleAsk(q)}
            onSpeakText={(text) =>
              void playSuspectVoice(
                caseData.case_id,
                activeSuspect.id,
                text,
                activeSuspect.visual_tell
              )
            }
            onReplayTell={() => setTellReplayNonce((n) => n + 1)}
            onOpenHistory={() => {
              sfx.paperFlip();
              if (window.innerWidth < 768) {
                setMobileTab("folder");
              } else {
                setFolderSideTab("transcript");
                setFolderMode("side");
              }
            }}
          />
        </main>

        {/* Mobile Inline Bi-Fold Folder (keeps #pinned-quote-bar sticky top-0!) */}
        {mobileTab === "folder" && (
          <div className="p-2 md:hidden">
            <ManilaCaseFolder
              mode="center"
              inlineMobile={true}
              caseTitle={caseData.title}
              caseId={caseData.case_id}
              suspect={activeSuspect}
              allSuspects={caseData.suspects}
              detectiveName={caseData.detective_name}
              turns={transcripts[activeSuspect.id] || []}
              evidence={caseData.evidence}
              lockedLeads={caseData.locked_leads}
              totalEvidenceCount={caseData.total_evidence_count}
              timeline={caseData.timeline}
              portraitSrc={portraitMap[activeSuspect.id]}
              demeanorCue={tellsBySuspect[activeSuspect.id] || null}
              deductionStatus={deductions[activeSuspect.id] || ""}
              pinnedQuote={pinnedQuote}
              pinnedSuspectId={pinnedSuspectId}
              selectedEvidenceId={selectedEvidenceId}
              freshEvidenceIds={freshEvidenceIds}
              testedEvidenceIds={testedIds}
              provenEvidenceIds={provenIds}
              tutorialHighlightSentence={tutorialGuide?.highlightSentence}
              tutorialHighlightEvidenceId={tutorialGuide?.highlightEvidenceId}
              tutorialHighlightConfrontBtn={tutorialGuide?.highlightConfrontBtn}
              busy={busy}
              onChangeMode={() => setMobileTab("room")}
              onPinQuote={handlePinQuote}
              onClearPin={() => {
                setPinnedQuote(null);
                setPinnedSuspectId(null);
                setSelectedEvidenceId(null);
              }}
              onToggleEvidence={(eid) => {
                sfx.paperFlip();
                setSelectedEvidenceId((prev) => (prev === eid ? null : eid));
              }}
              onConfront={() => void handleConfront()}
              onSpeakText={(text) =>
                void playSuspectVoice(
                  caseData.case_id,
                  activeSuspect.id,
                  text,
                  activeSuspect.visual_tell
                )
              }
            />
          </div>
        )}

        {/* Desktop 3-State Manila Case Folder (Minimised Corner <-> Right-Side Docked <-> [←] Center Spread) */}
        <ManilaCaseFolder
          mode={folderMode}
          initialSideTab={folderSideTab}
          caseTitle={caseData.title}
          caseId={caseData.case_id}
          suspect={activeSuspect}
          allSuspects={caseData.suspects}
          detectiveName={caseData.detective_name}
          turns={transcripts[activeSuspect.id] || []}
          evidence={caseData.evidence}
          lockedLeads={caseData.locked_leads}
          totalEvidenceCount={caseData.total_evidence_count}
          timeline={caseData.timeline}
          portraitSrc={portraitMap[activeSuspect.id]}
          demeanorCue={tellsBySuspect[activeSuspect.id] || null}
          deductionStatus={deductions[activeSuspect.id] || ""}
          pinnedQuote={pinnedQuote}
          pinnedSuspectId={pinnedSuspectId}
          selectedEvidenceId={selectedEvidenceId}
          freshEvidenceIds={freshEvidenceIds}
          testedEvidenceIds={testedIds}
          provenEvidenceIds={provenIds}
          tutorialHighlightSentence={tutorialGuide?.highlightSentence}
          tutorialHighlightEvidenceId={tutorialGuide?.highlightEvidenceId}
          tutorialHighlightConfrontBtn={tutorialGuide?.highlightConfrontBtn}
          busy={busy}
          onChangeMode={(m) => {
            sfx.paperFlip();
            setFolderMode(m);
          }}
          onPinQuote={handlePinQuote}
          onClearPin={() => {
            setPinnedQuote(null);
            setPinnedSuspectId(null);
            setSelectedEvidenceId(null);
          }}
          onToggleEvidence={(eid) => {
            sfx.paperFlip();
            setSelectedEvidenceId((prev) => (prev === eid ? null : eid));
          }}
          onConfront={() => void handleConfront()}
          onSpeakText={(text) =>
            void playSuspectVoice(
              caseData.case_id,
              activeSuspect.id,
              text,
              activeSuspect.visual_tell
            )
          }
        />

        {/* Full-Screen Turn-to-Wall Detective Corkboard */}
        <InvestigationBoardModal
          open={boardOpen}
          caseData={caseData}
          portraitMap={portraitMap}
          transcripts={transcripts}
          deductions={deductions}
          selectedEvidenceId={selectedEvidenceId}
          onSelectSuspect={handleSelectSuspect}
          onCycleDeduction={cycleDeduction}
          onSelectEvidence={(eid) => {
            sfx.paperFlip();
            setSelectedEvidenceId((prev) => (prev === eid ? null : eid));
          }}
          onOpenWarrant={() => {
            setWarrantError(null);
            setWarrantOpen(true);
          }}
          onClose={() => setBoardOpen(false)}
        />

        {/* [Esc] Pause Menu + Briefing & Audio Controls */}
        <PauseMenuOverlay
          open={pauseOpen}
          caseData={caseData}
          caseGenMs={caseGenMs}
          roundElapsedMs={roundElapsedMs}
          musicOn={musicOn}
          ambienceOn={ambienceOn}
          voiceEnabled={voiceEnabled}
          sfxMuted={sfxMuted}
          onToggleMusic={() => setMusicOn(sfx.toggleMusic())}
          onToggleAmbience={() => setAmbienceOn(sfx.toggleAmbience())}
          onToggleVoice={() => {
            const next = !voiceEnabled;
            setVoiceEnabled(next);
            localStorage.setItem("alibi_voice_enabled", next ? "1" : "0");
            if (!next) stopSuspectVoice();
          }}
          onToggleSfx={() => setSfxMuted(sfx.toggle())}
          onReplayIntro={() => setView("walkthrough")}
          onStartTutorial={() => void handleStartTutorial()}
          onMainMenu={handleResetToMenu}
          onClose={() => setPauseOpen(false)}
        />

        {/* Physical Arrest Warrant Sheet */}
        {warrantOpen && (
          <WarrantModal
            open={warrantOpen}
            caseData={caseData}
            portraitMap={portraitMap}
            defaultSuspectId={activeSuspect.id}
            provenEvidenceIds={provenIds}
            isTutorial={Boolean(tutorialGuide)}
            tutorialRecommendedSuspectId={
              tutorialGuide?.warrantRecommendedSuspectId
            }
            tutorialRecommendedEvidenceIds={
              tutorialGuide?.warrantRecommendedEvidenceIds
            }
            tutorialAvoidEvidenceId={tutorialGuide?.warrantAvoidEvidenceId}
            tutorialSuggestedTheory={tutorialGuide?.warrantSuggestedTheory}
            busy={busy}
            error={warrantError}
            onClose={() => setWarrantOpen(false)}
            onSubmit={(payload) => void handleSubmitWarrant(payload)}
          />
        )}

        <UnlockToastStack
          toasts={toasts}
          onDismiss={(id) =>
            setToasts((prev) => prev.filter((t) => t.id !== id))
          }
          onInspectEvidence={() => {
            if (window.innerWidth < 768) {
              setMobileTab("folder");
            } else {
              setFolderSideTab("exhibits");
              setFolderMode("side");
            }
          }}
        />
      </div>
    );
  }

  return (
    <LandingDesk
      recentCases={recentCases}
      loadingRecent={loadingRecent}
      sfxMuted={sfxMuted}
      ambienceOn={ambienceOn}
      musicOn={musicOn}
      error={landingError}
      onToggleSfx={() => setSfxMuted(sfx.toggle())}
      onToggleAmbience={() => setAmbienceOn(sfx.toggleAmbience())}
      onToggleMusic={() => setMusicOn(sfx.toggleMusic())}
      onRefreshRecent={() => void loadRecent()}
      onCreateCase={(name, theme) => void handleCreateCase(name, theme)}
      onStartTutorial={(name) => void handleStartTutorial(name)}
      onOpenRecentCase={(id) => void openExistingCase(id)}
    />
  );
}

export default App;
