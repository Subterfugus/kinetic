package io.github.subterfugus.kinetic;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * The widget's only data: the small summary the web app last pushed (dist/widget.js through KineticNativePlugin.updateWidget).
 * The journal itself lives in the WebView's IndexedDB, which native code cannot read. This file is app-private and, like the
 * rest of the app's data, excluded from Android backup. A locked summary keeps only the date, so no totals stay on disk.
 */
final class WidgetStore {

    private static final String FILE = "kinetic_widget";

    private WidgetStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    static void save(Context context, WidgetModel.Data d) {
        SharedPreferences.Editor e = prefs(context).edit().clear().putBoolean("present", true).putString("date", d.date).putBoolean("locked", d.locked);
        if (!d.locked) {
            e.putFloat("kcal", (float) d.kcal)
                .putFloat("kcalTarget", (float) d.kcalTarget)
                .putFloat("protein", (float) d.protein)
                .putFloat("proteinTarget", (float) d.proteinTarget)
                .putBoolean("waterOn", d.waterOn)
                .putFloat("water", (float) d.water)
                .putFloat("waterTarget", (float) d.waterTarget)
                .putBoolean("imperial", d.imperial);
        }
        e.commit();
    }

    /** Delete all in the app, or a reset: nothing is left for the widget to show. */
    static void clear(Context context) {
        prefs(context).edit().clear().commit();
    }

    static WidgetModel.Data load(Context context) {
        SharedPreferences p = prefs(context);
        WidgetModel.Data d = new WidgetModel.Data();
        d.present = p.getBoolean("present", false);
        d.locked = p.getBoolean("locked", false);
        d.date = p.getString("date", "");
        d.kcal = p.getFloat("kcal", 0);
        d.kcalTarget = p.getFloat("kcalTarget", 0);
        d.protein = p.getFloat("protein", 0);
        d.proteinTarget = p.getFloat("proteinTarget", 0);
        d.waterOn = p.getBoolean("waterOn", false);
        d.water = p.getFloat("water", 0);
        d.waterTarget = p.getFloat("waterTarget", 0);
        d.imperial = p.getBoolean("imperial", false);
        return d;
    }
}
