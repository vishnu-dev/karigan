// Round-trip test for Sarvam Bulbul TTS -> Saaras v4 STT (codemix).
// Usage: node --env-file-if-exists=.env scripts/sarvam-roundtrip.mjs

import { SarvamAIClient } from "sarvamai";

const apiKey = process.env.SARVAM_API_KEY?.trim();
if (!apiKey) {
  console.error("SARVAM_API_KEY not set. Add it to .env and re-run.");
  process.exit(1);
}

const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
const samples = [
  { lang: "en-IN", text: "New kurta for Meera, 38 inch chest, due Thursday." },
  { lang: "ta-IN", text: "மீராவுக்கு புதிய குர்தா வியாழக்கிழமை டெலிவரி." },
  { lang: "hi-IN", text: "मीरा के लिए नया कुर्ता गुरुवार को डिलीवरी है।" },
];

for (const s of samples) {
  const tts = await client.textToSpeech.convert({
    text: s.text,
    language_code: s.lang,
    model: process.env.SARVAM_TTS_MODEL?.trim() || "bulbul:v3",
    speaker: process.env.SARVAM_TTS_SPEAKER?.trim() || "priya",
    output_audio_codec: "mp3",
    speech_sample_rate: 24000,
    enable_preprocessing: true,
  });
  const buf = Buffer.from(tts.audios[0], "base64");
  const blob = new Blob([buf], { type: "audio/mpeg" });

  const stt = await client.speechToText.transcribe({
    file: blob,
    model: process.env.SARVAM_STT_MODEL?.trim() || "saaras:v4",
    mode: "codemix",
    language_code: "unknown",
  });
  console.log(JSON.stringify({ lang: s.lang, input: s.text, transcript: stt.transcript, detected: stt.language_code }));
}
