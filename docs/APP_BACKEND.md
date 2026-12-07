# Independent app identity and AI backend

The app is a static Next.js export used by Cloudflare Pages and Capacitor. Dynamic account and AI operations therefore live in Supabase Auth and Edge Functions, not Next.js route handlers.

## First implementation slice

- Supabase Auth owns app identities; it is not linked to tusancn.ir accounts.
- `app_profiles` stores app-only display name and preferences.
- `app_subscriptions` and `ai_usage_ledger` establish the app-owned entitlement and accounting model.
- `ai_provider_credentials` stores only AES-GCM ciphertext and nonce. Client roles have no grants; the service role is used only inside the Edge Function.
- The active provider constraint permits only `groq` and `ditfa`; the retired Azure Speech migration remains in history, followed by `20261207193518_remove_azure_speech_provider.sql`.
- `ai-gateway` supports personal Groq keys, key validation, model discovery, chat completions, and usage recording.
- Ditfa BYOK is the only active provider for Persian speech-to-text and text-to-speech. The user supplies an `sk-dp-` API key; the gateway validates it against `GET https://gateway.ditfa.com/v1/models` and stores it as AES-GCM ciphertext. STT uses `ditfa/fa-stt-v1` at `/audio/transcriptions` (WAV, MP3, M4A, OGG, WEBM or FLAC; maximum 25 MB and 2 minutes). TTS uses `ditfa/fa-tts-v1` at `/audio/speech`, with the `default` voice and MP3 output (maximum 4,096 characters per request). Actual account/model availability and quotas are controlled by Ditfa.
- Image, video, audio generation providers remain separate integrations; Groq is used only for text/chat in this phase.

## Edge Function secrets

Project currently connected: `jpetkaqdiqczhflzdmsj` (`Tools android`). Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to hosted Edge Functions in compatible projects; verify these in the function environment if the gateway reports a missing configuration. The one app-specific secret that must be added manually is:

- `AI_KEY_ENCRYPTION_SECRET` — at least 32 cryptographically random bytes. Generate locally with `openssl rand -base64 32` and add it under **Project Dashboard → Edge Functions → Secrets**. Never commit it or send it in chat.

The app client uses the project's public URL and publishable key. These are safe for the client when RLS is enabled.

Do not put the service role key, encryption secret, or Groq provider keys in `NEXT_PUBLIC_*`, app source, GitHub, or the APK.

## Deploy

1. Create/select the dedicated Supabase project for this app.
2. Apply the SQL migration in `supabase/migrations`.
3. In the Supabase Data API settings, expose the `public` schema so the app profile and subscription tables can be reached. The credential table remains protected by revoked client grants and RLS.
4. Add `AI_KEY_ENCRYPTION_SECRET` under **Edge Functions → Secrets**. Supabase supplies its platform environment variables to hosted functions.
5. Deploy `supabase/functions/ai-gateway/index.ts` with JWT verification enabled.
6. Configure only the public project URL and publishable/anon key in the app client as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Never add the service-role key or encryption secret to app build variables.

## Deliberate limitations

- The first release uses BYOK (personal Groq and Ditfa credentials). The shared app credit path is represented in the subscription and usage schema but is not enabled yet.
- Provider credentials are encrypted at rest with AES-GCM. Rotating `AI_KEY_ENCRYPTION_SECRET` requires a planned re-encryption migration; do not rotate it casually.
- The function currently records token usage for BYOK requests; no shared-credit deduction or paid entitlement enforcement is enabled.
- The current browser client persists its Supabase session in `sessionStorage`; this is not equivalent to encrypted native secure storage. Review Capacitor-native secure storage before treating the session as protected at rest.

## Automated quality gates

The `preview` branch is checked with Node.js 22, dependency installation, `npm run typecheck`, and a production static export build. The Cloudflare Preview deployment workflow runs separately after a successful push.

- The current preview catalog exposes 33 active tools; image, video, and music generation studios remain hidden until suitable providers are configured.


## Subscription foundation (Tosan Plus)

- The app has two plan codes: `free` (رایگان) and `plus` (توسن پلاس). Tosan Plus is offered in 1, 3, 6, and 12 month periods.
- `subscription_plans` stores plan names and entitlement JSON. `subscription_periods` stores the four duration options. Prices are intentionally unset and checkout is disabled until the payment provider and commercial prices are selected.
- `app_subscriptions` tracks the active plan, period, cancellation-at-period-end flag, provider references, and validity window. Client roles can read only their own subscription; subscription mutations must be performed by trusted server-side code.
- `tool_access_rules` is the central per-feature policy table. `consume_tool_usage(feature_code)` atomically checks access and increments the usage counter using server-owned limits; limits are never accepted from the client. No tool-specific quotas are enabled until the product limits are decided.
- `get_my_entitlements()` resolves the current plan and the `ads_free` entitlement. The free plan has ads enabled; Tosan Plus has ads removed. Ad placements must consult this server-resolved entitlement rather than a client preference.
- `app_usage_counters` and `app_usage_events` provide quota accounting and an audit trail.
- `subscription_orders` and `subscription_payment_events` establish the payment ledger with per-user idempotency and unique provider event IDs. Payment events and order writes are service-role only. No gateway is configured and no client callback can activate a paid subscription.
- Payment provider adapters must verify server-to-server payment status, handle duplicate webhook events idempotently, and activate or extend subscriptions only after verification. Never unlock Tosan Plus from a redirect URL or client-supplied success flag.
