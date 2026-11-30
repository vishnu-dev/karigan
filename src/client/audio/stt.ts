"use client";

import { LANG_LABELS, type Lang, type VoiceProfile } from "@/shared/types";
import { createAudioPipeline, isMicAvailable } from "./pipeline";
import { buildVoiceProfile, extractVoiceFeatures, verifySpeaker } from "./speakerProfile";
import { startVad } from "./vad";

export interface SttResult {
  text: string;
  confidence: number;
  engine: "sarvam" | "webspeech";
  snrDb?: number;
  speakerMatch?: boolean;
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

export interface ListenHandle {
  stop: () => void;
}

export function startListening(opts: {
  sarvamEnabled: boolean;
  lang: Lang;
  workshopId: string;
  voiceProfile: VoiceProfile | null;
  onLevel: (level: number) => void;
  onInterim: (text: string) => void;
  onStateChange: (state: "listening" | "thinking") => void;
  onResult: (res: SttResult) => void;
  onError: (msg: string) => void;
  onIdleTimeout?: () => void;
}): ListenHandle {
  const micCheck = isMicAvailable();
  if (!micCheck.ok) {
    opts.onError(micCheck.reason ?? "Microphone unavailable");
    return { stop: () => {} };
  }

  // Sarvam mode: DSP + VAD + MediaRecorder -> /api/transcribe
  if (opts.sarvamEnabled) {
    let cancelled = false;
    let stopInner: (() => void) | null = null;

    void (async () => {
      try {
        const pipeline = await createAudioPipeline();
        if (cancelled) {
          pipeline.stop();
          return;
        }
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";
        const recorder = new MediaRecorder(pipeline.processedStream, { mimeType });
        const chunks: Blob[] = [];
        const voiceFrames: Array<{ f0: number | null; centroid: number; bands: number[] }> = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };

        const frameTimer = window.setInterval(() => {
          voiceFrames.push(extractVoiceFeatures(pipeline.analyser, pipeline.context.sampleRate));
        }, 120);

        let finalSnr = 12;
        const finishRecording = () => {
          window.clearInterval(frameTimer);
          vad.stop();
          if (recorder.state !== "inactive") recorder.stop();
        };

        recorder.onstop = async () => {
          pipeline.stop();
          if (cancelled) return;
          opts.onStateChange("thinking");
          const cleanMime = mimeType.split(";")[0] || "audio/webm";
          const blob = new Blob(chunks, { type: cleanMime });
          if (blob.size < 400) {
            opts.onError("No speech detected. Try speaking closer to the mic.");
            return;
          }

          let speakerMatch: boolean | undefined = undefined;
          if (opts.voiceProfile && voiceFrames.length > 3) {
            const candidate = buildVoiceProfile(voiceFrames);
            speakerMatch = verifySpeaker(opts.voiceProfile, candidate).match;
          }

          try {
            const fd = new FormData();
            fd.append("audio", blob, "utterance.webm");
            fd.append("lang", "auto");
            fd.append("workshopId", opts.workshopId);

            const res = await fetch("/api/transcribe", { method: "POST", body: fd });
            const data = (await res.json()) as {
              text?: string;
              languageProb?: number | null;
              error?: string;
            };
            if (!res.ok) {
              opts.onError(data.error ?? "Transcription failed");
              return;
            }
            const transcript = (data.text ?? "").trim();
            const langProb = data.languageProb ?? 0.85;
            // Combine heuristic confidence signals since Sarvam returns language_probability, not word confidence
            const snrPenalty = finalSnr < 5 ? 0.35 : 0;
            const lenPenalty = transcript.length < 2 ? 0.5 : 0;
            const confidence = Math.max(0.1, Math.min(1, langProb - snrPenalty - lenPenalty));

            opts.onResult({
              text: transcript,
              confidence,
              engine: "sarvam",
              snrDb: finalSnr,
              speakerMatch,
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
            window.clearInterval(frameTimer);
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

  // Browser Web Speech API mode (no key)
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    opts.onError("Browser speech recognition is not supported here (Chrome/Edge required without Sarvam key). Use text input or Demo Journey.");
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
