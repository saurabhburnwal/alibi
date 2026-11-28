import archivistImg from "../assets/noir/archetypes/archivist.jpg";
import artistImg from "../assets/noir/archetypes/artist.jpg";
import curatorImg from "../assets/noir/archetypes/curator.jpg";
import financierImg from "../assets/noir/archetypes/financier.jpg";
import guardImg from "../assets/noir/archetypes/guard.jpg";
import heiressImg from "../assets/noir/archetypes/heiress.jpg";
import physicianImg from "../assets/noir/archetypes/physician.jpg";
import scientistImg from "../assets/noir/archetypes/scientist.jpg";
import evidenceAutopsyImg from "../assets/noir/evidence-autopsy.jpeg";
import evidenceLatchImg from "../assets/noir/evidence-latch.jpeg";
import gameScreenImg from "../assets/noir/game-screen.jpeg";
import investigationBoardImg from "../assets/noir/investigation-board.jpeg";
import type { PublicSuspect, VisualTell } from "../types/api";

export const NOIR_ASSETS = {
  gameScreen: gameScreenImg,
  investigationBoard: investigationBoardImg,
  evidenceLatch: evidenceLatchImg,
  evidenceAutopsy: evidenceAutopsyImg,
};

export const ARCHETYPE_PORTRAITS: Record<string, string> = {
  curator: curatorImg,
  financier: financierImg,
  scientist: scientistImg,
  heiress: heiressImg,
  archivist: archivistImg,
  physician: physicianImg,
  guard: guardImg,
  artist: artistImg,
};

const PORTRAIT_RING = [
  heiressImg,
  archivistImg,
  financierImg,
  guardImg,
  curatorImg,
  physicianImg,
  scientistImg,
  artistImg,
];

export interface SceneVisualPreset {
  src: string;
  cameraPosition: string;
  baseFilter: string;
  spotlightColor: string;
  tintOverlay: string;
}

export function getArchetypeFallbackSrc(
  suspect: PublicSuspect,
  chairIndex = 0
): string {
  const byArchetype = ARCHETYPE_PORTRAITS[suspect.avatar_archetype];
  if (byArchetype) {
    // Rotate deterministically if chairIndex > 0 collides with an already rendered archetype?
    // Caller should avoid duplicate portraits across chairs via getDistinctArchetypePortraits.
    return byArchetype;
  }
  return PORTRAIT_RING[chairIndex % PORTRAIT_RING.length] || gameScreenImg;
}

export function getDistinctArchetypePortraitMap(
  suspects: PublicSuspect[]
): Record<string, string> {
  const used = new Set<string>();
  const map: Record<string, string> = {};

  suspects.forEach((s, idx) => {
    const primary = ARCHETYPE_PORTRAITS[s.avatar_archetype];
    if (primary && !used.has(primary)) {
      used.add(primary);
      map[s.id] = primary;
      return;
    }
    const nextFree = PORTRAIT_RING.find((img) => !used.has(img));
    const chosen = nextFree || PORTRAIT_RING[idx % PORTRAIT_RING.length] || gameScreenImg;
    used.add(chosen);
    map[s.id] = chosen;
  });

  return map;
}

export function getSuspectScenePreset(
  suspect: PublicSuspect,
  chairIndex = 0,
  visualTell?: VisualTell,
  overrideSrc?: string
): SceneVisualPreset {
  const tell = visualTell || suspect.visual_tell;
  const src = overrideSrc || getArchetypeFallbackSrc(suspect, chairIndex);

  let baseFilter = "contrast(1.06) brightness(0.95)";
  let spotlight = "rgba(228, 190, 106, 0.14)";
  let tint = "rgba(8, 10, 14, 0.08)";

  if (suspect.lawyered_up || tell === "lawyered_up") {
    baseFilter = "grayscale(0.78) brightness(0.54) contrast(1.22)";
    spotlight = "rgba(96, 114, 140, 0.1)";
    tint = "rgba(8, 12, 20, 0.34)";
  } else if (tell === "rattled_crack") {
    baseFilter = "contrast(1.2) saturate(1.06) brightness(0.92)";
    spotlight = "rgba(209, 67, 78, 0.22)";
    tint = "rgba(42, 8, 12, 0.18)";
  } else if (tell === "defensive_glare") {
    baseFilter = "contrast(1.14) brightness(0.92)";
    spotlight = "rgba(220, 132, 76, 0.2)";
  } else if (tell === "sweat_nervous" || tell === "hand_tremor") {
    baseFilter = "contrast(1.11) saturate(0.96)";
    spotlight = "rgba(228, 186, 98, 0.2)";
  }

  return {
    src,
    cameraPosition: "36% 24%",
    baseFilter,
    spotlightColor: spotlight,
    tintOverlay: tint,
  };
}

export function getEvidenceArtifactImage(category: string): {
  src: string;
  objectPosition: string;
  filter: string;
  artifactKind:
    | "Crime-Scene Photo"
    | "Confidential Forensic Dossier"
    | "Electronic Intercept";
} {
  if (category === "forensic" || category === "document") {
    return {
      src: evidenceAutopsyImg,
      objectPosition: category === "forensic" ? "58% 45%" : "42% 38%",
      filter: "contrast(1.08) sepia(0.08)",
      artifactKind: "Confidential Forensic Dossier",
    };
  }
  if (category === "digital") {
    return {
      src: investigationBoardImg,
      objectPosition: "76% 62%",
      filter: "contrast(1.18) brightness(0.86) saturate(0.7)",
      artifactKind: "Electronic Intercept",
    };
  }
  return {
    src: evidenceLatchImg,
    objectPosition: category === "weapon" ? "56% 52%" : "44% 48%",
    filter: "contrast(1.12) saturate(0.84)",
    artifactKind: "Crime-Scene Photo",
  };
}
