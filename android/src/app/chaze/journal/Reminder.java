package app.chaze.journal;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * The daily reminder. js/reminders.js hands over the plan: on or off, the time, the words, and today's
 * date once something is written (no reminder that day). The alarm is not an exact one, which Android
 * would need a special permission for, so it can be some minutes late. Alarms are lost when the phone
 * restarts or the app is updated, so it is set again then.
 */
public class Reminder extends BroadcastReceiver {
    private static final String RING = "app.chaze.journal.REMIND";
    private static final String CHANNEL = "reminder";

    /** Keeps the plan and sets the next alarm. */
    static void plan(Context c, String json) {
        store(c).edit().putString("plan", json).apply();
        schedule(c);
    }

    @Override public void onReceive(Context c, Intent intent) {
        if (RING.equals(intent.getAction())) show(c);
        schedule(c);
    }

    private static SharedPreferences store(Context c) { return c.getSharedPreferences("reminder", Context.MODE_PRIVATE); }

    private static JSONObject read(Context c) {
        try {
            return new JSONObject(store(c).getString("plan", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static void schedule(Context c) {
        AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent ring = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminder.class).setAction(RING),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(ring);
        JSONObject plan = read(c);
        String[] time = plan.optString("time").split(":");
        if (!plan.optBoolean("on") || time.length != 2) return;
        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time[0]));
        next.set(Calendar.MINUTE, Integer.parseInt(time[1]));
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) next.add(Calendar.DAY_OF_MONTH, 1);
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), ring);
    }

    private static void show(Context c) {
        JSONObject plan = read(c);
        JSONArray words = plan.optJSONArray("words");
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        if (!plan.optBoolean("on") || words == null || words.length() == 0 || today.equals(plan.optString("skip"))) return;
        NotificationManager manager = manager(c);
        Notification.Builder note = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        manager.notify(1, note
                .setSmallIcon(R.drawable.ic_reminder)
                .setColor(c.getColor(R.color.accent))
                .setContentTitle(c.getString(R.string.app_name))
                .setContentText(words.optString(Calendar.getInstance().get(Calendar.DAY_OF_YEAR) % words.length()))
                .setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
                .setAutoCancel(true)
                .build());
    }

    private static NotificationManager manager(Context c) {
        NotificationManager manager = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.reminder), NotificationManager.IMPORTANCE_DEFAULT));
        }
        return manager;
    }

    /** False when notifications, or only this kind, are switched off for the app. */
    static boolean allowed(Context c) {
        NotificationManager manager = manager(c);
        return manager.areNotificationsEnabled() && (Build.VERSION.SDK_INT < 26
                || manager.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    /** Takes away a reminder still on the screen once the app is open. */
    static void clear(Context c) { manager(c).cancel(1); }
}
