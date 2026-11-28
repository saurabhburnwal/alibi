import { useEffect, useState } from "react";
import type { PublicEvidence } from "../types/api";
import { getEvidenceArtifactImage } from "../lib/portraits";

const loadedEvidencePhotos = new Map<string, string>();

interface EvidenceThumbnailProps {
  caseId: string;
  evidence: PublicEvidence;
  index: number;
  className?: string;
}

export function EvidenceThumbnail({
  caseId,
  evidence,
  index,
  className = "h-full w-full object-cover",
}: EvidenceThumbnailProps) {
  const art = getEvidenceArtifactImage(evidence.category, index);
  const targetUrl =
    caseId && evidence.id
      ? `/cases/${caseId}/evidence/${evidence.id}/photo`
      : "";

  const [loadedUrl, setLoadedUrl] = useState<string | null>(() =>
    targetUrl && loadedEvidencePhotos.has(targetUrl) ? targetUrl : null
  );

  useEffect(() => {
    if (!targetUrl) {
      setLoadedUrl(null);
      return;
    }
    if (loadedEvidencePhotos.has(targetUrl)) {
      setLoadedUrl(targetUrl);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      loadedEvidencePhotos.set(targetUrl, targetUrl);
      if (!cancelled) setLoadedUrl(targetUrl);
    };
    img.onerror = () => {
      if (!cancelled) setLoadedUrl(null);
    };
    img.src = targetUrl;

    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-obsidian">
      <img
        src={art.src}
        alt=""
        style={{ objectPosition: art.objectPosition, filter: art.filter }}
        className={`absolute inset-0 ${className}`}
      />
      {loadedUrl && (
        <img
          src={loadedUrl}
          alt={evidence.title}
          style={{ filter: "contrast(1.06) sepia(0.14) brightness(0.95)" }}
          className={`relative z-10 transition-opacity duration-500 ${className}`}
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, transparent 48%, rgba(28,18,8,0.45) 100%)",
        }}
      />
    </div>
  );
}
