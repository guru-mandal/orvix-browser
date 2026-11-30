package com.mandal.orvix;

import android.app.SearchManager;
import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OrvixWebViewPlugin.class);
        super.onCreate(savedInstanceState);
        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();

        if (Intent.ACTION_VIEW.equals(action)) {
            String dataUrl = intent.getDataString();
            if (dataUrl != null) {
                String trimmed = dataUrl.trim();
                String lower = trimmed.toLowerCase(Locale.ROOT);
                if (
                    lower.startsWith("http://") ||
                    lower.startsWith("https://") ||
                    lower.startsWith("orvix://")
                ) {
                    OrvixWebViewPlugin.dispatchIncomingUrl(trimmed);
                }
            }
        } else if (Intent.ACTION_WEB_SEARCH.equals(action)) {
            String query = intent.getStringExtra(SearchManager.QUERY);
            if (query != null && !query.trim().isEmpty()) {
                OrvixWebViewPlugin.dispatchIncomingUrl(query.trim());
            }
        }
    }
}
