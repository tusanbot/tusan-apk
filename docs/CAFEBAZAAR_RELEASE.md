# Cafe Bazaar release integration

## Current Android identity

- Application ID: `ir.tusancn.tools`
- Native billing SDK: Cafe Bazaar Poolakey `2.3.0`
- Native bridge: `TosanBazaarBilling`
- Product type: Bazaar subscription products

## GitHub Actions configuration

**Release sequencing:** Bazaar provides the app-specific RSA public key only after the app has been uploaded/published in the developer panel. Therefore, do not block the first signed submission build on this key. Build and submit the initial release with the billing bridge unconfigured (fail-closed); after Bazaar provides the key, add it as a repository Actions variable and build a follow-up update with billing verification configured.

After the key is issued, add the RSA **public** key shown in the Cafe Bazaar developer panel as a repository Actions variable:

- Name: `BAZAAR_RSA_PUBLIC_KEY`
- Value: the public RSA key from the Bazaar in-app billing settings

This is a public verification key, not the app signing keystore and not a private secret. The Android workflow passes it to the build script, which embeds it in native BuildConfig so Poolakey can verify purchase signatures locally. Add the same value as a Supabase Edge Function secret named `BAZAAR_RSA_PUBLIC_KEY`; the server uses it to verify the exact `originalJson` bytes with `SHA1withRSA`, matching Poolakey's verifier. If the GitHub variable is missing, the app still builds, but the billing bridge reports `configured: false` and refuses purchases. If the Supabase secret is missing, server receipt verification fails closed.

Do not put the Android release keystore, keystore password, or private keys in this variable.

The server also uses the Cafe Bazaar Developer API to verify that the subscription is currently valid (not merely that an old purchase receipt was once signed). Create/authorize an API client in the Bazaar developer panel, then add these Supabase Edge Function secrets:

- `BAZAAR_CLIENT_ID`
- `BAZAAR_CLIENT_SECRET`
- `BAZAAR_REFRESH_TOKEN`

The function refreshes its short-lived access token server-side and checks the subscription's `validUntilTimestampMsec` and `autoRenewing` values before activating or extending Plus. These credentials must never be embedded in the Android app or committed to Git.

## Bazaar developer panel setup

Create four subscription SKUs with these exact product IDs before enabling checkout:

- `tosan_plus_1m` — one month
- `tosan_plus_3m` — three months
- `tosan_plus_6m` — six months
- `tosan_plus_12m` — twelve months

The Bazaar app package must match `ir.tusancn.tools`. Configure product title, description, duration and price in the Bazaar panel. Do not enable checkout in Supabase until those SKUs and the server-side receipt verifier are ready.

Product IDs above are the agreed integration identifiers for the app. They are not created automatically: the matching subscription products must first be added in the Bazaar developer panel.

## Native bridge methods

- `getStatus()`: reports whether the public key is configured, Bazaar is installed and billing is connected.
- `subscribe({ productId, payload })`: opens Bazaar's subscription purchase UI and returns signed receipt fields.
- `getSubscriptions()`: queries subscriptions owned by the current Bazaar account for restore/reconciliation.

A successful native callback is **not** sufficient to grant Tosan Plus. The receipt must be verified by a trusted server, the purchase token must be checked for replay, and the matching Supabase order must be completed idempotently. The client must never write subscription entitlements directly.

## Production Supabase state verified on 2026-12-19

- The `add_cafebazaar_subscription_billing` migration is recorded as applied (history version `20261212132859`).
- The idempotent quota, device-registration, email-domain allowlist, and media/document quota migrations are already applied to the connected production project. The email-domain migration is recorded in migration history as `20261219101447_restrict_signup_email_domains`; its trigger and 29 seeded domains (23 foreign and 6 Iranian) were verified.
- The email-domain trigger is active. Supabase Auth email confirmation was separately confirmed enabled by the project owner. The database allowlist is authoritative; domain allowlisting itself does not prove mailbox ownership.
- The phase-two migration `20261213140000_lock_down_legacy_quota_rpcs_after_client_rollout.sql` is intentionally **not applied**. Keep legacy quota RPC grants during the compatibility window for older installed clients; apply phase two only after the new client rollout and old-client support window end.
- `checkout_enabled` remains `false` for all four subscription periods. No live purchase flow is enabled.
- The GitHub Actions variable `BAZAAR_RSA_PUBLIC_KEY` is intentionally pending until Bazaar issues the app-specific key after the initial app submission/publication. The four Supabase Bazaar secrets also remain unverified. The first signed submission build can proceed without the RSA key; the billing bridge must remain unconfigured and fail-closed until the key is added and a follow-up build is produced. Do not describe Bazaar checkout as ready.

## Release sequence and requirements before real checkout

### Initial submission (before the RSA key is issued)

1. Finish the release-readiness review and confirm the app identity, listing assets, privacy disclosures, and signing identity.
2. Build the first signed APK/AAB from the approved `main` branch using the existing Android keystore secrets. The RSA key is not a prerequisite for this first build; the native billing bridge must remain unconfigured and purchases must fail closed.
3. Upload the initial build to the Bazaar developer panel and complete the required submission/publication steps.
4. Obtain the app-specific RSA public key from Bazaar after it becomes available.

### Follow-up build and checkout enablement

5. Configure the GitHub Actions variable `BAZAAR_RSA_PUBLIC_KEY` and set the matching Supabase Edge Function secret. Configure `BAZAAR_CLIENT_ID`, `BAZAAR_CLIENT_SECRET`, and `BAZAAR_REFRESH_TOKEN` from the authorized Developer API client.
6. Create and confirm the four SKUs in the Bazaar panel.
7. Migration `add_cafebazaar_subscription_billing` is already recorded as applied on the connected `Tools android` Supabase project (`jpetkaqdiqczhflzdmsj`; migration history version `20261212132859`). It maps the four SKUs and adds unique purchase-token protection while keeping checkout disabled. Do not apply it again; re-check migration history before any future rollout.
8. The authenticated `bazaar-payment` Edge Function is deployed and ACTIVE as version 2 with `verify_jwt = true`. On 2026-12-19, the deployed source was compared with `supabase/functions/bazaar-payment/index.ts` on this branch: both were 19,423 characters and matched exactly. The deployed version includes the three client-required fixes: (a) restore treats receipts belonging to another Tosan account as a non-match instead of aborting the entire restore; (b) refresh can find locally expired subscriptions so a later Bazaar renewal can reactivate them; and (c) refresh returns `autoRenewing`. Do not redeploy this function unless its source changes. The function verifies signed purchase payloads, package, SKU and account-bound orders, validates live subscription expiry with the Developer API, then calls service-role-only idempotent activation/renewal/refund RPCs. Presence of `BAZAAR_RSA_PUBLIC_KEY`, `BAZAAR_CLIENT_ID`, `BAZAAR_CLIENT_SECRET`, and `BAZAAR_REFRESH_TOKEN` in Supabase secrets has not been verified; check presence without exposing values before checkout.
9. The subscription screen is already connected to the native Poolakey bridge on Android; browser checkout continues to use Zarinpal. No duplicate integration work is needed.
10. The four `subscription_periods` rows have the expected product IDs and prices (1m: 1,000,000 IRR; 3m: 2,840,000 IRR; 6m: 5,410,000 IRR; 12m: 10,000,000 IRR). All four were confirmed with `checkout_enabled = false` in the connected Supabase project. Keep checkout disabled until the Bazaar SKUs, public RSA key, Developer API credentials, and end-to-end purchase/restore tests are verified and explicitly approved.
11. Configure periodic subscription reconciliation before launch, then test purchase, cancellation, restore, auto-renewal, expiry, refund and duplicate receipt handling on a device with Bazaar installed.
12. After configuring the RSA key and Developer API credentials, build and sign the follow-up release using the existing Android keystore secrets; then complete purchase, restore, renewal, expiry and refund tests before explicitly enabling checkout.
