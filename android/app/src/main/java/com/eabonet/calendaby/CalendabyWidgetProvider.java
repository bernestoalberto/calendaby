package com.eabonet.calendaby;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.text.format.DateFormat;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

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

    private static void renderWidgets(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getSharedPreferences(WidgetPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        long feedAt = prefs.getLong(WidgetPlugin.KEY_FEED_AT, -1L);
        long diaperAt = prefs.getLong(WidgetPlugin.KEY_DIAPER_AT, -1L);
        long sleepAt = prefs.getLong(WidgetPlugin.KEY_SLEEP_AT, -1L);
        boolean asleep = prefs.getBoolean(WidgetPlugin.KEY_ASLEEP, false);
        long nowMs = System.currentTimeMillis();

        String feedLabel = context.getString(R.string.widget_feed);
        String diaperLabel = context.getString(R.string.widget_diaper);
        String sleepLabel = context.getString(asleep ? R.string.widget_sleeping : R.string.widget_sleep);

        String feedTime = formatTime(context, feedAt, nowMs);
        String diaperTime = formatTime(context, diaperAt, nowMs);
        String sleepTime = formatTime(context, sleepAt, nowMs);

        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_calendaby);

            views.setTextViewText(R.id.widget_feed_label, feedLabel);
            views.setTextViewText(R.id.widget_feed_time, feedTime);
            views.setContentDescription(R.id.widget_tile_feed, feedLabel + ", " + feedTime);
            views.setOnClickPendingIntent(R.id.widget_tile_feed, tileIntent(context, "feed", REQUEST_FEED));

            views.setTextViewText(R.id.widget_diaper_label, diaperLabel);
            views.setTextViewText(R.id.widget_diaper_time, diaperTime);
            views.setContentDescription(R.id.widget_tile_diaper, diaperLabel + ", " + diaperTime);
            views.setOnClickPendingIntent(R.id.widget_tile_diaper, tileIntent(context, "diaper", REQUEST_DIAPER));

            views.setTextViewText(R.id.widget_sleep_label, sleepLabel);
            views.setTextViewText(R.id.widget_sleep_time, sleepTime);
            views.setContentDescription(R.id.widget_tile_sleep, sleepLabel + ", " + sleepTime);
            views.setOnClickPendingIntent(R.id.widget_tile_sleep, tileIntent(context, "sleep", REQUEST_SLEEP));

            manager.updateAppWidget(appWidgetId, views);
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
        intent.setAction(ACTION_PREFIX + action);
        intent.putExtra(EXTRA_ACTION, action);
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
