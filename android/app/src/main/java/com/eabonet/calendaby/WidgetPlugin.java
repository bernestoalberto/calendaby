package com.eabonet.calendaby;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;

@CapacitorPlugin(name = "CalendabyWidget")
public class WidgetPlugin extends Plugin {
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
            plugin.notifyListeners("widgetAction", new JSObject());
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
        ret.put("action", isAllowedAction(action) ? action : JSONObject.NULL);
        call.resolve(ret);
    }
}
