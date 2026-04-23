package com.ble.keepalive;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

public class BleKeepAliveService extends Service {
	private static final String CHANNEL_ID = "ble_keepalive";
	private static final int NOTIFICATION_ID = 0xB1E;
	private static final String DEFAULT_TITLE = "蓝牙后台服务";
	private static final String DEFAULT_TEXT = "保持蓝牙连接并在后台采集数据";

	@Override
	public int onStartCommand(Intent intent, int flags, int startId) {
		String title = intent != null ? intent.getStringExtra("title") : null;
		String text = intent != null ? intent.getStringExtra("text") : null;
		if (title == null || title.length() == 0) {
			title = DEFAULT_TITLE;
		}
		if (text == null || text.length() == 0) {
			text = DEFAULT_TEXT;
		}
		ensureChannel();
		Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
			.setContentTitle(title)
			.setContentText(text)
			.setSmallIcon(getApplicationInfo().icon)
			.setOngoing(true)
			.setCategory(NotificationCompat.CATEGORY_SERVICE)
			.setPriority(NotificationCompat.PRIORITY_LOW)
			.build();
		startForeground(NOTIFICATION_ID, notification);
		return START_STICKY;
	}

	@Override
	public void onDestroy() {
		stopForeground(true);
		super.onDestroy();
	}

	@Override
	public IBinder onBind(Intent intent) {
		return null;
	}

	private void ensureChannel() {
		if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
			return;
		}
		NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
		if (manager == null) {
			return;
		}
		NotificationChannel channel = manager.getNotificationChannel(CHANNEL_ID);
		if (channel != null) {
			return;
		}
		channel = new NotificationChannel(CHANNEL_ID, "BLE Keep Alive", NotificationManager.IMPORTANCE_LOW);
		channel.setDescription("BLE background keep alive");
		channel.enableVibration(false);
		channel.setSound(null, null);
		manager.createNotificationChannel(channel);
	}
}
