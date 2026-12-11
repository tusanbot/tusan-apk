package ir.tusancn.tools.background;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.pdmodel.PDPage;
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle;
import com.tom_roush.pdfbox.pdmodel.graphics.image.PDImageXObject;
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;

public class TosanImagesToPdfWorker extends Worker {
    private static final long MAX_INPUT_BYTES = 1024L * 1024 * 1024;
    private static final long MAX_OUTPUT_BYTES = 25L * 1024 * 1024;
    private static final long MAX_PIXELS = 8000000L;
    private static final float MARGIN = 24f;

    public TosanImagesToPdfWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull @Override public Result doWork() {
        String[] sourcePaths = getInputData().getStringArray("sourcePaths");
        String outputName = getInputData().getString("outputName");
        String operationId = getInputData().getString("operationId");
        File partial = null;
        try {
            TosanForeground.start(this, getApplicationContext(), operationId, "تبدیل تصاویر به PDF");
            if (sourcePaths == null || sourcePaths.length < 1 || sourcePaths.length > 30 ||
                outputName == null || operationId == null ||
                !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
                return failure("تنظیمات تبدیل تصاویر به PDF معتبر نیست.");
            }
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            File[] sources = new File[sourcePaths.length];
            long totalBytes = 0;
            for (int i = 0; i < sourcePaths.length; i++) {
                File source = new File(sourcePaths[i]).getCanonicalFile();
                if (!source.getPath().startsWith(inputDir.getPath() + File.separator) ||
                    !source.isFile() || source.length() <= 0) {
                    return failure("یکی از تصاویر ورودی معتبر نیست.");
                }
                totalBytes += source.length();
                if (totalBytes > MAX_INPUT_BYTES) return failure("حجم مجموع تصاویر نباید از یک گیگابایت بیشتر باشد.");
                sources[i] = source;
            }
            File outputDir = new File(root, "background-results");
            if (!outputDir.exists() && !outputDir.mkdirs()) return failure("ساخت پوشه خروجی ناموفق بود.");
            outputDir = outputDir.getCanonicalFile();
            File output = new File(outputDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator) || output.exists()) {
                return failure("نام فایل PDF خروجی نامعتبر یا تکراری است.");
            }
            partial = new File(outputDir, "." + operationId + ".partial");
            PDFBoxResourceLoader.init(getApplicationContext());
            try (PDDocument document = new PDDocument(MemoryUsageSetting.setupTempFileOnly())) {
                for (int index = 0; index < sources.length; index++) {
                    if (isStopped()) return failure("عملیات لغو شد.");
                    Bitmap bitmap = null;
                    try (ByteArrayOutputStream jpeg = new ByteArrayOutputStream()) {
                        BitmapFactory.Options bounds = new BitmapFactory.Options();
                        bounds.inJustDecodeBounds = true;
                        BitmapFactory.decodeFile(sources[index].getAbsolutePath(), bounds);
                        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                            return failure("یکی از تصاویر قابل خواندن نیست؛ فقط JPG و PNG پشتیبانی می‌شود.");
                        }
                        int sample = 1;
                        while (((long) Math.ceil((double) bounds.outWidth / sample)) *
                            ((long) Math.ceil((double) bounds.outHeight / sample)) > MAX_PIXELS) sample *= 2;
                        BitmapFactory.Options decode = new BitmapFactory.Options();
                        decode.inSampleSize = sample;
                        decode.inPreferredConfig = Bitmap.Config.RGB_565;
                        bitmap = BitmapFactory.decodeFile(sources[index].getAbsolutePath(), decode);
                        if (bitmap == null) return failure("بارگذاری یکی از تصاویر ناموفق بود.");
                        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 90, jpeg)) {
                            return failure("فشرده‌سازی یکی از تصاویر ناموفق بود.");
                        }
                        byte[] imageBytes = jpeg.toByteArray();
                        boolean landscape = bitmap.getWidth() > bitmap.getHeight();
                        float pageWidth = landscape ? 841.89f : 595.28f;
                        float pageHeight = landscape ? 595.28f : 841.89f;
                        PDPage page = new PDPage(new PDRectangle(pageWidth, pageHeight));
                        document.addPage(page);
                        PDImageXObject image = PDImageXObject.createFromByteArray(
                            document, imageBytes, "image-" + (index + 1) + ".jpg");
                        float scale = Math.min(
                            (pageWidth - MARGIN * 2) / image.getWidth(),
                            (pageHeight - MARGIN * 2) / image.getHeight());
                        float width = image.getWidth() * scale;
                        float height = image.getHeight() * scale;
                        try (PDPageContentStream stream = new PDPageContentStream(document, page)) {
                            stream.drawImage(image, (pageWidth - width) / 2f,
                                (pageHeight - height) / 2f, width, height);
                        }
                    } finally {
                        if (bitmap != null && !bitmap.isRecycled()) bitmap.recycle();
                    }
                    setProgressAsync(new Data.Builder().putInt("progress",
                        (index + 1) * 95 / sources.length).build());
                }
                document.save(partial);
            }
            if (isStopped()) return failure("عملیات لغو شد.");
            if (!partial.isFile() || partial.length() <= 0) return failure("ساخت PDF خروجی ناموفق بود.");
            if (partial.length() > MAX_OUTPUT_BYTES) return failure("حجم PDF خروجی از سقف ۲۵ مگابایت بیشتر شد.");
            if (!partial.TosanOperationStore.commitOutput(partial, output)) return failure("ثبت PDF خروجی ناموفق بود.");
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100,
                null, output.getAbsolutePath(), outputName, "تبدیل تصاویر به PDF");
            for (File source : sources) source.delete();
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder()
                .putString("outputPath", output.getAbsolutePath())
                .putString("outputName", outputName)
                .putString("operationType", "تبدیل تصاویر به PDF")
                .putString("operationId", operationId)
                .build());
        } catch (IOException error) {
            if (isStopped()) return failure("عملیات لغو شد.");
            return failure("خواندن تصاویر یا ساخت PDF ناموفق بود.");
        } catch (Exception error) {
            return failure("تبدیل تصاویر به PDF با خطا مواجه شد.");
        }
    }

    private Result failure(String message) {
        String id = getInputData().getString("operationId");
        String[] paths = getInputData().getStringArray("sourcePaths");
        TosanOperationStore.save(getApplicationContext(), id,
            isStopped() ? "CANCELLED" : "FAILED", 0, message, null, null, "تبدیل تصاویر به PDF");
        TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        TosanOperationStore.deleteStagedInputs(getApplicationContext(), paths);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }
}
