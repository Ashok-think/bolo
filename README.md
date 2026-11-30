# BOLO: Speak an order. Know what’s owed.

BOLO is a voice-first invoice and balance notebook for owner-run tailoring shops. An owner can say an order, check the numbers, correct just the advance, then ask what a customer still owes. BOLO never sends a message or charges a customer.

## Run the judge build

Requires Docker and Docker Compose v2. From the repo root:

```sh
docker compose up
```

Open **http://localhost:8080**. The app opens directly to **Guest demo**, with no sign-in, no .env file, no API keys and no remote database. The first image build downloads dependencies. Guest invoices are stored on this browser only; use fictional names. Browser speech recognition may contact the browser vendor and need network; it is not claimed to work offline. Use a browser that supports speech recognition (try Chrome on localhost or over HTTPS) and grant microphone permission. Typed commands and the editable form work without an AI service.

### Reproduce the core flow

1. Choose Telugu and try: “రవి కి మూడు షర్ట్లు ఒక్కొక్కటి 200 రూపాయలు అడ్వాన్స్ 300”. Or choose English: “Invoice for Ravi, three shirts at 200 each, advance 300.” Review the transcript and apply it. Total ₹600, due ₹300.
2. Correct: “అడ్వాన్స్ 200, 300 కాదు” or “Change advance to 200, not 300.” The amount due becomes ₹400 without adding another line item. If the recognizer changes the words, edit the transcript; the advance input is also editable.
3. Save and reload. Open the saved invoice to verify ₹400 due. Ask “రవి బాకీ ఎంత?” (or “Balance for Ravi” for an invoice saved as Ravi). The answer comes from saved invoices on this device, not an AI estimate. A query does not change the current draft. Exact names are matched case-insensitively where applicable; different spellings remain different ledger names.

When Chrome returns alternative transcripts for one complete spoken turn, BOLO lets you compare them before applying one. For a misheard balance name, choose a saved customer instead of accepting a guessed match. Readback uses browser speech synthesis in the selected language when available. If it cannot speak in the selected language, the result remains visible. This is a guest demo, not a replacement for your bookkeeping records.

## Hosted version and optional settings

The existing Bolt/Supabase app remains separate. A Vite build with both public client settings set uses the hosted screens. Leave both unset to build the guest screen. Keep all secret values out of the repository, the browser bundle and recordings.

| Environment variable | Where | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Hosted frontend configuration | Hosted login and storage. The anonymous client key is not a service-role key. |
| `GEMINI_API_KEY` | Server only | Optional hosted AI parsing and speech output |
| `GEMINI_MODEL`, `GEMINI_TTS_MODEL` | Server only | Optional model overrides |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Server only | Optional hosted text fallback; see `BOLT_IMPORT.md` for exact deployment steps |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Hosted Edge Functions | Project config supplied by Supabase/Bolt |

Sign into the hosted app and use **Settings → Check AI** to diagnose the parsing provider, then test readback separately. The browser mic does not use the Gemini API key. Where possible, hosted parsing falls back to local rules; the guest demo deliberately makes no Gemini requests. No hosted credentials are required to review the judge build.

## What changed for this build

The October app is the existing base, not new hackathon work. This update adds a key-free startup route, browser-local guest ledger, scripted advance replacements and additions, saved-balance lookup, a speech error path that preserves the transcript, Docker packaging, and regression tests. Native speech quality and availability vary by browser, network, language and pronunciation; review before saving.

```sh
npm ci
npm run typecheck
npm test
npm run build
```
