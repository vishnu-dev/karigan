# Karigan — Voice-first Work Assistant for Artisans (Prototype Plan)

Build a working, mobile-first, chat-style prototype in the empty repo `vishnu-dev/karigan`. A master artisan or a worker talks to it in Tamil, Hindi, English, Kannada, Telugu or Malayalam, or a mix of them. Karigan listens, works out what they mean, checks the saved records, **reads back and confirms** before changing anything, and answers out loud. It starts with `docker compose up` on **port 3000** and runs with **no API keys**. If you add keys, the speech recognition and language understanding get better.

---

## User Review Required

> [!IMPORTANT]
> **Works with no keys, better with keys.**
> | Capability | No key (default) | With key |
> |---|---|---|
> | Speech-to-text | Browser Web Speech API (Chrome/Edge, `ta-IN`, `hi-IN`, `kn-IN`, `te-IN`, `ml-IN`, `en-IN`) | **Sarvam Saaras v4** (`SARVAM_API_KEY`) using `mode: "codemix"` (Indic script, English trade words kept in English), `language_code: "unknown"` for auto-detect, and `keyterms` containing the workshop's names and trade vocabulary (max 50) |
> | Understanding (intent + entities) | Built-in rule-based multilingual parser (handles Tanglish/Hinglish code-mixing, number words, units, relative dates) | **Gemini** structured JSON extraction (`GEMINI_API_KEY`, model set via `GEMINI_MODEL`, default `gemini-flash-latest`) |
> | Text-to-speech | Browser `speechSynthesis` (quality depends on which Indic voices the device has) | **Sarvam Bulbul** (`SARVAM_API_KEY`), `SARVAM_TTS_MODEL` default `bulbul:v3` with v3 speakers (e.g. `priya`, `shubh`), or `bulbul:v4-flash` with persona voices. Natural Indian voices in all 6 languages. Output is mp3 played through an `<audio>` element. |
>
> The Sarvam SDK (`sarvamai` on npm) is **already installed**, and `scripts/sarvam-first-call.mjs` makes one working STT call (see "Setup done so far" below).
>
> The Settings screen shows a "key not set" badge for each engine that isn't configured.

> [!WARNING]
> **Microphone needs a secure context.** Browsers only allow mic access on `https://` or `http://localhost`. If the app is opened over plain HTTP on a remote IP, the mic is blocked. In that case Karigan says so and switches to text input plus a tap-to-play **Demo Journey**, so you can still try every feature. Web Speech recognition also needs Chrome/Edge and an internet connection. Firefox doesn't support it, so with no key Firefox users get text input only.

> [!NOTE]
> **About "voice separation".** Proper ML source separation is too heavy for a browser prototype that has to run without keys. I'll use a practical stack instead:
> 1. Browser DSP (`noiseSuppression`, `echoCancellation`, `autoGainControl`).
> 2. A Web Audio chain: high-pass at 85 Hz to cut machine hum, low-pass at 7.5 kHz, compressor, and an adaptive noise gate.
> 3. Energy-based voice activity detection with an adaptive noise floor, used for hands-free end-of-speech detection.
> 4. **Primary-speaker verification.** Each user records a 5-second voice profile (pitch and spectral centroid/band-energy fingerprint). Speech segments that don't match the profile are flagged as "another voice" and are never acted on.
> 5. Confidence gating. Sarvam STT returns **no transcript-confidence score**, only `language_probability`. So "low confidence" combines several signals: client SNR estimate, empty or very short transcript, `language_probability` < 0.5, Web Speech `confidence` (in no-key mode), and whether the parser left slots `certain:false` or found unknown names → "I couldn't hear clearly, please repeat or move somewhere quieter." Critical values (measurements, quantities, names, dates) are **always** read back before saving, whatever the confidence.
>
> This is honest heuristic separation, not a neural model. I'll describe it that way in the UI and README.

> [!IMPORTANT]
> **The AI never makes up facts.** The language model (or the rule parser) only produces an *intent with entities*. All lookups, ambiguity checks and writes are done by deterministic server code against SQLite. Spoken answers come from multilingual templates filled with database results. Every write (create order, assign, update status, deliver) goes through a **read-back → spoken "yes" → execute** step.

## Open Questions

1. **One workshop vs several.** My plan is to seed **5 demo workshops**, one per trade (Tailoring, Carpentry, Masonry, Painting, Decoration). Each has a leader, 3–4 workers, a team and some realistic orders. A "Who's speaking?" screen lets you choose workshop + person, which sets your role and language. OK, or would you prefer a single mixed-trade workshop?
2. **Hands-free loop.** In hands-free mode, after Karigan finishes speaking the mic reopens on its own (VAD auto-stops when you stop talking), and it pauses after 30 s of silence. I'm also adding an optional wake word ("Karigan"/"கரிகன்"/"करीगन") that you can turn on in Settings. It's off by default because wake words are unreliable in noisy rooms. Does that work for you?

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (mobile-first PWA-style UI)"]
    MIC["Mic + Web Audio DSP<br/>HPF/LPF/compressor/noise gate"] --> VAD["VAD + primary-speaker gate"]
    VAD -->|"Sarvam mode: webm/opus blob"| UP["POST /api/transcribe"]
    VAD -->|"No-key mode"| WSR["Web Speech API"]
    WSR --> TXT["Transcript + confidence signals"]
    UP --> TXT
    TXT --> CHAT["POST /api/chat"]
    CHAT --> UI["Chat bubbles, Job cards,<br/>Task lists, Summary cards"]
    UI --> TTS{"Sarvam key?"}
    TTS -->|yes| STTS["POST /api/tts -> audio (auto-play)"]
    TTS -->|no| BTTS["speechSynthesis (auto-play)"]
    STTS -->|"hands-free loop"| MIC
    BTTS -->|"hands-free loop"| MIC
  end
  subgraph Server["Next.js server (Node 22)"]
    UP --> SAARAS["Sarvam Saaras v4<br/>(codemix, auto-lang, keyterms)"]
    STTS --> BULBUL["Sarvam Bulbul TTS"]
    CHAT --> NLU{"Gemini key?"}
    NLU -->|yes| GEM["Gemini structured intent"]
    NLU -->|no| RULE["Rule-based multilingual parser"]
    GEM --> DM["Dialogue manager<br/>(resolve, validate, clarify, confirm)"]
    RULE --> DM
    DM --> DB[("SQLite<br/>/app/data/karigan.db")]
    DM --> RESP["i18n response templates<br/>(en/hi/ta/kn/te/ml)"]
  end
```

### Conversation state machine (per user session)

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Interpreting: utterance
  Interpreting --> Clarifying: missing / ambiguous / low-confidence field
  Clarifying --> Interpreting: user answers
  Interpreting --> AwaitingConfirm: write intent fully resolved (read-back spoken)
  AwaitingConfirm --> Executing: "yes / haan / aamaa / houdu / avunu / athe"
  AwaitingConfirm --> Interpreting: correction ("no, 40 chest")
  AwaitingConfirm --> Idle: "cancel"
  Interpreting --> Idle: read-only query answered from DB
  Executing --> Idle: success spoken
```

---

## Proposed Changes

### 1. Project scaffold & infrastructure

#### [MODIFY] `package.json` (already created with `sarvamai`), [NEW] `tsconfig.json`, `next.config.ts`, `tailwind` / `postcss` config
- Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, `better-sqlite3`, **`sarvamai`** (installed), `@google/genai`, `zod`, `vitest`.
- `next.config.ts` sets `output: "standalone"` to keep the Docker image small, and puts `better-sqlite3` and `sarvamai` in `serverExternalPackages`. The Sarvam SDK is **only ever used server-side**, so the key never reaches the browser.

#### [NEW] `Dockerfile`
Multi-stage `node:22-bookworm-slim` build: deps → build → runner (standalone output, non-root user, `/app/data` volume).

#### [NEW] `docker-compose.yml`
```yaml
services:
  karigan:
    build: .
    ports:
      - "3000:3000"
    environment:
      - SARVAM_API_KEY=${SARVAM_API_KEY:-}
      - SARVAM_STT_MODEL=${SARVAM_STT_MODEL:-saaras:v4}
      - SARVAM_TTS_MODEL=${SARVAM_TTS_MODEL:-bulbul:v3}
      - SARVAM_TTS_SPEAKER=${SARVAM_TTS_SPEAKER:-priya}
      - GEMINI_API_KEY=${GEMINI_API_KEY:-}
      - GEMINI_MODEL=${GEMINI_MODEL:-gemini-flash-latest}
    volumes:
      - karigan-data:/app/data
    restart: unless-stopped
volumes:
  karigan-data:
```
Every variable defaults to empty or a safe value, so no `.env` file is needed. Compose fills in values from `.env` only when it exists.

#### [NEW] `.env.example`, `.dockerignore`, `README.md` · [MODIFY] `.gitignore` (already ignores `.env`)
`.env.example` contains placeholders only (`SARVAM_API_KEY=your_sarvam_key_here`, …). `.dockerignore` excludes `.env` so the key is never baked into the image. The README covers the one-command start, the keys/fallback table, the demo script, the architecture and known limitations.

---

### 2. Data layer — `src/server/db/`

#### [NEW] `schema.ts` / `db.ts`
SQLite with WAL mode. The DB is auto-created and auto-seeded on first start.

```mermaid
erDiagram
  WORKSHOP ||--o{ MEMBER : has
  WORKSHOP ||--o{ TEAM : has
  TEAM ||--o{ MEMBER : includes
  WORKSHOP ||--o{ CUSTOMER : serves
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--o{ TASK : "split into"
  MEMBER ||--o{ TASK : "assigned (or via TEAM)"
  MEMBER ||--o{ MESSAGE : "chat history"
  MEMBER ||--o| PENDING_ACTION : "awaiting confirm"
  ORDER ||--o{ EVENT : "audit log"
```
- `orders`: `code` (e.g. `TL-0012`), `trade`, `product`, `specs` (JSON), `measurements` (JSON: `[{name:"chest", value:38, unit:"in"}]`), `materials`, `quantity`, `due_date`, `status` ∈ **New · Assigned · In Progress · Completed · Delivered**, `priority`.
- `tasks`: `order_id`, `stage` (cutting/stitching/polishing/plastering…), `assignee_member_id` or `assignee_team_id`, `due_date`, `status`, `notes`.
- **Order status is derived from its tasks**: no tasks → New; all tasks Pending → Assigned; any task In Progress or Completed → In Progress; all Completed → Completed. Delivered is set explicitly by the leader.
- `members`: `name`, `aliases` (spoken variants, e.g. "Ramesh, Rameshu, रमेश, ரமேஷ்"), `role` (leader/worker), `language`, `voice_profile` (JSON).
- `messages`: chat history per member (role, text, structured `card` JSON, language, confidence, stt engine).
- `pending_actions`: one per member, the proposed write waiting for confirmation (with expiry).

#### [NEW] `seed.ts`: realistic demo data (dates relative to today)
| Workshop | Leader | Workers / Teams | Sample orders |
|---|---|---|---|
| Sri Murugan Tailors (Chennai, ta) | Murugan | Ramesh, Imran, Lakshmi | Meera's kurta (38 chest, 42 length), Priya's blouse, school uniforms ×20 |
| Kumar Wood Works (Bengaluru, kn) | Venkatesh | Kumar, Suresh, Abdul | Ravi's 6-seater teak dining table, wardrobe |
| Shakti Constructions (Hyderabad, te) | Raju | Masons team (Srinu, Babu), helpers | Compound wall, bathroom tiling |
| Rangoli Painters (Delhi, hi) | Sunil | **Meena's team** (Meena, Pooja, Arjun), Vikram | First-floor painting, texture wall |
| Utsav Decorators (Kochi, ml) | Thomas | Anjali, Biju, Faisal | Wedding stage, Onam floral décor |

---

### 3. Speech & audio — `src/client/audio/`

#### [NEW] `pipeline.ts`
`getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true, channelCount: 1 } })` → `BiquadFilter(highpass 85Hz)` → `BiquadFilter(lowpass 7500Hz)` → `DynamicsCompressor` → `AnalyserNode` + `MediaStreamDestination`, which feeds `MediaRecorder` (webm/opus).

#### [NEW] `vad.ts`
RMS energy measured against an adaptive noise floor (EMA over non-speech frames). Speech starts when energy > floor × 3 for 150 ms. End of speech is 1.2 s of quiet. Recordings are capped at 30 s. It also calculates an **SNR estimate** that goes along with each utterance, so the confidence gate can tell the user "too noisy, move closer".

#### [NEW] `speakerProfile.ts`
Voice enrollment is a 5 s read-aloud. It stores median F0 (autocorrelation pitch), spectral centroid and normalised band energies. Each utterance is scored with cosine similarity plus a pitch-distance score. If the score is below the threshold, the message is flagged *"Different voice detected; is this Ramesh?"* and nothing is executed. If no profile is enrolled the gate is skipped and a tip suggests enrolling.

#### [NEW] `stt.ts`
- **Sarvam mode** (`/api/health` reports `sarvam: true`): upload the processed blob (webm/opus, which Sarvam accepts directly) to `/api/transcribe`. The REST limit is **30 s per request**, so the VAD cap is 28 s. While the upload is in flight the UI shows a "Thinking…" state; there is no live interim text in this mode.
- **Web Speech mode**: `SpeechRecognition` with `lang` set from the selected language, `interimResults` for the live transcript, and `maxAlternatives: 3`.
- **Text mode**: a fallback that is always available.

#### [NEW] `tts.ts`
- **Sarvam mode**: `POST /api/tts {text, lang}` → mp3 → `<audio>` element, with a small LRU cache for repeated prompts like "Shall I save this order?". The mic is muted while audio plays so Karigan doesn't hear itself.
- **Browser mode**: `speechSynthesis` with the best matching voice for `xx-IN`. If no voice exists for that language it falls back to `en-IN` or `hi-IN` and shows a one-time notice.
- Both modes show a speaking indicator, put a replay button on every assistant bubble, and fire an `onEnd` event that drives the hands-free loop.

#### [NEW] `src/server/speech/sarvam.ts`
```ts
import { SarvamAIClient, SarvamAIError } from "sarvamai";
const key = process.env.SARVAM_API_KEY?.trim();          // never logged
export const sarvamEnabled = !!key;
const client = key ? new SarvamAIClient({ apiSubscriptionKey: key }) : null;

export async function transcribe(file: Blob, lang: Lang | "auto", keyterms: string[]) {
  const r = await client!.speechToText.transcribe({
    file, model: process.env.SARVAM_STT_MODEL ?? "saaras:v4",
    mode: "codemix",                                   // "Ravi oda table-ku teak wood…" stays as spoken
    language_code: lang === "auto" ? "unknown" : `${lang}-IN`,
    keyterms: keyterms.slice(0, 50),                   // workshop roster + customers + trade terms
  });
  return { text: r.transcript, language: r.language_code, languageProb: r.language_probability };
}

export async function synthesize(text: string, lang: Lang) {
  const r = await client!.textToSpeech.convert({
    text: text.slice(0, 2500), language_code: `${lang}-IN`,
    model: process.env.SARVAM_TTS_MODEL ?? "bulbul:v3",
    speaker: process.env.SARVAM_TTS_SPEAKER ?? "priya", // must be valid for the chosen model
    output_audio_codec: "mp3", speech_sample_rate: 24000, enable_preprocessing: true,
  });
  return Buffer.from(r.audios[0], "base64");
}
```
Errors are mapped to friendly states. 403 → "Sarvam key invalid", 402 → "Sarvam credits exhausted", 429/5xx → automatic fallback to browser STT/TTS for that turn. Only the status code and message are logged, never request headers.

#### [NEW] `src/app/api/transcribe/route.ts` · `src/app/api/tts/route.ts`
- `/api/transcribe`: multipart `{audio, lang, workshopId}` → builds keyterms from the DB → `transcribe()` → `{ text, language, languageProb }`. With no key it returns 503 `{ error: "SARVAM_API_KEY not set" }`, and the client is already in browser mode.
- `/api/tts`: `{text, lang}` → `audio/mpeg`. With no key it returns 503 and the client uses `speechSynthesis`.

---

### 4. Understanding — `src/server/nlu/`

#### [NEW] `types.ts`: one intent schema used by both engines (zod)
```ts
type Intent =
 | { kind: "create_order"; customer?: Slot<string>; product?: Slot<string>; trade?: Trade;
     quantity?: Slot<number>; measurements: Measurement[]; materials?: Slot<string>;
     specs: Record<string,string>; due?: Slot<DateExpr>; assignments: {stage:string; assignee:Slot<string>}[] }
 | { kind: "assign_work"; target: OrderRef; stage?: string; assignee: Slot<string>; due?: Slot<DateExpr> }
 | { kind: "query"; scope: "my_tasks"|"deliveries"|"urgent"|"pending"|"overdue"|"order_lookup"; period?: Period; who?: string; search?: string }
 | { kind: "update_progress"; updates: { target: OrderRef; stage?: string; status: TaskStatus }[] }
 | { kind: "summary"; period: "today"|"week"; worker?: string }
 | { kind: "deliver"; target: OrderRef }
 | { kind: "switch_language"; language: Lang }
 | { kind: "confirm" } | { kind: "deny" } | { kind: "correction"; patch: Partial<...> }
 | { kind: "help" } | { kind: "unknown" };
type Slot<T> = { value: T; raw: string; certain: boolean };   // certain=false => must clarify
type Measurement = { name: string; value: number; unit?: "in"|"cm"|"ft"|"m"|"mm"; raw: string };
```

#### [NEW] `ruleParser.ts`: no-key engine
- **Multilingual lexicons** in native script *and* romanised form for all 6 languages: action verbs (create/new/pudhu/naya/hosa/kotha/puthiya), assignment markers ("give X to", "X-ku kudu", "X ko do", "X-ge kodi", "X-ki ivvu", "X-nu kodukku"), status words (done/mudinjidhu/ho gaya/aaytu/aipoyindi/kazhinju; pending/baaki/innum), queries ("what's next for me", "enakku enna velai", "mera kya kaam hai"…), confirmations/denials.
- **Code-mix handling**: tokens are normalised (case-marker suffixes like `-oda`, `-ku`, `-ka`, `-ge` are stripped and remembered), so `"Ravi oda table-ku teak wood use panni Friday delivery"` → customer=Ravi, product=table, material=teak wood, due=Friday.
- **Numbers**: digits plus number words in all 6 languages (thirty-eight / adhtis / muppatthettu…).
- **Measurements**: `38 chest`, `chest 38`, `38 inch`, `5 by 3 feet`. Bare numbers have **no unit** → the dialogue manager asks *"38 inches or centimetres?"* unless the workshop's default unit has been confirmed for this order.
- **Dates**: today/tomorrow/day-after, weekday names (all languages), "next Friday", "this week", "kal" (ambiguous yesterday/tomorrow → treated as tomorrow for future-facing intents, and read back for confirmation), explicit dates.
- **Names**: matched against workshop members and customers using fuzzy plus phonetic matching (an Indic-aware Soundex variant plus Levenshtein over aliases and transliterations). A match below threshold → `certain:false`.

#### [NEW] `geminiParser.ts`: keyed engine
Calls `@google/genai` `generateContent` with a system prompt containing the workshop roster, open orders (code + one-line summary), today's date and the conversation's pending action, using `responseMimeType: "application/json"` and a JSON schema matching `Intent`. The prompt tells the model: *keep raw spoken values, mark anything uncertain `certain:false`, never infer units/dates that weren't said*. The output is validated with zod. If the output is invalid or the call fails, it falls back to `ruleParser` without the user noticing.

#### [NEW] `language.ts`
Detects the reply language from the user's selected language. Voice commands like "switch to Tamil" / "Tamil-la pesu" / "Hindi mein bolo" / "ಕನ್ನಡದಲ್ಲಿ ಮಾತಾಡು" change it and are saved on the member.

---

### 5. Dialogue manager — `src/server/agent/`

#### [NEW] `dialogue.ts`
The core loop for `handleUtterance(member, text, meta{confidence, engine, speakerMatch, snr})`:
1. **Gate**: confidence < 0.55, SNR too low or a speaker mismatch → ask to repeat, offer "edit transcript", and change nothing.
2. If a `pending_action` exists: confirm → execute; deny → cancel; correction → patch and read back again.
3. Parse with Gemini or the rule parser.
4. **Resolve against DB**: members/teams (exact → alias → phonetic), orders (by code, customer, product, stage). **More than one match → ask which one** and list the options as tappable chips plus spoken numbered choices ("first", "second", "Meera's kurta").
5. **Validate**: required fields for an order are customer, product and due date. Measurements need units. Any uncertain slot gets a targeted clarifying question, one at a time.
6. **Writes**: build a pending action, render a **Job Card** (draft state) and speak the read-back ("A six-seater teak dining table for Ravi, due Friday 4 December. Cutting assigned to Kumar and polishing to Suresh. Shall I save this order?").
7. **Reads**: run the query and fill a template, e.g. "You have three tasks today. Two are in progress and one is pending. First: cutting for Meera's kurta — chest 38 inches, length 42 inches, due Thursday."
8. Save both messages, including card JSON, to `messages`.

#### [NEW] `queries.ts`
Worker tasks (direct + via team), deliveries in a period, urgent (due ≤ 2 days or priority high), pending, overdue, order search (customer/product/code/free text), and daily/weekly summary: active orders, completed, pending tasks, overdue, upcoming deliveries, plus a per-worker breakdown.

#### [NEW] `i18n/responses.ts`
Response templates for en/hi/ta/kn/te/ml covering confirmations, clarifications, task readouts, summaries and errors. Proper nouns and measurements stay as spoken. If `GEMINI_API_KEY` is set, *phrasing only* can be polished, but facts are always filled in from the template data.

#### [NEW] `src/app/api/chat/route.ts`, `api/orders`, `api/members`, `api/session`, `api/health`, `api/messages`
`/api/health` returns `{ sarvam: boolean, gemini: boolean }` so the UI can show the "key not set" badges.

---

### 6. UI — `src/app/`, `src/components/`

Mobile-first (designed at 390 px, centred column on desktop), messaging-app look with saffron/indigo artisan colours and large touch targets.

- **`/` Who's speaking?** Workshop cards (trade icon) → member avatars (Leader badge) → language picker. The choice is stored in localStorage and the session resumes on return.
- **Chat screen** (`ChatScreen.tsx`)
  - Header: workshop, member, role badge, language chip (voice-switchable), hands-free toggle, engine badges (Sarvam/Browser STT+TTS, Gemini/Rules).
  - Message list with persisted history: `UserBubble` (transcript, confidence meter, engine tag, ✏️ edit & resend), `AssistantBubble` (auto-speaks, 🔊 replay), `JobCard` (draft/saved, measurements table with units, assignments, status pills, large ✅ Save / ✏️ Edit / ✖️ Cancel buttons as touch fallback), `TaskListCard`, `SummaryCard` (stat tiles + per-worker bars), `ClarifyCard` (option chips).
  - Bottom: **big mic button** with live level ring, interim live transcript, "listening / thinking / speaking" state, hands-free auto-loop; ⌨️ text toggle (collapsed by default); retry on failed recording.
- **Orders drawer**: voice-searchable history (say "show Meera's orders" or type), filter by status, order detail with task timeline.
- **Team drawer**: worker-wise assignments and status counts.
- **Settings**: voice enrollment, hands-free/wake word, default measurement unit, engine status ("SARVAM_API_KEY not set — using browser speech recognition and voices"), TTS voice/speaker picker when Sarvam is enabled, reset demo data.
- **Demo Journey** (button in the header menu): a guided script that switches personas and plays sample utterances step by step, so the whole flow can be shown without a mic: *Leader creates an order by voice → assigns work → Worker asks "what's next for me?" → Worker reports progress → Leader asks for the weekly summary*. There's one script per trade, including mixed-language examples.

---

### 7. Tests — `tests/`

#### [NEW] `ruleParser.test.ts`
Covers the spec's sample utterances and their multilingual variants:
- "New kurta for Meera, 38 chest, 42 length, ready by Thursday. Give cutting to Ramesh and stitching to Imran."
- "Create a new dining table order for Ravi, six seats, teak wood, delivery next Friday. Assign cutting to Kumar and polishing to Suresh."
- "Ravi oda table-ku teak wood use panni Friday delivery"
- "Assign the first-floor painting to Meena's team for tomorrow."
- "The dining table cutting is complete. Polishing is still pending."
- Hindi/Tamil/Kannada/Telugu/Malayalam versions of "what's my work today?"

#### [NEW] `dialogue.test.ts`
Uses an in-memory SQLite DB and checks that:
- nothing is written before confirmation
- a bare number triggers the unit question
- an ambiguous order triggers "which one?"
- low confidence triggers a re-prompt
- an unknown worker name triggers clarification
- summaries match the seeded counts
- a correction during confirmation patches the draft

#### [NEW] `dates.test.ts`
Covers relative date resolution with a fixed clock.

---

## Verification Plan

### Automated
```bash
npm ci && npm run lint && npm run typecheck && npm test   # vitest unit + dialogue tests
docker compose up -d --build                               # no .env present
curl -fsS localhost:3000 | grep -q "Karigan"               # main screen, not default page
curl -fsS localhost:3000/api/health                        # {"sarvam":false,"gemini":false}
# scripted API journey: create → confirm → worker query → progress → summary
node scripts/smoke-journey.mjs
docker compose restart && node scripts/check-persistence.mjs   # records + chat survive restart
# With SARVAM_API_KEY in .env (key never echoed):
npm run sarvam:stt                                         # first-call script: STT on bundled sample
node scripts/sarvam-roundtrip.mjs                          # Bulbul TTS (ta/hi/en) → Saaras STT → compare text
git ls-files | grep -x .env && echo "LEAK" || echo ".env not tracked"
docker run --rm karigan-karigan ls -a /app | grep -q '^.env$' && echo "LEAK" || echo ".env not in image"
```
Unit tests mock the Sarvam client, so they don't need a key.

### Browser verification (by me, with screenshots in the walkthrough)
Playwright/Chromium at a 390×844 viewport:
- persona picker
- the full Demo Journey for tailoring and carpentry
- job card confirm flow
- clarification chips
- worker task readout
- summary card
- "key not set" badges
- text fallback

### Manual (for you)
1. `docker compose up --build`, then open `http://localhost:3000` in Chrome.
2. Choose *Sri Murugan Tailors → Murugan (Leader) → Tamil*, enroll your voice, turn on hands-free and say the kurta order. Check the read-back and say "aamaa" to save.
3. Switch to *Ramesh*, ask "enakku adutha velai enna?", then say "cutting mudinjidhu".
4. Switch back to Murugan and say "indha vaara summary sollu".
5. Optional: put your `SARVAM_API_KEY` (and optionally `GEMINI_API_KEY`) in `.env`, restart, and repeat in a noisy setting.

---

## Setup done so far (Sarvam onboarding)

| Step | Status |
|---|---|
| API choice | Saaras v4 STT (`codemix`) + Bulbul TTS, **JavaScript** (`sarvamai` npm), first call = STT |
| SDK | `npm install sarvamai` done (v1.1.x) in [package.json](../package.json) |
| Key file | [.env](../.env) created with `SARVAM_API_KEY=` placeholder. `.env` is in [.gitignore](../.gitignore) (verified with `git check-ignore`) |
| First call | [sarvam-first-call.mjs](../scripts/sarvam-first-call.mjs). Reads the key only from the environment (`node --env-file-if-exists=.env`), transcribes `scripts/samples/kurta-order-en.wav` with `saaras:v4` / `codemix` / auto-language / keyterms, and prints the transcript + detected language. Already tested for the case where the key isn't set. **Waiting for your key** for the live run. |
