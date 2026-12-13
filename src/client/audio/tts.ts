"use client";

import { LANG_LABELS, type Lang } from "@/shared/types";

const ttsCache = new Map<string, string>(); // key -> objectURL
const MAX_CACHE = 24;

let currentAudio: HTMLAudioElement | null = null;
let fallbackNoticed = false;

export function stopSpeaking(): void {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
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
  if (!opts.text.trim()) {
    opts.onEnd?.();
    return;
  }

  if (opts.cloudTtsEnabled) {
    try {
      const cacheKey = `${opts.lang}:${opts.speaker ?? "default"}:${opts.text.slice(0, 200)}`;
      let url = ttsCache.get(cacheKey);
      if (!url) {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (opts.demoSessionId) {
          headers["x-karigan-demo-session"] = opts.demoSessionId;
        }
        const res = await fetch("/api/tts", {
          method: "POST",
          headers,
          body: JSON.stringify({ text: opts.text, lang: opts.lang, speaker: opts.speaker }),
        });
        if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        if (ttsCache.size >= MAX_CACHE) {
          const oldestKey = ttsCache.keys().next().value;
          if (oldestKey) {
            URL.revokeObjectURL(ttsCache.get(oldestKey)!);
            ttsCache.delete(oldestKey);
          }
        }
        ttsCache.set(cacheKey, url);
      }

      const audio = new Audio(url);
      currentAudio = audio;
      opts.onStart?.();
      audio.onended = () => {
        currentAudio = null;
        opts.onEnd?.();
      };
      audio.onerror = () => {
        currentAudio = null;
        opts.onEnd?.();
      };
      await audio.play();
      return;
    } catch {
      // Fall through to browser speechSynthesis
    }
  }

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    opts.onEnd?.();
    return;
  }

  const synth = window.speechSynthesis;
  const utter = new SpeechSynthesisUtterance(opts.text);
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

  utter.onstart = () => opts.onStart?.();
  utter.onend = () => opts.onEnd?.();
  utter.onerror = () => opts.onEnd?.();
  synth.speak(utter);
}
