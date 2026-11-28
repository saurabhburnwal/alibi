import { useState, type FormEvent } from "react";
import { Gavel, X } from "lucide-react";
import type { AccuseRequest, PublicCaseView } from "../types/api";
import { getArchetypeFallbackSrc } from "../lib/portraits";

interface WarrantModalProps {
  open: boolean;
  caseData: PublicCaseView;
  portraitMap: Record<string, string>;
  defaultSuspectId: string | null;
  provenEvidenceIds: string[];
  isTutorial?: boolean;
  tutorialRecommendedSuspectId?: string;
  tutorialRecommendedEvidenceIds?: string[];
  tutorialAvoidEvidenceId?: string;
  tutorialSuggestedTheory?: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: AccuseRequest) => void;
}

export function WarrantModal({
  open,
  caseData,
  portraitMap,
  defaultSuspectId,
  provenEvidenceIds,
  isTutorial = false,
  tutorialRecommendedSuspectId,
  tutorialRecommendedEvidenceIds = [],
  tutorialAvoidEvidenceId,
  tutorialSuggestedTheory = "",
  busy,
  error,
  onClose,
  onSubmit,
}: WarrantModalProps) {
  const [suspectId, setSuspectId] = useState(
    (isTutorial && tutorialRecommendedSuspectId) ||
      defaultSuspectId ||
      caseData.suspects[0]?.id ||
      ""
  );
  const [selectedEvidence, setSelectedEvidence] = useState<string[]>(() => {
    if (isTutorial && tutorialRecommendedEvidenceIds.length > 0) {
      return tutorialRecommendedEvidenceIds.filter((id) =>
        caseData.evidence.some((e) => e.id === id)
      );
    }
    return provenEvidenceIds.filter((id) =>
      caseData.evidence.some((e) => e.id === id)
    );
  });
  const [theory, setTheory] = useState(
    isTutorial && tutorialSuggestedTheory ? tutorialSuggestedTheory : ""
  );
  const [signature, setSignature] = useState(caseData.detective_name || "Detective");

  if (!open) return null;

  const toggleEvidence = (id: string) => {
    setSelectedEvidence((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!suspectId || !selectedEvidence.length || busy) return;
    onSubmit({
      suspect_id: suspectId,
      evidence_ids: selectedEvidence,
      motive_theory: theory.trim(),
      detective_name: signature.trim() || null,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="warrant-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-[3px]"
    >
      <section className="parchment-dossier max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[2px] border-t-4 border-t-oxblood p-6 sm:p-8">
        <div className="flex items-start justify-between gap-3 border-b border-paper-border pb-4">
          <div>
            <span className="bg-oxblood px-2.5 py-1 font-mono text-xs font-bold tracking-[0.18em] text-white uppercase">
              Bureau Arrest Warrant • Irreversible
            </span>
            <h2 id="warrant-title" className="mt-2 font-serif text-3xl font-bold text-ink">
              Issue Homicide Warrant
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-paper-border bg-paper-dark p-2 text-ink hover:bg-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div>
            <span className="block font-mono text-xs font-bold tracking-wider text-ink uppercase">
              1. Stamp the Accused Suspect
            </span>
            <div className="mt-2.5 space-y-2">
              {caseData.suspects.map((s, idx) => {
                const thumbSrc =
                  portraitMap[s.id] || getArchetypeFallbackSrc(s, idx);
                const isRecSuspect =
                  isTutorial && s.id === tutorialRecommendedSuspectId;
                return (
                  <label
                    key={s.id}
                    className={`flex cursor-pointer items-center gap-3.5 border p-2.5 transition ${
                      suspectId === s.id
                        ? "border-oxblood bg-white shadow-sm"
                        : isRecSuspect
                          ? "border-emerald-600 bg-emerald-50/70"
                          : "border-paper-border bg-paper-dark/55 hover:bg-white/75"
                    }`}
                  >
                    <input
                      type="radio"
                      name="warrant-suspect"
                      value={s.id}
                      checked={suspectId === s.id}
                      onChange={() => setSuspectId(s.id)}
                    />
                    <img
                      src={thumbSrc}
                      alt=""
                      style={{ objectPosition: "36% 24%" }}
                      className="h-11 w-11 border border-paper-border object-cover"
                    />
                    <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="font-serif text-lg text-ink">{s.name}</strong>{" "}
                        <span className="font-mono text-xs text-ink-muted">
                          — {s.role}
                        </span>
                      </div>
                      {isTutorial && (
                        <span
                          className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            isRecSuspect
                              ? "bg-emerald-700 text-white"
                              : "bg-paper-dark text-ink-muted"
                          }`}
                        >
                          {isRecSuspect
                            ? "★ True Culprit"
                            : "Innocent Witness (Cleared)"}
                        </span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block font-mono text-xs font-bold tracking-wider text-ink uppercase">
              2. Attach Decisive Exhibits (at least 1)
            </span>
            <div className="mt-2.5 space-y-2">
              {caseData.evidence.map((ev) => {
                const checked = selectedEvidence.includes(ev.id);
                const isProven = provenEvidenceIds.includes(ev.id);
                const isRecClue =
                  isTutorial && tutorialRecommendedEvidenceIds.includes(ev.id);
                const isAvoidClue =
                  isTutorial && tutorialAvoidEvidenceId === ev.id;
                return (
                  <label
                    key={ev.id}
                    className={`flex cursor-pointer items-start gap-3 border p-3 transition ${
                      checked
                        ? "border-oxblood bg-white shadow-xs"
                        : "border-paper-border bg-paper-dark/55"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEvidence(ev.id)}
                      className="mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="font-serif text-base text-ink">
                          {ev.title}
                        </strong>
                        <span className="font-mono text-xs text-ink-muted">
                          ({ev.found_at})
                        </span>
                        {isRecClue && (
                          <span className="bg-emerald-700 px-2 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                            ★ Key Culprit Proof
                          </span>
                        )}
                        {isAvoidClue && (
                          <span className="bg-amber-800 px-2 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                            Innocent Witness Clue (Leave Unchecked)
                          </span>
                        )}
                        {isProven && !isTutorial && (
                          <span className="bg-oxblood px-2 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                            Contradiction Exposed
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-serif text-sm text-ink-muted">
                        {ev.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="font-mono text-xs font-bold tracking-wider text-ink uppercase">
              3. Motive &amp; Method Statement{" "}
              <span className="font-normal normal-case text-ink-muted">
                (Scored via Decisions API rubric)
              </span>
            </span>
            <textarea
              rows={3}
              maxLength={1500}
              value={theory}
              onChange={(e) => setTheory(e.target.value)}
              placeholder="Explain why the culprit committed the murder and how they executed it..."
              className="mt-2 w-full border border-paper-border bg-white px-3.5 py-2.5 font-serif text-base text-ink focus:border-oxblood focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="font-mono text-xs font-bold tracking-wider text-ink uppercase">
              4. Signature
            </span>
            <input
              type="text"
              maxLength={80}
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              className="mt-1.5 w-full border-b-2 border-paper-border bg-transparent py-2 font-serif text-xl italic text-oxblood focus:border-oxblood focus:outline-none"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="border border-oxblood bg-oxblood/15 px-4 py-3 font-serif text-base text-oxblood"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 border-t border-paper-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="border border-paper-border bg-paper-dark px-4 py-2.5 font-mono text-xs font-bold text-ink uppercase cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="submit-accuse-btn"
              disabled={busy || !suspectId || selectedEvidence.length === 0}
              className="inline-flex items-center gap-2 border border-oxblood-border bg-oxblood px-6 py-2.5 font-mono text-xs font-bold tracking-wider text-white uppercase hover:bg-oxblood-bright disabled:opacity-45 cursor-pointer"
            >
              <Gavel className="h-4 w-4" />
              {busy ? "Sealing Case..." : "Stamp & Seal Warrant"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
