package tech.shomoy.app;

import android.app.*;
import android.content.*;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import org.json.*;
import java.util.*;

public class Reminders extends BroadcastReceiver {
    // A new channel id: Android fixes a channel's sound when it is created, and the old
    // "medicine" channel used the plain notification sound.
    static final String CHANNEL = "medicine-alarm";
    private static final String FIRE = "tech.shomoy.app.DOSE";
    static final String SNOOZE = "tech.shomoy.app.SNOOZE";
    static final String TAG = "alarm";
    private static final long DAY = 86400000L;

    static SharedPreferences store(Context c) {
        return c.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    static void channel(Context c) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        boolean en = store(c).getBoolean("english", false);
        NotificationChannel channel = new NotificationChannel(CHANNEL, en ? "Medicine alarms" : "ওষুধের অ্যালার্ম",
            NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(alarmSound(), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[]{0, 700, 500, 700});
        manager.createNotificationChannel(channel);
        manager.deleteNotificationChannel("medicine");
    }

    static Uri alarmSound() {
        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        return sound != null ? sound : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
    }

    // Each entry is [first, last] or [first, last, "Medicine 500 mg · 1 tablet"].
    static void update(Context c, String id, JSONArray times, boolean english, String name) throws JSONException {
        if (!id.matches("[a-fA-F0-9]{24}")) throw new JSONException("Invalid profile");
        for (int i = 0; i < times.length(); i++) {
            JSONArray pair = times.getJSONArray(i);
            if (pair.getLong(0) <= 0 || pair.getLong(1) < pair.getLong(0)) throw new JSONException("Invalid time");
        }
        JSONObject value = new JSONObject().put("name", name == null ? "" : name).put("times", times);
        store(c).edit().putString(id, value.toString()).putBoolean("english", english).apply();
        schedule(c);
    }

    static void remove(Context c, String id) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (id == null) {
            store(c).edit().clear().apply();
            manager.cancelAll();
        } else {
            store(c).edit().remove(id).apply();
            manager.cancel(id, 1);
            manager.cancel(TAG, 1);
        }
        schedule(c);
    }

    // Dhaka has a fixed UTC+6 offset. Each pair describes the first and last dose at one time of day.
    static long next(long start, long end, long now) {
        if (start <= now) start += ((now - start) / DAY + 1) * DAY;
        return start <= end ? start : Long.MAX_VALUE;
    }

    static void schedule(Context c) {
        schedule(c, 0);
    }

    private static void schedule(Context c, long firedAt) {
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        Intent fire = new Intent(c, Reminders.class).setAction(FIRE);
        long now = System.currentTimeMillis(), earliest = Long.MAX_VALUE;
        JSONArray due = new JSONArray();
        for (Map.Entry<String, ?> entry : store(c).getAll().entrySet()) {
            if (!(entry.getValue() instanceof String)) continue;
            try {
                String raw = (String)entry.getValue();
                JSONObject value = raw.startsWith("[") ? new JSONObject().put("times", new JSONArray(raw)) : new JSONObject(raw);
                JSONArray times = value.getJSONArray("times");
                JSONArray items = new JSONArray();
                boolean hit = false;
                for (int i = 0; i < times.length(); i++) {
                    JSONArray pair = times.getJSONArray(i);
                    long start = pair.getLong(0), end = pair.getLong(1);
                    if (firedAt > 0 && next(start, end, firedAt - 1) <= now) {
                        hit = true;
                        String label = pair.optString(2, "");
                        if (!label.isEmpty()) items.put(label);
                    }
                    earliest = Math.min(earliest, next(start, end, now));
                }
                if (hit) due.put(new JSONObject().put("id", entry.getKey()).put("name", value.optString("name", "")).put("items", items));
            } catch (JSONException ignored) { /* Replaced at the next sync. */ }
        }
        if (due.length() > 0) show(c, due.toString(), firedAt);
        fire.putExtra("at", earliest);
        PendingIntent pending = PendingIntent.getBroadcast(c, 0, fire, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (earliest == Long.MAX_VALUE) {
            alarms.cancel(pending);
            return;
        }
        exact(alarms, earliest, pending);
    }

    private static void exact(AlarmManager alarms, long at, PendingIntent pending) {
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
                return;
            } catch (SecurityException ignored) { /* Access was revoked. */ }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
    }

    // Ring the same medicines again later. Snoozes live only on this phone until the next alarm.
    static void snooze(Context c, String groups, long at, int minutes) {
        c.getSystemService(NotificationManager.class).cancel(TAG, 1);
        Intent again = new Intent(c, Reminders.class).setAction(SNOOZE).putExtra("groups", groups).putExtra("at", at);
        PendingIntent pending = PendingIntent.getBroadcast(c, 1, again, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        exact(c.getSystemService(AlarmManager.class), System.currentTimeMillis() + minutes * 60000L, pending);
    }

    @Override public void onReceive(Context c, Intent intent) {
        if ((SNOOZE + ".TAP").equals(intent.getAction())) {
            String groups = intent.getStringExtra("groups");
            if (groups != null) snooze(c, groups, intent.getLongExtra("at", System.currentTimeMillis()), 10);
            return;
        }
        if (SNOOZE.equals(intent.getAction())) {
            String groups = intent.getStringExtra("groups");
            if (groups != null) show(c, groups, intent.getLongExtra("at", System.currentTimeMillis()));
            return;
        }
        schedule(c, FIRE.equals(intent.getAction()) ? intent.getLongExtra("at", 0) : 0);
    }

    // Dhaka clock time of a reminder, "08:00", used to open the matching doses in the app.
    static String clock(long at) {
        long minutes = ((at + 6 * 3600000L) % DAY + DAY) % DAY / 60000L;
        return String.format(Locale.ROOT, "%02d:%02d", minutes / 60, minutes % 60);
    }

    static String period(long at, boolean en) {
        int hour = Integer.parseInt(clock(at).substring(0, 2));
        if (hour < 12) return en ? "morning" : "সকালের";
        if (hour < 17) return en ? "afternoon" : "দুপুরের";
        if (hour < 20) return en ? "evening" : "সন্ধ্যার";
        return en ? "night" : "রাতের";
    }

    static String title(JSONArray groups, long at, boolean en) {
        String when = period(at, en);
        String name = groups.length() == 1 ? groups.optJSONObject(0).optString("name", "") : "";
        if (groups.length() > 1) return en ? "Time for " + when + " medicine · " + groups.length() + " people"
            : when + " ওষুধের সময় · " + groups.length() + " জন";
        if (name.isEmpty()) return en ? "Time for your " + when + " medicine" : when + " ওষুধের সময়";
        return en ? name + "’s " + when + " medicine" : name + "-এর " + when + " ওষুধ";
    }

    static List<String> lines(JSONArray groups, boolean en) {
        List<String> lines = new ArrayList<>();
        for (int g = 0; g < groups.length(); g++) {
            JSONObject group = groups.optJSONObject(g);
            JSONArray items = group.optJSONArray("items");
            String prefix = groups.length() > 1 && !group.optString("name").isEmpty() ? group.optString("name") + ": " : "";
            if (items == null || items.length() == 0) lines.add(prefix + (en ? "Your scheduled medicine" : "নির্ধারিত ওষুধ"));
            else for (int i = 0; i < items.length(); i++) lines.add(prefix + items.optString(i));
        }
        return lines;
    }

    static Intent openApp(Context c, String groups, long at) {
        String id = "";
        try { id = new JSONArray(groups).getJSONObject(0).getString("id"); } catch (JSONException ignored) { }
        return new Intent(c, MainActivity.class).setAction(id).putExtra("take", clock(at))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    }

    static void show(Context c, String groups, long at) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        channel(c);
        boolean en = store(c).getBoolean("english", false);
        JSONArray parsed;
        try { parsed = new JSONArray(groups); } catch (JSONException e) { return; }
        String heading = title(parsed, at, en);
        String text = String.join(", ", lines(parsed, en));
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent tap = PendingIntent.getActivity(c, 0, openApp(c, groups, at), flags);
        Intent screen = new Intent(c, AlarmActivity.class).putExtra("groups", groups).putExtra("at", at)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        PendingIntent full = PendingIntent.getActivity(c, 1, screen, flags);
        Intent later = new Intent(c, Reminders.class).setAction(SNOOZE + ".TAP").putExtra("groups", groups).putExtra("at", at);
        PendingIntent snoozeTap = PendingIntent.getBroadcast(c, 2, later, flags);
        Notification.Builder builder = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.clock).setContentTitle(heading).setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(String.join("\n", lines(parsed, en))))
            .setCategory(Notification.CATEGORY_ALARM).setAutoCancel(true).setContentIntent(tap)
            .setFullScreenIntent(full, true)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.clock)
                .setContentTitle(en ? "Medicine reminder" : "ওষুধের রিমাইন্ডার").build())
            .addAction(new Notification.Action.Builder(null, en ? "Snooze 10 min" : "১০ মিনিট পরে", snoozeTap).build())
            .addAction(new Notification.Action.Builder(null, en ? "Mark taken" : "খাওয়া হয়েছে", tap).build());
        manager.notify(TAG, 1, builder.build());
    }
}
