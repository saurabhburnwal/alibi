import { useEffect, useState } from "react";
import type { PublicSuspect } from "../types/api";
import { getArchetypeFallbackSrc } from "./portraits";

// Cache resolved custom URLs in-session so switching chairs is instantaneous
const loadedCustomUrls = new Map<string, string>();

export function useSuspectPortrait(
  caseId: string | undefined,
  suspect: PublicSuspect | undefined,
  fallbackOverride?: string
): {
  activeSrc: string;
  fallbackSrc: string;
  isCustomLoaded: boolean;
} {
  const fallbackSrc = suspect
    ? fallbackOverride || getArchetypeFallbackSrc(suspect, 0)
    : "";

  const isShaken = Boolean(
    suspect &&
      (suspect.composure < 65 || suspect.visual_tell === "rattled_crack")
  );
  const mood = isShaken ? "shaken" : "composed";
  const targetUrl =
    caseId && suspect
      ? `/cases/${caseId}/suspects/${suspect.id}/portrait?mood=${mood}`
      : "";

  const [loadedUrl, setLoadedUrl] = useState<string | null>(() =>
    targetUrl && loadedCustomUrls.has(targetUrl) ? targetUrl : null
  );

  useEffect(() => {
    if (!targetUrl) {
      setLoadedUrl(null);
      return;
    }
    if (loadedCustomUrls.has(targetUrl)) {
      setLoadedUrl(targetUrl);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      loadedCustomUrls.set(targetUrl, targetUrl);
      if (!cancelled) {
        setLoadedUrl(targetUrl);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setLoadedUrl(null);
      }
    };
    img.src = targetUrl;

    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  return {
    activeSrc: loadedUrl || fallbackSrc,
    fallbackSrc,
    isCustomLoaded: Boolean(loadedUrl),
  };
}
