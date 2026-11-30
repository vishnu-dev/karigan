// First working Sarvam call for Karigan: speech-to-text with Saaras v4 (codemix mode).
//
// Usage:
//   npm run sarvam:stt                                   # transcribes the default sample
//   npm run sarvam:stt -- scripts/samples/kaam-hi.wav    # transcribe any file (<= 30 s)
//
// The API key is read ONLY from the SARVAM_API_KEY environment variable
// (loaded from .env via `node --env-file-if-exists=.env`). It is never printed or logged.

import fs from "node:fs";
import path from "node:path";
import { SarvamAIClient, SarvamAIError } from "sarvamai";

const apiKey = process.env.SARVAM_API_KEY?.trim();
if (!apiKey) {
  console.error("SARVAM_API_KEY not set. Add it to .env (SARVAM_API_KEY=...) and re-run.");
  process.exit(1);
}

const audioPath = path.resolve(process.argv[2] ?? "scripts/samples/kurta-order-en.wav");
if (!fs.existsSync(audioPath) || fs.statSync(audioPath).size === 0) {
  console.error(`Audio file missing or empty: ${audioPath}`);
  process.exit(1);
}

const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });

try {
  const started = Date.now();
  const res = await client.speechToText.transcribe({
    file: fs.createReadStream(audioPath),
    model: "saaras:v4",
    mode: "codemix", // keeps English trade words (kurta, chest, cutting) in Latin script inside Indic speech
    language_code: "unknown", // auto-detect: workers mix Tamil/Hindi/English freely
    // Workshop vocabulary bias: names + trade terms (max 50)
    keyterms: ["Meera", "Ramesh", "Imran", "kurta", "chest", "length", "cutting", "stitching"],
  });
  console.log(
    JSON.stringify(
      {
        file: path.basename(audioPath),
        transcript: res.transcript,
        language_code: res.language_code,
        language_probability: res.language_probability,
        request_id: res.request_id,
        latency_ms: Date.now() - started,
      },
      null,
      2,
    ),
  );
} catch (err) {
  if (err instanceof SarvamAIError) {
    // Print status + server message only (never request headers, which contain the key).
    console.error(`Sarvam API error ${err.statusCode}: ${JSON.stringify(err.body)}`);
    if (err.statusCode === 403) console.error("→ Key invalid or missing permissions. Check it in the Sarvam dashboard.");
    if (err.statusCode === 402) console.error("→ Credits exhausted.");
  } else {
    console.error(`Request failed: ${err?.message ?? err}`);
  }
  process.exit(1);
}
