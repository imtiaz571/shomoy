package tech.shomoy.app;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.provider.Settings;
import android.graphics.*;
import android.webkit.*;
import android.widget.FrameLayout;
import androidx.credentials.*;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.io.*;
import org.json.*;

public class MainActivity extends Activity {
    private static final String SITE = "https://shomoy.tech";
    private WebView web;
    private FrameLayout root;
    private ValueCallback<Uri[]> picker;
    private Uri photo; // Camera output for the open chooser, if any.
    private CancellationSignal googleRequest;
    private static final String GOOGLE_CLIENT = "483868956690-sf2jt3fktj1sv51e8cu4l2uvcm9tc37e.apps.googleusercontent.com";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        Reminders.channel(this);
        web = new WebView(this);
        // A WebView draws under its own padding, so the system-bar space goes on a container.
        root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        bars(false);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri url = req.getUrl();
                if (url.toString().startsWith(SITE + "/") && !url.getPath().startsWith("/api/")) return false;
                if (req.isForMainFrame() && "https".equals(url.getScheme()) && req.hasGesture()) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (ActivityNotFoundException ignored) { }
                }
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (!uri.toString().startsWith(SITE + "/")) return null;
                String path = uri.getPath().substring(1);
                if (req.isForMainFrame()) path = "index.html";
                else if (!path.startsWith("assets/")) return null;
                String mime = path.endsWith(".js") || path.endsWith(".mjs") ? "text/javascript"
                    : path.endsWith(".css") ? "text/css" : path.endsWith(".svg") ? "image/svg+xml"
                    : path.endsWith(".html") ? "text/html" : path.endsWith(".wasm") ? "application/wasm"
                    : "application/octet-stream";
                try {
                    if (path.contains("..")) throw new IOException();
                    return new WebResourceResponse(mime, "UTF-8", getAssets().open(path));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null, null);
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                // "Take photo" (capture="environment") opens the camera; "Choose file" opens documents.
                Intent camera = params.isCaptureEnabled() ? camera() : null;
                Intent select = camera != null ? camera : new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "application/pdf"})
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(select, 1); }
                catch (ActivityNotFoundException | SecurityException e) { picker = null; photo = null; return false; }
                return true;
            }

            @Override public boolean onJsPrompt(WebView view, String url, String message, String value, JsPromptResult result) {
                if (!url.startsWith(SITE + "/")) return false;
                if ("somoy-bars".equals(message)) {
                    bars("dark".equals(value));
                    result.confirm("ok");
                    return true;
                }
                if ("somoy-google".equals(message)) {
                    if (googleRequest != null || !url.equals(view.getUrl())) result.cancel();
                    else {
                        result.confirm("pending");
                        view.post(MainActivity.this::googleSignIn);
                    }
                    return true;
                }
                if (!"somoy-reminders".equals(message)) return false;
                try { result.confirm(handle(new JSONObject(value))); }
                catch (JSONException | RuntimeException e) { result.cancel(); }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        web.loadUrl(route(getIntent()));
    }

    // Status and navigation bars take the page colour; their icons stay readable in either theme.
    private void bars(boolean dark) {
        int color = dark ? 0xFF1D1A16 : 0xFFFFFDF8;
        root.setBackgroundColor(color);
        web.setBackgroundColor(color);
        android.view.Window window = getWindow();
        if (Build.VERSION.SDK_INT < 35) {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            window.getInsetsController().setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            int light = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            android.view.View decor = window.getDecorView();
            int flags = decor.getSystemUiVisibility();
            decor.setSystemUiVisibility(dark ? flags & ~light : flags | light);
        }
    }

    private void googleSignIn() {
        if (isDestroyed() || googleRequest != null) return;
        googleRequest = new CancellationSignal();
        try {
            GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(new GetSignInWithGoogleOption.Builder(GOOGLE_CLIENT).build()).build();
            CredentialManager.create(this).getCredentialAsync(this, request, googleRequest, this::runOnUiThread,
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override public void onResult(GetCredentialResponse response) {
                        Credential credential = response.getCredential();
                        try {
                            if (GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                finishGoogle(GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken(), false);
                                return;
                            }
                        } catch (Exception ignored) { /* Invalid credential data. */ }
                        finishGoogle(null, false);
                    }
                    @Override public void onError(GetCredentialException e) {
                        finishGoogle(null, e instanceof GetCredentialCancellationException);
                    }
                });
        } catch (RuntimeException e) { finishGoogle(null, false); }
    }

    private void finishGoogle(String token, boolean cancelled) {
        googleRequest = null;
        if (isDestroyed() || web.getUrl() == null || !web.getUrl().startsWith(SITE + "/")) return;
        String value = token == null ? "null" : JSONObject.quote(token);
        web.evaluateJavascript("window.somoyAndroid?.googleResult?.(" + value + "," + cancelled + ")", null);
    }

    @Override protected void onDestroy() {
        if (googleRequest != null) googleRequest.cancel();
        super.onDestroy();
    }

    private String handle(JSONObject data) throws JSONException {
        String id = data.optString("id");
        NotificationManager manager = getSystemService(NotificationManager.class);
        boolean enabled = manager.areNotificationsEnabled()
            && manager.getNotificationChannel(Reminders.CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
        switch (data.getString("action")) {
            case "exact":
                return Build.VERSION.SDK_INT < 31 || getSystemService(AlarmManager.class).canScheduleExactAlarms() ? "yes" : "no";
            case "settings":
                if (Build.VERSION.SDK_INT >= 31) startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    Uri.parse("package:" + getPackageName())));
                break;
            case "permission":
                if (enabled) return "yes";
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != 0) {
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 2);
                    return "pending";
                }
                startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                return "no";
            case "enabled": return enabled && Reminders.store(this).contains(id) ? "yes" : "no";
            case "profiles": return new JSONArray(Reminders.store(this).getAll().keySet()).toString();
            case "save": Reminders.update(this, id, data.getJSONArray("times"), data.getBoolean("english"), data.optString("name")); break;
            case "fullscreen":
                return Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent() ? "yes" : "no";
            case "fullscreen-settings":
                if (Build.VERSION.SDK_INT >= 34) startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    Uri.parse("package:" + getPackageName())));
                break;
            case "remove": Reminders.remove(this, id); break;
            case "clear": Reminders.remove(this, null); break;
            default: throw new JSONException("Unknown action");
        }
        return "ok";
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code == 2) web.evaluateJavascript("window.somoyAndroid?.permissionResult?.(" +
            (results.length > 0 && results[0] == 0) + ")", null);
    }

    // A camera intent that writes to a fresh private file, or null when the phone has no camera app.
    private Intent camera() {
        Intent capture = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (capture.resolveActivity(getPackageManager()) == null) return null;
        File[] old = CameraProvider.dir(this).listFiles();
        if (old != null) for (File file : old) file.delete();
        photo = CameraProvider.uri("photo-" + System.currentTimeMillis() + ".jpg");
        capture.setClipData(ClipData.newRawUri("", photo));
        return capture.putExtra(MediaStore.EXTRA_OUTPUT, photo)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    // Camera photos are often over the 4 MB upload limit and stored sideways with an EXIF tag:
    // scale the longest side to 2400 px, turn it upright and save it as JPEG.
    private boolean prepare(Uri uri) {
        try {
            File file = CameraProvider.file(this, uri);
            if (file.length() == 0) return false;
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getPath(), bounds);
            int longest = Math.max(bounds.outWidth, bounds.outHeight);
            if (longest <= 0) return false;
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = 1;
            while (longest / (options.inSampleSize * 2) >= 2400) options.inSampleSize *= 2;
            Bitmap bitmap = BitmapFactory.decodeFile(file.getPath(), options);
            if (bitmap == null) return false;
            Matrix matrix = new Matrix();
            float scale = Math.min(1f, 2400f / Math.max(bitmap.getWidth(), bitmap.getHeight()));
            matrix.postScale(scale, scale);
            int turn = new android.media.ExifInterface(file.getPath()).getAttributeInt(
                android.media.ExifInterface.TAG_ORIENTATION, android.media.ExifInterface.ORIENTATION_NORMAL);
            matrix.postRotate(turn == android.media.ExifInterface.ORIENTATION_ROTATE_90 ? 90
                : turn == android.media.ExifInterface.ORIENTATION_ROTATE_180 ? 180
                : turn == android.media.ExifInterface.ORIENTATION_ROTATE_270 ? 270 : 0);
            Bitmap upright = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
            try (OutputStream out = new FileOutputStream(file)) {
                if (!upright.compress(Bitmap.CompressFormat.JPEG, 88, out)) return false;
            }
            return file.length() > 0 && file.length() <= 4 * 1024 * 1024;
        } catch (IOException | RuntimeException | OutOfMemoryError e) {
            return false;
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code == 1 && picker != null && photo != null) {
            ValueCallback<Uri[]> callback = picker;
            Uri shot = photo;
            picker = null;
            photo = null;
            if (result != RESULT_OK) { callback.onReceiveValue(null); return; }
            new Thread(() -> {
                boolean ready = prepare(shot);
                runOnUiThread(() -> {
                    callback.onReceiveValue(ready ? new Uri[]{shot} : null);
                    if (!ready) web.evaluateJavascript("window.somoyAndroid?.cameraFailed?.()", null);
                });
            }).start();
            return;
        }
        if (code == 1 && picker != null) {
            Uri[] files = WebChromeClient.FileChooserParams.parseResult(result, data);
            if (files != null) for (Uri file : files) {
                if (!"content".equals(file.getScheme())) { files = null; break; }
            }
            picker.onReceiveValue(files);
            picker = null;
        }
    }

    // A reminder opens that profile's medicines; "take" (HH:mm) picks out the doses that rang.
    private String route(Intent intent) {
        String id = intent.getAction(), take = intent.getStringExtra("take");
        if (id == null || !id.matches("[a-fA-F0-9]{24}")) return SITE + "/";
        return SITE + "/medicines?id=" + id + (take != null && take.matches("([01]\\d|2[0-3]):[0-5]\\d") ? "&take=" + take : "");
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (route(intent).contains("?")) web.loadUrl(route(intent));
    }

    private void handleBack() {
        // The app router knows the current screen even after same-document tab changes.
        web.evaluateJavascript("window.somoyAndroid?.back?.()", handled -> {
            if (!"true".equals(handled) && !isFinishing() && !isDestroyed()) finish();
        });
    }

    @Override public void onBackPressed() {
        handleBack();
    }
}
