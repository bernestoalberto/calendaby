package com.eabonet.calendaby;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetPlugin.class);
        // A recreated or from-recents launch repeats an old widget tap. super.onCreate passes the intent
        // to onNewIntent, so the extra has to be removed before it.
        Intent intent = getIntent();
        if (intent != null
                && (savedInstanceState != null
                        || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0)) {
            intent.removeExtra(CalendabyWidgetProvider.EXTRA_ACTION);
        }
        super.onCreate(savedInstanceState);
        captureWidgetAction(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureWidgetAction(intent);
    }

    private void captureWidgetAction(Intent intent) {
        if (intent == null) {
            return;
        }
        String action = intent.getStringExtra(CalendabyWidgetProvider.EXTRA_ACTION);
        if (action != null) {
            intent.removeExtra(CalendabyWidgetProvider.EXTRA_ACTION);
            WidgetPlugin.setPendingAction(action);
        }
    }
}
