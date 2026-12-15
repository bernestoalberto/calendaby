package com.eabonet.calendaby;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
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
    }

    private static void bindTile(
        Context context, RemoteViews views, int slot, JSONObject tile, long nowMs, boolean tall
    ) {
        String label = tile.optString("label", "");
        String detail = tile.optString("detail", "");
        String shortText = tile.optString("short", "");
        long at = tile.optLong("at", -1L);
        String value = at > 0L ? formatTime(context, at, nowMs) : tile.optString("text", "");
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

    private static int requestFor(String action, int slot) {
        switch (action) {
            case "feed":
                return REQUEST_FEED;
            case "diaper":
                return REQUEST_DIAPER;
            case "sleep":
                return REQUEST_SLEEP;
            default:
                return REQUEST_OPEN_BASE + slot;
        }
    }

    private static int toneBackground(String tone) {
        switch (tone) {
            case "feed":
                return R.drawable.widget_tile_feed;
            case "sleep":
                return R.drawable.widget_tile_sleep;
            default:
                return R.drawable.widget_tile_diaper;
        }
    }

    private static int toneForeground(String tone) {
        switch (tone) {
            case "feed":
                return R.color.widget_feed_fg;
            case "sleep":
                return R.color.widget_sleep_fg;
            default:
                return R.color.widget_diaper_fg;
        }
    }

    private static String formatTime(Context context, long epochMs, long nowMs) {
        if (epochMs <= 0L) {
            return context.getString(R.string.widget_none);
        }
        Date date = new Date(epochMs);
        String timeText = DateFormat.getTimeFormat(context).format(date);

        Calendar thenCal = Calendar.getInstance();
        thenCal.setTimeInMillis(epochMs);
        Calendar nowCal = Calendar.getInstance();
        nowCal.setTimeInMillis(nowMs);

        if (
            thenCal.get(Calendar.YEAR) == nowCal.get(Calendar.YEAR) &&
            thenCal.get(Calendar.DAY_OF_YEAR) == nowCal.get(Calendar.DAY_OF_YEAR)
        ) {
            return timeText;
        }
        String dayText = new SimpleDateFormat("EEE", Locale.getDefault()).format(date);
        return dayText + " " + timeText;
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
