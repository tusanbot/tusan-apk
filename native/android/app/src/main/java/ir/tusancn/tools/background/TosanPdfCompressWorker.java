package ir.tusancn.tools.background;

import android.content.Context;
import android.graphics.Bitmap;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import com.tom_roush.pdfbox.pdmodel.PDPage;
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle;
import com.tom_roush.pdfbox.pdmodel.graphics.image.JPEGFactory;
import com.tom_roush.pdfbox.rendering.PDFRenderer;
import com.tom_roush.pdfbox.rendering.ImageType;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;

public class TosanPdfCompressWorker extends Worker {
    private static final long MAX_INPUT_BYTES = 1024L * 1024 * 1024;
    private static final long MAX_OUTPUT_BYTES = 25L * 1024 * 1024;
    private static final long MAX_PIXELS = 8000000L;

    public TosanPdfCompressWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull @Override public Result doWork() {
        String sourcePath = getInputData().getString("sourcePath");
        String outputName = getInputData().getString("outputName");
        String operationId = getInputData().getString("operationId");
        String preset = getInputData().getString("preset");
        File partial = null;
        try {
            TosanForeground.start(this, getApplicationContext(), operationId, "فشرده‌سازی PDF");
            if (sourcePath == null || outputName == null || operationId == null ||
                !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
                !("strong".equals(preset) || "balanced".equals(preset) || "light".equals(preset))) {
                return failure("تنظیمات فشرده‌سازی PDF معتبر نیست.");
            }
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File source = new File(sourcePath).getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            if (!source.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !source.isFile() || source.length() <= 0 || source.length() > MAX_INPUT_BYTES) {
                return failure("فایل ورودی باید در فضای خصوصی برنامه و حداکثر یک گیگابایت باشد.");
            }
            File outputDir = new File(root, "background-results");
            if (!outputDir.exists() && !outputDir.mkdirs()) return failure("ساخت پوشه خروجی ناموفق بود.");
            outputDir = outputDir.getCanonicalFile();
            File output = new File(outputDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator) || output.exists()) {
                return failure("نام فایل خروجی نامعتبر یا تکراری است.");
            }
            partial = new File(outputDir, "." + operationId + ".partial");
            float scale = "strong".equals(preset) ? 1.0f : ("light".equals(preset) ? 1.6f : 1.3f);
            int quality = "strong".equals(preset) ? 48 : ("light".equals(preset) ? 84 : 68);
            PDFBoxResourceLoader.init(getApplicationContext());
            try (PDDocument input = PDDocument.load(source, MemoryUsageSetting.setupTempFileOnly());
                 PDDocument result = new PDDocument(MemoryUsageSetting.setupTempFileOnly())) {
                int pageCount = input.getNumberOfPages();
                if (pageCount < 1 || pageCount > 100) return failure("هر PDF برای فشرده‌سازی پس‌زمینه باید بین ۱ تا ۱۰۰ صفحه داشته باشد.");
                PDFRenderer renderer = new PDFRenderer(input);
                for (int index = 0; index < pageCount; index++) {
                    if (isStopped()) { partial.delete(); return failure("عملیات لغو شد."); }
                    PDPage originalPage = input.getPage(index);
                    PDRectangle crop = originalPage.getCropBox();
                    float pageScale = scale;
                    long pixels = (long) Math.ceil(crop.getWidth() * pageScale) *
                        (long) Math.ceil(crop.getHeight() * pageScale);
                    if (pixels > MAX_PIXELS) pageScale *= (float) Math.sqrt((double) MAX_PIXELS / pixels);
                    Bitmap bitmap = null;
                    try (ByteArrayOutputStream jpeg = new ByteArrayOutputStream()) {
                        bitmap = renderer.renderImage(index, pageScale, ImageType.RGB);
                        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, jpeg)) {
                            return failure("فشرده‌سازی تصویر یکی از صفحات ناموفق بود.");
                        }
                        byte[] imageBytes = jpeg.toByteArray();
                        PDPage page = new PDPage(new PDRectangle(bitmap.getWidth() / pageScale, bitmap.getHeight() / pageScale));
                        result.addPage(page);
                        com.tom_roush.pdfbox.pdmodel.graphics.image.PDImageXObject image =
                            com.tom_roush.pdfbox.pdmodel.graphics.image.PDImageXObject.createFromByteArray(result, imageBytes, "page-" + index + ".jpg");
                        try (com.tom_roush.pdfbox.pdmodel.PDPageContentStream stream =
                            new com.tom_roush.pdfbox.pdmodel.PDPageContentStream(result, page)) {
                            stream.drawImage(image, 0, 0, page.getMediaBox().getWidth(), page.getMediaBox().getHeight());
                        }
                    } finally {
                        if (bitmap != null && !bitmap.isRecycled()) bitmap.recycle();
                    }
                    setProgressAsync(new Data.Builder().putInt("progress", (index + 1) * 95 / pageCount).build());
                }
                result.save(partial);
            }
            if (isStopped()) { partial.delete(); return failure("عملیات لغو شد."); }
            if (!partial.isFile() || partial.length() <= 0) return failure("ساخت PDF فشرده‌شده ناموفق بود.");
            if (partial.length() > MAX_OUTPUT_BYTES) { partial.delete(); return failure("حجم خروجی از سقف ۲۵ مگابایت بیشتر شد."); }
            if (partial.length() >= source.length()) { partial.delete(); return failure("این PDF با تنظیم انتخاب‌شده کوچک‌تر نشد؛ نسخه اصلی را نگه دارید یا شدت دیگری انتخاب کنید."); }
            if (!partial.TosanOperationStore.commitOutput(partial, output)) { partial.delete(); return failure("ثبت فایل خروجی ناموفق بود."); }
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100, null, output.getAbsolutePath(), outputName, "فشرده‌سازی PDF (تصویری)");
            source.delete();
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder()
                .putString("outputPath", output.getAbsolutePath())
                .putString("operationId", operationId)
                .putString("outputName", outputName)
                .putString("operationType", "فشرده‌سازی PDF (تصویری)")
                .build());
        } catch (IOException error) {
            if (partial != null) partial.delete();
            return failure("خواندن یا فشرده‌سازی PDF ناموفق بود؛ ممکن است فایل خراب یا رمزگذاری‌شده باشد.");
        } catch (Exception error) {
            if (partial != null) partial.delete();
            return failure("فشرده‌سازی PDF با خطا مواجه شد.");
        }
    }

    private Result failure(String message) {
        String id = getInputData().getString("operationId");
        TosanOperationStore.save(getApplicationContext(), id, isStopped() ? "CANCELLED" : "FAILED", 0, message, null, null, "فشرده‌سازی PDF (تصویری)");
        String sourcePath = getInputData().getString("sourcePath");
        TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        TosanOperationStore.deleteStagedInput(getApplicationContext(), sourcePath);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }
}