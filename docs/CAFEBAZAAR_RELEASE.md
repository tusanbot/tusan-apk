# Cafe Bazaar release integration

## Current Android identity

- Application ID: \`ir.tusancn.tools\`
- Native billing SDK: Cafe Bazaar Poolakey \`2.3.0\`
- Native bridge: \`TosanBazaarBilling\`
- Product type: Bazaar subscription products

## GitHub Actions configuration

Add the RSA **public** key shown in the Cafe Bazaar developer panel as a repository Actions variable:

- Name: \`BAZAAR_RSA_PUBLIC_KEY\`
- Value: the public RSA key from the Bazaar in-app billing settings

This is a public verification key, not the app signing keystore and not a private secret. The Android workflow passes it to the build script, which embeds it in native BuildConfig so Poolakey can verify purchase signatures locally. If the variable is missing, the app still builds, but the billing bridge reports \`configured: false\` and refuses purchases.

Do not put the Android release keystore, keystore password, or private keys in this variable.

## Bazaar developer panel setup

Create four subscription SKUs with these exact product IDs before enabling checkout:

- \`tosan_plus_1m\` — one month
- \`tosan_plus_3m\` — three months
- \`tosan_plus_6m\` — six months
- \`tosan_plus_12m\` — twelve months

The Bazaar app package must match \`ir.tusancn.tools\`. Configure product title, description, duration and price in the Bazaar panel. Do not enable checkout in Supabase until those SKUs and the server-side receipt verifier are ready.

Product IDs above are the agreed integration identifiers for the app. They are not created automatically: the matching subscription products must first be added in the Bazaar developer panel.

## Native bridge methods

- \`getStatus()\`: reports whether the public key is configured, Bazaar is installed and billing is connected.
- \`subscribe({ productId, payload })\`: opens Bazaar's subscription purchase UI and returns signed receipt fields.
- \`getSubscriptions()\`: queries subscriptions owned by the current Bazaar account for restore/reconciliation.

A successful native callback is **not** sufficient to grant Tosan Plus. The receipt must be verified by a trusted server, the purchase token must be checked for replay, and the matching Supabase order must be completed idempotently. The client must never write subscription entitlements directly.

## Still required before real checkout

1. Configure the Bazaar public key variable.
2. Create and confirm the four SKUs in the Bazaar panel.
3. Implement a Supabase Edge Function that verifies the Bazaar receipt/signature and binds it to the authenticated Tosan account.
4. Add idempotent Bazaar order/event handling and subscription activation in Supabase.
5. Connect the subscription screen to the native bridge only in the Bazaar Android flavor.
6. Test purchase, cancellation, restore, refund/expiry and duplicate receipt handling on a device with Bazaar installed.
7. Build and sign the final release using the existing Android keystore secrets.
