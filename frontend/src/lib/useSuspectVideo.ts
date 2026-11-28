import { useEffect, useState } from "react";

// Cache resolved idle-video URLs across chair switches in-session
const readyVideoUrls = new Set<string>();

export function useSuspectVideo(
  caseId: string | undefined,
  suspectId: string | undefined,
  enabled: boolean
): string | null {
  const targetUrl =
    enabled && caseId && suspectId
      ? `/cases/${caseId}/suspects/${suspectId}/idle-video`
      : "";

  const [readyUrl, setReadyUrl] = useState<string | null>(() =>
    targetUrl && readyVideoUrls.has(targetUrl) ? targetUrl : null
  );

  useEffect(() => {
    if (!targetUrl) {
      setReadyUrl(null);
      return;
    }
    if (readyVideoUrls.has(targetUrl)) {
      setReadyUrl(targetUrl);
      return;
    }

    setReadyUrl(null);
    let cancelled = false;
    let timerId: number | null = null;
    const controller = new AbortController();

    const probe = async (attempt: number) => {
      try {
        const res = await fetch(targetUrl, {
          method: "GET",
          signal: controller.signal,
        });
        if (cancelled) return;
        if (res.status === 200) {
          readyVideoUrls.add(targetUrl);
          setReadyUrl(targetUrl);
          return;
        }
        if (res.status === 202 && attempt < 6) {
          timerId = window.setTimeout(() => {
            if (!cancelled) void probe(attempt + 1);
          }, 6000);
        }
      } catch {
        // Silent fallback to living atmospheric portrait
      }
    };

    void probe(0);

    return () => {
      cancelled = true;
      controller.abort();
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [targetUrl]);

  return readyUrl;
}
