package ir.tusancn.tools.background;

import android.content.Context;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.ForegroundInfo;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.googlecode.tesseract.android.TessBaseAPI;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.rendering.ImageType;
import com.tom_roush.pdfbox.rendering.PDFRenderer;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

public class TosanOcrWorker extends Worker {
    private static final long MAX_INPUT_BYTES = 1024L * 1024 * 1024;
    private static final long MAX_IMAGE_PIXELS = 16000000L;
    private static final int MAX_PDF_PAGES = 30;
    private static final long MAX_TEXT_BYTES = 10L * 1024 * 1024;
    private static final String OPERATION_TYPE = "استخراج متن OCR";
    private static final String FAS_URL = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.0.0/fas.traineddata";
    private static final String ENG_URL = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.0.0/eng.traineddata";
    private static final String FAS_SHA512 = "867015ae3218a4fd7de65d83ed526a4cbf40a1c5463b7ae731c391ecae4857e621cddf0d832f53c35a959131598210ea794c67cf1fea502cca98d66895cc7f06";
    private static final String ENG_SHA512 = "90aadb5e0c368781f94add808f6b4dd31d8e244c9fecbe6a233070cac9a4fc071fd23a09e4a7e041db8e26880a6debbdf32a6b701c28687b2ed1cac81f4c1d14";

    public TosanOcrWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    @NonNull @Override public Result doWork() {
        String sourcePath = getInputData().getString("sourcePath");
        String outputName = getInputData().getString("outputName");
        String operationId = getInputData().getString("operationId");
        String language = getInputData().getString("language");
        File partial = null;
        TessBaseAPI engine = null;
        int processedPages = 1;
        boolean modelsReady = false;
        try {
            enterForeground(operationId);
            if (sourcePath == null || outputName == null || operationId == null ||
                !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
                !("fas+eng".equals(language) || "eng".equals(language))) {
                return failure("تنظیمات OCR معتبر نیست.");
            }
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            File source = new File(sourcePath).getCanonicalFile();
            if (!source.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !source.isFile() || source.length() <= 0 || source.length() > MAX_INPUT_BYTES) {
                return failure("فایل ورودی OCR معتبر نیست یا از سقف یک گیگابایت بیشتر است.");
            }
            File resultsDir = new File(root, "background-results");
            if (!resultsDir.exists() && !resultsDir.mkdirs()) return failure("ساخت پوشه خروجی OCR ناموفق بود.");
            resultsDir = resultsDir.getCanonicalFile();
            File output = new File(resultsDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(resultsDir.getPath() + File.separator) || output.exists()) {
                return failure("نام فایل خروجی OCR نامعتبر یا تکراری است.");
            }
            partial = new File(resultsDir, "." + operationId + ".partial");
            File dataRoot = new File(root, "tesseract");
            File tessdata = new File(dataRoot, "tessdata");
            if (!tessdata.exists() && !tessdata.mkdirs()) return failure("ساخت فضای مدل‌های OCR ناموفق بود.");
            if ("fas+eng".equals(language)) {
                ensureModel(new File(tessdata, "fas.traineddata"), FAS_URL, FAS_SHA512);
                ensureModel(new File(tessdata, "eng.traineddata"), ENG_URL, ENG_SHA512);
            } else {
                ensureModel(new File(tessdata, "eng.traineddata"), ENG_URL, ENG_SHA512);
            }
            modelsReady = true;
            if (isStopped()) return failure("عملیات OCR لغو شد.");

            engine = new TessBaseAPI();
            if (!engine.init(dataRoot.getAbsolutePath(), language)) {
                return failure("راه‌اندازی موتور OCR یا بارگذاری مدل زبان ناموفق بود.");
            }
            engine.setPageSegMode(TessBaseAPI.PageSegMode.PSM_AUTO);
            StringBuilder result = new StringBuilder();
            boolean hasRecognizedText = false;
            if (isPdf(source)) {
                PDFBoxResourceLoader.init(getApplicationContext());
                try (PDDocument document = PDDocument.load(source, MemoryUsageSetting.setupTempFileOnly())) {
                    int pages = document.getNumberOfPages();
                    if (pages < 1 || pages > MAX_PDF_PAGES) return failure("این نسخه حداکثر ۳۰ صفحه PDF را در هر نوبت OCR می‌کند.");
                    processedPages = pages;
                    PDFRenderer renderer = new PDFRenderer(document);
                    for (int index = 0; index < pages; index++) {
                        if (isStopped()) return failure("عملیات OCR لغو شد.");
                        Bitmap bitmap = null;
                        try {
                            float scale = 1.5f;
                            com.tom_roush.pdfbox.pdmodel.common.PDRectangle crop = document.getPage(index).getCropBox();
                            double pixels = Math.ceil(crop.getWidth() * scale) * Math.ceil(crop.getHeight() * scale);
                            if (pixels > MAX_IMAGE_PIXELS) scale *= (float)Math.sqrt(MAX_IMAGE_PIXELS / pixels);
                            bitmap = renderer.renderImage(index, scale, ImageType.RGB);
                            engine.setImage(bitmap);
                            String pageText = engine.getUTF8Text();
                            if (index > 0) result.append("\n\n");
                            result.append("صفحه ").append(index + 1).append("\n");
                            if (pageText != null && !pageText.trim().isEmpty()) { result.append(pageText.trim()); hasRecognizedText = true; }
                        } finally {
                            if (bitmap != null && !bitmap.isRecycled()) bitmap.recycle();
                            engine.clear();
                        }
                        updateProgress((index + 1) * 95 / pages);
                    }
                }
            } else {
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(source.getAbsolutePath(), bounds);
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0 ||
                    (long)bounds.outWidth * bounds.outHeight > 250000000L) {
                    return failure("ابعاد تصویر ورودی معتبر نیست یا بیش از حد بزرگ است.");
                }
                int sample = 1;
                while ((long)(bounds.outWidth / sample) * (bounds.outHeight / sample) > MAX_IMAGE_PIXELS) sample *= 2;
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inSampleSize = sample;
                options.inPreferredConfig = Bitmap.Config.ARGB_8888;
                Bitmap bitmap = BitmapFactory.decodeFile(source.getAbsolutePath(), options);
                if (bitmap == null) return failure("خواندن تصویر برای OCR ناموفق بود.");
                try {
                    engine.setImage(bitmap);
                    String imageText = engine.getUTF8Text();
                    if (imageText != null && !imageText.trim().isEmpty()) { result.append(imageText.trim()); hasRecognizedText = true; }
                } finally {
                    bitmap.recycle();
                    engine.clear();
                }
                updateProgress(95);
            }
            if (isStopped()) return failure("عملیات OCR لغو شد.");
            String extractedText = result.toString().trim();
            if (!hasRecognizedText || extractedText.isEmpty()) return failure("متنی در فایل ورودی شناسایی نشد؛ کیفیت تصویر، وضوح متن و زبان انتخاب‌شده را بررسی کنید.");
            byte[] textBytes = extractedText.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            if (textBytes.length > MAX_TEXT_BYTES) return failure("حجم متن استخراج‌شده بیش از حد مجاز است.");
            try (FileOutputStream stream = new FileOutputStream(partial);
                 BufferedOutputStream outputStream = new BufferedOutputStream(stream)) {
                outputStream.write(textBytes);
                outputStream.flush();
                stream.getFD().sync();
            }
            if (isStopped()) return failure("عملیات OCR لغو شد.");
            if (!TosanOperationStore.commitOutput(partial, output)) return failure("ذخیره نتیجه OCR ناموفق بود.");
            updateProgress(100);
            TosanOperationStore.saveProcessedPages(getApplicationContext(), operationId, processedPages);
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100,
                null, output.getAbsolutePath(), outputName, OPERATION_TYPE);
            TosanOperationStore.deleteStagedInput(getApplicationContext(), sourcePath);
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder().putString("outputPath", output.getAbsolutePath())
                .putString("outputName", outputName).putString("operationType", OPERATION_TYPE)
                .putString("operationId", operationId)
                .putInt("processedPages", processedPages).build());
        } catch (Exception error) {
            if (isStopped()) return failure("عملیات OCR لغو شد.");
            if (!modelsReady) {
                TosanOperationStore.save(getApplicationContext(), operationId, "ENQUEUED", 0,
                    "در انتظار اتصال برای دریافت مدل زبان OCR", null, outputName, OPERATION_TYPE);
                if (getRunAttemptCount() < 3) return Result.retry();
                return failure("مدل زبان OCR پس از چند تلاش بارگیری نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.");
            }
            return failure("پردازش OCR ناموفق بود؛ سلامت فایل ورودی را بررسی کنید.");
        } finally {
            if (engine != null) engine.recycle();
        }
    }

    private void enterForeground(String operationId) throws Exception {
        Context context = getApplicationContext();
        String channelId = "tusan-ocr-background";
        NotificationManager manager = (NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(channelId, "پردازش OCR",
                NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("نمایش وضعیت استخراج متن در پس‌زمینه");
            manager.createNotificationChannel(channel);
        }
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(context, channelId)
            : new Notification.Builder(context);
        Notification notification = builder
            .setSmallIcon(android.R.drawable.ic_menu_search)
            .setContentTitle("استخراج متن در حال اجراست")
            .setContentText("پردازش فایل در پس‌زمینه ادامه دارد.")
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build();
        int notificationId = operationId == null ? 7142 : (operationId.hashCode() & 0x7fffffff);
        ForegroundInfo foreground = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? new ForegroundInfo(notificationId, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            : new ForegroundInfo(notificationId, notification);
        setForegroundAsync(foreground).get(15, TimeUnit.SECONDS);
    }

    private void updateProgress(int progress) {
        setProgressAsync(new Data.Builder().putInt("progress", Math.max(0, Math.min(99, progress))).build());
    }

    private static boolean isPdf(File file) {
        return file.getName().toLowerCase(Locale.ROOT).endsWith(".pdf");
    }

    private void ensureModel(File destination, String url, String expectedSha512) throws Exception {
        if (destination.isFile() && sha512(destination).equals(expectedSha512)) return;
        if (destination.exists()) destination.delete();
        File partial = new File(destination.getParentFile(), "." + destination.getName() + ".download");
        String mirror = url.replace(
            "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.0.0/",
            "https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_fast@4.0.0/");
        String[] candidates = url.equals(mirror) ? new String[] { url } : new String[] { url, mirror };
        Exception lastError = null;
        for (String candidate : candidates) {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection)new URL(candidate).openConnection();
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(60000);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("User-Agent", "TosanTools-Android-OCR/1.1");
                connection.connect();
                int status = connection.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) throw new IOException("OCR model server returned HTTP " + status);
                long length = connection.getContentLengthLong();
                if (length <= 0 || length > 20L * 1024 * 1024) throw new IOException("Invalid OCR model size");
                try (InputStream input = new BufferedInputStream(connection.getInputStream());
                     FileOutputStream output = new FileOutputStream(partial)) {
                    byte[] buffer = new byte[64 * 1024];
                    int count;
                    long total = 0;
                    while ((count = input.read(buffer)) != -1) {
                        if (isStopped()) throw new IOException("OCR model download cancelled");
                        total += count;
                        if (total > 20L * 1024 * 1024) throw new IOException("OCR model is too large");
                        output.write(buffer, 0, count);
                    }
                    output.getFD().sync();
                }
                if (!sha512(partial).equals(expectedSha512)) throw new IOException("OCR model SHA-512 verification failed");
                if (!partial.renameTo(destination)) throw new IOException("Could not install OCR model");
                return;
            } catch (Exception error) {
                if (isStopped()) throw error;
                lastError = error;
            } finally {
                if (connection != null) connection.disconnect();
                if (partial.exists()) partial.delete();
            }
        }
        throw new IOException("دانلود مدل OCR از سرورهای اصلی و جایگزین ناموفق بود؛ اتصال اینترنت را بررسی کنید.", lastError);
    }

    private static String sha512(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-512");
        try (InputStream input = new BufferedInputStream(new java.io.FileInputStream(file))) {
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder hex = new StringBuilder();
        for (byte value : digest.digest()) hex.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return hex.toString();
    }

    private Result failure(String message) {
        String id = getInputData().getString("operationId");
        String source = getInputData().getString("sourcePath");
        TosanOperationStore.save(getApplicationContext(), id,
            isStopped() ? "CANCELLED" : "FAILED", 0, message, null, null, OPERATION_TYPE);
        TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        TosanOperationStore.deleteStagedInput(getApplicationContext(), source);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }
}
