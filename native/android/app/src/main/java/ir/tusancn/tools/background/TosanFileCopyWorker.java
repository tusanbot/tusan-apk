package ir.tusancn.tools.background;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;

public class TosanFileCopyWorker extends Worker {
    public TosanFileCopyWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull @Override
    public Result doWork() {
        String sourcePath = getInputData().getString("sourcePath");
        String outputName = getInputData().getString("outputName");
        String operationId = getInputData().getString("operationId");
        if (sourcePath == null || outputName == null || operationId == null ||
            !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
            return failure("ورودی عملیات معتبر نیست.");
        }

        File partial = null;
        try {
            TosanForeground.start(this, getApplicationContext(), operationId, "انتقال فایل");
            File root = getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            File source = new File(sourcePath).getCanonicalFile();
            if (!source.getPath().startsWith(inputDir.getPath() + File.separator) || !source.isFile()) {
                return failure("فایل ورودی در فضای خصوصی برنامه موجود نیست.");
            }

            File outputDir = new File(root, "background-results");
            if (!outputDir.exists() && !outputDir.mkdirs()) {
                return failure("ساخت پوشه خروجی ناموفق بود.");
            }
            outputDir = outputDir.getCanonicalFile();
            File output = new File(outputDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getPath() + File.separator)) {
                return failure("مسیر خروجی نامعتبر است.");
            }
            partial = new File(outputDir, "." + operationId + ".partial");
            long total = Math.max(1, source.length());
            byte[] buffer = new byte[64 * 1024];
            long copied = 0;

            try (FileInputStream in = new FileInputStream(source);
                 FileOutputStream out = new FileOutputStream(partial)) {
                int count;
                while ((count = in.read(buffer)) != -1) {
                    if (isStopped()) {
                        partial.delete();
                        return failure("عملیات لغو شد.");
                    }
                    out.write(buffer, 0, count);
                    copied += count;
                    setProgressAsync(new Data.Builder().putInt(
                        "progress", (int)Math.min(99, copied * 100 / total)).build());
                }
                out.getFD().sync();
            }

            if (isStopped()) {
                partial.delete();
                return failure("عملیات لغو شد.");
            }
            if (output.exists()) {
                partial.delete();
                return failure("فایل خروجی هم‌نام از قبل وجود دارد؛ نام دیگری انتخاب کنید.");
            }
            if (!partial.TosanOperationStore.commitOutput(partial, output)) {
                return failure("ثبت نهایی فایل خروجی ناموفق بود.");
            }
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            TosanOperationStore.save(getApplicationContext(), operationId, "SUCCEEDED", 100, null, output.getAbsolutePath(), outputName, "انتقال فایل");
            source.delete();
            TosanOperationStore.cleanupInputs(getApplicationContext(), operationId);
            return Result.success(new Data.Builder()
                .putString("outputPath", output.getAbsolutePath())
                .putString("operationId", operationId)
                .build());
        } catch (IOException error) {
            if (partial != null) partial.delete();
            if (getRunAttemptCount() < 2 && !isStopped()) {
                TosanOperationStore.save(getApplicationContext(), operationId, "ENQUEUED", 0, null, null, outputName, "انتقال فایل");
                return Result.retry();
            }
            return failure("انتقال فایل پس از چند تلاش ناموفق متوقف شد.");
        } catch (Exception error) {
            if (partial != null) partial.delete();
            return failure("اجرای عملیات با خطا مواجه شد.");
        }
    }

    private Result failure(String message) {
        String id = getInputData().getString("operationId");
        String sourcePath = getInputData().getString("sourcePath");
        TosanOperationStore.save(getApplicationContext(), id, isStopped() ? "CANCELLED" : "FAILED", 0, message, null, null, "انتقال فایل");
        TosanOperationStore.cleanupPartial(getApplicationContext(), id);
        TosanOperationStore.deleteStagedInput(getApplicationContext(), sourcePath);
        return Result.failure(new Data.Builder().putString("error", message).build());
    }
}
