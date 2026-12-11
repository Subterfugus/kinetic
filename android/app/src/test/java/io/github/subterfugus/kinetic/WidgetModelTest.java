package io.github.subterfugus.kinetic;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Locale;
import org.junit.Test;

/** The widget's text, bars and states, and which taps reach the web app. Run with `gradlew testDebugUnitTest` in android/. */
public class WidgetModelTest {

    private static final String TODAY = "2026-12-10";

    private static WidgetModel.Data day(String date) {
        WidgetModel.Data d = new WidgetModel.Data();
        d.present = true;
        d.date = date;
        d.kcal = 1240;
        d.kcalTarget = 2300;
        return d;
    }

    private static WidgetModel model(WidgetModel.Data d) {
        return WidgetModel.of(d, TODAY, Locale.US);
    }

    @Test
    public void nothingPushedYetShowsTheEmptyState() {
        assertEquals(WidgetModel.State.EMPTY, model(null).state);
        assertEquals(WidgetModel.State.EMPTY, model(new WidgetModel.Data()).state);
    }

    @Test
    public void aLockedJournalShowsNoNumbers() {
        WidgetModel.Data d = day(TODAY);
        d.locked = true;
        WidgetModel m = model(d);
        assertEquals(WidgetModel.State.LOCKED, m.state);
        assertEquals("", m.kcalValue);
        assertFalse(m.showProtein);
        assertFalse(m.showWater);
        assertFalse(m.description.contains("1,240"));
        assertTrue(m.description.contains("locked"));
    }

    @Test
    public void caloriesAgainstTheTarget() {
        WidgetModel m = model(day(TODAY));
        assertEquals(WidgetModel.State.DATA, m.state);
        assertFalse(m.stale);
        assertEquals("Today", m.dayLabel);
        assertEquals("1,240", m.kcalValue);
        assertEquals("/ 2,300 kcal", m.kcalTarget);
        assertEquals("1,060 kcal left", m.kcalNote);
        assertEquals(54, m.kcalPercent);
        assertTrue(m.description.contains("1,240 of 2,300 kcal"));
    }

    @Test
    public void overTheTargetFillsTheBarAndSaysBy() {
        WidgetModel.Data d = day(TODAY);
        d.kcal = 2512.4;
        WidgetModel m = model(d);
        assertTrue(m.kcalOver);
        assertEquals("212 kcal over target", m.kcalNote);
        assertEquals(100, m.kcalPercent);
    }

    @Test
    public void noCalorieTarget() {
        WidgetModel.Data d = day(TODAY);
        d.kcalTarget = 0;
        WidgetModel m = model(d);
        assertEquals("kcal", m.kcalTarget);
        assertEquals("No calorie target set", m.kcalNote);
        assertEquals(0, m.kcalPercent);
    }

    @Test
    public void proteinFollowsTheTodayMeter() {
        WidgetModel.Data d = day(TODAY);
        assertFalse("hidden with no target and nothing logged", model(d).showProtein);
        d.protein = 86.4;
        WidgetModel logged = model(d);
        assertTrue(logged.showProtein);
        assertFalse(logged.proteinBar);
        assertEquals("86 g", logged.proteinText);
        d.proteinTarget = 140;
        WidgetModel m = model(d);
        assertTrue(m.proteinBar);
        assertEquals("86 / 140 g", m.proteinText);
        assertEquals(62, m.proteinPercent);
        assertFalse(m.proteinMet);
        d.protein = 139.6;
        assertTrue("140 g shown counts as reached", model(d).proteinMet);
    }

    @Test
    public void waterOnlyWhileTrackingIsOnInTheirUnits() {
        WidgetModel.Data d = day(TODAY);
        d.water = 1250;
        d.waterTarget = 2000;
        assertFalse(model(d).showWater);
        d.waterOn = true;
        WidgetModel m = model(d);
        assertTrue(m.showWater);
        assertEquals("1,250 / 2,000 ml", m.waterText);
        assertEquals(63, m.waterPercent);
        d.imperial = true;
        assertEquals("42 / 68 fl oz", model(d).waterText);
        d.waterTarget = 0;
        WidgetModel none = model(d);
        assertFalse(none.waterBar);
        assertEquals("42 fl oz", none.waterText);
        d.waterTarget = 1000;
        assertTrue(model(d).waterMet);
    }

    @Test
    public void dataFromAnEarlierDayIsLabelledAndAsksToOpenTheApp() {
        WidgetModel y = model(day("2026-12-09"));
        assertTrue(y.stale);
        assertEquals("Yesterday", y.dayLabel);
        assertEquals("Open Kinetic to update", y.kcalNote);
        WidgetModel older = model(day("2026-12-07"));
        assertEquals("Mon 7 Dec", older.dayLabel);
        assertEquals("Yesterday", WidgetModel.dayLabel("2026-12-31", "2027-01-01", Locale.US));
        assertEquals("Yesterday", WidgetModel.dayLabel("2028-02-29", "2028-03-01", Locale.US));
    }

    @Test
    public void onlyRealCalendarDatesAreAccepted() {
        assertTrue(WidgetModel.isDate("2026-12-10"));
        assertFalse(WidgetModel.isDate("2026-02-30"));
        assertFalse(WidgetModel.isDate("2026-12-10T00:00"));
        assertFalse(WidgetModel.isDate(""));
        assertFalse(WidgetModel.isDate(null));
    }

    @Test
    public void percentStaysBetweenZeroAndAHundred() {
        assertEquals(0, WidgetModel.percent(500, 0));
        assertEquals(0, WidgetModel.percent(-5, 100));
        assertEquals(0, WidgetModel.percent(Double.NaN, 100));
        assertEquals(100, WidgetModel.percent(300, 100));
        assertEquals(50, WidgetModel.percent(50, 100));
    }

    @Test
    public void onlyTheWidgetsOwnAliasCanAskForAnAction() {
        assertEquals("water", WidgetActions.accept(WidgetActions.ALIAS, "water", false));
        assertEquals("food", WidgetActions.accept(WidgetActions.ALIAS, "food", false));
        assertEquals("today", WidgetActions.accept(WidgetActions.ALIAS, "today", false));
        assertNull("another app starting the exported MainActivity", WidgetActions.accept("io.github.subterfugus.kinetic.MainActivity", "water", false));
        assertNull("a launch from Recents replays the old intent", WidgetActions.accept(WidgetActions.ALIAS, "water", true));
        assertNull(WidgetActions.accept(WidgetActions.ALIAS, "delete", false));
        assertNull(WidgetActions.accept(WidgetActions.ALIAS, null, false));
        assertNull(WidgetActions.accept(null, "water", false));
    }
}
