# Security hardening notes

## Database privileges

The migration `20261211192220_tighten_public_client_privileges_and_rpc_defaults` removes non-Data-API table privileges from `anon` and `authenticated`, removes anonymous access to `tool_operation_history`, restricts the internal `rls_auto_enable()` handler, and makes future objects created by `postgres` private by default. Existing application CRUD grants and row-level policies are preserved.

Supabase does not allow the project database owner to alter the internal `supabase_admin` default privileges. Those defaults are managed by Supabase and apply to objects created by that internal role, primarily extension-managed objects.

## Native authentication storage

Android Supabase sessions are stored through `capacitor-secure-storage-plugin`, which encrypts values using Android Keystore-backed storage. Existing sessions in Capacitor Preferences are migrated only after the encrypted write succeeds. A secure-storage decryption or key error fails closed; it never falls back to plaintext. The Android installer sets `android:allowBackup="false"` so device-bound encrypted preferences are not restored without their Keystore key.

## AI Gateway protections

The deployed `ai-gateway` requires JWT authentication, caps JSON request bodies at 1 MiB and multipart bodies at 26 MiB, and applies atomic per-user minute limits:
- Multipart uploads: 6 per minute.
- Chat, speech, and transcription operations: 12 per minute.
- Credential validation operations: 5 per minute.
- Other actions: 30 per minute.

Rate-limit state is held in a service-role-only table and cannot be read or changed by client roles.

## Remaining dashboard action

Leaked-password protection is available only on Supabase Pro and above. This organization is currently on the Free plan, so the control cannot be enabled unless the plan is upgraded. After an upgrade, enable it in Supabase Dashboard under **Authentication → Security and Protection**. The project security advisor currently reports this option as disabled. This setting is managed by Supabase Auth and is not changed by SQL migrations.
