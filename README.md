# BOLO

Speak a bill, review the amounts, then see what’s pending. This is the original BOLO mobile invoice interface, including New bill, Follow up, and the central Talk to BOLO mic.

## Judge setup

Run `docker compose up` from the repo root and open http://localhost:8080 in Chrome on that computer. No .env, sign-in, or API key is needed to open the dashboard. The first build needs internet for container images and dependencies.

The judge workspace is a local demonstration: use fictional names. You can open New bill, speak or type, review the bill, save it, and reopen it in the same browser. Chrome speech input may require microphone permission and internet. Select the language before speaking. If the device does not support speech, use the editable transcript or the example button. This local mode is not connected to the hosted account. Live Gemini, Google login, WhatsApp sharing, payment actions and the real cloud ledger are not enabled in the key-free build.

## Hosted mode

The existing Bolt deployment and its configured voice stack are unchanged. To use the hosted configuration when building the app locally, provide `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the public client key only). Configure `GEMINI_API_KEY` and optional `GEMINI_MODEL` / `GEMINI_TTS_MODEL` on the server only. The optional provider fallback uses `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL`. Supabase Edge Functions receive `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the host. See BOLT_IMPORT.md. Never commit values or supply real secrets to the judge Docker image.

The existing Bolt app is the project baseline. The submission packaging adds a local sample workspace behind the original UI and Docker startup, not a replacement interface.
