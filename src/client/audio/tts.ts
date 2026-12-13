"use client";

import { LANG_LABELS, type Lang } from "@/shared/types";

const ttsCache = new Map<string, string>(); // key -> objectURL
const MAX_CACHE = 48;
const FIRST_CHUNK_TIMEOUT_MS = 15000;
const NEXT_CHUNK_TIMEOUT_MS = 18000;
const MIN_SPLIT_LENGTH = 130;
const MAX_FOLLOWUP_CHUNK_LENGTH = 260;

const ABBREVIATIONS = new Set(["rs", "mr", "mrs", "ms", "dr", "no", "st", "sr", "jr", "vs", "etc"]);

const NOVELTY_OR_ROBOTIC_VOICE_RE =
  /\b(?:albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|junior|organ|superstar|trinoids|whisper|wobble|zarvox|fred|ralph|kathy|espeak|festival|mbrola|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;

const NATURAL_NEURAL_VOICE_RE =
  /\b(?:online\s*\(natural\)|natural|neural|wavenet|studio|premium|enhanced|siri)\b/i;

const PREFERRED_VOICE_NAMES_RE =
  /\b(?:neerja|prabhat|swara|madhur|pallavi|valluvar|shruti|sapna|gagan|sobhana|midhun|rishi|isha|veena|lekha|samantha|aria|jenny|ava|andrew|karen|daniel|moira|tessa|serena)\b/i;

const LEGACY_ROBOTIC_VOICE_RE =
  /\b(?:microsoft\s+(?:david|zira|mark|george|hazel|heera|ravi)|compact)\b/i;

export type VoiceCandidate = Pick<SpeechSynthesisVoice, "name" | "lang" | "localService" | "default">;

/**
 * Ranks available browser SpeechSynthesis voices to strongly prefer neural/natural
 * voices (Edge Online Natural, Google Cloud/Chrome voices, macOS Enhanced/Siri)
 * and avoid robotic legacy desktop or novelty voices.
 */
export function selectBestBrowserVoice<T extends VoiceCandidate>(
  voices: ReadonlyArray<T>,
  lang: Lang,
): { voice: T | null; matchedTargetLang: boolean } {
  if (voices.length === 0) return { voice: null, matchedTargetLang: false };

  const targetBcp47 = LANG_LABELS[lang].bcp47.toLowerCase();
  const targetPrefix = lang.toLowerCase();

  const scoreVoice = (v: T): { score: number; matchedTarget: boolean } => {
    const vLang = (v.lang || "").toLowerCase().replace("_", "-");
    const vName = (v.name || "").toLowerCase();

    if (NOVELTY_OR_ROBOTIC_VOICE_RE.test(vName)) {
      return { score: -1000, matchedTarget: false };
    }

    let score = 0;
    let matchedTarget = false;

    if (vLang === targetBcp47) {
      score += 120;
      matchedTarget = true;
    } else if (vLang === targetPrefix || vLang.startsWith(`${targetPrefix}-`)) {
      score += 80;
      matchedTarget = true;
    } else if (vLang === "en-in") {
      score += 25;
    } else if (vLang === "hi-in" || vLang === "en-gb" || vLang === "en-us") {
      score += 15;
    } else {
      return { score: -500, matchedTarget: false };
    }

    if (NATURAL_NEURAL_VOICE_RE.test(vName)) score += 70;
    if (/^google\b/i.test(vName)) score += 55;
    if (PREFERRED_VOICE_NAMES_RE.test(vName)) score += 35;
    if (v.localService === false) score += 15;
    if (LEGACY_ROBOTIC_VOICE_RE.test(vName)) score -= 45;

    return { score, matchedTarget };
  };

  let best: T | null = null;
  let bestScore = -Infinity;
  let bestMatchedTarget = false;

  for (const v of voices) {
    const { score, matchedTarget } = scoreVoice(v);
    if (score > bestScore) {
      bestScore = score;
      best = v;
      bestMatchedTarget = matchedTarget;
    }
  }

  if (bestScore <= -500) {
    return { voice: null, matchedTargetLang: false };
  }
  return { voice: best, matchedTargetLang: bestMatchedTarget };
}

let currentAudio: HTMLAudioElement | null = null;
let speakGeneration = 0;
const activeControllers = new Set<AbortController>();
let fallbackNoticed = false;

/**
 * Splits longer text into natural spoken chunks so the first sentence can be
 * synthesized and played immediately while remaining chunks prefetch in parallel.
 * Avoids splitting inside decimals (e.g. 38.5) or common abbreviations (e.g. Rs.).
 */
export function splitIntoSpeechChunks(rawText: string): string[] {
  const cleaned = rawText.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];
  if (cleaned.length <= MIN_SPLIT_LENGTH && !cleaned.includes("\n")) {
    return [cleaned.replace(/\s+/g, " ")];
  }

  const rawSentences: string[] = [];
  const paragraphs = cleaned
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    let start = 0;
    for (let i = 0; i < para.length; i++) {
      const ch = para[i];
      const isTerminator = ch === "." || ch === "!" || ch === "?" || ch === "।" || ch === "॥" || ch === ";";
      if (!isTerminator) continue;

      const next = para[i + 1];
      const atEnd = next === undefined;
      const followedBySpace = next === " ";
      if (!atEnd && !followedBySpace) continue;

      if (ch === ".") {
        // Don't split decimals like "38.5" or abbreviations like "Rs." / "Mr."
        const prev = i > 0 ? para[i - 1] : "";
        const afterSpace = para[i + 2];
        if (/\d/.test(prev) && afterSpace && /\d/.test(afterSpace)) continue;

        const wordMatch = para.slice(start, i).match(/(?:^|\s)([A-Za-z]+)$/);
        if (wordMatch && ABBREVIATIONS.has(wordMatch[1].toLowerCase())) continue;
      }

      // Consume any consecutive punctuation like "!!" or "?!"
      while (i + 1 < para.length && /[.!?।॥]/.test(para[i + 1])) {
        i++;
      }

      const segment = para.slice(start, i + 1).trim();
      if (segment) rawSentences.push(segment);
      start = i + 1;
      while (start < para.length && para[start] === " ") start++;
    }

    const tail = para.slice(start).trim();
    if (tail) rawSentences.push(tail);
  }

  if (rawSentences.length <= 1) {
    return rawSentences.length === 1 ? rawSentences : [cleaned.replace(/\s+/g, " ")];
  }

  // Keep the first chunk natural and reasonably quick (merge only if tiny < 18 chars),
  // and group subsequent short sentences to minimize HTTP requests and preserve prosody.
  const chunks: string[] = [];
  let idx = 0;
  let first = rawSentences[idx++];
  if (first.length < 18 && idx < rawSentences.length && first.length + 1 + rawSentences[idx].length <= 120) {
    first = `${first} ${rawSentences[idx++]}`;
  }
  chunks.push(first);

  let buf = "";
  while (idx < rawSentences.length) {
    const nextSentence = rawSentences[idx++];
    if (!buf) {
      buf = nextSentence;
    } else if (buf.length + 1 + nextSentence.length <= MAX_FOLLOWUP_CHUNK_LENGTH) {
      buf = `${buf} ${nextSentence}`;
    } else {
      chunks.push(buf);
      buf = nextSentence;
    }
  }
  if (buf) chunks.push(buf);

  return chunks;
}

export function stopSpeaking(): void {
  speakGeneration++;
  for (const ctrl of activeControllers) {
    ctrl.abort();
  }
  activeControllers.clear();

  if (currentAudio) {
    currentAudio.onended = null;
    currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function getCacheKey(lang: Lang, speaker: string | undefined, text: string): string {
  return `${lang}:${speaker ?? "default"}:${text}`;
}

function storeInCache(key: string, url: string): void {
  if (ttsCache.has(key)) {
    ttsCache.delete(key);
  } else if (ttsCache.size >= MAX_CACHE) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) {
      URL.revokeObjectURL(ttsCache.get(oldestKey)!);
      ttsCache.delete(oldestKey);
    }
  }
  ttsCache.set(key, url);
}

async function fetchChunkAudioUrl(
  text: string,
  opts: { lang: Lang; speaker?: string; demoSessionId?: string | null },
  timeoutMs: number,
): Promise<string> {
  const cacheKey = getCacheKey(opts.lang, opts.speaker, text);
  const cached = ttsCache.get(cacheKey);
  if (cached) {
    // Promote to most-recently-used
    ttsCache.delete(cacheKey);
    ttsCache.set(cacheKey, cached);
    return cached;
  }

  const controller = new AbortController();
  activeControllers.add(controller);
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (opts.demoSessionId) {
      headers["x-karigan-demo-session"] = opts.demoSessionId;
    }
    const res = await fetch("/api/tts", {
      method: "POST",
      headers,
      body: JSON.stringify({ text, lang: opts.lang, speaker: opts.speaker }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    storeInCache(cacheKey, url);
    return url;
  } finally {
    window.clearTimeout(timer);
    activeControllers.delete(controller);
  }
}

function playAudioElement(audio: HTMLAudioElement, myGen: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (myGen !== speakGeneration) {
      resolve();
      return;
    }
    currentAudio = audio;
    audio.onended = () => {
      if (currentAudio === audio) currentAudio = null;
      resolve();
    };
    audio.onerror = () => {
      if (currentAudio === audio) currentAudio = null;
      reject(new Error("Audio playback failed"));
    };
    audio.play().catch((err) => {
      if (currentAudio === audio) currentAudio = null;
      reject(err);
    });
  });
}

function waitForBrowserVoices(synth: SpeechSynthesis, maxWaitMs = 400): Promise<SpeechSynthesisVoice[]> {
  const existing = synth.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.("voiceschanged", onChanged);
      resolve(synth.getVoices());
    };
    const onChanged = () => finish();
    synth.addEventListener?.("voiceschanged", onChanged);
    window.setTimeout(finish, maxWaitMs);
  });
}

async function speakWithBrowser(
  text: string,
  opts: {
    lang: Lang;
    onStart?: () => void;
    onEnd?: () => void;
    onNotice?: (msg: string) => void;
  },
  myGen: number,
  alreadyStarted: boolean,
): Promise<void> {
  if (myGen !== speakGeneration) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    opts.onEnd?.();
    return;
  }

  const synth = window.speechSynthesis;
  const voices = await waitForBrowserVoices(synth);
  if (myGen !== speakGeneration) return;

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = LANG_LABELS[opts.lang].bcp47;
  utter.rate = 0.98;
  utter.pitch = 1.0;

  const { voice, matchedTargetLang } = selectBestBrowserVoice(voices, opts.lang);
  if (voice) {
    utter.voice = voice;
    if (matchedTargetLang) {
      utter.lang = voice.lang;
    }
  }
  if (!matchedTargetLang && !fallbackNoticed && opts.lang !== "en") {
    fallbackNoticed = true;
    opts.onNotice?.(
      `No ${LANG_LABELS[opts.lang].name} browser voice found on this device — using fallback voice. Configure GEMINI_API_KEY or SARVAM_API_KEY for natural Indian voices.`,
    );
  }

  utter.onstart = () => {
    if (myGen === speakGeneration && !alreadyStarted) {
      opts.onStart?.();
    }
  };
  utter.onend = () => {
    if (myGen === speakGeneration) opts.onEnd?.();
  };
  utter.onerror = () => {
    if (myGen === speakGeneration) opts.onEnd?.();
  };
  synth.speak(utter);
}

export async function speakText(opts: {
  text: string;
  lang: Lang;
  cloudTtsEnabled: boolean;
  speaker?: string;
  demoSessionId?: string | null;
  onStart?: () => void;
  onEnd?: () => void;
  onNotice?: (msg: string) => void;
}): Promise<void> {
  stopSpeaking();
  const myGen = speakGeneration;

  if (!opts.text.trim()) {
    opts.onEnd?.();
    return;
  }

  if (opts.cloudTtsEnabled) {
    const chunks = splitIntoSpeechChunks(opts.text);
    if (chunks.length === 0) {
      opts.onEnd?.();
      return;
    }

    // Prefetch up to 2 chunks ahead so chunk 1 is ready before chunk 0 finishes playing
    const audioPromises = new Map<number, Promise<HTMLAudioElement>>();
    const ensurePrefetch = (index: number) => {
      if (index >= chunks.length || audioPromises.has(index)) return;
      const timeoutMs = index === 0 ? FIRST_CHUNK_TIMEOUT_MS : NEXT_CHUNK_TIMEOUT_MS;
      const p = fetchChunkAudioUrl(chunks[index], opts, timeoutMs).then((url) => {
        const el = new Audio(url);
        el.preload = "auto";
        return el;
      });
      // Prevent unhandled rejection if an earlier chunk fails or playback is stopped
      p.catch(() => {});
      audioPromises.set(index, p);
    };

    ensurePrefetch(0);
    ensurePrefetch(1);

    let started = false;
    for (let i = 0; i < chunks.length; i++) {
      if (myGen !== speakGeneration) return;
      ensurePrefetch(i + 1);
      ensurePrefetch(i + 2);

      try {
        const audio = await audioPromises.get(i)!;
        if (myGen !== speakGeneration) return;

        if (!started) {
          started = true;
          opts.onStart?.();
        }
        await playAudioElement(audio, myGen);
      } catch {
        if (myGen !== speakGeneration) return;
        // Abort remaining prefetches and fall back to browser speechSynthesis for remaining text
        for (const ctrl of activeControllers) ctrl.abort();
        activeControllers.clear();
        const remaining = chunks.slice(i).join(" ");
        await speakWithBrowser(remaining, opts, myGen, started);
        return;
      }
    }

    if (myGen === speakGeneration) {
      opts.onEnd?.();
    }
    return;
  }

  await speakWithBrowser(opts.text, opts, myGen, false);
}
