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

const FEMALE_PORTRAIT_SET = new Set<string>([
  heiressImg,
  curatorImg,
  scientistImg,
  gameScreenImg,
]);

const FEMALE_PORTRAIT_RING = [
  heiressImg,
  curatorImg,
  scientistImg,
  gameScreenImg,
];

const MALE_PORTRAIT_SET = new Set<string>([
  archivistImg,
  financierImg,
  guardImg,
  physicianImg,
  artistImg,
]);

const MALE_PORTRAIT_RING = [
  financierImg,
  archivistImg,
  artistImg,
  physicianImg,
  guardImg,
];

const KNOWN_FEMALE_NAMES = new Set([
  "pippa",
  "clara",
  "camille",
  "nora",
  "elena",
  "vera",
  "celeste",
  "evelyn",
  "iris",
  "margot",
  "freya",
  "sylvia",
  "beatrice",
  "lydia",
  "vivian",
  "alice",
  "diana",
  "fiona",
  "hannah",
  "sophia",
  "chloe",
  "grace",
  "maeve",
  "audrey",
  "stella",
  "simone",
  "genevieve",
  "delilah",
  "valerie",
  "naomi",
  "ruth",
  "esther",
]);

const KNOWN_MALE_NAMES = new Set([
  "milo",
  "marcus",
  "bram",
  "arthur",
  "victor",
  "barnaby",
  "julian",
  "gideon",
  "silas",
  "felix",
  "hugo",
  "edgar",
  "sebastian",
  "alec",
  "malcolm",
  "vincent",
  "walter",
  "harold",
  "leon",
  "anton",
  "jonah",
  "ezra",
  "luca",
]);

function inferSuspectGender(
  suspect: PublicSuspect
): "female" | "male" | "unknown" {
  const rawName = suspect.name
    .replace(/^(dr\.|prof\.|det\.|mr\.|mrs\.|ms\.|miss|capt\.|sgt\.)\s+/i, "")
    .trim();
  const firstToken = (rawName.split(/\s+/)[0] || "").toLowerCase();

  if (/^(mrs\.|ms\.|miss)\s+/i.test(suspect.name)) return "female";
  if (/^mr\.\s+/i.test(suspect.name)) return "male";
  if (KNOWN_FEMALE_NAMES.has(firstToken)) return "female";
  if (KNOWN_MALE_NAMES.has(firstToken)) return "male";

  const text = `${suspect.role} ${suspect.public_bio}`;
  const hasFemalePronoun =
    /\b(she|her|hers|herself|woman|lady|sister|daughter|wife|widow|heiress|waitress|actress|niece|mother)\b/i.test(
      text
    );
  const hasMalePronoun =
    /\b(he|him|his|himself|man|gentleman|brother|son|husband|widower|nephew|father)\b/i.test(
      text
    );
  if (hasFemalePronoun && !hasMalePronoun) return "female";
  if (hasMalePronoun && !hasFemalePronoun) return "male";

  if (/(a|ia|ie|ette|ine|elle|yn)$/.test(firstToken)) return "female";
  return "unknown";
}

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
  const gender = inferSuspectGender(suspect);
  const byArchetype = ARCHETYPE_PORTRAITS[suspect.avatar_archetype];

  if (byArchetype) {
    if (gender === "female" && !FEMALE_PORTRAIT_SET.has(byArchetype)) {
      return FEMALE_PORTRAIT_RING[chairIndex % FEMALE_PORTRAIT_RING.length];
    }
    if (gender === "male" && !MALE_PORTRAIT_SET.has(byArchetype)) {
      return MALE_PORTRAIT_RING[chairIndex % MALE_PORTRAIT_RING.length];
    }
    return byArchetype;
  }

  if (gender === "female") {
    return FEMALE_PORTRAIT_RING[chairIndex % FEMALE_PORTRAIT_RING.length];
  }
  if (gender === "male") {
    return MALE_PORTRAIT_RING[chairIndex % MALE_PORTRAIT_RING.length];
  }
  return PORTRAIT_RING[chairIndex % PORTRAIT_RING.length] || gameScreenImg;
}

export function getDistinctArchetypePortraitMap(
  suspects: PublicSuspect[]
): Record<string, string> {
  const used = new Set<string>();
  const map: Record<string, string> = {};

  suspects.forEach((s, idx) => {
    const gender = inferSuspectGender(s);
    const primary = ARCHETYPE_PORTRAITS[s.avatar_archetype];
    const genderRing =
      gender === "female"
        ? FEMALE_PORTRAIT_RING
        : gender === "male"
          ? MALE_PORTRAIT_RING
          : PORTRAIT_RING;
    const primaryMatchesGender =
      !primary ||
      gender === "unknown" ||
      (gender === "female" && FEMALE_PORTRAIT_SET.has(primary)) ||
      (gender === "male" && MALE_PORTRAIT_SET.has(primary));

    if (primary && primaryMatchesGender && !used.has(primary)) {
      used.add(primary);
      map[s.id] = primary;
      return;
    }

    const nextFree = genderRing.find((img) => !used.has(img));
    const chosen =
      nextFree || genderRing[idx % genderRing.length] || gameScreenImg;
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

const EVIDENCE_ARTIFACT_PRESETS: Array<{
  src: string;
  objectPosition: string;
  filter: string;
  artifactKind:
    | "Crime-Scene Photo"
    | "Confidential Forensic Dossier"
    | "Electronic Intercept";
}> = [
  {
    src: evidenceLatchImg,
    objectPosition: "48% 50%",
    filter: "contrast(1.12) sepia(0.18) brightness(0.9)",
    artifactKind: "Crime-Scene Photo",
  },
  {
    src: evidenceAutopsyImg,
    objectPosition: "64% 48%",
    filter: "contrast(1.1) sepia(0.22) brightness(0.92)",
    artifactKind: "Confidential Forensic Dossier",
  },
  {
    src: investigationBoardImg,
    objectPosition: "78% 66%",
    filter: "contrast(1.18) brightness(0.84) saturate(0.72)",
    artifactKind: "Electronic Intercept",
  },
  {
    src: gameScreenImg,
    objectPosition: "68% 72%",
    filter: "contrast(1.16) sepia(0.24) brightness(0.84)",
    artifactKind: "Crime-Scene Photo",
  },
  {
    src: evidenceAutopsyImg,
    objectPosition: "28% 36%",
    filter: "contrast(1.14) sepia(0.14) saturate(0.82)",
    artifactKind: "Confidential Forensic Dossier",
  },
  {
    src: evidenceLatchImg,
    objectPosition: "22% 72%",
    filter: "contrast(1.15) saturate(0.78) brightness(0.88)",
    artifactKind: "Crime-Scene Photo",
  },
];

export function getEvidenceArtifactImage(
  category: string,
  index = 0
): {
  src: string;
  objectPosition: string;
  filter: string;
  artifactKind:
    | "Crime-Scene Photo"
    | "Confidential Forensic Dossier"
    | "Electronic Intercept";
} {
  const categoryOffset =
    category === "forensic" || category === "document"
      ? 1
      : category === "digital"
        ? 2
        : category === "weapon"
          ? 0
          : 3;
  return EVIDENCE_ARTIFACT_PRESETS[
    (categoryOffset + index) % EVIDENCE_ARTIFACT_PRESETS.length
  ];
}
