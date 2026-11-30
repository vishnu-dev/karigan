import { describe, expect, it } from "vitest";
import { normalizeAudioMimeType, normalizeAudioBlob } from "@/server/speech/sarvam";

describe("Sarvam audio MIME normalization", () => {
  it("strips codec parameters from browser MediaRecorder MIME types", () => {
    expect(normalizeAudioMimeType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAudioMimeType("audio/ogg; codecs=opus")).toBe("audio/ogg");
    expect(normalizeAudioMimeType("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(normalizeAudioMimeType("audio/wav")).toBe("audio/wav");
    expect(normalizeAudioMimeType("")).toBe("audio/webm");
  });

  it("wraps a Blob with codec parameters into a File with a clean MIME type", async () => {
    const raw = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/webm;codecs=opus" });
    const clean = await normalizeAudioBlob(raw);
    expect(clean.type).toBe("audio/webm");
    expect(clean.name).toBe("utterance.webm");
    expect(clean.size).toBe(4);
  });
});
