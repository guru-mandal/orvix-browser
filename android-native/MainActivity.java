package com.mandal.orvix;

import android.Manifest;
import android.app.Activity;
import android.app.SearchManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;

public class MainActivity extends BridgeActivity {

    public interface AudioPermissionCallback {
        void onResult(boolean granted);
    }

    public interface VoiceSearchCallback {
        void onResult(String transcript, String error);
    }

    private static volatile MainActivity activeActivity = null;
    private final List<AudioPermissionCallback> pendingAudioCallbacks =
        new CopyOnWriteArrayList<>();
    private volatile VoiceSearchCallback pendingVoiceCallback = null;
    private volatile File pendingApkFile = null;

    private ActivityResultLauncher<String> audioPermissionLauncher;
    private ActivityResultLauncher<Intent> voiceSearchLauncher;
    private ActivityResultLauncher<Intent> unknownSourcesLauncher;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OrvixWebViewPlugin.class);

        audioPermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestPermission(),
            isGranted -> {
                boolean granted = Boolean.TRUE.equals(isGranted);
                List<AudioPermissionCallback> snapshot = new ArrayList<>(pendingAudioCallbacks);
                pendingAudioCallbacks.clear();
                for (AudioPermissionCallback cb : snapshot) {
                    try {
                        cb.onResult(granted);
                    } catch (Exception ignored) {
                        // Safe callback dispatch
                    }
                }
            }
        );

        voiceSearchLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                VoiceSearchCallback cb = pendingVoiceCallback;
                pendingVoiceCallback = null;
                if (cb == null) return;
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    ArrayList<String> matches = result
                        .getData()
                        .getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                    if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                        cb.onResult(matches.get(0).trim(), null);
                        return;
                    }
                }
                cb.onResult("", "canceled");
            }
        );

        unknownSourcesLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                File apkToInstall = pendingApkFile;
                pendingApkFile = null;
                if (apkToInstall == null || !apkToInstall.exists()) {
                    return;
                }
                if (
                    Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
                    getPackageManager().canRequestPackageInstalls()
                ) {
                    launchApkInstallerIntent(apkToInstall);
                } else {
                    Toast.makeText(
                        this,
                        "Enable 'Allow from this source' in Settings to install APKs",
                        Toast.LENGTH_SHORT
                    ).show();
                }
            }
        );

        super.onCreate(savedInstanceState);
        activeActivity = this;
        handleIncomingIntent(getIntent());

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    // 1. Exit fullscreen video if active
                    if (OrvixWebViewPlugin.handleFullscreenBack()) {
                        return;
                    }
                    // 2. If any full-screen overlay/modal/3-dot dropdown is open (Downloads,
                    //    Image Viewer, Long-Press Context Menu, Bookmarks, History, Settings,
                    //    Menu, Tabs, Address Bar focus), close ONLY that overlay cleanly.
                    if (OrvixWebViewPlugin.hasOpenOverlay()) {
                        if (OrvixWebViewPlugin.dispatchHardwareBack()) {
                            return;
                        }
                    }
                    // 3. Step back strictly ONE page at a time inside the active native Chromium WebView
                    if (OrvixWebViewPlugin.tryActiveWebViewGoBack()) {
                        return;
                    }
                    // 4. Only when !webView.canGoBack() and no overlays are open, dispatch to React
                    //    to close the active tab (if multiple tabs exist) or exit/minimize the app.
                    if (!OrvixWebViewPlugin.dispatchHardwareBack()) {
                        moveTaskToBack(true);
                    }
                }
            }
        );
    }

    @Override
    public void onDestroy() {
        if (activeActivity == this) {
            activeActivity = null;
        }
        super.onDestroy();
    }

    public static void requestAudioPermission(final AudioPermissionCallback callback) {
        final MainActivity activity = activeActivity;
        if (activity == null) {
            if (callback != null) callback.onResult(false);
            return;
        }
        activity.runOnUiThread(() -> {
            if (
                ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED
            ) {
                if (callback != null) callback.onResult(true);
                return;
            }
            if (callback != null) {
                activity.pendingAudioCallbacks.add(callback);
            }
            try {
                activity.audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO);
            } catch (Exception e) {
                List<AudioPermissionCallback> snapshot = new ArrayList<>(
                    activity.pendingAudioCallbacks
                );
                activity.pendingAudioCallbacks.clear();
                for (AudioPermissionCallback cb : snapshot) {
                    cb.onResult(false);
                }
            }
        });
    }

    public static void startNativeVoiceSearch(final VoiceSearchCallback callback) {
        final MainActivity activity = activeActivity;
        if (activity == null) {
            if (callback != null) callback.onResult("", "unavailable");
            return;
        }
        requestAudioPermission(granted -> {
            if (!granted) {
                if (callback != null) callback.onResult("", "denied");
                return;
            }
            activity.runOnUiThread(() -> {
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH
                );
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
                intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to search in Orvix");
                if (intent.resolveActivity(activity.getPackageManager()) == null) {
                    if (callback != null) callback.onResult("", "unavailable");
                    return;
                }
                activity.pendingVoiceCallback = callback;
                try {
                    activity.voiceSearchLauncher.launch(intent);
                } catch (Exception e) {
                    activity.pendingVoiceCallback = null;
                    if (callback != null) callback.onResult("", "unavailable");
                }
            });
        });
    }

    public static boolean installApk(final File apkFile) {
        final MainActivity activity = activeActivity;
        if (activity == null || apkFile == null || !apkFile.exists()) {
            return false;
        }
        return activity.installApkFile(apkFile);
    }

    public boolean installApkFile(final File apkFile) {
        if (apkFile == null || !apkFile.exists()) {
            return false;
        }
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !getPackageManager().canRequestPackageInstalls()
        ) {
            pendingApkFile = apkFile;
            Toast.makeText(
                this,
                "Allow Orvix Browser to install unknown apps",
                Toast.LENGTH_SHORT
            ).show();
            Intent settingsIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getPackageName())
            );
            try {
                unknownSourcesLauncher.launch(settingsIntent);
                return true;
            } catch (Exception e) {
                try {
                    settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(settingsIntent);
                    return true;
                } catch (Exception ignored) {
                    return false;
                }
            }
        }
        return launchApkInstallerIntent(apkFile);
    }

    private boolean launchApkInstallerIntent(final File apkFile) {
        try {
            Uri apkUri = FileProvider.getUriForFile(
                this,
                getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
            );
            startActivity(installIntent);
            return true;
        } catch (Exception e) {
            Toast.makeText(this, "Unable to open APK installer", Toast.LENGTH_SHORT).show();
            return false;
        }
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
