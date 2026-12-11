package ir.tusancn.tools.background;

import android.content.Context;
import androidx.annotation.NonNull;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.File;
import java.io.IOException;

public class TosanPdfMergeWorker extends Worker {
    public TosanPdfMergeWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    @NonNull @Override public Result doWork() {
        String[] sourcePaths = getInputData().getStringArray("sourcePaths");
        String outputName = getInputData().getString("outputName");
        String operationId = getInputData().getString("operationId");
        File partial = null;
        try {
            TosanForeground.start(this, getApplicationContext(), operationId, "ادغام PDF");
            if (sourcePaths == null || sourcePaths.length < 2 || sourcePaths.length > 5 ||
                outputName == null || operationId == null ||
                !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
                return failure("تنظیمات ادغام PDF معتبر نیست.");
            }
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            File[] sources = new File[sourcePaths.length];
            long totalBytes = 0;
            for (int i = 0; i < sourcePaths.length; i++) {
                File source = new File(sourcePaths[i]).getCanonicalFile();
                if (!source.getPath().startsWith(inputDir.getPath() + File.separator) ||
                    !source.isFile() || source.length() <= 0) {
                    return failure("یکی از فایل‌های ورودی معتبر نیست.");
                }
                totalBytes += source.length();
                if (totalBytes > 1024L * 1024 * 1024) {
                    return failure("حجم مجموع فایل‌ها نباید از یک گیگابایت بیشتر باشد.");
                }
                sources[i] = source;
            }
            File outputDir = new File(root, "background-results");
            if (!outputDir.exists() && !outputDir.mkdirs()) return failure("ساخت پوشه خروجی ناموفق بود.");
            outputDir = outputDir.getCanonicalFile();
            File output = new File(outputDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator)) {
                return failure("مسیر خروجی نامعتبر است.");
            }
            partial = new File(outputDir, "." + operationId + ".partial");
            PDFBoxResourceLoader.init(getApplicationContext());
            try (PDDocument merged = new PDDocument(MemoryUsageSetting.setupTempFileOnly())) {
                int totalPages = 0;
                for (int i = 0; i < sources.length; i++) {
                    if (isStopped()) { partial.delete(); return failure("عملیات لغو شد."); }
                    try (PDDocument source = PDDocument.load(sources[i], MemoryUsageSetting.setupTempFileOnly())) {
                        totalPages += source.getNumberOfPages();
                        if (totalPages > 1000) return failure("مجموع صفحات فایل‌ها نباید از ۱۰۰۰ صفحه بیشتر باشد.");
                        for (int page = 0; page < source.getNumberOfPages(); page++) {
                            if (isStopped()) { partial.delete(); return failure("عملیات لغو شد."); }
                            merged.importPage(source.getPage(page));
                        }
                    }
                    setProgressAsync(new Data.Builder().putInt("progress", (i + 1) * 90 / sources.length).build());
                }
                if (totalPages == 0) return failure("فایل‌های ورودی صفحه قابل ادغام ندارند.");
                merged.save(partial);
            }
            if (isStopped()) { partial.delete(); return failure("عملیات لغو شد."); }
            if (!partial.isFile() || partial.length() <= 0) return failure("ساخت فایل PDF خروجی ناموفق بود.");
            if (partial.length() > 25L * 1024 * 1024) return failure("حجم فایل خروجی از سقف ۲۵ مگابایت بیشتر شد.");
            if (output.exists()) { partial.delete(); return failure("فایل خروجی هم‌نام از قبل وجود دارد؛ نام دیگری انتخاب کنید.");}
            if (!partial.TosanOperationStore.commitOutput(partial, output)) return failure("ثبت نهایی فایل خروجی ناموفق بود.");
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100, null, output.getAbsolutePath(), outputName, "ادغام PDF");
            for (File source : sources) source.delete();
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder()
                .putString("outputPath", output.getAbsolutePath())
                .putString("outputName", outputName)
                .putString("operationType", "ادغام PDF")
                .putString("operationId", operationId)
                .build());
        } catch (IOException error) {
            if (partial != null) partial.delete();
            return failure("خواندن یا ذخیره یکی از فایل‌های PDF ناموفق بود؛ ممکن است فایل خراب یا رمزگذاری‌شده باشد.");
        } catch (Exception error) {
            if (partial != null) partial.delete();
            return failure("ادغام PDF با خطا مواجه شد.");
        }
    }

    private Result failure(String message) {
        String id = getInputData().getString("operationId");
        TosanOperationStore.save(getApplicationContext(), id, isStopped() ? "CANCELLED" : "FAILED", 0, message, null, null, "ادغام PDF");
        String[] paths = getInputData().getStringArray("sourcePaths");
        TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        TosanOperationStore.deleteStagedInputs(getApplicationContext(), paths);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }
}