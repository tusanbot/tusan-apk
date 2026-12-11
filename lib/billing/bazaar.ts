import { Capacitor, registerPlugin } from "@capacitor/core";

export interface BazaarPurchase {
  orderId: string;
  purchaseToken: string;
  payload: string;
  packageName: string;
  purchaseState: string;
  purchaseTime: number;
  productId: string;
  originalJson: string;
  dataSignature: string;
}

export interface BazaarBillingStatus {
  configured: boolean;
  installed: boolean;
  connected: boolean;
  error?: string | null;
}

interface NativeBazaarBilling {
  getStatus(): Promise<BazaarBillingStatus>;
  subscribe(options: { productId: string; payload: string }): Promise<BazaarPurchase>;
  getSubscriptions(): Promise<{ purchases: BazaarPurchase[] }>;
}

const NativeBazaarBilling = registerPlugin<NativeBazaarBilling>("TosanBazaarBilling");

export const isNativeAndroid = () =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

export async function getBazaarBillingStatus(): Promise<BazaarBillingStatus> {
  if (!isNativeAndroid()) {
    return { configured: false, installed: false, connected: false, error: "این قابلیت فقط در نسخه اندروید فعال است." };
  }
  return NativeBazaarBilling.getStatus();
}

/** A native receipt is not an entitlement. Verify it on the trusted server before unlocking Plus. */
export async function purchaseBazaarSubscription(productId: string, payload: string): Promise<BazaarPurchase> {
  if (!isNativeAndroid()) throw new Error("پرداخت بازار فقط در نسخه اندروید در دسترس است.");
  return NativeBazaarBilling.subscribe({ productId, payload });
}

/** Returns locally owned Bazaar subscriptions for server-side reconciliation. */
export async function restoreBazaarSubscriptions(): Promise<BazaarPurchase[]> {
  if (!isNativeAndroid()) return [];
  const result = await NativeBazaarBilling.getSubscriptions();
  return result.purchases ?? [];
}
