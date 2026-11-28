import { useEffect, useMemo, useState } from "react";
import type { PublicSuspect } from "../types/api";
import {
  getArchetypeFallbackSrc,
  getDistinctArchetypePortraitMap,
} from "./portraits";

// Cache resolved custom URLs in-session so switching chairs and rendering Polaroid clips stay 100% in sync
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

  const targetUrl =
    caseId && suspect
      ? `/cases/${caseId}/suspects/${suspect.id}/portrait?mood=composed`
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

/**
 * Synchronizes every unlocked suspect's Polaroid thumbnail (top-left clips, binder mugshot,
 * corkboard, warrant, Reel 03) with the exact live portrait shown on the main stage.
 */
export function useCasePortraitMap(
  caseId: string | undefined,
  suspects: PublicSuspect[] | undefined
): Record<string, string> {
  const baseFallbackMap = useMemo(
    () => (suspects ? getDistinctArchetypePortraitMap(suspects) : {}),
    [suspects]
  );

  const [liveMap, setLiveMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!caseId || !suspects || suspects.length === 0) {
      setLiveMap({});
      return;
    }

    let cancelled = false;
    const initial: Record<string, string> = {};

    suspects.forEach((s) => {
      const composedUrl = `/cases/${caseId}/suspects/${s.id}/portrait?mood=composed`;
      if (loadedCustomUrls.has(composedUrl)) {
        initial[s.id] = composedUrl;
      } else {
        const img = new Image();
        img.onload = () => {
          loadedCustomUrls.set(composedUrl, composedUrl);
          if (!cancelled) {
            setLiveMap((prev) =>
              prev[s.id] === composedUrl ? prev : { ...prev, [s.id]: composedUrl }
            );
          }
        };
        img.src = composedUrl;
      }
    });

    setLiveMap((prev) => ({ ...prev, ...initial }));

    return () => {
      cancelled = true;
    };
  }, [caseId, suspects]);

  return useMemo(() => {
    if (!suspects) return {};
    const merged: Record<string, string> = { ...baseFallbackMap };
    suspects.forEach((s) => {
      const composedUrl = `/cases/${caseId}/suspects/${s.id}/portrait?mood=composed`;
      if (liveMap[s.id]) {
        merged[s.id] = liveMap[s.id];
      } else if (loadedCustomUrls.has(composedUrl)) {
        merged[s.id] = composedUrl;
      }
    });
    return merged;
  }, [caseId, suspects, baseFallbackMap, liveMap]);
}
