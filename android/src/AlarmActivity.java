package tech.shomoy.app;

import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.*;
import android.util.TypedValue;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.text.SimpleDateFormat;
import java.util.*;

// Full-screen medicine alarm, shown over the lock screen like a clock alarm. It lists every
// medicine due at this time. "Mark taken" opens SHOMOY on those doses, where they are logged
// all at once or one by one; nothing is recorded from this screen.
public class AlarmActivity extends Activity {
    private static final int GREEN = 0xFF183E32, CREAM = 0xFFFFFDF8, INK = 0xFF1B1812, PINK = 0xFFEEA3BE;
    private MediaPlayer player;
    private Vibrator vibrator;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String groups;
    private long at;
    private int minutes = 10;
    private boolean en;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(0xFF1F4A3B);
        getWindow().setNavigationBarColor(GREEN);
        groups = getIntent().getStringExtra("groups");
        at = getIntent().getLongExtra("at", System.currentTimeMillis());
        en = Reminders.store(this).getBoolean("english", false);
        JSONArray parsed;
        try { parsed = new JSONArray(groups); } catch (JSONException | NullPointerException e) { finish(); return; }
        setContentView(layout(parsed));
        ring();
    }

    private int dp(float value) {
        return (int)TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    private TextView text(String value, float sp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        if (bold) view.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        return view;
    }

    private GradientDrawable shape(int color, float radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(radius);
        return shape;
    }

    private View layout(JSONArray parsed) {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(24), dp(56), dp(24), dp(36));
        root.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xFF1F4A3B, GREEN, 0xFF10291F}));

        root.addView(text(en ? "SHOMOY · Medicine" : "সময় · ওষুধ", 17, 0xCCFFFFFF, true));
        Date when = new Date(at);
        TimeZone dhaka = TimeZone.getTimeZone("Asia/Dhaka");
        SimpleDateFormat hm = new SimpleDateFormat("h:mm", Locale.ENGLISH), ap = new SimpleDateFormat("a", Locale.ENGLISH);
        SimpleDateFormat day = new SimpleDateFormat("EEE, MMMM d", en ? Locale.ENGLISH : new Locale("bn", "BD"));
        hm.setTimeZone(dhaka); ap.setTimeZone(dhaka); day.setTimeZone(dhaka);
        TextView time = text(hm.format(when), 84, Color.WHITE, true);
        time.setPadding(0, dp(10), 0, 0);
        root.addView(time);
        root.addView(text(ap.format(when) + "  ·  " + day.format(when), 18, 0xE6FFFFFF, false));

        TextView heading = text(Reminders.title(parsed, at, en), 22, Color.WHITE, true);
        heading.setPadding(0, dp(28), 0, dp(14));
        root.addView(heading);

        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(18), dp(10), dp(18), dp(10));
        list.setBackground(shape(0x1FFFFFFF, dp(26)));
        for (String line : Reminders.lines(parsed, en)) {
            TextView row = text("•  " + line, 18, Color.WHITE, false);
            row.setGravity(Gravity.START);
            row.setPadding(0, dp(8), 0, dp(8));
            list.addView(row);
        }
        ScrollView scroll = new ScrollView(this);
        scroll.addView(list);
        root.addView(scroll, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        // Mark taken: a big round button, like the alarm's main control.
        TextView take = text("✓", 46, INK, true);
        take.setBackground(shape(CREAM, dp(60)));
        take.setElevation(dp(10));
        take.setContentDescription(en ? "Mark taken" : "খাওয়া হয়েছে");
        take.setOnClickListener(v -> openApp());
        LinearLayout.LayoutParams round = new LinearLayout.LayoutParams(dp(120), dp(120));
        round.topMargin = dp(26);
        root.addView(take, round);
        root.addView(text(en ? "Mark taken" : "খাওয়া হয়েছে", 16, Color.WHITE, true));

        // Snooze pill with − and +, 5 to 30 minutes.
        LinearLayout pill = new LinearLayout(this);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        pill.setPadding(dp(8), dp(8), dp(8), dp(8));
        pill.setBackground(shape(PINK, dp(40)));
        TextView less = text("−", 28, INK, true), more = text("+", 28, INK, true);
        TextView label = text("", 18, INK, true);
        for (TextView round2 : new TextView[]{less, more}) round2.setBackground(shape(0x33FFFFFF, dp(28)));
        less.setContentDescription(en ? "Snooze less" : "কম সময়");
        more.setContentDescription(en ? "Snooze more" : "বেশি সময়");
        Runnable paint = () -> label.setText(en ? "Snooze " + minutes + " mins" : minutes + " মিনিট পরে");
        paint.run();
        less.setOnClickListener(v -> { minutes = Math.max(5, minutes - 5); paint.run(); });
        more.setOnClickListener(v -> { minutes = Math.min(30, minutes + 5); paint.run(); });
        label.setOnClickListener(v -> { stop(); Reminders.snooze(this, groups, at, minutes); finish(); });
        pill.addView(less, new LinearLayout.LayoutParams(dp(56), dp(56)));
        pill.addView(label, new LinearLayout.LayoutParams(0, dp(56), 1f));
        pill.addView(more, new LinearLayout.LayoutParams(dp(56), dp(56)));
        LinearLayout.LayoutParams pillSize = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        pillSize.topMargin = dp(26);
        root.addView(pill, pillSize);

        TextView dismiss = text(en ? "Dismiss" : "বন্ধ করুন", 16, 0xCCFFFFFF, true);
        dismiss.setPadding(dp(20), dp(16), dp(20), dp(4));
        dismiss.setOnClickListener(v -> { stop(); cancelNotice(); finish(); });
        root.addView(dismiss);
        return root;
    }

    private void ring() {
        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setDataSource(this, Reminders.alarmSound());
            player.setLooping(true);
            player.prepare();
            player.start();
        } catch (Exception e) {
            player = null;
        }
        vibrator = getSystemService(Vibrator.class);
        if (vibrator != null && vibrator.hasVibrator())
            vibrator.vibrate(VibrationEffect.createWaveform(new long[]{0, 700, 500, 700, 1200}, 0));
        handler.postDelayed(this::stop, 3 * 60000L); // Stop ringing after 3 minutes; the notification stays.
    }

    private void stop() {
        handler.removeCallbacksAndMessages(null);
        if (player != null) {
            try { player.stop(); } catch (IllegalStateException ignored) { }
            player.release();
            player = null;
        }
        if (vibrator != null) vibrator.cancel();
    }

    private void cancelNotice() {
        getSystemService(NotificationManager.class).cancel(Reminders.TAG, 1);
    }

    private void openApp() {
        stop();
        cancelNotice();
        Intent open = Reminders.openApp(this, groups, at);
        KeyguardManager keyguard = getSystemService(KeyguardManager.class);
        if (keyguard != null && keyguard.isKeyguardLocked()) {
            keyguard.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override public void onDismissSucceeded() { startActivity(open); finish(); }
            });
        } else {
            startActivity(open);
            finish();
        }
    }

    @Override public void onBackPressed() {
        stop();
        cancelNotice();
        super.onBackPressed();
    }

    @Override protected void onDestroy() {
        stop();
        super.onDestroy();
    }
}
