package ir.tusancn.tools.background;

import android.content.Context;
import android.util.Base64;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkInfo;
import androidx.work.WorkManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.FileOutputStream;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "TosanBackground")
public class TosanBackgroundPlugin extends Plugin {
    private static final String TAG = "tusan-background-operation";
    private static final String OPERATION_TAG_PREFIX = "tusan-op-";
    private static final String INPUT_DIR = "background-inputs";
    private static final int MAX_INPUT_BYTES = 25 * 1024 * 1024;
    private static final Executor DIRECT_EXECUTOR = Runnable::run;

    @PluginMethod
    public void stageFile(PluginCall call) {
        String encoded = call.getString("base64");
        String fileName = call.getString("fileName");
        if (encoded == null || fileName == null ||
            !fileName.matches("[A-Za-z0-9._-]{1,120}")) {
            call.reject("فایل ورودی یا نام آن معتبر نیست.");
            return;
        }
        File partial = null;
        try {
            String payload = encoded.startsWith("data:") && encoded.contains(",")
                ? encoded.substring(encoded.indexOf(',') + 1) : encoded;
            long estimatedBytes = (long) payload.length() * 3 / 4;
            if (estimatedBytes <= 0 || estimatedBytes > MAX_INPUT_BYTES) {
                call.reject("حجم فایل ورودی باید حداکثر ۲۵ مگابایت باشد.");
                return;
            }
            byte[] bytes = Base64.decode(payload, Base64.DEFAULT);
            if (bytes.length == 0 || bytes.length > MAX_INPUT_BYTES) {
                call.reject("حجم فایل ورودی باید حداکثر ۲۵ مگابایت باشد.");
                return;
            }
            File root = getContext().getFilesDir().getCanonicalFile();
            File directory = new File(root, INPUT_DIR);
            if (!directory.exists() && !directory.mkdirs()) {
                call.reject("ساخت فضای خصوصی ورودی ناموفق بود.");
                return;
            }
            directory = directory.getCanonicalFile();
            File destination = new File(directory, UUID.randomUUID() + "-" + fileName).getCanonicalFile();
            if (!destination.getPath().startsWith(directory.getPath() + File.separator)) {
                call.reject("مسیر فایل ورودی معتبر نیست.");
                return;
            }
            partial = new File(directory, "." + UUID.randomUUID() + ".partial");
            try (FileOutputStream output = new FileOutputStream(partial)) {
                output.write(bytes);
                output.getFD().sync();
            }
            if (!partial.renameTo(destination)) {
                call.reject("ذخیره فایل ورودی ناموفق بود.");
                return;
            }
            JSObject result = new JSObject();
            result.put("sourcePath", destination.getAbsolutePath());
            result.put("fileName", fileName);
            result.put("size", bytes.length);
            call.resolve(result);
        } catch (Exception error) {
            if (partial != null) partial.delete();
            call.reject("انتقال فایل به فضای خصوصی برنامه ناموفق بود.", error);
        }
    }

    @PluginMethod
    public void enqueueCopy(PluginCall call) {
        String source = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        if (source == null || outputName == null || !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
            call.reject("مسیر ورودی یا نام خروجی معتبر نیست.");
            return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File input = new File(source).getCanonicalFile();
            if (!input.getPath().startsWith(root.getPath() + File.separator) || !input.isFile()) {
                call.reject("فایل ورودی باید در فضای خصوصی برنامه باشد.");
                return;
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath()).putString("outputName", outputName).build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanFileCopyWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject();
            result.put("id", id);
            result.put("state", "ENQUEUED");
            call.resolve(result);
        } catch (Exception error) {
            call.reject("ثبت عملیات پس‌زمینه ناموفق بود.", error);
        }
    }

    @PluginMethod
    public void getOperation(PluginCall call) {
        String id = call.getString("id");
        if (!isValidId(id)) {
            call.reject("شناسه عملیات معتبر نیست.");
            return;
        }
        ListenableFuture<List<WorkInfo>> future =
            WorkManager.getInstance(getContext()).getWorkInfosForUniqueWork(OPERATION_TAG_PREFIX + id);
        future.addListener(() -> {
            try {
                List<WorkInfo> infos = future.get();
                if (infos == null || infos.isEmpty()) {
                    call.reject("عملیات پیدا نشد.");
                    return;
                }
                call.resolve(toJson(id, infos.get(0)));
            } catch (Exception error) {
                call.reject("دریافت وضعیت عملیات ناموفق بود.", error);
            }
        }, DIRECT_EXECUTOR);
    }

    @PluginMethod
    public void listOperations(PluginCall call) {
        ListenableFuture<List<WorkInfo>> future =
            WorkManager.getInstance(getContext()).getWorkInfosByTag(TAG);
        future.addListener(() -> {
            try {
                List<WorkInfo> infos = future.get();
                JSArray items = new JSArray();
                if (infos != null) {
                    for (WorkInfo info : infos) {
                        String id = operationIdFromTags(info.getTags());
                        if (id != null) items.put(toJson(id, info));
                    }
                }
                JSObject result = new JSObject();
                result.put("items", items);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("دریافت فهرست عملیات ناموفق بود.", error);
            }
        }, DIRECT_EXECUTOR);
    }

    @PluginMethod
    public void cancelOperation(PluginCall call) {
        String id = call.getString("id");
        if (!isValidId(id)) {
            call.reject("شناسه عملیات معتبر نیست.");
            return;
        }
        WorkManager.getInstance(getContext()).cancelUniqueWork(OPERATION_TAG_PREFIX + id);
        JSObject result = new JSObject();
        result.put("id", id);
        result.put("state", "CANCEL_REQUESTED");
        call.resolve(result);
    }

    private static String operationIdFromTags(Set<String> tags) {
        for (String tag : tags) {
            if (tag.startsWith(OPERATION_TAG_PREFIX)) {
                String id = tag.substring(OPERATION_TAG_PREFIX.length());
                if (isValidId(id)) return id;
            }
        }
        return null;
    }

    private static boolean isValidId(String id) {
        return id != null && id.matches("[A-Fa-f0-9-]{36}");
    }

    private static JSObject toJson(String id, WorkInfo info) {
        JSObject result = new JSObject();
        result.put("id", id);
        result.put("state", info.getState().name());
        result.put("progress", info.getProgress().getInt("progress", 0));
        String output = info.getOutputData().getString("outputPath");
        if (output != null) result.put("outputPath", output);
        String error = info.getOutputData().getString("error");
        if (error != null) result.put("error", error);
        return result;
    }
}