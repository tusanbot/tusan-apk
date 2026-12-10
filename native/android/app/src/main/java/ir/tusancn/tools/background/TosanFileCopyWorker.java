package ir.tusancn.tools.background;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;

public class TosanFileCopyWorker extends Worker {
    public TosanFileCopyWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull @Override
    public Result doWork() {
        String sourcePath = getInputData().getString("sourcePath");
        String outputName = getInputData().getString("outputName");
        if (sourcePath == null || outputName == null || !outputName.matches("[A-Za-z0-9._-]{1,120}")) {
            return Result.failure(new Data.Builder().putString("error", "ورودی عملیات معتبر نیست.").build());
        }
        File root;
        File source;
        try {
            root = getApplicationContext().getFilesDir().getCanonicalFile();
            source = new File(sourcePath).getCanonicalFile();
            if (!source.getPath().startsWith(root.getPath() + File.separator) || !source.isFile()) {
                return Result.failure(new Data.Builder().putString("error", "فایل ورودی در فضای خصوصی برنامه موجود نیست.").build());
            }
            File outputDir = new File(getApplicationContext().getFilesDir(), "background-results");
            if (!outputDir.exists() && !outputDir.mkdirs()) throw new IllegalStateException("ساخت پوشه خروجی ناموفق بود.");
            File output = new File(outputDir, outputName).getCanonicalFile();
            if (!output.getPath().startsWith(outputDir.getCanonicalPath() + File.separator)) {
                return Result.failure();
            }
            long total = Math.max(1, source.length());
            byte[] buffer = new byte[64 * 1024];
            long copied = 0;
            try (FileInputStream in = new FileInputStream(source); FileOutputStream out = new FileOutputStream(output)) {
                int count;
                while ((count = in.read(buffer)) != -1) {
                    if (isStopped()) return Result.failure(new Data.Builder().putString("error", "عملیات لغو شد.").build());
                    out.write(buffer, 0, count);
                    copied += count;
                    setProgressAsync(new Data.Builder().putInt("progress", (int)Math.min(99, copied * 100 / total)).build());
                }
                out.getFD().sync();
            }
            setProgressAsync(new Data.Builder().putInt("progress", 100).build());
            return Result.success(new Data.Builder().putString("outputPath", output.getAbsolutePath()).build());
        } catch (Exception error) {
            return Result.retry();
        }
    }
}
