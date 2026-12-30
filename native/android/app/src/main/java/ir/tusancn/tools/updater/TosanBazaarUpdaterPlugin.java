package ir.tusancn.tools.updater;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.farsitel.bazaar.updater.AutoUpdateState;
import com.farsitel.bazaar.updater.BazaarAutoUpdater;
import com.farsitel.bazaar.updater.BazaarUpdater;

@CapacitorPlugin(name = "TosanBazaarUpdater")
public class TosanBazaarUpdaterPlugin extends Plugin {
    private static final String BAZAAR_PACKAGE = "com.farsitel.bazaar";
    @PluginMethod
    public void getNewVersionState(PluginCall call) {
        if (!isBazaarInstalled()) { call.resolve(stateResult("UNKNOWN", "کافه‌بازار روی این دستگاه نصب نیست.")); return; }
        try {
            BazaarUpdater.getNewVersionState(getActivity(), result -> {
                Throwable error = result.getError();
                call.resolve(stateResult(result.getState().name(), error == null ? null : safeMessage(error)));
            });
        } catch (Exception error) { call.resolve(stateResult("UNKNOWN", safeMessage(error))); }
    }
    @PluginMethod
    public void getAutoUpdateState(PluginCall call) {
        if (!isBazaarInstalled()) { call.resolve(stateResult("NOT_SUPPORTED", "کافه‌بازار روی این دستگاه نصب نیست.")); return; }
        try {
            BazaarAutoUpdater.getLastAutoUpdateState(getActivity(), result -> {
                Throwable error = result.getError();
                AutoUpdateState state = result.getState();
                call.resolve(stateResult(state.name(), error == null ? null : safeMessage(error)));
            });
        } catch (Exception error) { call.resolve(stateResult("NOT_SUPPORTED", safeMessage(error))); }
    }
    @PluginMethod
    public void updateApplication(PluginCall call) {
        try { BazaarUpdater.updateApplication(getActivity()); call.resolve(); }
        catch (Exception error) { call.reject("باز کردن صفحه به‌روزرسانی بازار ممکن نشد: " + safeMessage(error), "BAZAAR_UPDATE_UNAVAILABLE", error); }
    }
    @PluginMethod
    public void enableAutoUpdate(PluginCall call) {
        if (!isBazaarInstalled()) { call.reject("برای فعال‌سازی به‌روزرسانی خودکار، ابتدا کافه‌بازار را نصب کنید.", "BAZAAR_NOT_INSTALLED"); return; }
        try { BazaarAutoUpdater.enableAutoUpdate(getActivity()); call.resolve(); }
        catch (Exception error) { call.reject("باز کردن تنظیمات به‌روزرسانی خودکار بازار ممکن نشد: " + safeMessage(error), "AUTO_UPDATE_UNAVAILABLE", error); }
    }
    @PluginMethod
    public void installDownloadedUpdate(PluginCall call) {
        if (!isBazaarInstalled()) { call.reject("کافه‌بازار روی این دستگاه نصب نیست.", "BAZAAR_NOT_INSTALLED"); return; }
        try {
            BazaarUpdater.installDownloadedUpdate(getActivity(), result -> {
                if (result.isSuccess()) {
                    JSObject response = new JSObject();
                    response.put("opened", true);
                    response.put("message", "درخواست نصب نسخه دانلودشده به بازار ارسال شد.");
                    call.resolve(response);
                } else {
                    Throwable error = result.getError();
                    call.reject("تکمیل نصب نسخه دانلودشده ممکن نشد: " + (error == null ? "خطای نامشخص" : safeMessage(error)), "DOWNLOADED_UPDATE_INSTALL_FAILED");
                }
            });
        } catch (Exception error) { call.reject("تکمیل نصب نسخه دانلودشده ممکن نشد: " + safeMessage(error), "DOWNLOADED_UPDATE_INSTALL_FAILED", error); }
    }
    private boolean isBazaarInstalled() {
        try { getContext().getPackageManager().getApplicationInfo(BAZAAR_PACKAGE, 0); return true; }
        catch (PackageManager.NameNotFoundException error) { return false; }
    }
    private JSObject stateResult(String state, String error) {
        JSObject result = new JSObject();
        result.put("state", state);
        if (error != null && !error.trim().isEmpty()) result.put("error", error);
        return result;
    }
    private String safeMessage(Throwable error) {
        String message = error == null ? null : error.getMessage();
        return message == null || message.trim().isEmpty() ? "خطای نامشخص" : message;
    }
}