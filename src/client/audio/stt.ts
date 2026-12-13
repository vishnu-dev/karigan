"use client";

import { LANG_LABELS, type Lang } from "@/shared/types";
import { createAudioPipeline, isMicAvailable } from "./pipeline";
import { startVad } from "./vad";

export interface SttResult {
  text: string;
  confidence: number;
  engine: "gemini" | "sarvam" | "webspeech";
  snrDb?: number;
  notice?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isWebSpeechSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function extensionForMime(mime: string): string {
  if (mime.includes("mp4") || mime.includes("m4a")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  return "webm";
}

export interface ListenHandle {
  stop: () => void;
}

export function startListening(opts: {
  cloudSttEnabled: boolean;
  lang: Lang;
  demoSessionId?: string | null;
  onLevel: (level: number) => void;
  onInterim: (text: string) => void;
  onStateChange: (state: "listening" | "thinking") => void;
  onResult: (res: SttResult) => void;
  onError: (msg: string) => void;
  onNotice?: (msg: string) => void;
  onFallbackToBrowser?: () => void;
  onIdleTimeout?: () => void;
}): ListenHandle {
  const micCheck = isMicAvailable();
  if (!micCheck.ok) {
    opts.onError(micCheck.reason ?? "Microphone unavailable");
    return { stop: () => {} };
  }

  // Cloud STT mode (Gemini or Sarvam): DSP + VAD + MediaRecorder -> /api/transcribe
  if (opts.cloudSttEnabled && typeof MediaRecorder !== "undefined") {
    let cancelled = false;
    let stopInner: (() => void) | null = null;

    void (async () => {
      try {
        const pipeline = await createAudioPipeline();
        if (cancelled) {
          pipeline.stop();
          return;
        }
        const preferredMime = pickSupportedAudioMimeType();
        const recorder = preferredMime
          ? new MediaRecorder(pipeline.processedStream, { mimeType: preferredMime })
          : new MediaRecorder(pipeline.processedStream);
        const chunks: Blob[] = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };

        let finalSnr = 12;
        const finishRecording = () => {
          vad.stop();
          if (recorder.state !== "inactive") recorder.stop();
        };

        recorder.onstop = async () => {
          pipeline.stop();
          if (cancelled) return;
          opts.onStateChange("thinking");
          const rawMime = recorder.mimeType || preferredMime || "audio/webm";
          const cleanMime = rawMime.split(";")[0] || "audio/webm";
          const blob = new Blob(chunks, { type: cleanMime });
          if (blob.size < 400) {
            opts.onError("No speech detected. Try speaking closer to the mic.");
            return;
          }

          try {
            const fd = new FormData();
            fd.append("audio", blob, `utterance.${extensionForMime(cleanMime)}`);
            fd.append("lang", "auto");

            const headers: HeadersInit = {};
            if (opts.demoSessionId) {
              headers["x-karigan-demo-session"] = opts.demoSessionId;
            }

            const res = await fetch("/api/transcribe", { method: "POST", body: fd, headers });
            const data = (await res.json().catch(() => ({}))) as {
              text?: string;
              languageProb?: number | null;
              engine?: "gemini" | "sarvam";
              error?: string;
              fallbackToBrowser?: boolean;
            };
            if (!res.ok) {
              if (data.fallbackToBrowser) {
                opts.onNotice?.(data.error ?? "Cloud speech temporarily unavailable — switching to browser speech.");
                opts.onFallbackToBrowser?.();
              }
              opts.onError(data.error ?? "Transcription failed");
              return;
            }
            const transcript = (data.text ?? "").trim();
            const langProb = data.languageProb ?? 0.88;
            const snrPenalty = finalSnr < 5 ? 0.35 : 0;
            const lenPenalty = transcript.length < 2 ? 0.5 : 0;
            const confidence = Math.max(0.1, Math.min(1, langProb - snrPenalty - lenPenalty));

            opts.onResult({
              text: transcript,
              confidence,
              engine: data.engine ?? "gemini",
              snrDb: finalSnr,
            });
          } catch {
            opts.onError("Network error while transcribing. Please retry.");
          }
        };

        const vad = startVad(pipeline.analyser, {
          onLevel: opts.onLevel,
          onSpeechEnd: ({ snrDb }) => {
            finalSnr = snrDb;
            finishRecording();
          },
          onMaxSilence: () => {
            cancelled = true;
            if (recorder.state !== "inactive") recorder.stop();
            pipeline.stop();
            opts.onIdleTimeout?.();
          },
        });

        recorder.start(250);
        opts.onStateChange("listening");
        stopInner = finishRecording;
      } catch (err) {
        opts.onError(err instanceof Error ? err.message : "Could not open microphone");
      }
    })();

    return {
      stop: () => {
        if (stopInner) stopInner();
        else cancelled = true;
      },
    };
  }

  // Browser Web Speech API mode (outage fallback / no key)
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    opts.onError("Browser speech recognition is not supported here (Chrome/Edge required without Sarvam). Use text input.");
    return { stop: () => {} };
  }

  const recognition = new Ctor();
  recognition.lang = LANG_LABELS[opts.lang].bcp47;
  recognition.interimResults = true;
  recognition.maxAlternatives = 3;
  recognition.continuous = false;

  let gotFinal = false;
  let levelTimer: number | null = null;
  levelTimer = window.setInterval(() => {
    opts.onLevel(0.25 + Math.random() * 0.45);
  }, 140);

  recognition.onresult = (ev) => {
    let interim = "";
    let finalText = "";
    let finalConf = 0.85;
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) {
        finalText += r[0].transcript;
        if (r[0].confidence > 0) finalConf = r[0].confidence;
      } else {
        interim += r[0].transcript;
      }
    }
    if (interim) opts.onInterim(interim);
    if (finalText.trim()) {
      gotFinal = true;
      if (levelTimer) window.clearInterval(levelTimer);
      opts.onLevel(0);
      opts.onResult({
        text: finalText.trim(),
        confidence: finalConf,
        engine: "webspeech",
      });
    }
  };

  recognition.onerror = (ev) => {
    if (levelTimer) window.clearInterval(levelTimer);
    opts.onLevel(0);
    if (ev.error === "no-speech") {
      opts.onIdleTimeout?.();
      return;
    }
    opts.onError(`Speech recognition error: ${ev.error}`);
  };

  recognition.onend = () => {
    if (levelTimer) window.clearInterval(levelTimer);
    opts.onLevel(0);
    if (!gotFinal) {
      opts.onIdleTimeout?.();
    }
  };

  opts.onStateChange("listening");
  recognition.start();

  return {
    stop: () => {
      if (levelTimer) window.clearInterval(levelTimer);
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    },
  };
}
