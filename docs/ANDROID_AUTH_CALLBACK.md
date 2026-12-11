# Android authentication callback

The Android app uses the custom callback URI:

`ir.tusancn.tools://auth/callback`

Before testing email confirmation or password recovery on a deployed Supabase project, add this exact URI to **Authentication → URL Configuration → Redirect URLs** in the Supabase Dashboard. This repository change configures Android intent routing; it cannot change the hosted project's dashboard allowlist.

The Android build installer adds a browsable VIEW intent filter for this URI. At runtime, Capacitor's `appUrlOpen` listener (and `getLaunchUrl` for cold starts) passes the callback URL to `supabase.auth.exchangeCodeForSession`. The PKCE verifier therefore stays in the app's native Preferences storage instead of being stranded in an external browser's separate storage.

## Verification

1. Confirm the redirect URI is allowlisted in the hosted Supabase project.
2. Install a newly built Android APK and sign in.
3. Request a signup confirmation or password recovery email.
4. Open the email link on the same Android device. Android should open the Tosan app.
5. Confirm the app processes the callback and emits the expected auth state; for recovery, the password update screen should appear.
6. Repeat with the app fully closed to verify the cold-start callback path.
7. Confirm a normal app relaunch still restores the session.

A successful CI build verifies compilation and packaging only. It does not verify the hosted redirect allowlist, email delivery, Android link dispatch, or end-to-end session restoration on a device.
