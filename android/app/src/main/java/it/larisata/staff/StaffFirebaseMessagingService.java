package it.larisata.staff;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public final class StaffFirebaseMessagingService extends FirebaseMessagingService {
    @Override
    public void onNewToken(String token) {
        super.onNewToken(token);
        MainActivity.saveFcmToken(this, token);
        MainActivity.dispatchFcmTokenToWeb(token);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        super.onMessageReceived(message);
        RemoteMessage.Notification remoteNotification = message.getNotification();
        String title = remoteNotification != null && remoteNotification.getTitle() != null
            ? remoteNotification.getTitle() : "Nuova prenotazione · La Risata";
        String body = remoteNotification != null && remoteNotification.getBody() != null
            ? remoteNotification.getBody() : "È arrivata una nuova richiesta di prenotazione.";

        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                MainActivity.PUSH_CHANNEL_ID,
                "Nuove prenotazioni",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Avvisi quando arriva una nuova prenotazione a La Risata.");
            channel.enableVibration(true);
            manager.createNotificationChannel(channel);
        }

        Intent openApp = new Intent(this, MainActivity.class);
        openApp.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this, 1, openApp, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, MainActivity.PUSH_CHANNEL_ID)
            : new Notification.Builder(this).setPriority(Notification.PRIORITY_HIGH);
        Notification notification = builder
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_EVENT)
            .build();

        manager.notify((int) (System.currentTimeMillis() & 0x7fffffff), notification);
    }
}
