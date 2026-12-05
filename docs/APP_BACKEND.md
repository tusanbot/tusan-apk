# Independent app identity and AI backend

The app is a static Next.js export used by Cloudflare Pages and Capacitor. Dynamic account and AI operations therefore live in Supabase Auth and Edge Functions, not Next.js route handlers.

## First implementation slice

- Supabase Auth owns app identities; it is not linked to tusancn.ir accounts.
- `app_profiles` stores app-only display name and preferences.
- `app_subscriptions` and `ai_usage_ledger` establish the app-owned entitlement and accounting model.
- `ai_provider_credentials` stores only AES-GCM ciphertext and nonce. Client roles have no grants; the service role is used only inside the Edge Function.
- `ai-gateway` supports personal Groq keys, key validation, model discovery, chat completions, and usage recording.
- Image, video, audio generation providers remain separate integrations; Groq is used only for text/chat in this phase.

## Edge Function secrets

Configure these secrets on the independent app Supabase project:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `AI_KEY_ENCRYPTION_SECRET` — a high-entropy secret, at least 32 random bytes.

Do not put the service role key, encryption secret, or Groq provider keys in `NEXT_PUBLIC_*`, app source, GitHub, or the APK.

## Deploy

1. Create/select the dedicated Supabase project for this app.
2. Apply the SQL migration in `supabase/migrations`.
3. In the Supabase Data API settings, expose the `public` schema so the app profile and subscription tables can be reached. The credential table remains protected by revoked client grants and RLS.
4. Set the Edge Function secrets.
5. Deploy `supabase/functions/ai-gateway/index.ts` with JWT verification enabled.
6. Configure only the public project URL and publishable/anon key in the app client as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Never add the service-role key or encryption secret to app build variables.

## Deliberate limitations

- The first release uses BYOK (personal Groq key). The shared app credit path is represented in the subscription and usage schema but is not enabled yet.
- Provider credentials are encrypted at rest with AES-GCM. Rotating `AI_KEY_ENCRYPTION_SECRET` requires a planned re-encryption migration; do not rotate it casually.
- The function currently records token usage for BYOK requests; no shared-credit deduction or paid entitlement enforcement is enabled.
- The frontend sign-in/profile screens and Capacitor secure session storage are the next implementation slice.
