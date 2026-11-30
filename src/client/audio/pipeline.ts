"use client";

export interface AudioPipeline {
  context: AudioContext;
  rawStream: MediaStream;
  processedStream: MediaStream;
  analyser: AnalyserNode;
  stop: () => void;
}

export function isMicAvailable(): { ok: boolean; reason?: string } {
  if (typeof window === "undefined") return { ok: false, reason: "Server context" };
  if (!window.isSecureContext) {
    return {
      ok: false,
      reason: "Microphone requires HTTPS or http://localhost. Use text input or Demo Journey below.",
    };
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      reason: "This browser does not support microphone capture. Use text input or Demo Journey.",
    };
  }
  return { ok: true };
}

export async function createAudioPipeline(): Promise<AudioPipeline> {
  const check = isMicAvailable();
  if (!check.ok) throw new Error(check.reason ?? "Mic unavailable");

  const rawStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      noiseSuppression: true,
      echoCancellation: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });

  const context = new AudioContext();
  const source = context.createMediaStreamSource(rawStream);

  // High-pass at 85 Hz to cut machine hum & fan rumble
  const hpf = context.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = 85;

  // Low-pass at 7.5 kHz to trim high-frequency workshop hiss
  const lpf = context.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.frequency.value = 7500;

  // Dynamics compressor for consistent speech level
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 20;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.15;

  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.25;

  const destination = context.createMediaStreamDestination();

  source.connect(hpf);
  hpf.connect(lpf);
  lpf.connect(compressor);
  compressor.connect(analyser);
  analyser.connect(destination);

  return {
    context,
    rawStream,
    processedStream: destination.stream,
    analyser,
    stop: () => {
      rawStream.getTracks().forEach((t) => t.stop());
      void context.close();
    },
  };
}
