"use client";

import type { VoiceProfile } from "@/shared/types";

function estimateF0(samples: Float32Array, sampleRate: number): number | null {
  let rms = 0;
  for (let i = 0; i < samples.length; i++) rms += samples[i] * samples[i];
  rms = Math.sqrt(rms / samples.length);
  if (rms < 0.015) return null;

  const minLag = Math.floor(sampleRate / 350); // 350 Hz
  const maxLag = Math.floor(sampleRate / 75);  // 75 Hz
  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= Math.min(maxLag, samples.length - 1); lag++) {
    let corr = 0;
    for (let i = 0; i < samples.length - lag; i++) {
      corr += samples[i] * samples[i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }
  if (bestLag <= 0) return null;
  return sampleRate / bestLag;
}

export function extractVoiceFeatures(analyser: AnalyserNode, sampleRate: number): {
  f0: number | null;
  centroid: number;
  bands: number[];
} {
  const timeBuf = new Float32Array(analyser.fftSize);
  const freqBuf = new Uint8Array(analyser.frequencyBinCount);
  analyser.getFloatTimeDomainData(timeBuf);
  analyser.getByteFrequencyData(freqBuf);

  const f0 = estimateF0(timeBuf, sampleRate);

  let weightedSum = 0;
  let totalMag = 0;
  const binHz = sampleRate / (2 * freqBuf.length);
  for (let i = 0; i < freqBuf.length; i++) {
    const mag = freqBuf[i];
    weightedSum += i * binHz * mag;
    totalMag += mag;
  }
  const centroid = totalMag > 0 ? weightedSum / totalMag : 0;

  // 6 normalized frequency bands
  const bandCount = 6;
  const bandSize = Math.floor(freqBuf.length / bandCount);
  const bands: number[] = [];
  for (let b = 0; b < bandCount; b++) {
    let sum = 0;
    for (let i = b * bandSize; i < (b + 1) * bandSize; i++) sum += freqBuf[i];
    bands.push(sum);
  }
  const norm = Math.sqrt(bands.reduce((acc, v) => acc + v * v, 0)) || 1;
  return { f0, centroid, bands: bands.map((v) => v / norm) };
}

export function buildVoiceProfile(
  frames: Array<{ f0: number | null; centroid: number; bands: number[] }>,
): VoiceProfile {
  const f0s = frames.map((f) => f.f0).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const medianF0 = f0s.length > 0 ? f0s[Math.floor(f0s.length / 2)] : 150;
  const centroids = frames.map((f) => f.centroid).filter((c) => c > 0);
  const spectralCentroid =
    centroids.length > 0 ? centroids.reduce((a, b) => a + b, 0) / centroids.length : 1200;

  const bandCount = frames[0]?.bands.length ?? 6;
  const avgBands = new Array<number>(bandCount).fill(0);
  for (const f of frames) {
    for (let i = 0; i < bandCount; i++) avgBands[i] += f.bands[i] ?? 0;
  }
  const norm = Math.sqrt(avgBands.reduce((acc, v) => acc + v * v, 0)) || 1;

  return {
    medianF0: Math.round(medianF0),
    spectralCentroid: Math.round(spectralCentroid),
    bandEnergies: avgBands.map((v) => Math.round((v / norm) * 1000) / 1000),
    enrolledAt: new Date().toISOString(),
  };
}

export function verifySpeaker(profile: VoiceProfile, candidate: VoiceProfile): {
  match: boolean;
  score: number;
} {
  // Cosine similarity on band energies
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < profile.bandEnergies.length; i++) {
    const a = profile.bandEnergies[i] ?? 0;
    const b = candidate.bandEnergies[i] ?? 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  const cosine = normA > 0 && normB > 0 ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0.5;

  // Pitch distance score (within ~45% of enrolled F0)
  const pitchRatio = Math.abs(profile.medianF0 - candidate.medianF0) / Math.max(profile.medianF0, 80);
  const pitchScore = Math.max(0, 1 - pitchRatio * 1.4);

  const score = Math.round((cosine * 0.6 + pitchScore * 0.4) * 100) / 100;
  return { match: score >= 0.62, score };
}
