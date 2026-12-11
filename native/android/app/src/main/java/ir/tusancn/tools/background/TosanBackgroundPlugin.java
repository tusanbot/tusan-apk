package ir.tusancn.tools.background;

import android.content.Context;
import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import java.io.InputStream;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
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
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.text.Normalizer;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "TosanBackground")
public class TosanBackgroundPlugin extends Plugin {
    private static final String TAG = "tusan-background-operation";
    private static final String OPERATION_TAG_PREFIX = "tusan-op-";
    private static final String INPUT_DIR = "background-inputs";
    private static final int MAX_INPUT_BYTES = 25 * 1024 * 1024;
    private static final long MAX_PICKED_INPUT_BYTES = 1024L * 1024 * 1024;
    private static final long MIN_FREE_BYTES = 64L * 1024 * 1024;
    private static final Executor DIRECT_EXECUTOR = Runnable::run;
    private static final ExecutorService FILE_IO_EXECUTOR = Executors.newFixedThreadPool(2);

    @PluginMethod
    public void pickAndStageFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        String requestedMime = call.getString("mimeType", "*/*");
        if (requestedMime == null || !requestedMime.matches("[A-Za-z0-9.+-]+/[A-Za-z0-9.+*-]+")) {
            requestedMime = "*/*";
        }
        intent.setType(requestedMime);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "handlePickedFile");
    }

    @ActivityCallback
    private void handlePickedFile(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK ||
            result.getData() == null || result.getData().getData() == null) {
            call.reject("انتخاب فایل لغو شد یا فایلی انتخاب نشد.");
            return;
        }
        Uri uri = result.getData().getData();
        FILE_IO_EXECUTOR.execute(() -> copyPickedFileToPrivateStorage(call, uri));
    }

    private void copyPickedFileToPrivateStorage(PluginCall call, Uri uri) {
        File partial = null;
        try {
            Context context = getContext().getApplicationContext();
            TosanOperationStore.cleanupOrphanedInputs(context, 24L * 60 * 60 * 1000);
            String displayName = "input-file";
            long declaredSize = -1;
            try (Cursor cursor = context.getContentResolver().query(
                    uri, new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE},
                    null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int nameColumn = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int sizeColumn = cursor.getColumnIndex(OpenableColumns.SIZE);
                    if (nameColumn >= 0) displayName = cursor.getString(nameColumn);
                    if (sizeColumn >= 0 && !cursor.isNull(sizeColumn)) declaredSize = cursor.getLong(sizeColumn);
                }
            }
            String safeName = sanitizeFileName(displayName);
            if (declaredSize == 0 || declaredSize > MAX_PICKED_INPUT_BYTES) {
                call.reject("حجم فایل باید بیشتر از صفر و حداکثر یک گیگابایت باشد.");
                return;
            }

            File root = context.getFilesDir().getCanonicalFile();
            File directory = new File(root, INPUT_DIR);
            if (!directory.exists() && !directory.mkdirs()) {
                call.reject("ساخت فضای خصوصی ورودی ناموفق بود.");
                return;
            }
            directory = directory.getCanonicalFile();
            if (directory.getUsableSpace() < MIN_FREE_BYTES ||
                (declaredSize > 0 && directory.getUsableSpace() < declaredSize + MIN_FREE_BYTES)) {
                call.reject("فضای خالی دستگاه برای انتقال این فایل کافی نیست.");
                return;
            }

            File destination = new File(directory, UUID.randomUUID() + "-" + safeName).getCanonicalFile();
            if (!destination.getPath().startsWith(directory.getPath() + File.separator)) {
                call.reject("مسیر فایل انتخاب‌شده معتبر نیست.");
                return;
            }
            partial = new File(directory, "." + UUID.randomUUID() + ".partial");
            long copied = 0;
            byte[] buffer = new byte[256 * 1024];
            try (InputStream input = context.getContentResolver().openInputStream(uri);
                 FileOutputStream output = new FileOutputStream(partial)) {
                if (input == null) throw new IOException("Unable to open selected content URI");
                int read;
                while ((read = input.read(buffer)) != -1) {
                    copied += read;
                    if (copied > MAX_PICKED_INPUT_BYTES) {
                        throw new IOException("Selected file exceeds the 1 GiB limit");
                    }
                    if (directory.getUsableSpace() < read + MIN_FREE_BYTES) {
                        throw new IOException("Insufficient free storage while copying");
                    }
                    output.write(buffer, 0, read);
                }
                output.getFD().sync();
            }
            if (copied <= 0) throw new IOException("Selected file is empty");
            if (!partial.renameTo(destination)) throw new IOException("Unable to finalize staged input");
            JSObject response = new JSObject();
            response.put("sourcePath", destination.getAbsolutePath());
            response.put("fileName", safeName);
            response.put("size", copied);
            call.resolve(response);
        } catch (Exception error) {
            if (partial != null && partial.exists()) partial.delete();
            call.reject("انتقال جریانی فایل به فضای خصوصی برنامه ناموفق بود.", error);
        }
    }

    private static String sanitizeFileName(String name) {
        String cleaned = name == null ? "input-file" : Normalizer.normalize(name, Normalizer.Form.NFKD).replaceAll("[^A-Za-z0-9._-]", "_")
            .replaceAll("^\\.+", "");
        if (cleaned.isEmpty()) cleaned = "input-file";
        return cleaned.substring(0, Math.min(120, cleaned.length()));
    }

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
            TosanOperationStore.cleanupOrphanedInputs(getContext(), 24L * 60 * 60 * 1000);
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
            long staleBefore = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
            File[] oldInputs = directory.listFiles();
            if (oldInputs != null) {
                for (File old : oldInputs) {
                    if (old.isFile() && old.getName().endsWith(".partial") &&
                        old.lastModified() > 0 && old.lastModified() < staleBefore) old.delete();
                }
            }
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
                partial.delete();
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
    public void deleteStagedFile(PluginCall call) {
        String requested = call.getString("sourcePath");
        if (requested == null) { call.reject("مسیر فایل ورودی مشخص نیست."); return; }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(requested).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator)) {
                call.reject("حذف فقط برای فایل‌های موقت ورودی مجاز است."); return;
            }
            if (input.exists() && !input.delete()) {
                call.reject("پاک‌سازی فایل موقت ناموفق بود."); return;
            }
            call.resolve();
        } catch (Exception error) { call.reject("پاک‌سازی فایل موقت ناموفق بود.", error); }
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
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(source).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator) || !input.isFile() ||
                input.length() <= 0 || input.length() > MAX_INPUT_BYTES) {
                call.reject("فایل ورودی باید در فضای خصوصی برنامه باشد.");
                return;
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath()).putString("outputName", outputName)
                .putString("operationType", "انتقال فایل").build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanFileCopyWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, "انتقال فایل");
            TosanOperationStore.saveInputs(getContext(), id, new String[]{input.getAbsolutePath()});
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
    public void enqueueVideoEdit(PluginCall call) {
        String sourcePath = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        Long startMs = call.getLong("startMs");
        Long endMs = call.getLong("endMs");
        Float left = call.getFloat("cropLeft"), right = call.getFloat("cropRight");
        Float bottom = call.getFloat("cropBottom"), top = call.getFloat("cropTop");
        Integer longSide = call.getInt("outputLongSide"), bitrate = call.getInt("bitrate");
        Boolean mute = call.getBoolean("mute");
        String watermark = call.getString("watermark");
        String watermarkColor = call.getString("watermarkColor");
        Float watermarkX = call.getFloat("watermarkX"), watermarkY = call.getFloat("watermarkY");
        Float watermarkScale = call.getFloat("watermarkScale");
        if (sourcePath == null || outputName == null || startMs == null || endMs == null ||
            !outputName.matches("[A-Za-z0-9._-]{1,120}") || endMs <= startMs ||
            left == null || right == null || bottom == null || top == null ||
            longSide == null || bitrate == null || longSide < 320 || longSide > 3840 ||
            bitrate < 250000 || bitrate > 12000000) {
            call.reject("تنظیمات ویرایش ویدیو معتبر نیست."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(sourcePath).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !input.isFile() || input.length() <= 0 || input.length() > MAX_PICKED_INPUT_BYTES) {
                call.reject("فایل ویدیویی باید در فضای خصوصی برنامه و حداکثر یک گیگابایت باشد."); return;
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath()).putString("outputName", outputName)
                .putLong("startMs", startMs).putLong("endMs", endMs)
                .putFloat("cropLeft", left).putFloat("cropRight", right)
                .putFloat("cropBottom", bottom).putFloat("cropTop", top)
                .putInt("outputLongSide", longSide).putInt("bitrate", bitrate)
                .putBoolean("mute", mute != null && mute)
                .putString("watermark", watermark).putString("watermarkColor", watermarkColor)
                .putFloat("watermarkX", watermarkX == null ? 0.78f : watermarkX)
                .putFloat("watermarkY", watermarkY == null ? 0.88f : watermarkY)
                .putFloat("watermarkScale", watermarkScale == null ? 0.5f : watermarkScale)
                .putString("operationType", "ویرایش ویدیو").build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanVideoEditWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, "ویرایش ویدیو");
            TosanOperationStore.saveInputs(getContext(), id, new String[]{input.getAbsolutePath()});
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject(); result.put("id", id); result.put("state", "ENQUEUED");
            call.resolve(result);
        } catch (Exception error) { call.reject("ثبت ویرایش ویدیو در صف پس‌زمینه ناموفق بود.", error); }
    }

    @PluginMethod
    public void enqueuePdfCompress(PluginCall call) {
        String sourcePath = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        String preset = call.getString("preset");
        if (preset == null) preset = "balanced";
        if (sourcePath == null || outputName == null ||
            !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
            !("strong".equals(preset) || "balanced".equals(preset) || "light".equals(preset))) {
            call.reject("تنظیمات فشرده‌سازی PDF معتبر نیست."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(sourcePath).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !input.isFile() || input.length() <= 0 || input.length() > MAX_PICKED_INPUT_BYTES) {
                call.reject("فایل PDF باید در فضای خصوصی برنامه و حداکثر یک گیگابایت باشد."); return;
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath())
                .putString("outputName", outputName).putString("preset", preset)
                .putString("operationType", "فشرده‌سازی PDF (تصویری)").build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanPdfCompressWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, "فشرده‌سازی PDF (تصویری)");
            TosanOperationStore.saveInputs(getContext(), id, new String[]{input.getAbsolutePath()});
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject(); result.put("id", id); result.put("state", "ENQUEUED"); call.resolve(result);
        } catch (Exception error) { call.reject("ثبت عملیات فشرده‌سازی PDF ناموفق بود.", error); }
    }

    @PluginMethod
    public void enqueuePdfSplit(PluginCall call) {
        String source = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        Integer from = call.getInt("fromPage");
        Integer to = call.getInt("toPage");
        if (source == null || outputName == null || from == null || to == null ||
            !outputName.matches("[A-Za-z0-9._-]{1,120}") || from < 1 || to < from || to - from > 499) {
            call.reject("تنظیمات تقسیم PDF معتبر نیست."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(source).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator) || !input.isFile() ||
                input.length() <= 0 || input.length() > MAX_PICKED_INPUT_BYTES) {
                call.reject("فایل PDF باید در فضای خصوصی برنامه و حداکثر یک گیگابایت باشد."); return;
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id).putString("sourcePath", input.getAbsolutePath())
                .putString("outputName", outputName).putInt("fromPage", from).putInt("toPage", to)
                .putString("operationType", "تقسیم PDF").build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanPdfSplitWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, "تقسیم PDF");
            TosanOperationStore.saveInputs(getContext(), id, new String[]{input.getAbsolutePath()});
            WorkManager.getInstance(getContext()).enqueueUniqueWork(OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject(); result.put("id", id); result.put("state", "ENQUEUED"); call.resolve(result);
        } catch (Exception error) { call.reject("ثبت عملیات تقسیم PDF ناموفق بود.", error); }
    }


    @PluginMethod
    public void enqueueImagesToPdf(PluginCall call) {
        JSArray sourceArray = call.getArray("sourcePaths");
        String outputName = call.getString("outputName");
        if (sourceArray == null || sourceArray.length() < 1 || sourceArray.length() > 30 ||
            outputName == null || !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
            call.reject("برای تبدیل پس‌زمینه، ۱ تا ۳۰ تصویر و نام خروجی معتبر لازم است."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            String[] paths = new String[sourceArray.length()];
            long totalBytes = 0;
            for (int i = 0; i < sourceArray.length(); i++) {
                String requested = sourceArray.getString(i);
                if (requested == null) { call.reject("مسیر یکی از تصاویر معتبر نیست."); return; }
                File input = new File(requested).getCanonicalFile();
                if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                    !input.isFile() || input.length() <= 0) {
                    call.reject("تصاویر باید در فضای خصوصی برنامه باشند."); return;
                }
                totalBytes += input.length();
                if (totalBytes > MAX_PICKED_INPUT_BYTES) {
                    call.reject("حجم مجموع تصاویر نباید از یک گیگابایت بیشتر باشد."); return;
                }
                paths[i] = input.getAbsolutePath();
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id)
                .putStringArray("sourcePaths", paths).putString("outputName", outputName)
                .putString("operationType", "تبدیل تصاویر به PDF").build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanImagesToPdfWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null,
                outputName, "تبدیل تصاویر به PDF");
            TosanOperationStore.saveInputs(getContext(), id, paths);
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject();
            result.put("id", id); result.put("state", "ENQUEUED"); call.resolve(result);
        } catch (Exception error) {
            call.reject("ثبت عملیات تبدیل تصاویر به PDF ناموفق بود.", error);
        }
    }

    @PluginMethod
    public void enqueueImageEdit(PluginCall call) {
        JSArray sourceArray = call.getArray("sourcePaths");
        String outputName = call.getString("outputName");
        String format = call.getString("format");
        String filter = call.getString("filter", "none");
        String watermark = call.getString("watermark", "");
        String watermarkColor = call.getString("watermarkColor", "#ffffff");
        Integer rotation = call.getInt("rotation", 0), outputWidth = call.getInt("outputWidth", 1600);
        Integer quality = call.getInt("quality", 88);
        Float cropX = call.getFloat("cropX", 0f), cropY = call.getFloat("cropY", 0f);
        Float cropW = call.getFloat("cropW", 1f), cropH = call.getFloat("cropH", 1f);
        Float textX = call.getFloat("textX", .5f), textY = call.getFloat("textY", .5f);
        Float textSize = call.getFloat("textSize", 4f);
        Boolean flipH = call.getBoolean("flipH", false), flipV = call.getBoolean("flipV", false);
        if (sourceArray == null || sourceArray.length() < 1 || sourceArray.length() > 20 ||
            outputName == null || !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
            !("jpg".equals(format) || "png".equals(format) || "webp".equals(format)) ||
            rotation == null || rotation % 90 != 0 || outputWidth == null || outputWidth < 320 || outputWidth > 3840 ||
            quality == null || quality < 10 || quality > 100 || cropX == null || cropY == null ||
            cropW == null || cropH == null || cropX < 0 || cropY < 0 || cropW <= 0 || cropH <= 0 ||
            cropX + cropW > 1.001f || cropY + cropH > 1.001f ||
            (watermark != null && watermark.length() > 120) || textX == null || textY == null || textSize == null ||
            textX < 0 || textX > 1 || textY < 0 || textY > 1 || textSize < 2 || textSize > 9 ||
            (watermarkColor == null || !watermarkColor.matches("#[0-9A-Fa-f]{6}")) ||
            !("none".equals(filter) || "sepia".equals(filter) || "contrast".equals(filter) ||
              "bright".equals(filter) || "vivid".equals(filter) || "warm".equals(filter) || "mono".equals(filter))) {
            call.reject("تنظیمات ویرایش عکس معتبر نیست."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            String[] paths = new String[sourceArray.length()];
            long total = 0;
            for (int i = 0; i < sourceArray.length(); i++) {
                String requested = sourceArray.getString(i);
                if (requested == null) { call.reject("مسیر یکی از تصاویر معتبر نیست."); return; }
                File input = new File(requested).getCanonicalFile();
                if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                    !input.isFile() || input.length() <= 0) {
                    call.reject("تصاویر باید در فضای خصوصی برنامه باشند."); return;
                }
                total += input.length();
                if (total > MAX_PICKED_INPUT_BYTES) { call.reject("حجم مجموع تصاویر نباید از یک گیگابایت بیشتر باشد."); return; }
                paths[i] = input.getAbsolutePath();
            }
            String id = UUID.randomUUID().toString();
            String operationType = "ویرایش عکس";
            Data data = new Data.Builder().putString("operationId", id)
                .putStringArray("sourcePaths", paths).putString("outputName", outputName)
                .putString("format", format).putString("filter", filter)
                .putString("watermark", watermark).putString("watermarkColor", watermarkColor)
                .putInt("rotation", rotation).putInt("outputWidth", outputWidth).putInt("quality", quality)
                .putFloat("cropX", cropX).putFloat("cropY", cropY).putFloat("cropW", cropW).putFloat("cropH", cropH)
                .putFloat("textX", textX == null ? .5f : textX).putFloat("textY", textY == null ? .5f : textY)
                .putFloat("textSize", textSize == null ? 4f : textSize)
                .putBoolean("flipH", flipH != null && flipH).putBoolean("flipV", flipV != null && flipV)
                .putString("operationType", operationType).build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanImageEditWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, operationType);
            TosanOperationStore.saveInputs(getContext(), id, paths);
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject(); result.put("id", id); result.put("state", "ENQUEUED");
            call.resolve(result);
        } catch (Exception error) { call.reject("ثبت ویرایش عکس در صف پس‌زمینه ناموفق بود.", error); }
    }

    @PluginMethod
    public void enqueueWordToPdf(PluginCall call) {
        String sourcePath = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        if (sourcePath == null || outputName == null ||
            !outputName.matches("[A-Za-z0-9._-]{1,120}") || !outputName.toLowerCase().endsWith(".pdf")) {
            call.reject("تنظیمات تبدیل Word به PDF معتبر نیست."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(sourcePath).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !input.isFile() || input.length() <= 0 || input.length() > 100L * 1024 * 1024) {
                call.reject("فایل DOCX باید در فضای خصوصی برنامه و حداکثر ۱۰۰ مگابایت باشد."); return;
            }
            String id = UUID.randomUUID().toString();
            String operationType = "تبدیل Word به PDF";
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath()).putString("outputName", outputName)
                .putString("operationType", operationType).build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanWordToPdfWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, operationType);
            TosanOperationStore.saveInputs(getContext(), id, new String[]{input.getAbsolutePath()});
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject(); result.put("id", id); result.put("state", "ENQUEUED");
            call.resolve(result);
        } catch (Exception error) { call.reject("ثبت تبدیل Word به PDF در پس‌زمینه ناموفق بود.", error); }
    }

    @PluginMethod
    public void enqueuePdfToWord(PluginCall call) {
        String sourcePath = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        String font = call.getString("font", "Tahoma");
        Boolean pageBreaks = call.getBoolean("pageBreaks", true);
        Boolean preserveTables = call.getBoolean("preserveTables", false);
        if (sourcePath == null || outputName == null ||
            !outputName.matches("[A-Za-z0-9._-]{1,120}") || !outputName.toLowerCase().endsWith(".docx") ||
            !("Tahoma".equals(font) || "Arial".equals(font) || "B Nazanin".equals(font) ||
              "B Titr".equals(font) || "B Mitra".equals(font) || "IRANSans".equals(font))) {
            call.reject("تنظیمات تبدیل PDF به Word معتبر نیست."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(sourcePath).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !input.isFile() || input.length() <= 0 || input.length() > MAX_PICKED_INPUT_BYTES) {
                call.reject("فایل PDF باید در فضای خصوصی برنامه و حداکثر یک گیگابایت باشد."); return;
            }
            String id = UUID.randomUUID().toString();
            String operationType = "تبدیل PDF به Word";
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath()).putString("outputName", outputName)
                .putString("font", font).putBoolean("pageBreaks", pageBreaks == null || pageBreaks)
                .putBoolean("preserveTables", preserveTables != null && preserveTables)
                .putString("operationType", operationType).build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanPdfToWordWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, operationType);
            TosanOperationStore.saveInputs(getContext(), id, new String[]{input.getAbsolutePath()});
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject(); result.put("id", id); result.put("state", "ENQUEUED");
            call.resolve(result);
        } catch (Exception error) { call.reject("ثبت تبدیل PDF به Word در پس‌زمینه ناموفق بود.", error); }
    }

    @PluginMethod
    public void enqueueOcr(PluginCall call) {
        String sourcePath = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        String language = call.getString("language", "fas+eng");
        if (sourcePath == null || outputName == null ||
            !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
            !("fas+eng".equals(language) || "eng".equals(language))) {
            call.reject("تنظیمات استخراج متن OCR معتبر نیست."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(sourcePath).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !input.isFile() || input.length() <= 0 || input.length() > MAX_PICKED_INPUT_BYTES) {
                call.reject("فایل OCR باید در فضای خصوصی برنامه و حداکثر یک گیگابایت باشد."); return;
            }
            String id = UUID.randomUUID().toString();
            String operationType = "استخراج متن OCR";
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath())
                .putString("outputName", outputName)
                .putString("language", language)
                .putString("operationType", operationType).build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanOcrWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, operationType);
            TosanOperationStore.saveInputs(getContext(), id, new String[]{input.getAbsolutePath()});
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject();
            result.put("id", id);
            result.put("state", "ENQUEUED");
            call.resolve(result);
        } catch (Exception error) {
            call.reject("ثبت عملیات OCR در پس‌زمینه ناموفق بود.", error);
        }
    }

    @PluginMethod
    public void enqueuePdfToImages(PluginCall call) {
        String sourcePath = call.getString("sourcePath");
        String outputName = call.getString("outputName");
        Integer from = call.getInt("fromPage");
        Integer to = call.getInt("toPage");
        String format = call.getString("format");
        Float scale = call.getFloat("scale");
        if (scale == null) scale = 1.6f;
        if (sourcePath == null || outputName == null || from == null || to == null ||
            !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
            !("png".equals(format) || "jpeg".equals(format)) ||
            from < 1 || to < from || to - from > 19 || scale < 1.0f || scale > 3.0f) {
            call.reject("تنظیمات تبدیل PDF به تصویر معتبر نیست."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            File input = new File(sourcePath).getCanonicalFile();
            if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !input.isFile() || input.length() <= 0 || input.length() > MAX_PICKED_INPUT_BYTES) {
                call.reject("فایل PDF باید در فضای خصوصی برنامه و حداکثر یک گیگابایت باشد."); return;
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id)
                .putString("sourcePath", input.getAbsolutePath())
                .putString("outputName", outputName)
                .putInt("fromPage", from).putInt("toPage", to)
                .putString("format", format).putFloat("scale", scale)
                .putString("operationType", "تبدیل PDF به تصاویر").build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanPdfToImagesWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null,
                outputName, "تبدیل PDF به تصاویر");
            TosanOperationStore.saveInputs(getContext(), id, new String[]{input.getAbsolutePath()});
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject();
            result.put("id", id); result.put("state", "ENQUEUED"); call.resolve(result);
        } catch (Exception error) {
            call.reject("ثبت عملیات تبدیل PDF به تصاویر ناموفق بود.", error);
        }
    }

    @PluginMethod
    public void enqueuePdfMerge(PluginCall call) {
        JSArray sourceArray = call.getArray("sourcePaths");
        String outputName = call.getString("outputName");
        if (sourceArray == null || sourceArray.length() < 2 || sourceArray.length() > 5 ||
            outputName == null || !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
            call.reject("برای ادغام پس‌زمینه، ۲ تا ۵ فایل و نام خروجی معتبر لازم است."); return;
        }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, INPUT_DIR).getCanonicalFile();
            String[] paths = new String[sourceArray.length()];
            long totalBytes = 0;
            for (int i = 0; i < sourceArray.length(); i++) {
                String requested = sourceArray.getString(i);
                if (requested == null) { call.reject("مسیر یکی از فایل‌های ورودی معتبر نیست."); return; }
                File input = new File(requested).getCanonicalFile();
                if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                    !input.isFile() || input.length() <= 0) {
                    call.reject("فایل‌های ورودی باید در فضای خصوصی برنامه باشند."); return;
                }
                totalBytes += input.length();
                if (totalBytes > MAX_PICKED_INPUT_BYTES) {
                    call.reject("حجم مجموع فایل‌ها نباید از یک گیگابایت بیشتر باشد."); return;
                }
                paths[i] = input.getAbsolutePath();
            }
            String id = UUID.randomUUID().toString();
            Data data = new Data.Builder().putString("operationId", id)
                .putStringArray("sourcePaths", paths).putString("outputName", outputName)
                .putString("operationType", "ادغام PDF").build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(TosanPdfMergeWorker.class)
                .addTag(TAG).addTag(OPERATION_TAG_PREFIX + id).setInputData(data).build();
            TosanOperationStore.save(getContext(), id, "ENQUEUED", 0, null, null, outputName, "ادغام PDF");
            TosanOperationStore.saveInputs(getContext(), id, paths);
            WorkManager.getInstance(getContext()).enqueueUniqueWork(
                OPERATION_TAG_PREFIX + id, ExistingWorkPolicy.KEEP, request);
            JSObject result = new JSObject(); result.put("id", id); result.put("state", "ENQUEUED"); call.resolve(result);
        } catch (Exception error) { call.reject("ثبت عملیات ادغام PDF ناموفق بود.", error); }
    }

    @PluginMethod
    public void exportOutputFile(PluginCall call) {
        String requested = call.getString("path");
        if (requested == null) { call.reject("مسیر فایل خروجی مشخص نیست."); return; }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File outputDir = new File(root, "background-results").getCanonicalFile();
            File output = new File(requested).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator) ||
                !output.isFile() || output.length() <= 0) {
                call.reject("فایل خروجی معتبر یا موجود نیست."); return;
            }
            String name = output.getName();
            String mime = "application/octet-stream";
            if (name.endsWith(".mp4")) mime = "video/mp4";
            else if (name.endsWith(".pdf")) mime = "application/pdf";
            else if (name.endsWith(".txt")) mime = "text/plain";
            else if (name.endsWith(".zip")) mime = "application/zip";
            else if (name.endsWith(".docx")) mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mime);
            intent.putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(call, intent, "handleExportOutput");
        } catch (Exception error) { call.reject("آماده‌سازی ذخیره فایل خروجی ناموفق بود.", error); }
    }

    @ActivityCallback
    private void handleExportOutput(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK ||
            result.getData() == null || result.getData().getData() == null) {
            call.reject("ذخیره فایل خروجی لغو شد."); return;
        }
        String requested = call.getString("path");
        Uri destination = result.getData().getData();
        FILE_IO_EXECUTOR.execute(() -> {
            try {
                File root = getContext().getFilesDir().getCanonicalFile();
                File outputDir = new File(root, "background-results").getCanonicalFile();
                File output = new File(requested).getCanonicalFile();
                if (!output.getPath().startsWith(outputDir.getPath() + File.separator) || !output.isFile()) {
                    call.reject("فایل خروجی دیگر در دسترس نیست."); return;
                }
                long copied = 0;
                byte[] buffer = new byte[256 * 1024];
                try (FileInputStream input = new FileInputStream(output);
                     java.io.OutputStream stream = getContext().getContentResolver().openOutputStream(destination, "w")) {
                    if (stream == null) throw new IOException("Unable to open destination document");
                    int count;
                    while ((count = input.read(buffer)) != -1) { stream.write(buffer, 0, count); copied += count; }
                    stream.flush();
                }
                JSObject response = new JSObject();
                response.put("fileName", output.getName());
                response.put("size", copied);
                call.resolve(response);
            } catch (Exception error) { call.reject("انتقال فایل به محل ذخیره انتخاب‌شده ناموفق بود.", error); }
        });
    }

    @PluginMethod
    public void readOutputFile(PluginCall call) {
        String requested = call.getString("path");
        if (requested == null) { call.reject("مسیر فایل خروجی مشخص نیست."); return; }
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File outputDir = new File(root, "background-results").getCanonicalFile();
            File output = new File(requested).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator) || !output.isFile() ||
                output.length() <= 0 || output.length() > MAX_INPUT_BYTES) {
                call.reject("فایل خروجی موجود نیست یا از سقف ۲۵ مگابایت بیشتر است."); return;
            }
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (FileInputStream input = new FileInputStream(output)) {
                byte[] buffer = new byte[48 * 1024]; int count;
                while ((count = input.read(buffer)) != -1) bytes.write(buffer, 0, count);
            }
            JSObject result = new JSObject();
            result.put("base64", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
            result.put("fileName", output.getName()); result.put("size", output.length()); call.resolve(result);
        } catch (Exception error) { call.reject("خواندن فایل خروجی ناموفق بود.", error); }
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
                    org.json.JSONObject saved = TosanOperationStore.get(getContext(), id);
                    if (saved == null) { call.reject("عملیات پیدا نشد."); return; }
                    String storedState = saved.optString("state", "");
                    if (!"SUCCEEDED".equals(storedState) && !"FAILED".equals(storedState) && !"CANCELLED".equals(storedState)) {
                        String terminal = "CANCEL_REQUESTED".equals(storedState) ? "CANCELLED" : "FAILED";
                        String reason = "CANCELLED".equals(terminal) ? null : "وضعیت این عملیات در صف اندروید پیدا نشد؛ برای جلوگیری از نمایش اجرای بی‌پایان، عملیات بسته شد.";
                        TosanOperationStore.save(getContext(), id, terminal, saved.optInt("progress", 0),
                            reason, null, saved.optString("outputName", null), saved.optString("operationType", null));
                        saved = TosanOperationStore.get(getContext(), id);
                    }
                    call.resolve(fromStored(saved));
                    return;
                }
                call.resolve(toJson(getContext(), id, infos.get(0)));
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
                Set<String> seen = new java.util.HashSet<>();
                if (infos != null) {
                    for (WorkInfo info : infos) {
                        String id = operationIdFromTags(info.getTags());
                        if (id != null) {
                            items.put(toJson(getContext(), id, info));
                            seen.add(id);
                        }
                    }
                }
                for (org.json.JSONObject saved : TosanOperationStore.list(getContext())) {
                    String id = saved.optString("id", "");
                    if (!id.isEmpty() && !seen.contains(id)) {
                        String storedState = saved.optString("state", "");
                        if (!"SUCCEEDED".equals(storedState) && !"FAILED".equals(storedState) && !"CANCELLED".equals(storedState)) {
                            String terminal = "CANCEL_REQUESTED".equals(storedState) ? "CANCELLED" : "FAILED";
                            String reason = "CANCELLED".equals(terminal) ? null : "وضعیت این عملیات در صف اندروید پیدا نشد؛ برای جلوگیری از نمایش اجرای بی‌پایان، عملیات بسته شد.";
                            TosanOperationStore.save(getContext(), id, terminal, saved.optInt("progress", 0),
                                reason, null, saved.optString("outputName", null), saved.optString("operationType", null));
                            saved = TosanOperationStore.get(getContext(), id);
                        }
                        if (saved != null) items.put(fromStored(saved));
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
        androidx.work.Operation cancellation = WorkManager.getInstance(getContext())
            .cancelUniqueWork(OPERATION_TAG_PREFIX + id);
        TosanOperationStore.save(getContext(), id, "CANCEL_REQUESTED", 0, null, null, null, null);
        cancellation.getResult().addListener(() -> {
            try {
                List<WorkInfo> infos = WorkManager.getInstance(getContext())
                    .getWorkInfosForUniqueWork(OPERATION_TAG_PREFIX + id).get();
                if (infos == null || infos.isEmpty()) {
                    TosanOperationStore.save(getContext(), id, "CANCELLED", 0, null, null, null, null);
                    TosanOperationStore.cleanupInputs(getContext(), id);
                    TosanOperationStore.cleanupPartial(getContext(), id);
                    return;
                }
                WorkInfo info = infos.get(0);
                String state = info.getState().name();
                if ("CANCELLED".equals(state) || "SUCCEEDED".equals(state) || "FAILED".equals(state)) {
                    String error = info.getOutputData().getString("error");
                    String output = info.getOutputData().getString("outputPath");
                    String name = info.getOutputData().getString("outputName");
                    String type = info.getOutputData().getString("operationType");
                    TosanOperationStore.save(getContext(), id, state,
                        info.getProgress().getInt("progress", 0), error, output, name, type);
                    TosanOperationStore.cleanupInputs(getContext(), id);
                    if ("CANCELLED".equals(state) || "FAILED".equals(state)) {
                        TosanOperationStore.cleanupPartial(getContext(), id);
                    }
                }
            } catch (Exception ignored) {}
        }, DIRECT_EXECUTOR);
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

    private static JSObject fromStored(org.json.JSONObject saved) {
        JSObject result = new JSObject();
        result.put("id", saved.optString("id"));
        result.put("state", saved.optString("state", "FAILED"));
        result.put("progress", saved.optInt("progress", 0));
        int processedPages = saved.optInt("processedPages", 0);
        if (processedPages > 0) result.put("processedPages", processedPages);
        int processedMinutes = saved.optInt("processedMinutes", 0);
        if (processedMinutes > 0) result.put("processedMinutes", processedMinutes);
        int processedImages = saved.optInt("processedImages", 0);
        if (processedImages > 0) result.put("processedImages", processedImages);
        putIfPresent(result, saved, "error");
        putIfPresent(result, saved, "outputPath");
        putIfPresent(result, saved, "outputName");
        putIfPresent(result, saved, "operationType");
        return result;
    }

    private static void putIfPresent(JSObject target, org.json.JSONObject source, String key) {
        if (source.has(key) && !source.isNull(key)) target.put(key, source.optString(key));
    }

    private static JSObject toJson(Context context, String id, WorkInfo info) {
        JSObject result = new JSObject();
        result.put("id", id);
        result.put("state", info.getState().name());
        result.put("progress", info.getProgress().getInt("progress", 0));
        int processedPages = info.getOutputData().getInt("processedPages", 0);
        if (processedPages <= 0) { org.json.JSONObject pageRecord = TosanOperationStore.get(context, id); if (pageRecord != null) processedPages = pageRecord.optInt("processedPages", 0); }
        int processedMinutes = info.getOutputData().getInt("processedMinutes", 0);
        int processedImages = info.getOutputData().getInt("processedImages", 0);
        if (processedMinutes > 0) result.put("processedMinutes", processedMinutes);
        if (processedPages > 0) result.put("processedPages", processedPages);
        if (processedImages <= 0) { org.json.JSONObject imageRecord = TosanOperationStore.get(context, id); if (imageRecord != null) processedImages = imageRecord.optInt("processedImages", 0); }
        if (processedImages > 0) result.put("processedImages", processedImages);
        if (info.getState().isFinished()) {
            String terminalState = info.getState().name();
            TosanOperationStore.save(context, id, terminalState,
                info.getProgress().getInt("progress", 0),
                info.getOutputData().getString("error"),
                info.getOutputData().getString("outputPath"),
                info.getOutputData().getString("outputName"),
                info.getOutputData().getString("operationType"));
            TosanOperationStore.cleanupInputs(context, id);
            if (info.getState() == WorkInfo.State.CANCELLED || info.getState() == WorkInfo.State.FAILED) {
                TosanOperationStore.cleanupPartial(context, id);
            }
        }
        String output = info.getOutputData().getString("outputPath");
        if (output != null) result.put("outputPath", output);
        String error = info.getOutputData().getString("error");
        if (error != null) result.put("error", error);
        org.json.JSONObject saved = TosanOperationStore.get(context, id);
        String outputName = info.getOutputData().getString("outputName");
        if (outputName == null && saved != null) outputName = saved.optString("outputName", null);
        if (outputName != null && !outputName.isEmpty()) result.put("outputName", outputName);
        String operationType = info.getOutputData().getString("operationType");
        if (operationType == null && saved != null) operationType = saved.optString("operationType", null);
        if (operationType != null && !operationType.isEmpty()) result.put("operationType", operationType);
        return result;
    }
}