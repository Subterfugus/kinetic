package io.github.subterfugus.kinetic;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * The home-screen widget: today's calories against the target, protein and (with water tracking on) water, with + Water and
 * + Food buttons. It draws only what WidgetStore holds; the web app pushes a new summary after each save, on start and resume,
 * and at midnight while open. A midnight alarm redraws it so data from an earlier day is labelled with its day.
 */
public class KineticWidget extends AppWidgetProvider {

    static final String ACTION_REFRESH = "io.github.subterfugus.kinetic.WIDGET_REFRESH";

    // Sizes in dp at which each layout starts to fit (the 2x2 minimum and the 4x2 target in res/xml/kinetic_widget_info.xml):
    // small (2x2; below TALL_HEIGHT only calories and the buttons), wide (a short 4-cell strip, buttons stacked on the right) and
    // large (4x2 on most phones, buttons along the bottom).
    private static final float WIDE_WIDTH = 220f, TALL_HEIGHT = 135f, LARGE_HEIGHT = 150f;

    /** Redraws every Kinetic widget from the stored summary. Called by the plugin after the web app pushes a summary. */
    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, KineticWidget.class));
        for (int id : ids) draw(context, manager, id);
        if (ids.length > 0) scheduleMidnight(context);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) draw(context, manager, id);
        scheduleMidnight(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        draw(context, manager, id);
    }

    @Override
    public void onDisabled(Context context) {
        ((AlarmManager) context.getSystemService(Context.ALARM_SERVICE)).cancel(refreshIntent(context));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (ACTION_REFRESH.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            updateAll(context);
            return;
        }
        super.onReceive(context, intent);
    }

    private static void draw(Context context, AppWidgetManager manager, int id) {
        WidgetModel model = WidgetModel.of(WidgetStore.load(context), WidgetModel.iso(Calendar.getInstance().getTime()), Locale.getDefault());
        RemoteViews views;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Android 12 and later pick the largest layout that fits as the widget is resized, without asking the app again.
            Map<SizeF, RemoteViews> sizes = new HashMap<>();
            sizes.put(new SizeF(100f, 90f), build(context, model, R.layout.kinetic_widget_small, false));
            sizes.put(new SizeF(100f, TALL_HEIGHT), build(context, model, R.layout.kinetic_widget_small, true));
            sizes.put(new SizeF(WIDE_WIDTH, 90f), build(context, model, R.layout.kinetic_widget_wide, true));
            sizes.put(new SizeF(WIDE_WIDTH, LARGE_HEIGHT), build(context, model, R.layout.kinetic_widget_large, true));
            views = new RemoteViews(sizes);
        } else {
            // Older launchers report a size range: portrait uses the minimum width and maximum height.
            Bundle o = manager.getAppWidgetOptions(id);
            int width = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250), height = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110);
            int layout = width < WIDE_WIDTH ? R.layout.kinetic_widget_small : height >= LARGE_HEIGHT ? R.layout.kinetic_widget_large : R.layout.kinetic_widget_wide;
            views = build(context, model, layout, width >= WIDE_WIDTH || height >= TALL_HEIGHT);
        }
        manager.updateAppWidget(id, views);
    }

    /** full=false is the smallest 2x2 size: calories and the buttons only. */
    private static RemoteViews build(Context context, WidgetModel m, int layout, boolean full) {
        RemoteViews v = new RemoteViews(context.getPackageName(), layout);
        boolean data = m.state == WidgetModel.State.DATA;
        v.setViewVisibility(R.id.widget_header, full || !data ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.widget_day, m.dayLabel);
        v.setViewVisibility(R.id.widget_content, data ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.widget_message, data ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.widget_buttons, data ? View.VISIBLE : View.GONE);
        if (m.state == WidgetModel.State.LOCKED) {
            v.setTextViewText(R.id.widget_message_title, context.getString(R.string.widget_locked_title));
            v.setTextViewText(R.id.widget_message_body, context.getString(R.string.widget_locked_body));
        } else if (!data) {
            v.setTextViewText(R.id.widget_message_title, context.getString(R.string.widget_empty_title));
            v.setTextViewText(R.id.widget_message_body, context.getString(R.string.widget_empty_body));
        }
        if (data) {
            v.setTextViewText(R.id.widget_kcal, m.kcalValue);
            v.setTextViewText(R.id.widget_kcal_target, m.kcalTarget);
            v.setTextViewText(R.id.widget_kcal_note, m.kcalNote);
            v.setProgressBar(R.id.widget_kcal_bar, 100, m.kcalPercent, false);
            v.setViewVisibility(R.id.widget_protein_row, full && m.showProtein ? View.VISIBLE : View.GONE);
            v.setTextViewText(R.id.widget_protein, m.proteinText);
            bar(v, R.id.widget_protein_bar, R.id.widget_protein_bar_met, m.proteinBar, m.proteinMet, m.proteinPercent);
            v.setViewVisibility(R.id.widget_water_row, full && m.showWater ? View.VISIBLE : View.GONE);
            v.setTextViewText(R.id.widget_water, m.waterText);
            bar(v, R.id.widget_water_bar, R.id.widget_water_bar_met, m.waterBar, m.waterMet, m.waterPercent);
            v.setViewVisibility(R.id.widget_add_water, m.showWater ? View.VISIBLE : View.GONE);
            // The note under the calories is muted normally and in the accent colour when the data is out of date.
            v.setViewVisibility(R.id.widget_kcal_note, m.stale ? View.GONE : View.VISIBLE);
            v.setViewVisibility(R.id.widget_stale, m.stale ? View.VISIBLE : View.GONE);
            v.setTextViewText(R.id.widget_stale, m.kcalNote);
        }
        v.setContentDescription(android.R.id.background, m.description);
        v.setOnClickPendingIntent(android.R.id.background, launch(context, WidgetActions.TODAY, 0));
        v.setOnClickPendingIntent(R.id.widget_add_food, launch(context, WidgetActions.FOOD, 1));
        v.setOnClickPendingIntent(R.id.widget_add_water, launch(context, WidgetActions.WATER, 2));
        return v;
    }

    // Two bars per meter (accent and green), since RemoteViews can only recolour a bar from Android 12.
    private static void bar(RemoteViews v, int normal, int met, boolean show, boolean reached, int percent) {
        v.setViewVisibility(normal, show && !reached ? View.VISIBLE : View.GONE);
        v.setViewVisibility(met, show && reached ? View.VISIBLE : View.GONE);
        v.setProgressBar(normal, 100, percent, false);
        v.setProgressBar(met, 100, 100, false);
    }

    /** Opens Kinetic through the non-exported WidgetLaunch alias; MainActivity hands the action to the web app. */
    private static PendingIntent launch(Context context, String action, int request) {
        Intent intent = new Intent(Intent.ACTION_MAIN).setComponent(new ComponentName(context.getPackageName(), WidgetActions.ALIAS)).putExtra(WidgetActions.EXTRA, action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, request, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent refreshIntent(Context context) {
        Intent intent = new Intent(context, KineticWidget.class).setAction(ACTION_REFRESH);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * A redraw within ten minutes after the next midnight (a plain inexact alarm may wait an hour, labelling last night's numbers
     * "Today" meanwhile). A window needs no exact-alarm permission, and a non-waking alarm on a sleeping phone runs when it wakes.
     */
    private static void scheduleMidnight(Context context) {
        Calendar c = Calendar.getInstance();
        c.add(Calendar.DAY_OF_MONTH, 1);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 30);
        c.set(Calendar.MILLISECOND, 0);
        ((AlarmManager) context.getSystemService(Context.ALARM_SERVICE)).setWindow(AlarmManager.RTC, c.getTimeInMillis(), 10 * 60 * 1000L, refreshIntent(context));
    }
}
