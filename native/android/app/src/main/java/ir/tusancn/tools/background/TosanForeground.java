package ir.tusancn.tools.background;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.ServiceInfo;
import android.os.Build;
import androidx.work.ForegroundInfo;
import androidx.work.Worker;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.concurrent.TimeUnit;

public final class TosanForeground {
    private static final String CHANNEL_ID = "tusan-file-operations";
    private TosanForeground() {}

    public static void start(Worker worker, Context context, String operationId, String title) {
        startWithType(worker, context, operationId, title, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC, false);
    }

    public static void startVideo(Worker worker, Context context, String operationId) throws Exception {
        int type = Build.VERSION.SDK_INT >= 35
            ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING
            : ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
        startWithType(worker, context, operationId, "ویرایش ویدیو", type, true);
    }

    private static void startWithType(Worker worker, Context context, String operationId,
            String title, int serviceType, boolean waitForStart) {
        NotificationManager manager = (NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "عملیات فایل",
                NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("نمایش وضعیت پردازش فایل در پس‌زمینه");
            manager.createNotificationChannel(channel);
        }
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(context, CHANNEL_ID) : new Notification.Builder(context);
        Notification notification = builder.setSmallIcon(android.R.drawable.ic_menu_manage)
            .setContentTitle(title).setContentText("پردازش فایل در پس‌زمینه ادامه دارد.")
            .setCategory(Notification.CATEGORY_PROGRESS).setOngoing(true).setOnlyAlertOnce(true).build();
        int id = operationId == null ? 7143 : (operationId.hashCode() & 0x7fffffff);
        ForegroundInfo info = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? new ForegroundInfo(id, notification, serviceType) : new ForegroundInfo(id, notification);
        ListenableFuture<Void> future = worker.setForegroundAsync(info);
        if (waitForStart) {
            try { future.get(15, TimeUnit.SECONDS); }
            catch (Exception error) { throw new IllegalStateException("Foreground video service could not start", error); }
        }
    }
}
