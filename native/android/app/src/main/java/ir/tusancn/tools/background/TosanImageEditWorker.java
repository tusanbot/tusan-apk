package ir.tusancn.tools.background;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.Paint;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.graphics.RectF;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public class TosanImageEditWorker extends Worker {
    private static final long MAX_INPUT_BYTES = 1024L * 1024 * 1024;
    private static final long MAX_PIXELS = 8_000_000L;
    private static final long MAX_ZIP_BYTES = 250L * 1024 * 1024;

    public TosanImageEditWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    @NonNull @Override public Result doWork() {
        String[] paths = getInputData().getStringArray("sourcePaths");
        String outputName = getInputData().getString("outputName");
        String operationId = getInputData().getString("operationId");
        String format = getInputData().getString("format");
        String filter = getInputData().getString("filter");
        String watermark = getInputData().getString("watermark");
        String watermarkColor = getInputData().getString("watermarkColor");
        String watermarkFont = getInputData().getString("watermarkFont");
        if (watermarkFont == null) watermarkFont = "sans-serif";
        int rotation = getInputData().getInt("rotation", 0);
        int outputWidth = getInputData().getInt("outputWidth", 1600);
        int quality = getInputData().getInt("quality", 88);
        float cropX = getInputData().getFloat("cropX", 0f), cropY = getInputData().getFloat("cropY", 0f);
        float cropW = getInputData().getFloat("cropW", 1f), cropH = getInputData().getFloat("cropH", 1f);
        float textX = getInputData().getFloat("textX", .5f), textY = getInputData().getFloat("textY", .5f);
        float textSize = getInputData().getFloat("textSize", 4f);
        boolean flipH = getInputData().getBoolean("flipH", false), flipV = getInputData().getBoolean("flipV", false);
        File partial = null;
        try {
            TosanForeground.start(this, getApplicationContext(), operationId, "ویرایش گروهی عکس");
            if (paths == null || paths.length < 1 || paths.length > 20 || outputName == null ||
                operationId == null || !outputName.matches("[A-Za-z0-9._-]{1,120}") ||
                !("jpg".equals(format) || "png".equals(format) || "webp".equals(format)) ||
                rotation % 90 != 0 || outputWidth < 320 || outputWidth > 3840 ||
                quality < 10 || quality > 100 || cropX < 0 || cropY < 0 ||
                cropW <= 0 || cropH <= 0 || cropX + cropW > 1.001f || cropY + cropH > 1.001f) {
                return failure("تنظیمات ویرایش گروهی تصویر معتبر نیست.");
            }
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            File outputDir = new File(root, "background-results");
            if (!outputDir.exists() && !outputDir.mkdirs()) return failure("ساخت پوشه خروجی ناموفق بود.");
            outputDir = outputDir.getCanonicalFile();
            File output = new File(outputDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator) || output.exists()) {
                return failure("نام فایل ZIP خروجی نامعتبر یا تکراری است.");
            }
            long total = 0;
            File[] inputs = new File[paths.length];
            for (int i = 0; i < paths.length; i++) {
                File input = new File(paths[i]).getCanonicalFile();
                if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                    !input.isFile() || input.length() <= 0 || input.length() > MAX_INPUT_BYTES) {
                    return failure("یکی از تصاویر ورودی معتبر نیست.");
                }
                total += input.length();
                if (total > MAX_INPUT_BYTES) return failure("حجم مجموع تصاویر از یک گیگابایت بیشتر است.");
                inputs[i] = input;
            }
            partial = new File(outputDir, "." + operationId + ".partial");
            try (FileOutputStream raw = new FileOutputStream(partial);
                 ZipOutputStream zip = new ZipOutputStream(new BufferedOutputStream(raw))) {
                for (int i = 0; i < inputs.length; i++) {
                    if (isStopped()) throw new IOException("cancelled");
                    Bitmap bitmap = edit(inputs[i], rotation, flipH, flipV, cropX, cropY, cropW, cropH,
                        outputWidth, filter, watermark, watermarkColor, watermarkFont, textX, textY, textSize);
                    try {
                        if ("jpg".equals(format) && bitmap.hasAlpha()) {
                            Bitmap opaque = Bitmap.createBitmap(bitmap.getWidth(), bitmap.getHeight(), Bitmap.Config.ARGB_8888);
                            boolean opaqueReady = false;
                            try {
                                Canvas background = new Canvas(opaque); background.drawColor(Color.WHITE);
                                background.drawBitmap(bitmap, 0, 0, new Paint(Paint.FILTER_BITMAP_FLAG));
                                opaqueReady = true;
                            } finally {
                                if (!opaqueReady && !opaque.isRecycled()) opaque.recycle();
                            }
                            bitmap.recycle(); bitmap = opaque;
                        }
                        String base = inputs[i].getName();
                        int dot = base.lastIndexOf('.');
                        if (dot > 0) base = base.substring(0, dot);
                        String ext = "jpg".equals(format) ? "jpg" : format;
                        zip.putNextEntry(new ZipEntry(String.format(Locale.US, "%02d-%s-edited.%s", i + 1, base, ext)));
                        Bitmap.CompressFormat encoding = "jpg".equals(format) ? Bitmap.CompressFormat.JPEG
                            : "png".equals(format) ? Bitmap.CompressFormat.PNG : Bitmap.CompressFormat.WEBP;
                        if (!bitmap.compress(encoding, quality, zip)) throw new IOException("Image encoding failed");
                        zip.closeEntry();
                    } finally { if (!bitmap.isRecycled()) bitmap.recycle(); }
                    setProgressAsync(new Data.Builder().putInt("progress", (i + 1) * 95 / inputs.length).build());
                }
                zip.finish(); zip.flush(); raw.getFD().sync();
            }
            if (isStopped()) return failure("عملیات لغو شد.");
            if (!partial.isFile() || partial.length() <= 0 || partial.length() > MAX_ZIP_BYTES)
                return failure("فایل ZIP خروجی خالی است یا از سقف ۲۵۰ مگابایت بیشتر شده است.");
            if (!TosanOperationStore.commitOutput(partial, output)) return failure("ثبت فایل ZIP خروجی ناموفق بود.");
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100,
                null, output.getAbsolutePath(), outputName, "ویرایش عکس");
            TosanOperationStore.saveProcessedImages(getApplicationContext(), operationId, inputs.length);
            for (File input : inputs) input.delete();
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder().putString("outputPath", output.getAbsolutePath())
                .putString("outputName", outputName).putString("operationType", "ویرایش عکس")
                .putInt("processedImages", inputs.length).build());
        } catch (Exception error) {
            if (isStopped()) return failure("عملیات لغو شد.");
            return failure("پردازش یکی از تصاویر ناموفق بود؛ فرمت یا ابعاد فایل را بررسی کنید.");
        }
    }

    private Bitmap edit(File file, int rotation, boolean flipH, boolean flipV, float cx, float cy,
            float cw, float ch, int maxWidth, String filter, String watermark, String color, String fontName,
            float tx, float ty, float textScale) throws Exception {
        BitmapFactory.Options bounds = new BitmapFactory.Options(); bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("Invalid image");
        long pixels = (long) bounds.outWidth * bounds.outHeight;
        int sample = 1;
        while (pixels / ((long) sample * sample) > MAX_PIXELS) sample *= 2;
        BitmapFactory.Options options = new BitmapFactory.Options(); options.inSampleSize = sample;
        options.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap source = BitmapFactory.decodeFile(file.getAbsolutePath(), options);
        if (source == null) throw new IOException("Decode failed");
        Bitmap oriented = null, cropped = null, resized = null, working = null;
        boolean handedOff = false;
        try {
            Matrix matrix = new Matrix();
            matrix.postRotate(rotation);
            matrix.postScale(flipH ? -1f : 1f, flipV ? -1f : 1f);
            oriented = Bitmap.createBitmap(source, 0, 0, source.getWidth(), source.getHeight(), matrix, true);
            int left = Math.max(0, Math.min(oriented.getWidth() - 1, Math.round(oriented.getWidth() * cx)));
            int top = Math.max(0, Math.min(oriented.getHeight() - 1, Math.round(oriented.getHeight() * cy)));
            int right = Math.max(left + 1, Math.min(oriented.getWidth(), Math.round(oriented.getWidth() * (cx + cw))));
            int bottom = Math.max(top + 1, Math.min(oriented.getHeight(), Math.round(oriented.getHeight() * (cy + ch))));
            cropped = Bitmap.createBitmap(oriented, left, top, right - left, bottom - top);
            float scale = Math.min(1f, (float) maxWidth / cropped.getWidth());
            int outW = Math.max(1, Math.round(cropped.getWidth() * scale));
            int outH = Math.max(1, Math.round(cropped.getHeight() * scale));
            resized = Bitmap.createScaledBitmap(cropped, outW, outH, true);
            working = resized.copy(Bitmap.Config.ARGB_8888, true);
            Canvas canvas = new Canvas(working);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            paint.setColorFilter(filterFor(filter));
            if (!"none".equals(filter)) {
                Bitmap filtered = Bitmap.createBitmap(working.getWidth(), working.getHeight(), Bitmap.Config.ARGB_8888);
                new Canvas(filtered).drawBitmap(working, 0, 0, paint);
                working.recycle();
                working = filtered;
                canvas = new Canvas(working);
            }
            if (watermark != null && !watermark.trim().isEmpty()) {
                float size = Math.max(14f, working.getWidth() * textScale / 100f);
                Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
                textPaint.setTextAlign(Paint.Align.CENTER); textPaint.setTextSize(size);
                textPaint.setFakeBoldText(true); textPaint.setTypeface(android.graphics.Typeface.create(fontName == null ? "sans-serif" : fontName, android.graphics.Typeface.BOLD)); textPaint.setColor(Color.WHITE);
                try { textPaint.setColor(Color.parseColor(color)); } catch (Exception ignored) {}
                textPaint.setShadowLayer(Math.max(2f, size / 16f), 0, 1, Color.BLACK);
                canvas.drawText(watermark.trim(), working.getWidth() * tx,
                    working.getHeight() * ty, textPaint);
            }
            handedOff = true;
            return working;
        } finally {
            if (!handedOff && working != null && !working.isRecycled()) working.recycle();
            if (source != null && !source.isRecycled()) source.recycle();
            if (oriented != null && oriented != source && !oriented.isRecycled()) oriented.recycle();
            if (cropped != null && cropped != oriented && cropped != source && !cropped.isRecycled()) cropped.recycle();
            if (resized != null && resized != cropped && resized != oriented && resized != source && !resized.isRecycled()) resized.recycle();
        }
    }

    private ColorMatrixColorFilter filterFor(String name) {
        ColorMatrix matrix = new ColorMatrix();
        if ("mono".equals(name)) matrix.setSaturation(0f);
        else if ("sepia".equals(name) || "warm".equals(name)) {
            matrix.set(new float[]{.393f,.769f,.189f,0,0,.349f,.686f,.168f,0,0,.272f,.534f,.131f,0,0,0,0,0,1,0});
            if ("warm".equals(name)) matrix.postConcat(new ColorMatrix(new float[]{1.12f,0,0,0,4,0,1.04f,0,0,0,0,0,.92f,0,0,0,0,0,1,0}));
        } else if ("bright".equals(name)) matrix.set(new float[]{1,0,0,0,30,0,1,0,0,30,0,0,1,0,30,0,0,0,1,0});
        else if ("contrast".equals(name) || "vivid".equals(name)) {
            float c = 1.25f, t = 128f * (1f - c);
            matrix.set(new float[]{c,0,0,0,t,0,c,0,0,t,0,0,c,0,t,0,0,0,1,0});
            if ("vivid".equals(name)) { ColorMatrix sat = new ColorMatrix(); sat.setSaturation(1.55f); matrix.postConcat(sat); }
        }
        return new ColorMatrixColorFilter(matrix);
    }

    private Result failure(String message) {
        String id = getInputData().getString("operationId");
        TosanOperationStore.save(getApplicationContext(), id, isStopped() ? "CANCELLED" : "FAILED",
            0, message, null, null, "ویرایش عکس");
        TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        String[] paths = getInputData().getStringArray("sourcePaths");
        if (paths != null) for (String path : paths) TosanOperationStore.deleteStagedInput(getApplicationContext(), path);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }
}
