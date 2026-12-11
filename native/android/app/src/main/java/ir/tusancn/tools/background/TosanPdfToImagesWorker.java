package ir.tusancn.tools.background;

import android.content.Context;
import android.graphics.Bitmap;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.rendering.ImageType;
import com.tom_roush.pdfbox.rendering.PDFRenderer;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public class TosanPdfToImagesWorker extends Worker {
    private static final long MAX_INPUT_BYTES = 1024L * 1024 * 1024;
    private static final long MAX_OUTPUT_BYTES = 25L * 1024 * 1024;
    private static final long MAX_PIXELS = 8000000L;

    public TosanPdfToImagesWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull @Override public Result doWork() {
        String sourcePath = getInputData().getString("sourcePath");
        String outputName = getInputData().getString("outputName");
        String operationId = getInputData().getString("operationId");
        String format = getInputData().getString("format");
        int from = getInputData().getInt("fromPage", 0);
        int to = getInputData().getInt("toPage", 0);
        float requestedScale = getInputData().getFloat("scale", 1.6f);
        File partial = null;
        try {
            TosanForeground.start(this, getApplicationContext(), operationId, "تبدیل PDF به تصاویر");
            if (sourcePath == null || outputName == null || operationId == null ||
                !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
                !("png".equals(format) || "jpeg".equals(format)) ||
                from < 1 || to < from || to - from > 19 ||
                requestedScale < 1.0f || requestedScale > 3.0f) {
                return failure("تنظیمات تبدیل PDF به تصویر معتبر نیست.");
            }
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            File source = new File(sourcePath).getCanonicalFile();
            if (!source.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !source.isFile() || source.length() <= 0 || source.length() > MAX_INPUT_BYTES) {
                return failure("فایل PDF ورودی معتبر نیست یا از سقف یک گیگابایت بیشتر است.");
            }
            File outputDir = new File(root, "background-results");
            if (!outputDir.exists() && !outputDir.mkdirs()) return failure("ساخت پوشه خروجی ناموفق بود.");
            outputDir = outputDir.getCanonicalFile();
            File output = new File(outputDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator) || output.exists()) {
                return failure("نام فایل ZIP خروجی نامعتبر یا تکراری است.");
            }
            partial = new File(outputDir, "." + operationId + ".partial");
            PDFBoxResourceLoader.init(getApplicationContext());
            try (PDDocument document = PDDocument.load(source, MemoryUsageSetting.setupTempFileOnly())) {
                int pageCount = document.getNumberOfPages();
                if (to > pageCount) return failure("بازه صفحات از تعداد صفحات PDF بیشتر است.");
                PDFRenderer renderer = new PDFRenderer(document);
                try (FileOutputStream fileOutput = new FileOutputStream(partial);
                     ZipOutputStream zip = new ZipOutputStream(new BufferedOutputStream(fileOutput))) {
                    for (int pageNumber = from; pageNumber <= to; pageNumber++) {
                        if (isStopped()) throw new IOException("Operation cancelled");
                        int index = pageNumber - 1;
                        float scale = requestedScale;
                        com.tom_roush.pdfbox.pdmodel.common.PDRectangle crop =
                            document.getPage(index).getCropBox();
                        long pixels = (long) Math.ceil(crop.getWidth() * scale) *
                            (long) Math.ceil(crop.getHeight() * scale);
                        if (pixels > MAX_PIXELS) scale *= (float) Math.sqrt((double) MAX_PIXELS / pixels);
                        Bitmap bitmap = null;
                        try {
                            bitmap = renderer.renderImage(index, scale, ImageType.RGB);
                            String extension = "jpeg".equals(format) ? "jpg" : "png";
                            String entryName = String.format(Locale.US, "page-%04d.%s", pageNumber, extension);
                            zip.putNextEntry(new ZipEntry(entryName));
                            Bitmap.CompressFormat bitmapFormat = "jpeg".equals(format)
                                ? Bitmap.CompressFormat.JPEG : Bitmap.CompressFormat.PNG;
                            if (!bitmap.compress(bitmapFormat, 88, zip)) {
                                throw new IOException("Image encoding failed");
                            }
                            zip.closeEntry();
                        } finally {
                            if (bitmap != null && !bitmap.isRecycled()) bitmap.recycle();
                        }
                        setProgressAsync(new Data.Builder().putInt("progress",
                            (pageNumber - from + 1) * 95 / (to - from + 1)).build());
                    }
                    zip.finish();
                    zip.flush();
                    fileOutput.getFD().sync();
                }
            }
            if (isStopped()) return failure("عملیات لغو شد.");
            if (!partial.isFile() || partial.length() <= 0) return failure("ساخت فایل ZIP خروجی ناموفق بود.");
            if (partial.length() > MAX_OUTPUT_BYTES) return failure("حجم فایل ZIP خروجی از سقف ۲۵ مگابایت بیشتر شد.");
            if (!TosanOperationStore.commitOutput(partial, output)) return failure("ثبت فایل ZIP خروجی ناموفق بود.");
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100,
                null, output.getAbsolutePath(), outputName, "تبدیل PDF به تصاویر");
            source.delete();
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder()
                .putString("outputPath", output.getAbsolutePath())
                .putString("outputName", outputName)
                .putString("operationType", "تبدیل PDF به تصاویر")
                .putString("operationId", operationId)
                .build());
        } catch (IOException error) {
            if (isStopped()) return failure("عملیات لغو شد.");
            return failure("خواندن PDF یا ساخت تصاویر خروجی ناموفق بود؛ ممکن است فایل خراب یا رمزگذاری‌شده باشد.");
        } catch (Exception error) {
            return failure("تبدیل PDF به تصاویر با خطا مواجه شد.");
        }
    }

    private Result failure(String message) {
        String id = getInputData().getString("operationId");
        String sourcePath = getInputData().getString("sourcePath");
        TosanOperationStore.save(getApplicationContext(), id,
            isStopped() ? "CANCELLED" : "FAILED", 0, message, null, null, "تبدیل PDF به تصاویر");
        TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        TosanOperationStore.deleteStagedInput(getApplicationContext(), sourcePath);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }
}
