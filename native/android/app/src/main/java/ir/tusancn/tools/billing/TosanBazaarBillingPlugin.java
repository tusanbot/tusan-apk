package ir.tusancn.tools.billing;

import android.content.pm.PackageManager;
import androidx.activity.ComponentActivity;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import ir.tusancn.tools.BuildConfig;
import ir.cafebazaar.poolakey.Connection;
import ir.cafebazaar.poolakey.Payment;
import ir.cafebazaar.poolakey.config.PaymentConfiguration;
import ir.cafebazaar.poolakey.config.SecurityCheck;
import ir.cafebazaar.poolakey.entity.PurchaseInfo;
import ir.cafebazaar.poolakey.entity.PurchaseState;
import ir.cafebazaar.poolakey.request.PurchaseRequest;
import kotlin.Unit;

@CapacitorPlugin(name = "TosanBazaarBilling")
public class TosanBazaarBillingPlugin extends Plugin {
    private static final String BAZAAR_PACKAGE = "com.farsitel.bazaar";
    private Payment payment;
    private Connection connection;
    private volatile boolean connected = false;
    private volatile String connectionError = null;

    @Override
    public void load() {
        String publicKey = BuildConfig.BAZAAR_RSA_PUBLIC_KEY;
        if (publicKey == null || publicKey.trim().isEmpty()) {
            connectionError = "کلید عمومی پرداخت بازار هنوز در تنظیمات ساخت ثبت نشده است.";
            return;
        }
        try {
            PaymentConfiguration configuration =
                new PaymentConfiguration(new SecurityCheck.Enable(publicKey.trim()));
            payment = new Payment(getContext(), configuration);
            connection = payment.connect(callback -> {
                callback.connectionSucceed(() -> {
                    connected = true;
                    connectionError = null;
                    return Unit.INSTANCE;
                });
                callback.connectionFailed(error -> {
                    connected = false;
                    connectionError = error.getMessage();
                    return Unit.INSTANCE;
                });
                callback.disconnected(() -> {
                    connected = false;
                    connectionError = "ارتباط با سرویس پرداخت بازار قطع شد.";
                    return Unit.INSTANCE;
                });
                return Unit.INSTANCE;
            });
        } catch (Exception error) {
            connected = false;
            connectionError = error.getMessage();
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("configured", BuildConfig.BAZAAR_RSA_PUBLIC_KEY != null
            && !BuildConfig.BAZAAR_RSA_PUBLIC_KEY.trim().isEmpty());
        result.put("installed", isBazaarInstalled());
        result.put("connected", connected);
        result.put("error", connectionError);
        call.resolve(result);
    }

    @PluginMethod
    public void subscribe(PluginCall call) {
        String productId = call.getString("productId");
        String payload = call.getString("payload", "");
        if (productId == null || !productId.matches("[a-zA-Z0-9._-]{3,100}")) {
            call.reject("شناسه محصول بازار معتبر نیست.", "INVALID_PRODUCT_ID");
            return;
        }
        if (payment == null || !connected) {
            call.reject(connectionError != null ? connectionError : "ارتباط با بازار برقرار نیست.",
                "BAZAAR_NOT_CONNECTED");
            return;
        }
        if (!(getActivity() instanceof ComponentActivity)) {
            call.reject("محیط اندروید برای شروع پرداخت آماده نیست.", "ACTIVITY_UNAVAILABLE");
            return;
        }
        try {
            payment.subscribeProduct(
                ((ComponentActivity) getActivity()).getActivityResultRegistry(),
                new PurchaseRequest(productId, payload, null),
                callback -> {
                    callback.purchaseSucceed(purchase -> {
                        call.resolve(toPurchaseJson(purchase));
                        return Unit.INSTANCE;
                    });
                    callback.purchaseCanceled(() -> {
                        call.reject("پرداخت توسط کاربر لغو شد.", "PURCHASE_CANCELLED");
                        return Unit.INSTANCE;
                    });
                    callback.purchaseFailed(error -> {
                        call.reject("خرید از بازار ناموفق بود: " + safeMessage(error), "PURCHASE_FAILED");
                        return Unit.INSTANCE;
                    });
                    callback.failedToBeginFlow(error -> {
                        call.reject("باز کردن صفحه پرداخت بازار ممکن نشد: " + safeMessage(error),
                            "FAILED_TO_BEGIN_FLOW");
                        return Unit.INSTANCE;
                    });
                    return Unit.INSTANCE;
                }
            );
        } catch (Exception error) {
            call.reject("شروع پرداخت بازار ناموفق بود: " + safeMessage(error), "PURCHASE_FAILED");
        }
    }

    @PluginMethod
    public void getSubscriptions(PluginCall call) {
        if (payment == null || !connected) {
            call.reject(connectionError != null ? connectionError : "ارتباط با بازار برقرار نیست.",
                "BAZAAR_NOT_CONNECTED");
            return;
        }
        payment.getSubscribedProducts(callback -> {
            callback.querySucceed(purchases -> {
                JSArray items = new JSArray();
                for (PurchaseInfo purchase : purchases) items.put(toPurchaseJson(purchase));
                JSObject result = new JSObject();
                result.put("purchases", items);
                call.resolve(result);
                return Unit.INSTANCE;
            });
            callback.queryFailed(error -> {
                call.reject("بازیابی خریدهای بازار ناموفق بود: " + safeMessage(error), "RESTORE_FAILED");
                return Unit.INSTANCE;
            });
            return Unit.INSTANCE;
        });
    }

    private boolean isBazaarInstalled() {
        try {
            getContext().getPackageManager().getApplicationInfo(BAZAAR_PACKAGE, 0);
            return true;
        } catch (PackageManager.NameNotFoundException error) {
            return false;
        }
    }

    private JSObject toPurchaseJson(PurchaseInfo purchase) {
        JSObject result = new JSObject();
        result.put("orderId", purchase.getOrderId());
        result.put("purchaseToken", purchase.getPurchaseToken());
        result.put("payload", purchase.getPayload());
        result.put("packageName", purchase.getPackageName());
        // Poolakey exposes an enum; the signed Bazaar JSON uses numeric states:
        // 0 = purchased, 1 = refunded. Keep the bridge contract numeric.
        result.put("purchaseState",
            purchase.getPurchaseState() == PurchaseState.PURCHASED ? 0 : 1);
        result.put("purchaseTime", purchase.getPurchaseTime());
        result.put("productId", purchase.getProductId());
        result.put("originalJson", purchase.getOriginalJson());
        result.put("dataSignature", purchase.getDataSignature());
        return result;
    }

    private String safeMessage(Throwable error) {
        String message = error == null ? null : error.getMessage();
        return message == null || message.trim().isEmpty() ? "خطای نامشخص" : message;
    }
}