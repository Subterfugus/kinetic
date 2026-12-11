package io.github.subterfugus.kinetic;

/**
 * The widget's taps. Each opens MainActivity through the WidgetLaunch alias (AndroidManifest.xml), which is not exported, so
 * only this app's widget can start it. MainActivity itself is exported as the launcher entry, and an action extra arriving
 * there from another app is ignored, so no other app can log water. Plain Java for the JVM tests.
 */
final class WidgetActions {

    static final String ALIAS = "io.github.subterfugus.kinetic.WidgetLaunch";
    static final String EXTRA = "io.github.subterfugus.kinetic.WIDGET_ACTION";
    static final String TODAY = "today";
    static final String FOOD = "food";
    static final String WATER = "water";

    private WidgetActions() {}

    /**
     * The action to hand to the web app, or null. A launch from Recents replays the intent that first opened the task, so
     * those are dropped; otherwise reopening Kinetic from Recents would log another glass of water.
     */
    static String accept(String componentClass, String action, boolean fromHistory) {
        if (fromHistory || !ALIAS.equals(componentClass) || action == null) return null;
        switch (action) {
            case TODAY:
            case FOOD:
            case WATER:
                return action;
            default:
                return null;
        }
    }
}
