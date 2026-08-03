/**
 * Web Speech API accuracy on oncology/IP jargon (gene symbols, alphanumeric
 * target names, abbreviations) is poor out of the box because the browser's
 * language model has no notion of this vocabulary. This module compensates
 * in two ways:
 *  - `pickBestAlternative` re-ranks the engine's own `maxAlternatives` guesses
 *    by how many known domain terms they contain, instead of always trusting
 *    alternative #0 (its plain-English confidence ranking).
 *  - `correctTranscript` rewrites common phonetic mis-hearings of specific
 *    terms (e.g. "steep one" -> "STEAP1") that no alternative gets right.
 */

// Ordered regex -> replacement pairs, applied top to bottom, case-insensitive.
// Longer/more specific patterns are listed first so they win over generic ones.
const CORRECTIONS: [RegExp, string][] = [
  // Target / gene symbols commonly misheard as plain English words.
  [/\bsteep\s*1\b/gi, "STEAP1"],
  [/\bsteep\s*one\b/gi, "STEAP1"],
  [/\bstep\s*one\b/gi, "STEAP1"],
  [/\bb\s*(?:7|seven)[\s-]*h\s*3\b/gi, "B7-H3"],
  [/\bbe\s*h\s*3\b/gi, "B7-H3"],
  [/\bher\s*(?:2|two)\b/gi, "HER2"],
  [/\bher\s*(?:3|three)\b/gi, "HER3"],
  [/\bher\s*(?:3|three)[\s-]*d\s*x\s*d\b/gi, "HER3-DXd"],
  [/\bclaudin\s*18\.?2\b/gi, "CLDN18.2"],
  [/\bclaudin\s*18\s*(?:point|dot)\s*2\b/gi, "CLDN18.2"],
  [/\bc\s*l\s*d\s*n\s*18\.?2\b/gi, "CLDN18.2"],
  [/\bctla[\s-]*(?:4|four)\b/gi, "CTLA-4"],
  // Compound CD symbol (letter suffix) must be corrected before the bare-number
  // CD rule below, else the trailing letter is left dangling as its own word.
  [/\bcd\s*(?:79)\s*b\b/gi, "CD79b"],
  [/\bcd\s*(\d{1,3})\b/gi, "CD$1"],
  [/\bpd[\s-]*(?:l\s*1|one)\b/gi, "PD-L1"],
  [/\bpd[\s-]*(?:1|one)\b/gi, "PD-1"],
  // Other frequently-queried oncology antibody targets (top targets by patent/
  // trial volume in the current dataset -- see /memories/repo/vercel_deployment.md)
  // that split across separate spoken words/digits and need re-joining.
  [/\btrop[\s-]*(?:2|two)\b/gi, "TROP-2"],
  [/\bvegfr[\s-]*(?:2|two)\b/gi, "VEGFR2"],
  [/\blag[\s-]*(?:3|three)\b/gi, "LAG-3"],
  [/\bb\s*c\s*l[\s-]*(?:2|two)\b/gi, "BCL-2"],
  [/\btim[\s-]*(?:3|three)\b/gi, "TIM-3"],
  [/\bigf[\s-]*(?:1|one)[\s-]*r\b/gi, "IGF-1R"],
  [/\bsirp[\s-]*alpha\b/gi, "SIRP-alpha"],
  [/\bep\s*cam\b/gi, "EpCAM"],
  [/\bror[\s-]*(?:1|one)\b/gi, "ROR1"],
  [/\bfolr[\s-]*(?:1|one)\b/gi, "FOLR1"],
  [/\bg\s*p\s*c[\s-]*(?:3|three)\b/gi, "GPC3"],
  [/\bo\s*x[\s-]*(?:40|forty)\b/gi, "OX40"],
  [/\bg\s*p\s*r\s*c[\s-]*(?:5|five)\s*d\b/gi, "GPRC5D"],
  [/\bc\s*e\s*a\s*c\s*a\s*m[\s-]*(?:5|five)\b/gi, "CEACAM5"],
  [/\bnectin[\s-]*(?:4|four)\b/gi, "NECTIN4"],
  [/\bt\s*c\s*r\b/gi, "TCR"],
  // Common IP/clinical abbreviations spelled out letter by letter.
  [/\bf\s*t\s*o\b/gi, "FTO"],
  [/\bi\s*p\b/gi, "IP"],
  [/\ba\s*d\s*c\b/gi, "ADC"],
  // Phrases that map to fixed query syntax used by the tool layer.
  [/\btwo\s*by\s*two\b/gi, "2x2"],
  [/\b2\s*by\s*2\b/gi, "2x2"],
  [/\bwhite\s*space\b/gi, "whitespace"],
  [/\bversus\b/gi, "vs"],
];

// Bare tokens (already-correct spellings) that indicate an alternative is on
// the right track -- used to score/rank the engine's alternatives.
const VOCAB_TOKENS = [
  "steap1",
  "b7-h3",
  "her2",
  "her3",
  "her3-dxd",
  "cldn18.2",
  "ctla-4",
  "cd3",
  "cd25",
  "pd-1",
  "pd-l1",
  // Other top-volume targets in the current dataset -- included so the
  // ranker rewards alternatives that already got these right, even without
  // a phonetic CORRECTIONS rewrite rule.
  "egfr",
  "vegf",
  "vegfr2",
  "bcma",
  "met",
  "tcr",
  "kras",
  "trop-2",
  "cd47",
  "cd137",
  "cd19",
  "cd20",
  "cd22",
  "cd30",
  "cd33",
  "cd38",
  "cd40",
  "cd70",
  "cd73",
  "cd79b",
  "cd123",
  "btk",
  "tigit",
  "lag-3",
  "cea",
  "mesothelin",
  "bcl-2",
  "alk",
  "psma",
  "gd2",
  "muc16",
  "muc1",
  "nectin4",
  "igf-1r",
  "gpc3",
  "gprc5d",
  "epcam",
  "sirp-alpha",
  "ror1",
  "ceacam5",
  "folr1",
  "ox40",
  "tim-3",
  "fap",
  "fto",
  "ip",
  "adc",
  "bispecific",
  "whitespace",
  "2x2",
  "sponsor",
  "patent",
  "clinical",
  "crowding",
  "quadrant",
];

/** Applies all known phonetic/abbreviation corrections to a transcript. */
export function correctTranscript(text: string): string {
  let result = text;
  for (const [pattern, replacement] of CORRECTIONS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

// Precompiled once (not per call) since VOCAB_TOKENS is static; word-boundary
// matching avoids short tokens (e.g. "met", "ip", "cea") spuriously matching
// inside unrelated common words ("method", "trip", "ocean") and skewing scores.
const VOCAB_TOKEN_PATTERNS = VOCAB_TOKENS.map(
  (token) => new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"),
);

/** Counts how many known domain vocabulary tokens appear in a (corrected) string. */
function vocabScore(text: string): number {
  let score = 0;
  for (const pattern of VOCAB_TOKEN_PATTERNS) {
    if (pattern.test(text)) score += 1;
  }
  return score;
}

/**
 * Given the engine's ranked alternatives for one recognized utterance, picks
 * the one whose corrected form best matches known domain vocabulary. Falls
 * back to the engine's top-ranked alternative (index 0) on ties, since that
 * still reflects its own acoustic/language-model confidence.
 */
export function pickBestAlternative(alternatives: string[]): string {
  if (alternatives.length === 0) return "";
  let bestIndex = 0;
  let bestScore = -1;
  alternatives.forEach((alt, i) => {
    const score = vocabScore(correctTranscript(alt));
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  });
  return alternatives[bestIndex];
}
