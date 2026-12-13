import type { DateExpr } from "./types";

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

// Unicode-safe word boundary helper (JS \b only matches ASCII [a-zA-Z0-9_])
function uWord(alts: string): RegExp {
  return new RegExp(`(?<!\\p{L})(?:${alts})(?!\\p{L})`, "iu");
}

// 0=Sun, 1=Mon, ..., 6=Sat
const WEEKDAYS: Array<{ day: number; patterns: RegExp }> = [
  { day: 0, patterns: uWord("sunday|sun|ravivaar|ravivar|nyayiru|ஞாயிறு|रविवार|ಭಾನುವಾರ|ఆదివారం|ഞായർ") },
  { day: 1, patterns: uWord("monday|mon|somvaar|somvar|thingal|திங்கள்|सोमवार|ಸೋಮವಾರ|సోమవారం|തിങ്കൾ") },
  { day: 2, patterns: uWord("tuesday|tue|tues|mangalvaar|mangalvar|sevvai|செவ்வாய்|मंगलवार|ಮಂಗಳವಾರ|మంగళవారం|ചൊവ്വ") },
  { day: 3, patterns: uWord("wednesday|wed|budhvaar|budhvar|budhan|புதன்|बुधवार|ಬುಧವಾರ|బుధవారం|ബുധൻ") },
  { day: 4, patterns: uWord("thursday|thu|thurs|guruvaar|guruvar|vyazhan|வியாழன்|गुरुवार|ಗುರುವಾರ|గురువారం|വ്യാഴം") },
  { day: 5, patterns: uWord("friday|fri|shukravaar|shukravar|velli|vellikkizhamai|வெள்ளி|शुक्रवार|ಶುಕ್ರವಾರ|శుక్రవారం|വെള്ളി") },
  { day: 6, patterns: uWord("saturday|sat|shanivaar|shanivar|sani|சனி|शनिवार|ಶನಿವಾರ|శనివారం|ശനി") },
];

export interface ZonedYmd {
  year: number;
  month: number; // 0-indexed
  day: number;
  dayOfWeek: number; // 0=Sun..6=Sat
}

export function getZonedYmd(now: Date = new Date(), timeZone: string = DEFAULT_TIMEZONE): ZonedYmd {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === "year")?.value ?? now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value ?? now.getUTCMonth() + 1) - 1;
  const day = Number(parts.find((p) => p.type === "day")?.value ?? now.getUTCDate());
  const dayOfWeek = new Date(Date.UTC(year, month, day)).getUTCDay();
  return { year, month, day, dayOfWeek };
}

export function getTodayIso(now: Date = new Date(), timeZone: string = DEFAULT_TIMEZONE): string {
  const { year, month, day } = getZonedYmd(now, timeZone);
  return formatUtcDate(new Date(Date.UTC(year, month, day)));
}

export function addDaysIso(now: Date, days: number, timeZone: string = DEFAULT_TIMEZONE): string {
  const { year, month, day } = getZonedYmd(now, timeZone);
  return formatUtcDate(new Date(Date.UTC(year, month, day + days)));
}

function formatUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function resolveDateExpr(
  text: string,
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): DateExpr | null {
  const lower = text.toLowerCase();
  const zoned = getZonedYmd(now, timeZone);
  const todayUtcMs = Date.UTC(zoned.year, zoned.month, zoned.day);

  // 1. Explicit ISO date YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    return { isoDate: isoMatch[1], raw: isoMatch[1] };
  }

  // 2. Explicit day + month ("4 December", "15 Dec", "Dec 4")
  const dmyMatch = lower.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = MONTHS[dmyMatch[2]];
    let year = zoned.year;
    const candidate = new Date(Date.UTC(year, month, day));
    if (candidate.getTime() < todayUtcMs - 86400000) {
      year += 1;
    }
    return { isoDate: formatUtcDate(new Date(Date.UTC(year, month, day))), raw: dmyMatch[0] };
  }

  const mdyMatch = lower.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (mdyMatch) {
    const month = MONTHS[mdyMatch[1]];
    const day = Number(mdyMatch[2]);
    let year = zoned.year;
    const candidate = new Date(Date.UTC(year, month, day));
    if (candidate.getTime() < todayUtcMs - 86400000) {
      year += 1;
    }
    return { isoDate: formatUtcDate(new Date(Date.UTC(year, month, day))), raw: mdyMatch[0] };
  }

  // 3. Day after tomorrow
  const dayAfterMatch = text.match(uWord("day after tomorrow|parso|naalaikku marunaal|परसों|நாளை மறுநாள்|ನಾಡಿದ್ದು|ఎల్లుండి|മറ്റന്നാൾ"));
  if (dayAfterMatch) {
    return { isoDate: addDaysIso(now, 2, timeZone), raw: dayAfterMatch[0] };
  }

  // 4. Ambiguous Hindi "kal" (yesterday/tomorrow -> tomorrow for future-facing intents, flagged ambiguous)
  const kalMatch = text.match(uWord("kal|कल"));
  if (kalMatch) {
    return { isoDate: addDaysIso(now, 1, timeZone), raw: kalMatch[0], ambiguous: true };
  }

  // 5. Tomorrow
  const tomorrowMatch = text.match(uWord("tomorrow|naalai|naalaikku|nale|repu|naale|நாளை|ನಾಳೆ|రేపు|നാളെ"));
  if (tomorrowMatch) {
    return { isoDate: addDaysIso(now, 1, timeZone), raw: tomorrowMatch[0] };
  }

  // 6. Today
  const todayMatch = text.match(uWord("today|innaikku|innikku|aaj|ivattu|eroju|innu|இன்னைக்கு|இன்று|आज|ಇವತ್ತು|ఈరోజు|ഇന്ന്"));
  if (todayMatch) {
    return { isoDate: addDaysIso(now, 0, timeZone), raw: todayMatch[0] };
  }

  // 7. Weekday names (handles "Friday", "next Friday", "by Thursday", native scripts, etc.)
  for (const w of WEEKDAYS) {
    const m = text.match(w.patterns);
    if (m) {
      let delta = (w.day - zoned.dayOfWeek + 7) % 7;
      if (delta === 0) delta = 7; // next occurrence of that weekday
      const escaped = m[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rawPrefix = new RegExp(`(?:next|by|on)\\s+${escaped}`, "iu");
      const full = text.match(rawPrefix)?.[0] ?? m[0];
      return { isoDate: addDaysIso(now, delta, timeZone), raw: full };
    }
  }

  // 8. "in N days"
  const inDaysMatch = lower.match(/\bin\s+(\d{1,2})\s+days?\b/);
  if (inDaysMatch) {
    return { isoDate: addDaysIso(now, Number(inDaysMatch[1]), timeZone), raw: inDaysMatch[0] };
  }

  return null;
}

export function formatReadableDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}
