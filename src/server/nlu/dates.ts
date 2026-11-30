import type { DateExpr } from "./types";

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

// 0=Sun, 1=Mon, ..., 6=Sat
const WEEKDAYS: Array<{ day: number; patterns: RegExp }> = [
  { day: 0, patterns: /\b(sunday|sun|ravivaar|ravivar|nyayiru|ஞாயிறு|रविवार|ಭಾನುವಾರ|ఆదివారం|ഞായർ)\b/i },
  { day: 1, patterns: /\b(monday|mon|somvaar|somvar|thingal|திங்கள்|सोमवार|ಸೋಮವಾರ|సోమవారం|തിങ്കൾ)\b/i },
  { day: 2, patterns: /\b(tuesday|tue|tues|mangalvaar|mangalvar|sevvai|செவ்வாய்|मंगलवार|ಮಂಗಳವಾರ|మంగళవారం|ചൊവ്വ)\b/i },
  { day: 3, patterns: /\b(wednesday|wed|budhvaar|budhvar|budhan|புதன்|बुधवार|ಬುಧವಾರ|బుధవారం|ബുധൻ)\b/i },
  { day: 4, patterns: /\b(thursday|thu|thurs|guruvaar|guruvar|vyazhan|வியாழன்|गुरुवार|ಗುರುವಾರ|గురువారం|വ്യാഴം)\b/i },
  { day: 5, patterns: /\b(friday|fri|shukravaar|shukravar|velli|vellikkizhamai|வெள்ளி|शुक्रवार|ಶುಕ್ರವಾರ|శుక్రవారం|വെള്ളി)\b/i },
  { day: 6, patterns: /\b(saturday|sat|shanivaar|shanivar|sani|சனி|शनिवार|ಶನಿವಾರ|శనివారం|ശനി)\b/i },
];

function formatUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addUtcDays(base: Date, days: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + days));
  return formatUtcDate(d);
}

export function resolveDateExpr(text: string, now: Date = new Date()): DateExpr | null {
  const lower = text.toLowerCase();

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
    let year = now.getUTCFullYear();
    const candidate = new Date(Date.UTC(year, month, day));
    if (candidate.getTime() < Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 86400000) {
      year += 1;
    }
    return { isoDate: formatUtcDate(new Date(Date.UTC(year, month, day))), raw: dmyMatch[0] };
  }

  const mdyMatch = lower.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (mdyMatch) {
    const month = MONTHS[mdyMatch[1]];
    const day = Number(mdyMatch[2]);
    let year = now.getUTCFullYear();
    const candidate = new Date(Date.UTC(year, month, day));
    if (candidate.getTime() < Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 86400000) {
      year += 1;
    }
    return { isoDate: formatUtcDate(new Date(Date.UTC(year, month, day))), raw: mdyMatch[0] };
  }

  // 3. Day after tomorrow
  const dayAfterMatch = text.match(/(?:day after tomorrow|\bparso\b|\bnaalaikku marunaal\b|परसों|நாளை மறுநாள்|ನಾಡಿದ್ದು|ఎల్లుండి|മറ്റന്നാൾ)/i);
  if (dayAfterMatch) {
    return { isoDate: addUtcDays(now, 2), raw: dayAfterMatch[0] };
  }

  // 4. Ambiguous Hindi "kal" (yesterday/tomorrow -> tomorrow for future-facing intents, flagged ambiguous)
  const kalMatch = text.match(/(?:\bkal\b|कल)/i);
  if (kalMatch) {
    return { isoDate: addUtcDays(now, 1), raw: kalMatch[0], ambiguous: true };
  }

  // 5. Tomorrow
  const tomorrowMatch = text.match(/(?:\btomorrow\b|\bnaalai\b|\bnaalaikku\b|\bnale\b|\brepu\b|\bnaale\b|நாளை|ನಾಳೆ|రేపు|നാളെ)/i);
  if (tomorrowMatch) {
    return { isoDate: addUtcDays(now, 1), raw: tomorrowMatch[0] };
  }

  // 6. Today
  const todayMatch = text.match(/(?:\btoday\b|\binnaikku\b|\binnikku\b|\baaj\b|\bivattu\b|\beroju\b|\binnu\b|இன்னைக்கு|இன்று|आज|ಇವತ್ತು|ఈరోజు|ഇന്ന്)/i);
  if (todayMatch) {
    return { isoDate: addUtcDays(now, 0), raw: todayMatch[0] };
  }

  // 7. Weekday names (handles "Friday", "next Friday", "by Thursday", etc.)
  for (const w of WEEKDAYS) {
    const m = text.match(w.patterns);
    if (m) {
      const currentDow = now.getUTCDay();
      let delta = (w.day - currentDow + 7) % 7;
      if (delta === 0) delta = 7; // next occurrence of that weekday
      const rawPrefix = new RegExp(`(?:next|by|on)\\s+${m[0]}`, "i");
      const full = text.match(rawPrefix)?.[0] ?? m[0];
      return { isoDate: addUtcDays(now, delta), raw: full };
    }
  }

  // 8. "in N days"
  const inDaysMatch = lower.match(/\bin\s+(\d{1,2})\s+days?\b/);
  if (inDaysMatch) {
    return { isoDate: addUtcDays(now, Number(inDaysMatch[1])), raw: inDaysMatch[0] };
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
