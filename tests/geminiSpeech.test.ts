import { describe, expect, it } from "vitest";
import {
  isValidGeminiVoice,
  normalizeGeminiVoice,
  pcmToWavBuffer,
} from "@/server/speech/geminiSpeech";

describe("Gemini Speech utilities", () => {
  it("validates and normalizes Gemini prebuilt voices", () => {
    expect(isValidGeminiVoice("Aoede")).toBe(true);
    expect(isValidGeminiVoice("sulafat")).toBe(true);
    expect(isValidGeminiVoice("achird")).toBe(true);
    expect(isValidGeminiVoice("kore")).toBe(true);
    expect(isValidGeminiVoice("unknown_voice")).toBe(false);
    expect(normalizeGeminiVoice("aoede")).toBe("Aoede");
    expect(normalizeGeminiVoice("invalid")).toBe("Aoede");
  });

  it("wraps raw 24kHz PCM16 bytes in a valid RIFF/WAV header", () => {
    const pcm = Buffer.from([0x01, 0x02, 0x03, 0x04]);
    const wav = pcmToWavBuffer(pcm, 24000, 1, 16);
    expect(wav.length).toBe(44 + 4);
    expect(wav.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(wav.subarray(8, 12).toString("ascii")).toBe("WAVE");
    expect(wav.subarray(12, 16).toString("ascii")).toBe("fmt ");
    expect(wav.subarray(36, 40).toString("ascii")).toBe("data");
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(40)).toBe(4);
  });
});
