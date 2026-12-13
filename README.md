# Karigan — Voice-First Work Assistant for Artisans

Karigan is a mobile-first PWA and multilingual voice assistant for Indian artisan workshops (Tailoring, Carpentry, Masonry, Painting, Decoration). Master artisans and workers speak in **Tamil, Hindi, English, Kannada, Telugu, or Malayalam** (including code-mixed Tanglish/Hinglish) to create orders, assign tasks, check their next job, update progress, notify customers on WhatsApp, and hear daily/weekly summaries.

Every voice write operation follows a strict **read-back → spoken confirmation → save** flow backed by deterministic database queries — the AI never invents facts or mutates records without confirmation.

## Quick Start

### 1. Local Development (Try Demo Sandbox Works Immediately)

```bash
npm ci
npm run dev
```

Open `http://localhost:3000` and click **Try Demo (No Sign-Up)** to explore 5 seeded workshops in an isolated sandbox.

### 2. Docker Compose

```bash
docker compose up --build
```

Open `http://localhost:3005` in Chrome, Edge, or Safari.

## Production Setup (Public Self-Serve Beta)

Copy `.env.example` to `.env` and configure:

1. **Supabase (Managed PostgreSQL + Phone OTP Auth)**:
   - Run `supabase/migrations/0001_init.sql` in your Supabase project SQL Editor (or via `supabase db push`).
   - Enable **Phone** auth provider in Supabase Auth (with your SMS/WhatsApp provider such as MSG91/Twilio).
   - Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`), and `SUPABASE_SECRET_KEY` (`sb_secret_...`).
2. **Sarvam AI (Speech-to-Text + Text-to-Speech)**:
   - Set `SARVAM_API_KEY` (`saaras:v4` codemix STT + `bulbul:v3` TTS).
   - On outage or once a workshop hits its daily quota (`KARIGAN_DAILY_AI_LIMIT`, default `150`), Karigan falls back seamlessly to browser speech.
3. **Gemini (Structured Multilingual NLU)**:
   - Set `GEMINI_API_KEY` and `GEMINI_MODEL` (`gemini-flash-latest`). Falls back automatically to the built-in multilingual rule parser on timeout/outage/quota.

## Key MVP Capabilities

- **Self-Serve Onboarding & Worker Auto-Join**: Leaders sign in via Phone OTP and create their workshop; workers added by phone number in the Team drawer land directly in their workshop upon Phone OTP sign-in.
- **Role-Based Access Control (RBAC)**: Enforced server-side — only leaders create orders, assign tasks, manage team/customers, mark deliveries, or view full workshop summaries; workers view assigned tasks and update progress.
- **Full Touch CRUD + One-Tap WhatsApp Updates**: Create orders, toggle task status, mark delivered/cancelled, manage workers, and send localized `wa.me` WhatsApp status updates from the workshop's own number.
- **Isolated Try Demo Sandbox**: Unauthenticated visitors can test all 5 trades without signing up or touching production Postgres data.
- **PWA Ready**: Installable on Android/iOS phones with offline status banner and security headers.

## Verification

```bash
npm run lint
npm run typecheck
npm test
npm run build
```
