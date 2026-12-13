"use client";

import { LANG_LABELS, type Lang } from "@/shared/types";

const ttsCache = new Map<string, string>(); // key -> objectURL
const MAX_CACHE = 48;
const FIRST_CHUNK_TIMEOUT_MS = 7000;
const NEXT_CHUNK_TIMEOUT_MS = 12000;
const MIN_SPLIT_LENGTH = 55;
const MAX_FOLLOWUP_CHUNK_LENGTH = 220;

const ABBREVIATIONS = new Set(["rs", "mr", "mrs", "ms", "dr", "no", "st", "sr", "jr", "vs", "etc"]);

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

  // Keep the first chunk short for fast time-to-first-audio (merge only if tiny < 12 chars),
  // and group subsequent short sentences to minimize HTTP requests.
  const chunks: string[] = [];
  let idx = 0;
  let first = rawSentences[idx++];
  if (first.length < 12 && idx < rawSentences.length && first.length + 1 + rawSentences[idx].length <= 100) {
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

function speakWithBrowser(
  text: string,
  opts: {
    lang: Lang;
    onStart?: () => void;
    onEnd?: () => void;
    onNotice?: (msg: string) => void;
  },
  myGen: number,
  alreadyStarted: boolean,
): void {
  if (myGen !== speakGeneration) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    opts.onEnd?.();
    return;
  }

  const synth = window.speechSynthesis;
  const utter = new SpeechSynthesisUtterance(text);
  const targetBcp47 = LANG_LABELS[opts.lang].bcp47;
  utter.lang = targetBcp47;

  const voices = synth.getVoices();
  const exact = voices.find((v) => v.lang.toLowerCase().startsWith(opts.lang));
  if (exact) {
    utter.voice = exact;
  } else {
    const fallback =
      voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ??
      voices.find((v) => v.lang.toLowerCase().startsWith("hi-in"));
    if (fallback) utter.voice = fallback;
    if (!fallbackNoticed && opts.lang !== "en") {
      fallbackNoticed = true;
      opts.onNotice?.(
        `No ${LANG_LABELS[opts.lang].name} browser voice found on this device — using fallback voice. Add SARVAM_API_KEY for natural Indian voices.`,
      );
    }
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
        speakWithBrowser(remaining, opts, myGen, started);
        return;
      }
    }

    if (myGen === speakGeneration) {
      opts.onEnd?.();
    }
    return;
  }

  speakWithBrowser(opts.text, opts, myGen, false);
}
