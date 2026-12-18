package io.github.subterfugus.kinetic;

import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.View;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.util.Map;

/** Native pieces the web journal cannot do inside an Android WebView. Called from dist/native.js. */
@CapacitorPlugin(name = "KineticNative")
public class KineticNativePlugin extends Plugin {

    private ChatGPTListener listener;

    @PluginMethod
    public synchronized void chatGPTStart(PluginCall call) {
        try {
            if (listener != null) listener.close();
            ChatGPTListener pending = new ChatGPTListener(call.getString("state", ""), 300000);
            listener = pending;
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                try { pending.close(); } catch (IOException ignored) {}
            }, 300000);
            JSObject out = new JSObject();
            out.put("redirect", pending.redirect());
            call.resolve(out);
        } catch (Exception e) { call.reject("Could not start sign-in."); }
    }

    @PluginMethod
    public synchronized void chatGPTWait(PluginCall call) {
        ChatGPTListener pending = listener;
        if (pending == null || !pending.redirect().equals(call.getString("redirect"))) {
            call.reject("Sign-in expired.");
            return;
        }
        new Thread(() -> {
            try {
                Map<String,String> result = pending.await();
                JSObject out = new JSObject();
                for (Map.Entry<String,String> entry : result.entrySet()) out.put(entry.getKey(), entry.getValue());
                getBridge().executeOnMainThread(() -> {
                    // The callback page also offers a link on Android versions that restrict background launches.
                    Intent intent = new Intent(getContext(), MainActivity.class);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                    getContext().startActivity(intent);
                });
                call.resolve(out);
            } catch (Exception e) { call.reject("Sign-in expired."); }
        }).start();
    }

    @Override
    protected synchronized void handleOnDestroy() {
        try { if (listener != null) listener.close(); } catch (IOException ignored) {}
    }

    // Public signing keys have no CORS header. All other OpenAI requests use fetch directly.
    @PluginMethod
    public void chatGPTKeys(PluginCall call) {
        new Thread(() -> {
            HttpsURLConnection conn = null;
            try {
                conn = (HttpsURLConnection) new URL("https://auth.openai.com/.well-known/jwks.json").openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                if (conn.getResponseCode() != 200) throw new IOException();
                try (java.util.Scanner input = new java.util.Scanner(conn.getInputStream(), "UTF-8")) {
                    call.resolve(new JSObject(input.useDelimiter("\\A").next()));
                }
            } catch (Exception e) { call.reject("Could not verify sign-in."); }
            finally { if (conn != null) conn.disconnect(); }
        }).start();
    }

    // Ciphertext only. A write replaces the entire token set, including the rotated refresh token.
    @PluginMethod
    public void chatGPTFile(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")) {
            call.reject("Invalid registration.");
            return;
        }
        AtomicFile file = new AtomicFile(new File(getContext().getNoBackupFilesDir(), "chatgpt-" + id));
        JSObject out = new JSObject();
        try {
            switch (call.getString("op", "")) {
                case "read":
                    if (file.getBaseFile().exists()) out.put("data", new String(file.readFully(), StandardCharsets.US_ASCII));
                    break;
                case "write":
                    String data = call.getString("data", "");
                    if (!data.matches("[A-Za-z0-9_-]{38,60000}")) throw new IOException();
                    FileOutputStream stream = file.startWrite();
                    try {
                        stream.write(data.getBytes(StandardCharsets.US_ASCII));
                        file.finishWrite(stream);
                    } catch (IOException e) {
                        file.failWrite(stream);
                        throw e;
                    }
                    break;
                case "delete": file.delete(); break;
                default: throw new IOException();
            }
            call.resolve(out);
        } catch (IOException e) { call.reject("Could not access the ChatGPT sign-in."); }
    }

    // The journal can override the device theme, so choose both bars from the WebView theme.
    private static final int LIGHT_STATUS = Color.parseColor("#BCD5FF");
    private static final int DARK_STATUS = Color.parseColor("#0B4AA3");
    private static final int LIGHT_NAV = Color.parseColor("#FFFFFF");
    private static final int DARK_NAV = Color.parseColor("#171B27");

    private boolean dark = false;

    // A widget tap waiting for the web app (see handleOnNewIntent and takeWidgetAction).
    private String widgetAction = null;

    /** WebView cannot download blob: links, so backups, CSV exports and share images go through Android's "Save as" picker. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "kinetic-export");
        String type = call.getString("type", "application/octet-stream");
        if (call.getString("data") == null) {
            call.reject("Nothing to save.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(type.split(";")[0].trim());
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "saveFileResult");
    }

    @ActivityCallback
    private void saveFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject out = new JSObject();
            out.put("saved", false);
            call.resolve(out);
            return;
        }
        String data = call.getString("data", "");
        boolean binary = Boolean.TRUE.equals(call.getBoolean("base64", false));
        new Thread(() -> {
            try {
                Export.write(getContext().getContentResolver().openOutputStream(uri, "wt"), data, binary);
                // A document provider can fail on close. Only a fully closed file counts as a backup.
                JSObject out = new JSObject();
                out.put("saved", true);
                call.resolve(out);
            } catch (Throwable e) {
                // Throwable, not Exception: an OutOfMemoryError here would otherwise end the whole app.
                call.reject("The file could not be saved: " + e.getMessage());
            }
        }).start();
    }

    // Independent of the Android activity, so JVM tests can simulate a failing provider.
    static final class Export {
        static void write(OutputStream output, String data, boolean binary) throws IOException {
            if (output == null) throw new IOException("Android could not open the chosen file.");
            try (OutputStream stream = output) {
                if (binary) {
                    stream.write(Base64.decode(data, Base64.DEFAULT));
                } else {
                    // Encode large exports in pieces to avoid a second full-sized copy of a journal with photos.
                    Writer writer = new OutputStreamWriter(stream, StandardCharsets.UTF_8);
                    for (int i = 0; i < data.length(); i += 65536) writer.write(data, i, Math.min(65536, data.length() - i));
                    writer.flush();
                }
            }
        }
    }

    /**
     * Capacitor's default copies the last call's options (here the whole backup text) into the activity's saved state while the
     * "Save as" picker covers the app. A backup with photos is far over Android's ~1 MB limit for that, and the app crashes with
     * TransactionTooLargeException. Saving nothing only means a save is not resumed if Android kills the app behind the picker.
     */
    @Override
    protected Bundle saveInstanceState() {
        return null;
    }

    /** Opens a web address in the phone's browser, e.g. the APK download for an update. */
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) {
            call.reject("Only https web addresses can be opened.");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (android.content.ActivityNotFoundException e) {
            call.reject("No browser is installed to open this link.", e);
        }
    }

    /** Keeps the screen on during a workout; Android WebView has no Screen Wake Lock API. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getBridge().executeOnMainThread(() -> {
            if (getActivity() == null) {
                call.reject("The app window is not available.");
                return;
            }
            Window window = getActivity().getWindow();
            if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    /** Paints the system bar areas with the journal's theme background and picks readable icons. */
    @PluginMethod
    public void setTheme(PluginCall call) {
        dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getBridge().executeOnMainThread(() -> {
            applyTheme();
            call.resolve();
        });
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        // Capacitor's SystemBars resets the bars on rotation or theme changes; reapply after it runs.
        getActivity().getWindow().getDecorView().post(this::applyTheme);
    }

    /**
     * The home-screen widget's data. The journal is in the WebView's IndexedDB, out of native code's reach, so dist/widget.js
     * pushes today's totals after each save, on start, on resume and at midnight. A locked summary carries only the date.
     */
    @PluginMethod
    public void updateWidget(PluginCall call) {
        WidgetModel.Data d = new WidgetModel.Data();
        d.present = true;
        d.date = call.getString("date", "");
        d.locked = Boolean.TRUE.equals(call.getBoolean("locked", false));
        if (!WidgetModel.isDate(d.date)) {
            call.reject("A date in yyyy-MM-dd form is needed.");
            return;
        }
        if (!d.locked) {
            d.kcal = amount(call, "kcal");
            d.kcalTarget = amount(call, "kcalTarget");
            d.protein = amount(call, "protein");
            d.proteinTarget = amount(call, "proteinTarget");
            d.waterOn = Boolean.TRUE.equals(call.getBoolean("waterOn", false));
            d.water = amount(call, "water");
            d.waterTarget = amount(call, "waterTarget");
            d.imperial = "imperial".equals(call.getString("units", "metric"));
        }
        WidgetStore.save(getContext(), d);
        KineticWidget.updateAll(getContext());
        call.resolve();
    }

    /** Delete all: the widget forgets everything it showed. */
    @PluginMethod
    public void clearWidget(PluginCall call) {
        WidgetStore.clear(getContext());
        KineticWidget.updateAll(getContext());
        call.resolve();
    }

    /** Hands over the widget tap that opened the app (today, food or water) once, then forgets it. */
    @PluginMethod
    public void takeWidgetAction(PluginCall call) {
        JSObject out = new JSObject();
        synchronized (this) {
            out.put("action", widgetAction);
            widgetAction = null;
        }
        call.resolve(out);
    }

    // Non-negative and finite; anything else counts as nothing.
    private static double amount(PluginCall call, String key) {
        Double v = call.getDouble(key);
        return v == null || v.isNaN() || v < 0 || v > 1e6 ? 0 : v;
    }

    /**
     * A tap on the widget, on a cold start (BridgeActivity passes the launch intent here too) or while the app is open. Only the
     * non-exported WidgetLaunch alias counts, and the action extra is then removed, so the same intent is never handled twice.
     */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null) return;
        String component = intent.getComponent() == null ? null : intent.getComponent().getClassName();
        boolean fromRecents = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        String action = WidgetActions.accept(component, intent.getStringExtra(WidgetActions.EXTRA), fromRecents);
        intent.removeExtra(WidgetActions.EXTRA);
        if (action == null) return;
        synchronized (this) {
            widgetAction = action;
        }
        notifyListeners("widgetAction", new JSObject());
    }

    /** Back in the app: dist/widget.js sends today's totals again, which also covers a day that changed while it was away. */
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        notifyListeners("resume", new JSObject());
    }

    @SuppressWarnings("deprecation")
    private void applyTheme() {
        Window window = getActivity().getWindow();
        View decor = window.getDecorView();
        int status = dark ? DARK_STATUS : LIGHT_STATUS;
        // Android 7 only draws white navigation icons.
        int navigation = dark || Build.VERSION.SDK_INT < 26 ? DARK_NAV : LIGHT_NAV;
        if (Build.VERSION.SDK_INT < 35) {
            window.setStatusBarColor(status);
            window.setNavigationBarColor(navigation);
        }
        if (Build.VERSION.SDK_INT >= 29) window.setNavigationBarContrastEnforced(false);
        // Edge-to-edge bars are transparent. Capacitor pads the decor for the system insets,
        // so paint behind that padding without replacing its keyboard/insets listener.
        Paint top = new Paint();
        top.setColor(status);
        decor.setBackground(new ColorDrawable(navigation) {
            @Override
            public void draw(Canvas canvas) {
                super.draw(canvas);
                canvas.drawRect(0, 0, getBounds().width(), decor.getPaddingTop(), top);
            }
        });
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(!dark);
        controller.setAppearanceLightNavigationBars(!dark);
    }
}
