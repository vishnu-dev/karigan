# Karigan — Voice-First Work Assistant for Artisans

Karigan is a mobile-first, multilingual voice assistant prototype for Indian artisan workshops (Tailoring, Carpentry, Masonry, Painting, Decoration). Master artisans and workers can speak in **Tamil, Hindi, English, Kannada, Telugu, or Malayalam** (including code-mixed Tanglish/Hinglish) to create orders, assign tasks, check their next job, update progress, and hear daily/weekly summaries.

Every write operation follows a strict **read-back → spoken confirmation → save** flow backed by deterministic SQLite queries — the AI never invents facts or mutates records without confirmation.

## Quick Start (No API Keys Required)

```bash
docker compose up --build
```

Open `http://localhost:3000` in Chrome or Edge.

For local development without Docker:

```bash
npm ci
npm run dev
```

## Engines & Optional API Keys

Karigan works out of the box with **zero API keys**. Adding keys to `.env` (copy from `.env.example`) upgrades speech and NLU automatically:

| Capability | No key (default) | With key |
|---|---|---|
| Speech-to-Text | Browser Web Speech API (`ta-IN`, `hi-IN`, `kn-IN`, `te-IN`, `ml-IN`, `en-IN`) | **Sarvam Saaras v4** (`SARVAM_API_KEY`, `mode: "codemix"`, auto-language, workshop keyterms) |
| Understanding (NLU) | Built-in multilingual rule parser (code-mix, number words, measurements, relative dates, phonetic name matching) | **Gemini** structured JSON extraction (`GEMINI_API_KEY`, `GEMINI_MODEL`, silent fallback to rules) |
| Text-to-Speech | Browser `speechSynthesis` | **Sarvam Bulbul** (`SARVAM_API_KEY`, `bulbul:v3` / `bulbul:v4-flash` MP3 playback) |

The header and Settings panel display a **"key not set"** badge whenever an optional key is not configured.

## Demo Script (Try Without a Mic)

1. Pick **Sri Murugan Tailors → Murugan (Leader) → Tamil** (or tap **Demo Journey** in the header).
2. Say or play: `"New kurta for Kavitha, 38 chest, 42 length, ready by Thursday. Give cutting to Ramesh and stitching to Imran."`
3. Karigan asks for the missing measurement unit → reply `"inches"`.
4. Karigan renders a draft **Job Card** and reads it back → confirm with `"aamaa"` (or tap **Save**).
5. Switch to **Ramesh (Worker)** and ask `"Enakku adutha velai enna?"`, then report `"cutting mudinjidhu"` and confirm.
6. Switch back to **Murugan** and ask `"Give me the weekly summary"`.

## Architecture

- **Frontend (`src/app/`, `src/components/`, `src/client/audio/`)**: Next.js 15 App Router, React 19, Tailwind CSS v4. Mobile-first 390px layout with Web Audio DSP (`85 Hz` HPF → `7.5 kHz` LPF → compressor), energy-based VAD with adaptive noise floor, 5-second heuristic primary-speaker profile gate, and hands-free conversation loop.
- **Server (`src/server/`)**: SQLite (`better-sqlite3`, WAL mode) persisted to `/app/data/karigan.db`, auto-seeded with 5 workshops. Multilingual NLU (`ruleParser.ts`, `geminiParser.ts`, `dates.ts`, `phonetics.ts`), stateful dialogue manager (`dialogue.ts`), deterministic queries (`queries.ts`), and server-only Sarvam SDK wrapper (`sarvam.ts`).

## Known Limitations

- **Microphone requires a secure context**: Browsers only expose `getUserMedia` on `https://` or `http://localhost`. Over plain HTTP on a remote IP, Karigan notifies you and switches to text input + **Demo Journey**.
- **Web Speech API**: Without `SARVAM_API_KEY`, browser speech recognition requires Chrome/Edge and internet access; Firefox users get text input + Demo Journey.
- **Heuristic voice separation**: The primary-speaker gate uses Web Audio DSP and a pitch/spectral-band fingerprint — it is a lightweight heuristic, not a neural source-separation model.

## Scripts & Verification

```bash
npm run lint
npm run typecheck
npm test
node scripts/smoke-journey.mjs
node scripts/check-persistence.mjs
```
