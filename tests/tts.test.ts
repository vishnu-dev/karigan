import { beforeEach, describe, expect, it, vi } from "vitest";
import { splitIntoSpeechChunks } from "@/client/audio/tts";
import { buildTtsCacheKey, clearTtsCache, getOrSynthesizeTts } from "@/server/speech/ttsCache";

describe("splitIntoSpeechChunks", () => {
  it("returns empty array for blank text and single chunk for short text", () => {
    expect(splitIntoSpeechChunks("   ")).toEqual([]);
    expect(splitIntoSpeechChunks("Order KA-101 saved.")).toEqual(["Order KA-101 saved."]);
  });

  it("splits multi-sentence replies so the first sentence starts quickly", () => {
    const text =
      "Welcome to Karigan! Let's set up your workshop by voice. First, what is your name?";
    const chunks = splitIntoSpeechChunks(text);
    expect(chunks.length).toBe(2);
    expect(chunks[0]).toBe("Welcome to Karigan!");
    expect(chunks[1]).toBe("Let's set up your workshop by voice. First, what is your name?");
  });

  it("does not split inside decimals or common abbreviations", () => {
    const text =
      "Got it — new kurta for Mr. Ravi, chest 38.5 in, length 42.5 in, Rs. 500 advance. Should I save this order?";
    const chunks = splitIntoSpeechChunks(text);
    expect(chunks).toEqual([
      "Got it — new kurta for Mr. Ravi, chest 38.5 in, length 42.5 in, Rs. 500 advance.",
      "Should I save this order?",
    ]);
  });

  it("supports Devanagari danda punctuation for Hindi replies", () => {
    const text =
      "कारीगन में आपका स्वागत है। आइए आवाज़ से आपकी वर्कशॉप सेटअप करते हैं। सबसे पहले, आपका नाम क्या है?";
    const chunks = splitIntoSpeechChunks(text);
    expect(chunks.length).toBe(2);
    expect(chunks[0]).toBe("कारीगन में आपका स्वागत है।");
    expect(chunks[1]).toBe("आइए आवाज़ से आपकी वर्कशॉप सेटअप करते हैं। सबसे पहले, आपका नाम क्या है?");
  });
});

describe("server-side TTS cache", () => {
  beforeEach(() => {
    clearTtsCache();
  });

  it("caches synthesized audio and returns HIT on subsequent calls", async () => {
    const key = buildTtsCacheKey("gemini", "Kore", "en", "Order saved.");
    const synth = vi.fn(async () => ({
      audio: Buffer.from([1, 2, 3, 4]),
      contentType: "audio/wav",
    }));

    const first = await getOrSynthesizeTts(key, synth);
    expect(first.cacheHit).toBe(false);
    expect(first.audio).toEqual(Buffer.from([1, 2, 3, 4]));
    expect(synth).toHaveBeenCalledTimes(1);

    const second = await getOrSynthesizeTts(key, synth);
    expect(second.cacheHit).toBe(true);
    expect(second.audio).toEqual(Buffer.from([1, 2, 3, 4]));
    expect(synth).toHaveBeenCalledTimes(1);
  });

  it("deduplicates concurrent in-flight synthesis requests for the same key", async () => {
    const key = buildTtsCacheKey("sarvam", "priya", "ta", "வணக்கம்");
    let resolveSynth!: (val: { audio: Buffer; contentType: string }) => void;
    const synth = vi.fn(
      () =>
        new Promise<{ audio: Buffer; contentType: string }>((resolve) => {
          resolveSynth = resolve;
        }),
    );

    const p1 = getOrSynthesizeTts(key, synth);
    const p2 = getOrSynthesizeTts(key, synth);
    expect(synth).toHaveBeenCalledTimes(1);

    resolveSynth({ audio: Buffer.from([9, 8, 7]), contentType: "audio/mpeg" });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.audio).toEqual(Buffer.from([9, 8, 7]));
    expect(r2.audio).toEqual(Buffer.from([9, 8, 7]));
    expect(r1.cacheHit).toBe(false);
    expect(r2.cacheHit).toBe(true);
  });
});
