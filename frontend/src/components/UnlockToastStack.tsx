import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FileSearch, ShieldAlert, UserPlus, X } from "lucide-react";
import type { UnlockToast } from "../types/api";

interface UnlockToastStackProps {
  toasts: UnlockToast[];
  onDismiss: (id: string) => void;
  onInspectEvidence?: () => void;
}

export function UnlockToastStack({
  toasts,
  onDismiss,
  onInspectEvidence,
}: UnlockToastStackProps) {
  const reducedMotion = useReducedMotion();
  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-16 z-50 flex w-full max-w-md flex-col gap-2.5 sm:right-6"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const Icon =
            toast.kind === "suspect"
              ? UserPlus
              : toast.kind === "subpoena"
                ? ShieldAlert
                : FileSearch;
          const isSubpoena = toast.kind === "subpoena";
          return (
            <motion.div
              key={toast.id}
              initial={
                reducedMotion
                  ? false
                  : { opacity: 0, x: 32, y: -6, scale: 0.96 }
              }
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 340, damping: 28 }}
              className={`pointer-events-auto parchment-dossier rounded-[2px] border-l-4 p-4 shadow-2xl ${
                isSubpoena ? "border-l-oxblood" : "border-l-gold"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 rounded-[2px] p-2 ${
                    isSubpoena
                      ? "bg-oxblood text-white"
                      : "bg-ink text-gold-bright"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[11px] font-bold tracking-[0.16em] text-oxblood uppercase">
                    {toast.kind === "suspect"
                      ? "New Chair Summoned"
                      : toast.kind === "subpoena"
                        ? "Emergency Precinct Subpoena"
                        : "Forensic Report Unsealed"}
                  </div>
                  <div className="mt-0.5 font-serif text-lg font-bold leading-snug text-ink">
                    {toast.title}
                  </div>
                  <p className="mt-1 font-serif text-[15px] leading-snug text-ink-muted">
                    {toast.detail}
                  </p>
                  {toast.kind !== "suspect" && onInspectEvidence && (
                    <button
                      type="button"
                      onClick={() => {
                        onInspectEvidence();
                        onDismiss(toast.id);
                      }}
                      className="mt-2 rounded-[2px] border border-ink bg-ink px-2.5 py-1 font-mono text-[11px] font-bold text-gold-bright uppercase hover:bg-oxblood hover:border-oxblood cursor-pointer"
                    >
                      Open in Evidence Drawer →
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="rounded-[2px] p-1 text-ink-muted hover:bg-paper-dark hover:text-ink cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
