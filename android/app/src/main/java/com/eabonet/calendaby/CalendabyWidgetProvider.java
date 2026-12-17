package com.eabonet.calendaby;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class CalendabyWidgetProvider extends AppWidgetProvider {
    public static final String EXTRA_ACTION = "com.eabonet.calendaby.WIDGET_ACTION";
    private static final String ACTION_PREFIX = "com.eabonet.calendaby.WIDGET_OPEN_";
    private static final int REQUEST_FEED = 101;
    private static final int REQUEST_DIAPER = 102;
    private static final int REQUEST_SLEEP = 103;
    private static final int REQUEST_REDRAW = 104;
    private static final String ACTION_REDRAW = "com.eabonet.calendaby.WIDGET_REDRAW";
    /** How often a running sleep total is redrawn (inexact). */
    private static final long LIVE_REDRAW_MS = 15L * 60L * 1000L;
    private static final long MS_PER_MINUTE = 60_000L;
    private static final long MINUTES_PER_HOUR = 60L;
    private static final long NO_MS = -1L;
    private static final String KEY_DAY_TO = "dayTo";
    private static final String KEY_LIVE = "live";
    private static final String KEY_SINCE = "since";
    private static final String KEY_BASE_MIN = "baseMin";
    private static final String KEY_DAY_FROM = "dayFrom";
    private static final String SLEEP = "sleep";
    private static final String KEY_RESET = "reset";
    private static final String KEY_TEXT = "text";
    private static final String KEY_SHORT = "short";
    private static final String KEY_DETAIL = "detail";
    private static final String TODAY_SUFFIX = " today";
    private static final int FIGURE_SHORT = 0;
    private static final int FIGURE_DETAIL = 1;
    private static final int FIGURE_TEXT = 2;
    private static final String TAG = "CalendabyWidget";
    /** The same skeletons android.text.format.DateFormat.getTimeFormat uses. */
    private static final String SKELETON_24_HOUR = "Hm";
    private static final String SKELETON_12_HOUR = "hm";
    private static final String WEEKDAY_PATTERN = "EEE";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        renderWidgets(context, appWidgetManager, appWidgetIds);
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) {
            return;
        }
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, CalendabyWidgetProvider.class));
        if (ids != null && ids.length > 0) {
            renderWidgets(context, manager, ids);
        } else {
            scheduleRedraw(context, new JSONArray(), System.currentTimeMillis(), false);
        }
    }

    /** Below this height (dp) the widget is one row with the count on the label; at or above it, two rows with a detail line. */
    private static final int TALL_MIN_HEIGHT_DP = 110;
    private static final int MAX_TILES = 4;
    private static final int REQUEST_OPEN_BASE = 110;

    private static final int[] TILE_IDS = {
        R.id.widget_tile_0, R.id.widget_tile_1, R.id.widget_tile_2, R.id.widget_tile_3
    };
    private static final int[] LABEL_IDS = {
        R.id.widget_label_0, R.id.widget_label_1, R.id.widget_label_2, R.id.widget_label_3
    };
    private static final int[] VALUE_IDS = {
        R.id.widget_value_0, R.id.widget_value_1, R.id.widget_value_2, R.id.widget_value_3
    };
    private static final int[] DETAIL_IDS = {
        R.id.widget_detail_0, R.id.widget_detail_1, R.id.widget_detail_2, R.id.widget_detail_3
    };

    @Override
    public void onAppWidgetOptionsChanged(
        Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions
    ) {
        renderWidgets(context, appWidgetManager, new int[] {appWidgetId});
    }

    private static JSONArray readTiles(SharedPreferences prefs) {
        try {
            return new JSONArray(prefs.getString(WidgetPlugin.KEY_TILES, "[]"));
        } catch (JSONException e) {
            Log.w(TAG, "Stored widget tiles are not valid JSON", e);
            return new JSONArray();
        }
    }

    private static boolean isTall(AppWidgetManager manager, int appWidgetId) {
        Bundle options = manager.getAppWidgetOptions(appWidgetId);
        return options != null
            && options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) >= TALL_MIN_HEIGHT_DP;
    }

    private static void renderWidgets(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getSharedPreferences(WidgetPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        JSONArray tiles = readTiles(prefs);
        long nowMs = System.currentTimeMillis();

        for (int appWidgetId : appWidgetIds) {
            boolean tall = isTall(manager, appWidgetId);
            RemoteViews views = new RemoteViews(
                context.getPackageName(), tall ? R.layout.widget_calendaby_tall : R.layout.widget_calendaby);
            for (int i = 0; i < MAX_TILES; i++) {
                JSONObject tile = i < tiles.length() ? tiles.optJSONObject(i) : null;
                if (tile == null) {
                    views.setViewVisibility(TILE_IDS[i], View.GONE);
                } else {
                    bindTile(context, views, i, tile, nowMs, tall);
                }
            }
            if (tall && tiles.length() <= 2) {
                views.setViewVisibility(R.id.widget_row_b, View.GONE);
            }
            manager.updateAppWidget(appWidgetId, views);
        }
        scheduleRedraw(context, tiles, nowMs, appWidgetIds.length > 0);
    }

    private static void bindTile(
        Context context, RemoteViews views, int slot, JSONObject tile, long nowMs, boolean tall
    ) {
        String label = tile.optString("label", "");
        String[] figure = dayFigure(tile, nowMs);
        String shortText = figure[FIGURE_SHORT];
        String detail = figure[FIGURE_DETAIL];
        long at = tile.optLong("at", NO_MS);
        String value = at > 0L ? formatTime(context, at, nowMs) : figure[FIGURE_TEXT];
        String tone = tile.optString("tone", "diaper");
        String action = tile.optString("action", "");

        int tileId = TILE_IDS[slot];
        views.setViewVisibility(tileId, View.VISIBLE);
        views.setInt(tileId, "setBackgroundResource", toneBackground(tone));
        int fg = context.getColor(toneForeground(tone));
        views.setTextColor(LABEL_IDS[slot], fg);
        views.setTextColor(VALUE_IDS[slot], fg);

        String shownLabel = (tall || shortText.isEmpty()) ? label : label + " \u00b7 " + shortText;
        views.setTextViewText(LABEL_IDS[slot], shownLabel);
        views.setTextViewText(VALUE_IDS[slot], value);
        if (tall) {
            views.setTextColor(DETAIL_IDS[slot], fg);
            views.setTextViewText(DETAIL_IDS[slot], detail);
        }
        String description = label + ", " + value + (detail.isEmpty() ? "" : ", " + detail);
        views.setContentDescription(tileId, description);
        views.setOnClickPendingIntent(tileId, tileIntent(context, action, requestFor(action, slot)));
    }

    /** The tile's short, detail and text at draw time: a running sleep total, and the published reset once the day has passed. */
    private static String[] dayFigure(JSONObject tile, long nowMs) {
        long dayTo = tile.optLong(KEY_DAY_TO, NO_MS);
        boolean newDay = dayTo != NO_MS && nowMs >= dayTo;
        JSONObject reset = tile.optJSONObject(KEY_RESET);
        JSONObject source = newDay && reset != null ? reset : tile;
        String text = source.optString(KEY_TEXT, "");
        JSONObject live = tile.optJSONObject(KEY_LIVE);
        if (live != null) {
            String total = formatMinutes(sleepMinutes(live, newDay, nowMs));
            return new String[] {total, total + TODAY_SUFFIX, text};
        }
        return new String[] {source.optString(KEY_SHORT, ""), source.optString(KEY_DETAIL, ""), text};
    }

    private static ZonedDateTime localTime(long epochMs) {
        return Instant.ofEpochMilli(epochMs).atZone(ZoneId.systemDefault());
    }

    /** Local midnight starting the day of the given time; atStartOfDay keeps it right across DST changes. */
    static long localMidnight(long epochMs) {
        ZonedDateTime time = localTime(epochMs);
        return time.toLocalDate().atStartOfDay(time.getZone()).toInstant().toEpochMilli();
    }

    /**
     * Today's sleep minutes at draw time: base + the open part since max(since, day start).
     * Once the published day has passed, the day start is the local midnight of now and the base is 0.
     * The open part is rounded like summarizeDay in src/domain/summary.ts.
     */
    private static long sleepMinutes(JSONObject live, boolean newDay, long nowMs) {
        long since = live.optLong(KEY_SINCE, nowMs);
        long dayFrom = newDay ? localMidnight(nowMs) : live.optLong(KEY_DAY_FROM, since);
        long base = newDay ? 0L : live.optLong(KEY_BASE_MIN, 0L);
        long open = Math.max(0L, nowMs - Math.max(since, dayFrom));
        return base + Math.round((double) open / MS_PER_MINUTE);
    }

    /** Same output as formatMinutes in src/domain/summary.ts: "45m", "2h", "2h 5m". */
    private static String formatMinutes(long mins) {
        long h = mins / MINUTES_PER_HOUR;
        long m = mins % MINUTES_PER_HOUR;
        if (h == 0L) {
            return m + "m";
        }
        return m == 0L ? h + "h" : h + "h " + m + "m";
    }

    /** Next time the widget must redraw itself, or NO_MS: every few minutes while asleep, and at midnight. */
    private static long nextRedraw(JSONArray tiles, long nowMs) {
        long next = NO_MS;
        for (int i = 0; i < tiles.length(); i++) {
            JSONObject tile = tiles.optJSONObject(i);
            if (tile == null) {
                continue;
            }
            if (tile.optJSONObject(KEY_LIVE) != null) {
                next = earliest(next, nowMs + LIVE_REDRAW_MS);
            }
            long dayTo = tile.optLong(KEY_DAY_TO, NO_MS);
            if (dayTo != NO_MS && dayTo > nowMs) {
                next = earliest(next, dayTo);
            }
        }
        return next;
    }

    private static long earliest(long current, long candidate) {
        return current == NO_MS ? candidate : Math.min(current, candidate);
    }

    private static PendingIntent redrawIntent(Context context) {
        Intent intent = new Intent(context, CalendabyWidgetProvider.class).setAction(ACTION_REDRAW);
        return PendingIntent.getBroadcast(
            context, REQUEST_REDRAW, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Inexact alarm (no exact-alarm permission); cancelled when nothing on the widget changes by itself. */
    private static void scheduleRedraw(Context context, JSONArray tiles, long nowMs, boolean hasWidgets) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) {
            return;
        }
        PendingIntent pending = redrawIntent(context);
        long next = hasWidgets ? nextRedraw(tiles, nowMs) : NO_MS;
        if (next == NO_MS) {
            alarms.cancel(pending);
        } else {
            alarms.set(AlarmManager.RTC, next, pending);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_REDRAW.equals(intent.getAction())) {
            updateAll(context);
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onDisabled(Context context) {
        scheduleRedraw(context, new JSONArray(), System.currentTimeMillis(), false);
        super.onDisabled(context);
    }

    private static int requestFor(String action, int slot) {
        switch (action) {
            case "feed":
                return REQUEST_FEED;
            case "diaper":
                return REQUEST_DIAPER;
            case SLEEP:
                return REQUEST_SLEEP;
            default:
                return REQUEST_OPEN_BASE + slot;
        }
    }

    private static int toneBackground(String tone) {
        switch (tone) {
            case "feed":
                return R.drawable.widget_tile_feed;
            case SLEEP:
                return R.drawable.widget_tile_sleep;
            default:
                return R.drawable.widget_tile_diaper;
        }
    }

    private static int toneForeground(String tone) {
        switch (tone) {
            case "feed":
                return R.color.widget_feed_fg;
            case SLEEP:
                return R.color.widget_sleep_fg;
            default:
                return R.color.widget_diaper_fg;
        }
    }

    private static String formatTime(Context context, long epochMs, long nowMs) {
        if (epochMs <= 0L) {
            return context.getString(R.string.widget_none);
        }
        ZonedDateTime then = localTime(epochMs);
        Locale locale = Locale.getDefault();
        String skeleton = DateFormat.is24HourFormat(context) ? SKELETON_24_HOUR : SKELETON_12_HOUR;
        String timePattern = DateFormat.getBestDateTimePattern(locale, skeleton);
        String timeText = DateTimeFormatter.ofPattern(timePattern, locale).format(then);
        if (then.toLocalDate().equals(localTime(nowMs).toLocalDate())) {
            return timeText;
        }
        return DateTimeFormatter.ofPattern(WEEKDAY_PATTERN, locale).format(then) + " " + timeText;
    }

    private static PendingIntent tileIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        // A tile with no log sheet only opens the app: no extra, so nothing is queued for the app to act on.
        intent.setAction(ACTION_PREFIX + (action.isEmpty() ? "OPEN_" + requestCode : action));
        if (!action.isEmpty()) {
            intent.putExtra(EXTRA_ACTION, action);
        }
        intent.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
