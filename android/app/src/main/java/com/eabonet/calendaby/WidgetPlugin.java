package com.eabonet.calendaby;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;

@CapacitorPlugin(name = "CalendabyWidget")
public class WidgetPlugin extends Plugin {
    private static final String LOG_TAG = "CalendabyWidget";
    private static final String STATUS_FAILED = "Could not read the widget status";
    private static final String PIN_FAILED = "Could not request the widget pin";
    private static final String EVENT_ACTION = "widgetAction";
    private static final String EVENT_RESUME = "widgetResume";
    private static final String RESULT_PLACED = "placed";
    private static final String RESULT_CAN_PIN = "canPin";
    private static final String RESULT_REQUESTED = "requested";
    private static final String RESULT_ACTION = "action";

    static final String PREFS_NAME = "calendaby_widget";
    static final String KEY_FEED_AT = "feedAt";
    static final String KEY_DIAPER_AT = "diaperAt";
    static final String KEY_SLEEP_AT = "sleepAt";
    static final String KEY_ASLEEP = "asleep";
    static final String KEY_UPDATED_AT = "updatedAt";

    private static final AtomicReference<String> pendingAction = new AtomicReference<>(null);
    private static final AtomicReference<WidgetPlugin> activePlugin = new AtomicReference<>(null);

    static boolean isAllowedAction(String raw) {
        return "feed".equals(raw) || "diaper".equals(raw) || "sleep".equals(raw);
    }

    static void setPendingAction(String raw) {
        if (!isAllowedAction(raw)) {
            return;
        }
        pendingAction.set(raw);
        WidgetPlugin plugin = activePlugin.get();
        if (plugin != null) {
            plugin.notifyListeners(EVENT_ACTION, new JSObject());
        }
    }

    @Override
    public void load() {
        activePlugin.set(this);
    }

    @Override
    protected void handleOnDestroy() {
        activePlugin.compareAndSet(this, null);
        super.handleOnDestroy();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        notifyListeners(EVENT_RESUME, new JSObject());
    }

    @PluginMethod
    public void status(PluginCall call) {
        try {
            Context context = getContext();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            boolean placed = manager != null
                && manager.getAppWidgetIds(new ComponentName(context, CalendabyWidgetProvider.class)).length > 0;
            boolean canPin = manager != null
                && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && manager.isRequestPinAppWidgetSupported();
            JSObject ret = new JSObject();
            ret.put(RESULT_PLACED, placed);
            ret.put(RESULT_CAN_PIN, canPin);
            call.resolve(ret);
        } catch (RuntimeException e) {
            Log.w(LOG_TAG, STATUS_FAILED, e);
            call.reject(STATUS_FAILED, e);
        }
    }

    @PluginMethod
    public void pin(PluginCall call) {
        try {
            Context context = getContext();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            boolean requested = false;
            if (manager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                requested = manager.requestPinAppWidget(
                    new ComponentName(context, CalendabyWidgetProvider.class), null, null);
            }
            JSObject ret = new JSObject();
            ret.put(RESULT_REQUESTED, requested);
            call.resolve(ret);
        } catch (RuntimeException e) {
            Log.w(LOG_TAG, PIN_FAILED, e);
            call.reject(PIN_FAILED, e);
        }
    }

    private static long readNullableLong(PluginCall call, String key) {
        JSObject data = call.getData();
        if (data == null || data.isNull(key)) {
            return -1L;
        }
        Long value = call.getLong(key, -1L);
        return value != null ? value : -1L;
    }

    @PluginMethod
    public void update(PluginCall call) {
        long feedAt = readNullableLong(call, KEY_FEED_AT);
        long diaperAt = readNullableLong(call, KEY_DIAPER_AT);
        long sleepAt = readNullableLong(call, KEY_SLEEP_AT);
        boolean asleep = Boolean.TRUE.equals(call.getBoolean(KEY_ASLEEP, false));
        Long updatedAtVal = call.getLong(KEY_UPDATED_AT, 0L);
        long updatedAt = updatedAtVal != null ? updatedAtVal : 0L;

        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs
            .edit()
            .putLong(KEY_FEED_AT, feedAt)
            .putLong(KEY_DIAPER_AT, diaperAt)
            .putLong(KEY_SLEEP_AT, sleepAt)
            .putBoolean(KEY_ASLEEP, asleep)
            .putLong(KEY_UPDATED_AT, updatedAt)
            .apply();

        CalendabyWidgetProvider.updateAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().clear().apply();
        pendingAction.set(null);
        CalendabyWidgetProvider.updateAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void consumeAction(PluginCall call) {
        String action = pendingAction.getAndSet(null);
        JSObject ret = new JSObject();
        ret.put(RESULT_ACTION, isAllowedAction(action) ? action : JSONObject.NULL);
        call.resolve(ret);
    }
}
