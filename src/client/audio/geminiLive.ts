"use client";

import { GoogleGenAI, type LiveServerMessage } from "@google/genai";
import { buildApiHeaders, type DemoContextHeaders } from "@/client/api";
import { isMicAvailable } from "./pipeline";

export interface GeminiLiveHandle {
  stop: () => void;
}

function float32ToPcm16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function downsampleBuffer(buffer: Float32Array, inputRate: number, targetRate = 16000): Int16Array {
  if (inputRate === targetRate) return float32ToPcm16(buffer);
  const ratio = inputRate / targetRate;
  const newLen = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLen);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < newLen) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return float32ToPcm16(result);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function startGeminiLiveSession(opts: {
  voice?: string;
  demo?: DemoContextHeaders | null;
  onStateChange: (state: "listening" | "thinking" | "speaking" | "idle") => void;
  onLevel: (level: number) => void;
  onUserTranscript?: (text: string) => void;
  onToolUtterance: (text: string) => Promise<string>;
  onError: (msg: string) => void;
  onClose?: () => void;
}): Promise<GeminiLiveHandle> {
  const micCheck = isMicAvailable();
  if (!micCheck.ok) {
    opts.onError(micCheck.reason ?? "Microphone unavailable");
    return { stop: () => {} };
  }

  let closed = false;
  let stream: MediaStream | null = null;
  let captureCtx: AudioContext | null = null;
  let playbackCtx: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  let activeSources: AudioBufferSourceNode[] = [];
  let nextPlayTime = 0;
  let liveSession: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null = null;

  const stopPlayback = () => {
    for (const src of activeSources) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSources = [];
    if (playbackCtx) {
      nextPlayTime = playbackCtx.currentTime;
    }
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    stopPlayback();
    if (processor) {
      processor.disconnect();
      processor.onaudioprocess = null;
      processor = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (captureCtx) {
      void captureCtx.close().catch(() => {});
      captureCtx = null;
    }
    if (playbackCtx) {
      void playbackCtx.close().catch(() => {});
      playbackCtx = null;
    }
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // ignore
      }
      liveSession = null;
    }
    opts.onLevel(0);
    opts.onStateChange("idle");
    opts.onClose?.();
  };

  try {
    const tokenRes = await fetch("/api/live/token", {
      method: "POST",
      headers: buildApiHeaders(opts.demo, { "Content-Type": "application/json" }),
      body: JSON.stringify({ voice: opts.voice }),
    });
    const tokenData = (await tokenRes.json().catch(() => ({}))) as {
      token?: string;
      model?: string;
      error?: string;
    };
    if (!tokenRes.ok || !tokenData.token || !tokenData.model) {
      opts.onError(tokenData.error ?? "Could not start Gemini Live session.");
      cleanup();
      return { stop: () => {} };
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    captureCtx = new AudioCtx();
    playbackCtx = new AudioCtx({ sampleRate: 24000 });
    nextPlayTime = playbackCtx.currentTime;

    const ai = new GoogleGenAI({
      apiKey: tokenData.token,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const schedulePcm24k = (b64: string) => {
      if (!playbackCtx || closed) return;
      const bytes = base64ToUint8Array(b64);
      const samples = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
      if (samples.length === 0) return;

      const audioBuf = playbackCtx.createBuffer(1, samples.length, 24000);
      const ch = audioBuf.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        ch[i] = samples[i] / 32768;
      }

      const src = playbackCtx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(playbackCtx.destination);
      const startAt = Math.max(playbackCtx.currentTime, nextPlayTime);
      src.start(startAt);
      nextPlayTime = startAt + audioBuf.duration;
      activeSources.push(src);
      opts.onStateChange("speaking");

      src.onended = () => {
        activeSources = activeSources.filter((s) => s !== src);
        if (activeSources.length === 0 && !closed) {
          opts.onStateChange("listening");
        }
      };
    };

    liveSession = await ai.live.connect({
      model: tokenData.model,
      callbacks: {
        onopen: () => {
          if (!closed) opts.onStateChange("listening");
        },
        onmessage: (msg: LiveServerMessage) => {
          if (closed) return;

          if (msg.serverContent?.interrupted) {
            stopPlayback();
            opts.onStateChange("listening");
          }

          const inputTx = msg.serverContent?.inputTranscription?.text;
          if (inputTx) {
            opts.onUserTranscript?.(inputTx);
          }

          const parts = msg.serverContent?.modelTurn?.parts ?? [];
          for (const part of parts) {
            if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/pcm")) {
              schedulePcm24k(part.inlineData.data);
            }
          }

          const calls = msg.toolCall?.functionCalls;
          if (calls && calls.length > 0 && liveSession) {
            opts.onStateChange("thinking");
            void (async () => {
              const responses = [];
              for (const call of calls) {
                if (call.name === "process_karigan_utterance") {
                  const text = String((call.args as { text?: string } | undefined)?.text ?? "").trim();
                  const reply = text
                    ? await opts.onToolUtterance(text)
                    : "Please repeat that.";
                  responses.push({
                    id: call.id,
                    name: call.name,
                    response: { output: reply },
                  });
                }
              }
              if (responses.length > 0 && liveSession && !closed) {
                liveSession.sendToolResponse({ functionResponses: responses });
              }
            })();
          }
        },
        onerror: () => {
          if (!closed) {
            opts.onError("Gemini Live connection interrupted.");
            cleanup();
          }
        },
        onclose: () => {
          cleanup();
        },
      },
    });

    const source = captureCtx.createMediaStreamSource(stream);
    processor = captureCtx.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (ev) => {
      if (closed || !liveSession || !captureCtx) return;
      const input = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / input.length);
      opts.onLevel(Math.min(1, rms * 6));

      const pcm16 = downsampleBuffer(input, captureCtx.sampleRate, 16000);
      const b64 = bytesToBase64(new Uint8Array(pcm16.buffer));
      try {
        liveSession.sendRealtimeInput({
          audio: { data: b64, mimeType: "audio/pcm;rate=16000" },
        });
      } catch {
        // ignore if socket closing
      }
    };
    source.connect(processor);
    processor.connect(captureCtx.destination);
  } catch (err) {
    opts.onError(err instanceof Error ? err.message : "Could not open Gemini Live session");
    cleanup();
  }

  return { stop: cleanup };
}
