"use client";

export interface VadCallbacks {
  onLevel: (level: number) => void; // 0..1 normalized
  onSpeechStart?: () => void;
  onSpeechEnd: (stats: { snrDb: number; durationMs: number }) => void;
  onMaxSilence?: () => void;
}

export interface VadController {
  stop: () => void;
}

export function startVad(
  analyser: AnalyserNode,
  callbacks: VadCallbacks,
  options?: { maxRecordMs?: number; maxIdleSilenceMs?: number },
): VadController {
  const maxRecordMs = options?.maxRecordMs ?? 28_000;
  const maxIdleSilenceMs = options?.maxIdleSilenceMs ?? 30_000;
  const buf = new Float32Array(analyser.fftSize);

  let noiseFloor = 0.008;
  let speaking = false;
  let speechAboveMs = 0;
  let quietAfterSpeechMs = 0;
  let speechStartAt = 0;
  let peakRms = 0.01;
  const startedAt = performance.now();
  let lastTick = startedAt;
  let stopped = false;
  let rafId = 0;

  const tick = () => {
    if (stopped) return;
    const now = performance.now();
    const dt = now - lastTick;
    lastTick = now;

    analyser.getFloatTimeDomainData(buf);
    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
    const rms = Math.sqrt(sumSq / buf.length);

    callbacks.onLevel(Math.min(1, rms * 10));

    const threshold = Math.max(noiseFloor * 3, 0.018);

    if (!speaking) {
      if (rms > threshold) {
        speechAboveMs += dt;
        if (speechAboveMs >= 150) {
          speaking = true;
          speechStartAt = now;
          peakRms = rms;
          callbacks.onSpeechStart?.();
        }
      } else {
        speechAboveMs = 0;
        // Adaptive EMA noise floor on non-speech frames
        noiseFloor = noiseFloor * 0.96 + Math.max(rms, 0.002) * 0.04;
      }

      if (now - startedAt >= maxIdleSilenceMs) {
        stopped = true;
        callbacks.onMaxSilence?.();
        return;
      }
    } else {
      peakRms = Math.max(peakRms, rms);
      if (rms < threshold * 0.85) {
        quietAfterSpeechMs += dt;
      } else {
        quietAfterSpeechMs = 0;
      }

      const elapsedSpeech = now - speechStartAt;
      if (quietAfterSpeechMs >= 1200 || elapsedSpeech >= maxRecordMs) {
        stopped = true;
        const snrDb = 20 * Math.log10(Math.max(peakRms, 0.001) / Math.max(noiseFloor, 0.001));
        callbacks.onSpeechEnd({ snrDb: Math.round(snrDb * 10) / 10, durationMs: Math.round(elapsedSpeech) });
        return;
      }
    }

    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(rafId);
    },
  };
}
