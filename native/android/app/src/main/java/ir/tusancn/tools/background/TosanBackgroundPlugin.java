package ir.tusancn.tools.background;

import android.content.Context;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.UUID;

@CapacitorPlugin(name = "TosanBackground")
public class TosanBackgroundPlugin extends Plugin {
    @PluginMethod
    public void enqueueCopy(PluginCall call) {
        String source = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        if (source == null || outputName == null || !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
            call.reject("مسیر ورودی یا نام خروجی معتبر نیست.");
            return;
        }
        Context context = getContext();
        try {
            File root = context.getFilesDir().getCanonicalFile();
            File input = new File(source).getCanonicalFile();
            if (!input.getPath().startsWith(root.getPath() + File.separator) || !input.isFile()) {
                call.reject("فایل ورودی باید در فضای خصوصی برنامه باشد.");
                return;
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath()).putString("outputName", outputName).build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanFileCopyWorker.class)
                .setInputData(data).build();
            WorkManager.getInstance(context).enqueueUniqueWork("tusan-op-" + id,
                ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject();
            result.put("id", id);
            result.put("state", "QUEUED");
            call.resolve(result);
        } catch (Exception error) {
            call.reject("ثبت عملیات پس‌زمینه ناموفق بود.", error);
        }
    }

    @PluginMethod
    public void getOperation(PluginCall call) {
        String id = call.getString("id");
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}")) {
            call.reject("شناسه عملیات معتبر نیست.");
            return;
        }
        WorkManager.getInstance(getContext()).getWorkInfosForUniqueWorkLiveData("tusan-op-" + id)
            .observe(getActivity(), infos -> {
                if (infos == null || infos.isEmpty()) return;
                androidx.work.WorkInfo info = infos.get(0);
                JSObject result = new JSObject();
                result.put("id", id);
                result.put("state", info.getState().name());
                result.put("progress", info.getProgress().getInt("progress", 0));
                String output = info.getOutputData().getString("outputPath");
                if (output != null) result.put("outputPath", output);
                String error = info.getOutputData().getString("error");
                if (error != null) result.put("error", error);
                call.resolve(result);
            });
    }

    @PluginMethod
    public void cancelOperation(PluginCall call) {
        String id = call.getString("id");
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}")) {
            call.reject("شناسه عملیات معتبر نیست.");
            return;
        }
        WorkManager.getInstance(getContext()).cancelUniqueWork("tusan-op-" + id);
        JSObject result = new JSObject();
        result.put("id", id);
        result.put("state", "CANCEL_REQUESTED");
        call.resolve(result);
    }
}
