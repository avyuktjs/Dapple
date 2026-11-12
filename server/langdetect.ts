/**
 * Language identification for track metadata.
 *
 * Three layers, in order:
 *   1. Script ranges (unambiguous — Devanagari ⇒ Hindi, etc).
 *   2. An authored tag from the source/file metadata (handled by the caller
 *      passing it through; see local.ts and the `language` field of Track).
 *   3. A character-trigram log-likelihood classifier trained on 650+ real
 *      songs with known `language` tags from the catalog the app plays
 *      (see server/tools/build-lang-model.mjs + shared/lang-model.ts).
 *      When the log-odds are inconclusive the result is `undefined` —
 *      an honest "don't know" instead of a guess.
 */
import {
  LANG_MODEL_HI,
  LANG_MODEL_EN,
  LANG_MODEL_HI_TOTAL,
  LANG_MODEL_EN_TOTAL,
} from "../shared/lang-model.ts";

const SCRIPT_LANGS: [RegExp, string][] = [
  [/[\u0900-\u097F]/, "hindi"],
  [/[\u0A00-\u0A7F]/, "punjabi"],
  [/[\u0980-\u09FF]/, "bengali"],
  [/[\u0B80-\u0BFF]/, "tamil"],
  [/[\u0C00-\u0C7F]/, "telugu"],
  [/[\u0C80-\u0CFF]/, "kannada"],
  [/[\u0D00-\u0D7F]/, "malayalam"],
  [/[\u0A80-\u0AFF]/, "gujarati"],
];

const VOCAB = Math.max(LANG_MODEL_HI_TOTAL, LANG_MODEL_EN_TOTAL);
const HI_LOG_PRIOR = Math.log(5000);
const EN_LOG_PRIOR = Math.log(5000);
/** |log-likelihood ratio| below which we claim nothing. */
const THRESHOLD = 4;

const trigrams = (s: string): string[] => {
  s = s
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .trim();
  const out: string[] = [];
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const w = `^${word}$`;
    for (let i = 0; i < w.length - 2; i++) out.push(w.slice(i, i + 3));
  }
  return out;
};

const logLikelihood = (tri: string, n: Record<string, number>, total: number) =>
  Math.log(((n[tri] ?? 0) + 0.25) / (total + 0.25 * VOCAB));

/** Language id (hindi|english), or undefined when uncertain / not applicable. */
export function detectLanguage(title: string, artist?: string | null): string | undefined {
  const text = `${title ?? ""} ${artist ?? ""}`;
  for (const [re, lang] of SCRIPT_LANGS) if (re.test(text)) return lang;

  const tris = trigrams(text);
  if (tris.length === 0) return undefined;

  let hi = HI_LOG_PRIOR;
  let en = EN_LOG_PRIOR;
  for (const t of tris) {
    hi += logLikelihood(t, LANG_MODEL_HI, LANG_MODEL_HI_TOTAL);
    en += logLikelihood(t, LANG_MODEL_EN, LANG_MODEL_EN_TOTAL);
  }
  const diff = hi - en;
  if (Math.abs(diff) < THRESHOLD) return undefined;
  return diff > 0 ? "hindi" : "english";
}
