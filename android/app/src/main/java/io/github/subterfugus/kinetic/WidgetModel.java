package io.github.subterfugus.kinetic;

import java.text.NumberFormat;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * What the home-screen widget shows, worked out from the last summary the web app pushed (see WidgetStore).
 * Plain Java with no Android classes, so the JVM tests in src/test check it without a device.
 */
final class WidgetModel {

    static final double FL_OZ = 29.5735;

    /** The summary as stored: one day's totals and targets, or only a date and the locked flag. */
    static final class Data {
        boolean present;
        boolean locked;
        String date = "";
        double kcal;
        double kcalTarget;
        double protein;
        double proteinTarget;
        boolean waterOn;
        double water;
        double waterTarget;
        boolean imperial;
    }

    enum State { EMPTY, LOCKED, DATA }

    final State state;
    /** The data is from an earlier day than the phone's date: numbers stay, labelled with their day, and the note asks to open the app. */
    final boolean stale;
    final String dayLabel;
    final String kcalValue;
    final String kcalTarget;
    final String kcalNote;
    final int kcalPercent;
    final boolean kcalOver;
    final boolean showProtein;
    final String proteinText;
    final boolean proteinBar;
    final int proteinPercent;
    final boolean proteinMet;
    final boolean showWater;
    final String waterText;
    final boolean waterBar;
    final int waterPercent;
    final boolean waterMet;
    final String description;

    private WidgetModel(Data d, String today, Locale locale) {
        NumberFormat whole = NumberFormat.getIntegerInstance(locale);
        if (d == null || !d.present) {
            state = State.EMPTY;
        } else if (d.locked) {
            state = State.LOCKED;
        } else {
            state = State.DATA;
        }
        boolean data = state == State.DATA;
        stale = data && !d.date.equals(today);
        dayLabel = data ? dayLabel(d.date, today, locale) : "";
        double kcal = data ? d.kcal : 0, kTarget = data ? d.kcalTarget : 0;
        kcalValue = data ? whole.format(Math.round(kcal)) : "";
        kcalTarget = kTarget > 0 ? "/ " + whole.format(Math.round(kTarget)) + " kcal" : "kcal";
        kcalOver = kTarget > 0 && Math.round(kcal) > Math.round(kTarget);
        if (!data) kcalNote = "";
        else if (stale) kcalNote = "Open Kinetic to update";
        else if (kTarget <= 0) kcalNote = "No calorie target set";
        else if (kcalOver) kcalNote = whole.format(Math.round(kcal) - Math.round(kTarget)) + " kcal over target";
        else kcalNote = whole.format(Math.round(kTarget) - Math.round(kcal)) + " kcal left";
        kcalPercent = percent(kcal, kTarget);

        // Like the protein meter on Today: hidden until a target is set or protein is logged.
        double p = data ? d.protein : 0, pTarget = data ? d.proteinTarget : 0;
        showProtein = data && (pTarget > 0 || p > 0);
        proteinBar = pTarget > 0;
        proteinText = whole.format(Math.round(p)) + (pTarget > 0 ? " / " + whole.format(Math.round(pTarget)) : "") + " g";
        proteinPercent = percent(p, pTarget);
        proteinMet = pTarget > 0 && Math.round(p) >= Math.round(pTarget);

        // Water appears only while water tracking is on, in ml or US fluid ounces like the app.
        double w = data ? d.water : 0, wTarget = data ? d.waterTarget : 0;
        showWater = data && d.waterOn;
        waterBar = wTarget > 0;
        String unit = data && d.imperial ? " fl oz" : " ml";
        waterText = water(w, d != null && d.imperial, whole) + (wTarget > 0 ? " / " + water(wTarget, d.imperial, whole) : "") + unit;
        waterPercent = percent(w, wTarget);
        waterMet = wTarget > 0 && w >= wTarget;

        if (state == State.EMPTY) description = "Kinetic. Open the app to show today's calories here.";
        else if (state == State.LOCKED) description = "Kinetic. Journal locked. Open the app to unlock.";
        else {
            StringBuilder s = new StringBuilder("Kinetic, ").append(dayLabel).append(". ").append(kcalValue).append(' ').append(kcalTarget.replace("/ ", "of ")).append(". ").append(kcalNote).append('.');
            if (showProtein) s.append(" Protein ").append(proteinText.replace("/", "of")).append('.');
            if (showWater) s.append(" Water ").append(waterText.replace("/", "of")).append('.');
            description = s.toString();
        }
    }

    static WidgetModel of(Data d, String today, Locale locale) {
        return new WidgetModel(d, today, locale);
    }

    /** Percent of target for a progress bar, 0 to 100; 0 with no target. */
    static int percent(double value, double target) {
        if (!(target > 0) || !(value > 0)) return 0;
        return (int) Math.min(100, Math.round(value / target * 100));
    }

    private static String water(double ml, boolean imperial, NumberFormat whole) {
        return whole.format(Math.round(imperial ? ml / FL_OZ : ml));
    }

    /** "Today", "Yesterday", or a short date such as "Mon 7 Dec" for older data. */
    static String dayLabel(String date, String today, Locale locale) {
        if (date.equals(today)) return "Today";
        Date d = parse(date), t = parse(today);
        if (d == null || t == null) return date;
        Calendar c = Calendar.getInstance();
        c.setTime(t);
        c.add(Calendar.DAY_OF_MONTH, -1);
        if (iso(c.getTime()).equals(date)) return "Yesterday";
        return new SimpleDateFormat("EEE d MMM", locale).format(d);
    }

    /** True for a calendar date written as yyyy-MM-dd, the way the journal stores dates. */
    static boolean isDate(String s) {
        return s != null && s.matches("\\d{4}-\\d{2}-\\d{2}") && parse(s) != null;
    }

    static String iso(Date d) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(d);
    }

    private static Date parse(String s) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setLenient(false);
        try {
            return f.parse(s);
        } catch (ParseException e) {
            return null;
        }
    }
}
