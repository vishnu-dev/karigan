import type { Lang } from "@/shared/types";

const SWITCH_PATTERNS: Array<{ lang: Lang; regex: RegExp }> = [
  { lang: "ta", regex: /(?:switch\s+to\s+tamil|tamil(?:-?la|\s+la|\s+mein)?\s*(?:pesu|speak|talk|bolo)|தமிழ்|தமிழில்\s*பேசு)/i },
  { lang: "hi", regex: /(?:switch\s+to\s+hindi|hindi\s*(?:mein|me|la)?\s*(?:bolo|speak|talk|baat)|हिन्दी|हिंदी\s*में\s*बोलो)/i },
  { lang: "kn", regex: /(?:switch\s+to\s+kannada|kannada(?:dalli|da)?\s*(?:maataadu|matadu|speak|talk)|ಕನ್ನಡ|ಕನ್ನಡದಲ್ಲಿ\s*ಮಾತಾಡು)/i },
  { lang: "te", regex: /(?:switch\s+to\s+telugu|telugu(?:lo|\s+lo)?\s*(?:maatlaadu|matladu|speak|talk)|తెలుగు|తెలుగులో\s*మాట్లాడు)/i },
  { lang: "ml", regex: /(?:switch\s+to\s+malayalam|malayalam(?:thil|il)?\s*(?:samsarikku|parayu|speak|talk)|മലയാളം|മലയാളത്തിൽ\s*പറയൂ)/i },
  { lang: "en", regex: /(?:switch\s+to\s+english|english(?:-?la|\s+mein|\s+lo)?\s*(?:pesu|bolo|speak|talk))/i },
];

export function detectLanguageSwitch(text: string): Lang | null {
  for (const p of SWITCH_PATTERNS) {
    if (p.regex.test(text)) return p.lang;
  }
  return null;
}

export function detectScriptLanguage(text: string): Lang | null {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn";
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml";
  return null;
}
