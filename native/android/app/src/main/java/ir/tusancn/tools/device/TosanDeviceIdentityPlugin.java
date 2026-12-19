package ir.tusancn.tools.device;

import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@CapacitorPlugin(name = "TosanDeviceIdentity")
public class TosanDeviceIdentityPlugin extends Plugin {
    @PluginMethod
    public void getFingerprint(PluginCall call) {
        try {
            String androidId = Settings.Secure.getString(
                getContext().getContentResolver(), Settings.Secure.ANDROID_ID
            );
            if (androidId == null || androidId.trim().isEmpty()) {
                call.reject("شناسه امن دستگاه در دسترس نیست.", "DEVICE_ID_UNAVAILABLE");
                return;
            }

            // ANDROID_ID is scoped by Android to the app-signing key, user and device.
            // Hash it before it leaves the native layer; never expose or persist the raw value.
            String source = getContext().getPackageName() + ":" + androidId;
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(source.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte value : digest) hex.append(String.format(java.util.Locale.ROOT, "%02x", value));

            JSObject result = new JSObject();
            result.put("fingerprintHash", hex.toString());
            result.put("platform", "android");
            call.resolve(result);
        } catch (Exception error) {
            call.reject("ساخت شناسه امن دستگاه ناموفق بود.", "DEVICE_ID_UNAVAILABLE", error);
        }
    }
}
