package ir.tusancn.tools.auth;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TosanAuthBrowser")
public class TosanAuthBrowserPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String rawUrl = call.getString("url");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("نشانی ورود معتبر نیست.", "INVALID_AUTH_URL");
            return;
        }
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null) {
                call.reject("برای ورود فقط نشانی HTTPS مجاز است.", "INVALID_AUTH_URL");
                return;
            }
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("باز کردن مرورگر امن برای ورود ممکن نشد.", "AUTH_BROWSER_UNAVAILABLE", error);
        }
    }
}
