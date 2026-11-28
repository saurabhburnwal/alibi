import type { PublicSuspect } from "../types/api";

const ABBREV_PATTERN = /\b(Dr|Mr|Mrs|Ms|Prof|Det|St|Jr|Sr|Lt|Sgt|Capt)\./g;
const DECIMAL_PATTERN = /(\d)\.(\d)/g;
const DOT_TOKEN = "__ALIBI_DOT__";
const DEC_TOKEN = "__ALIBI_DEC__";

export function splitIntoPinnableSentences(text: string): string[] {
  const clean = String(text || "").trim();
  if (!clean) return [];

  const protectedText = clean
    .replace(ABBREV_PATTERN, `$1${DOT_TOKEN}`)
    .replace(DECIMAL_PATTERN, `$1${DEC_TOKEN}$2`);

  const chunks = protectedText
    .split(/\n+|(?<=[.!?]["”']?)\s+/)
    .map((s) =>
      s.replaceAll(DOT_TOKEN, ".").replaceAll(DEC_TOKEN, ".").trim()
    )
    .filter(Boolean);

  return chunks.length ? chunks : [clean];
}

export function findMentionedSuspectNames(
  sentence: string,
  suspects: PublicSuspect[],
  activeSuspectId: string | null
): string[] {
  const lower = sentence.toLowerCase();
  const hits: string[] = [];
  for (const s of suspects) {
    if (s.id === activeSuspectId) continue;
    const tokens = s.name
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((t) => t.length >= 3 && !["dr", "mr", "ms", "mrs", "prof", "chef"].includes(t));
    if (tokens.some((tok) => new RegExp(`\\b${tok}\\b`, "i").test(lower))) {
      hits.push(s.name);
    }
  }
  return hits;
}
