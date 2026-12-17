package ir.tusancn.tools.background;

import android.content.Context;
import android.graphics.Color;
import android.text.Spannable;
import android.text.SpannableString;
import android.text.style.ForegroundColorSpan;
import android.text.style.TypefaceSpan;
import android.text.style.StyleSpan;
import android.graphics.Typeface;
import android.os.Handler;
import android.media.MediaMetadataRetriever;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.effect.Crop;
import androidx.media3.transformer.Effects;
import androidx.media3.effect.Presentation;
import androidx.media3.effect.OverlayEffect;
import androidx.media3.effect.StaticOverlaySettings;
import androidx.media3.effect.TextOverlay;
import androidx.media3.transformer.Composition;
import androidx.media3.transformer.DefaultEncoderFactory;
import androidx.media3.transformer.EditedMediaItem;
import androidx.media3.transformer.ExportException;
import androidx.media3.transformer.ExportResult;
import androidx.media3.transformer.ProgressHolder;
import androidx.media3.transformer.Transformer;
import androidx.media3.transformer.VideoEncoderSettings;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

@UnstableApi
public class TosanVideoEditWorker extends Worker {
    public TosanVideoEditWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    @NonNull @Override public Result doWork() {
        String id = getInputData().getString("operationId");
        String sourcePath = getInputData().getString("sourcePath");
        String outputName = getInputData().getString("outputName");
        File partial = null;
        Transformer[] transformerRef = new Transformer[1];
        CountDownLatch finished = new CountDownLatch(1);
        AtomicReference<Throwable> failure = new AtomicReference<>();
        Handler main = new Handler(Looper.getMainLooper());
        try {
            if (id == null || sourcePath == null || outputName == null ||
                !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
                return fail("تنظیمات ویرایش ویدیو معتبر نیست.", id, sourcePath, null);
            }
            TosanForeground.startVideo(this, getApplicationContext(), id);
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            File source = new File(sourcePath).getCanonicalFile();
            if (!source.getPath().startsWith(inputDir.getPath() + File.separator) ||
                !source.isFile() || source.length() <= 0 || source.length() > 1024L * 1024 * 1024) {
                return fail("فایل ویدیویی ورودی معتبر نیست یا از سقف یک گیگابایت بیشتر است.", id, sourcePath, null);
            }
            File resultDir = new File(root, "background-results");
            if (!resultDir.exists() && !resultDir.mkdirs()) return fail("ساخت پوشه خروجی ناموفق بود.", id, sourcePath, null);
            resultDir = resultDir.getCanonicalFile();
            File output = new File(resultDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(resultDir.getPath() + File.separator)) {
                return fail("مسیر خروجی نامعتبر است.", id, sourcePath, null);
            }
            if (output.exists()) {
                return fail("فایل خروجی هم‌نام از قبل وجود دارد؛ برای جلوگیری از بازنویسی فایل قبلی، نام دیگری انتخاب کنید.",
                    id, sourcePath, null);
            }
            partial = new File(resultDir, "." + id + ".partial.mp4");
            if (partial.exists() && !partial.delete()) {
                return fail("پاک‌سازی خروجی موقت اجرای قبلی ناموفق بود.", id, sourcePath, partial);
            }

            long startMs = getInputData().getLong("startMs", 0L);
            long endMs = getInputData().getLong("endMs", 0L);
            float left = clamp(getInputData().getFloat("cropLeft", -1f), -1f, 1f);
            float right = clamp(getInputData().getFloat("cropRight", 1f), -1f, 1f);
            float bottom = clamp(getInputData().getFloat("cropBottom", -1f), -1f, 1f);
            float top = clamp(getInputData().getFloat("cropTop", 1f), -1f, 1f);
            int longSide = getInputData().getInt("outputLongSide", 1280);
            int bitrate = getInputData().getInt("bitrate", 2500000);
            boolean mute = getInputData().getBoolean("mute", false);
            String watermark = getInputData().getString("watermark");
            String watermarkColor = getInputData().getString("watermarkColor");
            String watermarkFont = getInputData().getString("watermarkFont");
            if (watermarkFont == null) watermarkFont = "sans-serif";
            float watermarkX = clamp(getInputData().getFloat("watermarkX", 0.78f), 0f, 1f);
            float watermarkY = clamp(getInputData().getFloat("watermarkY", 0.88f), 0f, 1f);
            float watermarkScale = clamp(getInputData().getFloat("watermarkScale", 0.5f), 0.15f, 1f);
            if (startMs < 0 || endMs <= startMs || endMs - startMs > 6L * 60 * 60 * 1000 ||
                right - left < .05f || top - bottom < .05f || longSide < 320 || longSide > 3840 ||
                bitrate < 250000 || bitrate > 12000000) {
                return fail("بازه زمانی یا تنظیمات خروجی ویدیو خارج از محدوده مجاز است.", id, sourcePath, partial);
            }

            MediaItem item = new MediaItem.Builder().setUri(android.net.Uri.fromFile(source))
                .setClippingConfiguration(new MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs(startMs).setEndPositionMs(endMs).build()).build();
            List<androidx.media3.common.Effect> effects = new ArrayList<>();
            if (left > -.999f || right < .999f || bottom > -.999f || top < .999f) {
                effects.add(new Crop(left, right, bottom, top));
            }
            MediaMetadataRetriever metadata = new MediaMetadataRetriever();
            int sourceWidth;
            int sourceHeight;
            try {
                metadata.setDataSource(source.getAbsolutePath());
                sourceWidth = Integer.parseInt(metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH));
                sourceHeight = Integer.parseInt(metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT));
                String rotationValue = metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION);
                int rotation = rotationValue == null ? 0 : Integer.parseInt(rotationValue);
                if (sourceWidth <= 0 || sourceHeight <= 0) throw new IllegalArgumentException("Invalid video dimensions");
                if (rotation == 90 || rotation == 270) {
                    int swap = sourceWidth; sourceWidth = sourceHeight; sourceHeight = swap;
                }
            } finally { metadata.release(); }
            double croppedWidth = sourceWidth * ((right - left) / 2.0);
            double croppedHeight = sourceHeight * ((top - bottom) / 2.0);
            if (croppedWidth <= 0 || croppedHeight <= 0) {
                return fail("ابعاد ویدیوی ورودی قابل تشخیص نیست.", id, sourcePath, partial);
            }
            double targetHeight = longSide * croppedHeight / croppedWidth;
            double scale = Math.min(1.0, Math.sqrt(16000000.0 / (longSide * targetHeight)));
            int outputWidth = Math.max(2, ((int)Math.floor(longSide * scale / 2.0)) * 2);
            int outputHeight = Math.max(2, ((int)Math.floor(targetHeight * scale / 2.0)) * 2);
            effects.add(Presentation.createForWidthAndHeight(outputWidth, outputHeight, Presentation.LAYOUT_STRETCH_TO_FIT));
            if (watermark != null && !watermark.trim().isEmpty()) {
                String text = watermark.trim();
                SpannableString styled = new SpannableString(text.substring(0, Math.min(80, text.length())));
                int color = Color.WHITE;
                try { if (watermarkColor != null) color = Color.parseColor(watermarkColor); }
                catch (IllegalArgumentException ignored) {}
                styled.setSpan(new ForegroundColorSpan(color), 0, styled.length(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
                styled.setSpan(new TypefaceSpan(watermarkFont), 0, styled.length(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
                styled.setSpan(new StyleSpan(Typeface.BOLD), 0, styled.length(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
                StaticOverlaySettings settings = new StaticOverlaySettings.Builder()
                    .setBackgroundFrameAnchor(watermarkX * 2f - 1f, 1f - watermarkY * 2f)
                    .setOverlayFrameAnchor(0f, 0f)
                    .setScale(watermarkScale, watermarkScale)
                    .build();
                effects.add(new OverlayEffect(Collections.<androidx.media3.effect.TextureOverlay>singletonList(TextOverlay.createStaticTextOverlay(styled, settings))));
            }
            EditedMediaItem edited = new EditedMediaItem.Builder(item)
                .setRemoveAudio(mute)
                .setEffects(new Effects(Collections.emptyList(), effects)).build();

            Transformer.Listener listener = new Transformer.Listener() {
                @Override public void onCompleted(Composition composition, ExportResult result) { finished.countDown(); }
                @Override public void onError(Composition composition, ExportResult result, ExportException error) {
                    failure.set(error); finished.countDown();
                }
            };
            final File finalPartial = partial;
            main.post(() -> {
                try {
                    DefaultEncoderFactory encoder = new DefaultEncoderFactory.Builder(getApplicationContext())
                        .setRequestedVideoEncoderSettings(new VideoEncoderSettings.Builder().setBitrate(bitrate).build()).build();
                    transformerRef[0] = new Transformer.Builder(getApplicationContext())
                        .setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC)
                        .setEnsureFileStartsOnVideoFrameEnabled(true)
                        .setEncoderFactory(encoder).addListener(listener).build();
                    transformerRef[0].start(edited, finalPartial.getAbsolutePath());
                } catch (Throwable error) { failure.set(error); finished.countDown(); }
            });

            ProgressHolder holder = new ProgressHolder();
            boolean cancellationRequested = false;
            while (!finished.await(500, TimeUnit.MILLISECONDS)) {
                if (isStopped()) {
                    cancellationRequested = true;
                    // Cancel on the main thread, then wait for Media3's listener before
                    // touching the output file. Otherwise the encoder may keep writing
                    // to a partial file after the Worker has already returned.
                    main.post(() -> {
                        Transformer active = transformerRef[0];
                        try {
                            if (active != null) active.cancel();
                        } catch (RuntimeException cancelError) {
                            failure.compareAndSet(null, cancelError);
                        } finally {
                            // Transformer.cancel() is synchronous: Media3 blocks until its
                            // internal export operation has released codecs, muxer and loaders.
                            // A cancelled export intentionally does not dispatch onCompleted/onError.
                            finished.countDown();
                        }
                    });
                    break;
                }
                main.post(() -> {
                    if (transformerRef[0] == null || finished.getCount() == 0) return;
                    try {
                        if (transformerRef[0].getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) {
                            setProgressAsync(new Data.Builder().putInt("progress", Math.max(0, Math.min(99, holder.progress))).build());
                        }
                    } catch (RuntimeException ignored) {}
                });
            }
            if (cancellationRequested || isStopped()) {
                // Do not return while Media3 may still be reading the staged source or
                // writing the partial output. WorkManager can interrupt a Worker during
                // cancellation, so absorb interrupts until the Transformer listener
                // confirms that its encoder has actually stopped.
                boolean interrupted = false;
                while (finished.getCount() > 0) {
                    try {
                        finished.await(1, TimeUnit.SECONDS);
                    } catch (InterruptedException ignored) {
                        interrupted = true;
                    }
                }
                if (interrupted) Thread.currentThread().interrupt();
                return fail("عملیات ویرایش ویدیو لغو شد.", id, sourcePath, partial);
            }
            if (failure.get() != null) {
                String detail = failure.get().getMessage();
                return fail("پردازش ویدیو ناموفق بود: " + (detail == null ? "قالب یا کدک ورودی پشتیبانی نمی‌شود." : detail), id, sourcePath, partial);
            }
            if (!partial.isFile() || partial.length() <= 0 || partial.length() > 1024L * 1024 * 1024) {
                return fail("فایل خروجی ویدیو معتبر نیست یا از سقف یک گیگابایت بیشتر است.", id, sourcePath, partial);
            }
            if (!TosanOperationStore.commitOutput(partial, output)) return fail("ثبت نهایی فایل ویدیویی ناموفق بود.", id, sourcePath, partial);
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            TosanOperationStore.save(getApplicationContext(), id, "SUCCEEDED", 100, null,
                output.getAbsolutePath(), outputName, "ویرایش ویدیو");
            TosanOperationStore.saveProcessedMinutes(getApplicationContext(), id,
                Math.max(1, (int)Math.ceil((endMs - startMs) / 60000.0)));
            TosanOperationStore.cleanupInputs(getApplicationContext(), id);
            return Result.success(new Data.Builder().putString("outputPath", output.getAbsolutePath())
                .putString("outputName", outputName).putString("operationType", "ویرایش ویدیو")
                .putInt("processedMinutes", Math.max(1, (int)Math.ceil((endMs - startMs) / 60000.0))).build());
        } catch (InterruptedException error) {
            // An interrupt can arrive while the encoder is still active, before the
            // loop observes isStopped(). Request cancellation and wait for Media3's
            // terminal callback before fail() releases the staged input and partial.
            main.post(() -> {
                Transformer active = transformerRef[0];
                try {
                    if (active != null) active.cancel();
                } catch (RuntimeException cancelError) {
                    failure.compareAndSet(null, cancelError);
                } finally {
                    // cancel() returns only after Media3's internal resources are released.
                    // Cancellation does not trigger the export completion/error listener.
                    finished.countDown();
                }
            });
            boolean interrupted = true;
            while (finished.getCount() > 0) {
                try {
                    finished.await(1, TimeUnit.SECONDS);
                } catch (InterruptedException ignored) {
                    interrupted = true;
                }
            }
            if (interrupted) Thread.currentThread().interrupt();
            return fail("عملیات ویرایش ویدیو متوقف شد.", id, sourcePath, partial);
        } catch (Exception error) {
            return fail("اجرای موتور ویرایش ویدیو با خطا مواجه شد.", id, sourcePath, partial);
        }
    }

    private Result fail(String message, String id, String sourcePath, File partial) {
        return fail(message, id, sourcePath, partial, true);
    }

    private Result fail(String message, String id, String sourcePath, File partial, boolean cleanupPartialFile) {
        if (cleanupPartialFile && partial != null && partial.exists()) partial.delete();
        TosanOperationStore.save(getApplicationContext(), id, isStopped() ? "CANCELLED" : "FAILED",
            0, message, null, null, "ویرایش ویدیو");
        if (cleanupPartialFile) TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        TosanOperationStore.deleteStagedInput(getApplicationContext(), sourcePath);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }

    private static float clamp(float value, float min, float max) { return Math.max(min, Math.min(max, value)); }
}
