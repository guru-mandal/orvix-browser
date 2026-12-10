package com.mandal.orvix;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;
import android.widget.Toast;
import androidx.core.app.NotificationCompat;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * OrvixDownloadService
 *
 * Self-contained Android ForegroundService powering Orvix Browser's built-in
 * download engine. Replaces the external Android system DownloadManager completely,
 * streams files directly into the device's Downloads folder, and renders branded
 * Orvix Browser ongoing/completion notifications with live 1-second progress updates
 * plus interactive Pause / Resume and Cancel notification action buttons.
 */
public class OrvixDownloadService extends Service {

    public static final String CHANNEL_ID = "orvix_downloads";
    public static final String CHANNEL_NAME = "Orvix Download Manager";

    public static final String ACTION_START = "com.mandal.orvix.action.DOWNLOAD_START";
    public static final String ACTION_PAUSE = "com.mandal.orvix.action.DOWNLOAD_PAUSE";
    public static final String ACTION_RESUME = "com.mandal.orvix.action.DOWNLOAD_RESUME";
    public static final String ACTION_CANCEL = "com.mandal.orvix.action.DOWNLOAD_CANCEL";
    public static final String ACTION_NOTIFY_COMPLETED = "com.mandal.orvix.action.NOTIFY_COMPLETED";

    public static final String EXTRA_ID = "download_id";
    public static final String EXTRA_URL = "download_url";
    public static final String EXTRA_FILENAME = "download_filename";
    public static final String EXTRA_MIME_TYPE = "download_mime";
    public static final String EXTRA_USER_AGENT = "download_ua";
    public static final String EXTRA_COOKIE = "download_cookie";
    public static final String EXTRA_REFERER = "download_referer";
    public static final String EXTRA_CONTENT_LENGTH = "download_content_length";
    public static final String EXTRA_CONTENT_URI = "download_content_uri";
    public static final String EXTRA_NOTIFICATION_ID = "download_notification_id";
    public static final String EXTRA_CREATED_AT = "download_created_at";
    public static final String EXTRA_ETAG = "download_etag";
    public static final String EXTRA_LAST_MODIFIED = "download_last_modified";

    private static final int MAX_REDIRECTS = 10;
    private static final int BUFFER_SIZE = 16 * 1024;
    private static final long PROGRESS_INTERVAL_MS = 1000L;

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Map<String, DownloadTask> tasks = new ConcurrentHashMap<>();
    private final AtomicInteger notificationIdSeed = new AtomicInteger(4100);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private NotificationManager notificationManager;
    private volatile int activeForegroundNotificationId = -1;

    private static final class DownloadTask {
        final String id;
        final int notificationId;
        volatile long createdAt = System.currentTimeMillis();
        volatile String url;
        volatile String filename;
        volatile String mimeType;
        volatile String userAgent;
        volatile String cookies;
        volatile String referer;
        volatile long totalBytes;
        volatile long downloadedBytes;
        volatile long speedBps;
        volatile String etag;
        volatile String lastModified;
        volatile String status; // active | paused | completed | canceled | failed
        volatile String errorMessage;
        volatile File tempFile;
        volatile Uri savedUri;
        final AtomicBoolean pauseRequested = new AtomicBoolean(false);
        final AtomicBoolean cancelRequested = new AtomicBoolean(false);
        final AtomicBoolean running = new AtomicBoolean(false);

        DownloadTask(
            String id,
            int notificationId,
            String url,
            String filename,
            String mimeType,
            String userAgent,
            String cookies,
            String referer,
            long totalBytes
        ) {
            this.id = id;
            this.notificationId = notificationId;
            this.url = url;
            this.filename = filename;
            this.mimeType = mimeType;
            this.userAgent = userAgent;
            this.cookies = cookies;
            this.referer = referer;
            this.totalBytes = totalBytes;
            this.downloadedBytes = 0L;
            this.speedBps = 0L;
            this.status = "active";
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        ensureNotificationChannel();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || intent.getAction() == null) {
            return START_NOT_STICKY;
        }
        ensureNotificationChannel();

        String action = intent.getAction();
        String id = intent.getStringExtra(EXTRA_ID);

        // Notification actions use a foreground-service PendingIntent on Android 8+.
        // Re-enter foreground immediately so Android does not reject the service start.
        if (ACTION_PAUSE.equals(action) || ACTION_RESUME.equals(action) || ACTION_CANCEL.equals(action)) {
            DownloadTask actionTask = id != null ? tasks.get(id) : null;
            if (actionTask == null && id != null) {
                actionTask = restoreTaskFromAction(intent, id);
            }
            if (actionTask != null) {
                promoteToForeground(actionTask.notificationId, buildOngoingNotification(actionTask));
            }
        }

        if (ACTION_START.equals(action)) {
            handleStartDownload(intent, id);
        } else if (ACTION_PAUSE.equals(action) && id != null) {
            handlePauseDownload(id);
        } else if (ACTION_RESUME.equals(action) && id != null) {
            handleResumeDownload(id);
        } else if (ACTION_CANCEL.equals(action) && id != null) {
            handleCancelDownload(id, intent.getIntExtra(EXTRA_NOTIFICATION_ID, -1));
        } else if (ACTION_NOTIFY_COMPLETED.equals(action)) {
            String filename = intent.getStringExtra(EXTRA_FILENAME);
            String mimeType = intent.getStringExtra(EXTRA_MIME_TYPE);
            String uriStr = intent.getStringExtra(EXTRA_CONTENT_URI);
            Uri savedUri = (uriStr != null && !uriStr.isEmpty()) ? Uri.parse(uriStr) : null;
            int notifId = notificationIdSeed.incrementAndGet();
            Notification doneNotif = buildCompletedNotification(
                filename != null ? filename : "Orvix download",
                mimeType != null ? mimeType : "application/octet-stream",
                savedUri
            );
            notifySafely(notifId, doneNotif);
            stopIfIdle();
        }

        return START_NOT_STICKY;
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationManager != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Orvix Download Manager file downloads and live progress");
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setShowBadge(false);
            // Re-registering the same channel ID updates its app-controlled name/description
            // while Android preserves the user's channel importance and alert preferences.
            notificationManager.createNotificationChannel(channel);
        }
    }

    private void handleStartDownload(Intent intent, String providedId) {
        String url = intent.getStringExtra(EXTRA_URL);
        if (url == null || url.trim().isEmpty()) {
            stopIfIdle();
            return;
        }
        String id = (providedId != null && !providedId.trim().isEmpty())
            ? providedId.trim()
            : "dl-" + System.currentTimeMillis() + "-" + notificationIdSeed.incrementAndGet();

        String filename = sanitizeFilename(intent.getStringExtra(EXTRA_FILENAME));
        String mimeType = intent.getStringExtra(EXTRA_MIME_TYPE);
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = resolveMimeType(url, filename);
        }
        String userAgent = intent.getStringExtra(EXTRA_USER_AGENT);
        String cookies = intent.getStringExtra(EXTRA_COOKIE);
        String referer = intent.getStringExtra(EXTRA_REFERER);
        long contentLength = intent.getLongExtra(EXTRA_CONTENT_LENGTH, -1L);

        DownloadTask existing = tasks.get(id);
        if (existing != null) {
            existing.url = url.trim();
            existing.filename = filename;
            existing.mimeType = mimeType;
            existing.userAgent = userAgent;
            existing.cookies = cookies;
            existing.referer = referer;
            if (contentLength > 0) {
                existing.totalBytes = contentLength;
            }
            existing.pauseRequested.set(false);
            existing.cancelRequested.set(false);
            existing.status = "active";
            startTaskExecution(existing);
            return;
        }

        int notifId = notificationIdSeed.incrementAndGet();
        DownloadTask task = new DownloadTask(
            id,
            notifId,
            url.trim(),
            filename,
            mimeType,
            userAgent,
            cookies,
            referer,
            contentLength
        );
        task.tempFile = new File(getCacheDir(), "orvix_part_" + id.replaceAll("[^a-zA-Z0-9_-]", "_") + ".tmp");
        tasks.put(id, task);

        Notification initialNotif = buildOngoingNotification(task);
        promoteToForeground(task.notificationId, initialNotif);
        showToast("Downloading " + task.filename + "...");
        emitTaskState(task);
        startTaskExecution(task);
    }

    private void handlePauseDownload(String id) {
        DownloadTask task = tasks.get(id);
        if (task == null) {
            stopIfIdle();
            return;
        }
        task.pauseRequested.set(true);
        task.speedBps = 0L;
        task.status = "paused";
        Notification pausedNotif = buildOngoingNotification(task);
        demoteForegroundIfMatches(task.notificationId);
        notifySafely(task.notificationId, pausedNotif);
        emitTaskState(task);
        stopIfIdle();
    }

    private void handleResumeDownload(String id) {
        DownloadTask task = tasks.get(id);
        if (task == null) {
            stopIfIdle();
            return;
        }
        if ("completed".equals(task.status)) return;
        task.pauseRequested.set(false);
        task.cancelRequested.set(false);
        task.errorMessage = null;
        task.status = "active";
        Notification resumedNotif = buildOngoingNotification(task);
        promoteToForeground(task.notificationId, resumedNotif);
        emitTaskState(task);
        startTaskExecution(task);
    }

    private void handleCancelDownload(String id, int fallbackNotificationId) {
        DownloadTask task = tasks.get(id);
        if (task == null) {
            // Also clear stale notifications created by older app versions whose
            // PendingIntent did not carry enough data to reconstruct the task.
            if (fallbackNotificationId > 0 && notificationManager != null) {
                notificationManager.cancel(fallbackNotificationId);
            }
            stopIfIdle();
            return;
        }

        // Set cancellation before removing the task so the worker can never
        // observe a missing task and later publish a stale paused notification.
        task.cancelRequested.set(true);
        task.pauseRequested.set(false);
        task.speedBps = 0L;
        task.status = "canceled";
        tasks.remove(id, task);
        clearHlsResumeState(task);

        // If a worker owns the file descriptor, let its finally block close it
        // before deleting the partial file. Idle/paused tasks can be deleted now.
        if (!task.running.get()) {
            cleanupTempFile(task);
        }
        if (notificationManager != null) {
            notificationManager.cancel(task.notificationId);
        }
        demoteForegroundIfMatches(task.notificationId);
        emitTaskState(task);
        stopIfIdle();
    }

    private DownloadTask restoreTaskFromAction(Intent intent, String id) {
        String url = intent.getStringExtra(EXTRA_URL);
        if (url == null || url.trim().isEmpty()) return null;

        int notificationId = intent.getIntExtra(
            EXTRA_NOTIFICATION_ID,
            notificationIdSeed.incrementAndGet()
        );
        String filename = sanitizeFilename(intent.getStringExtra(EXTRA_FILENAME));
        String mimeType = intent.getStringExtra(EXTRA_MIME_TYPE);
        String userAgent = intent.getStringExtra(EXTRA_USER_AGENT);
        String cookies = intent.getStringExtra(EXTRA_COOKIE);
        String referer = intent.getStringExtra(EXTRA_REFERER);
        long contentLength = intent.getLongExtra(EXTRA_CONTENT_LENGTH, -1L);

        DownloadTask restored = new DownloadTask(
            id, notificationId, url, filename, mimeType, userAgent, cookies, referer, contentLength
        );
        restored.createdAt = intent.getLongExtra(EXTRA_CREATED_AT, System.currentTimeMillis());
        restored.etag = intent.getStringExtra(EXTRA_ETAG);
        restored.lastModified = intent.getStringExtra(EXTRA_LAST_MODIFIED);
        String prefix = isHlsPlaylistDownload(url, mimeType, filename)
            ? "orvix_hls_" : "orvix_part_";
        restored.tempFile = new File(
            getCacheDir(),
            prefix + id.replaceAll("[^a-zA-Z0-9_-]", "_") + ".tmp"
        );
        restored.downloadedBytes = restored.tempFile.exists() ? restored.tempFile.length() : 0L;
        tasks.put(id, restored);
        return restored;
    }

    private void startTaskExecution(final DownloadTask task) {
        if (!task.running.compareAndSet(false, true)) {
            return;
        }
        executor.execute(() -> runDownloadLoop(task));
    }

    private void runDownloadLoop(DownloadTask task) {
        if (isHlsPlaylistDownload(task.url, task.mimeType, task.filename)) {
            runHlsDownloadLoop(task);
            return;
        }
        HttpURLConnection conn = null;
        InputStream in = null;
        FileOutputStream fos = null;

        try {
            long existingLength = (task.tempFile != null && task.tempFile.exists())
                ? task.tempFile.length()
                : 0L;
            task.downloadedBytes = existingLength;

            conn = openConnectionFollowingRedirects(task, existingLength);
            int code = conn.getResponseCode();

            boolean appendMode = false;
            if (code == HttpURLConnection.HTTP_PARTIAL) {
                String contentRange = conn.getHeaderField("Content-Range");
                String expectedRangeStart = "bytes " + existingLength + "-";
                if (contentRange == null || !contentRange.toLowerCase(Locale.ROOT).startsWith(expectedRangeStart)) {
                    throw new IllegalStateException("Server returned an invalid resume range");
                }
                String resumeEtag = conn.getHeaderField("ETag");
                boolean validatorChanged =
                    task.etag != null && !task.etag.isEmpty() &&
                    resumeEtag != null && !resumeEtag.trim().isEmpty() &&
                    !task.etag.equals(resumeEtag.trim());
                if (validatorChanged) {
                    conn.disconnect();
                    conn = openConnectionFollowingRedirects(task, 0L);
                    code = conn.getResponseCode();
                    if (code != HttpURLConnection.HTTP_OK) {
                        throw new IllegalStateException("Resource changed during resume; full restart was rejected (HTTP " + code + ")");
                    }
                    appendMode = false;
                    task.downloadedBytes = 0L;
                    long len = getContentLengthCompat(conn);
                    if (len > 0) task.totalBytes = len;
                } else {
                    appendMode = true;
                    long remaining = getContentLengthCompat(conn);
                    if (remaining > 0) task.totalBytes = existingLength + remaining;
                }
            } else if (code == HttpURLConnection.HTTP_REQUESTED_RANGE_NOT_SATISFIABLE && existingLength > 0) {
                conn.disconnect();
                conn = openConnectionFollowingRedirects(task, 0L);
                code = conn.getResponseCode();
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new IllegalStateException("Server rejected resume and full restart failed (HTTP " + code + ")");
                }
                appendMode = false;
                task.downloadedBytes = 0L;
                long len = getContentLengthCompat(conn);
                if (len > 0) task.totalBytes = len;
            } else if (code >= 200 && code < 300) {
                // The server ignored Range and returned the full resource (HTTP 200).
                // Resume is unsupported for this URL, so safely restart from byte zero
                // using this full response instead of leaving the task permanently failed.
                appendMode = false;
                task.downloadedBytes = 0L;
                long len = getContentLengthCompat(conn);
                if (len > 0) {
                    task.totalBytes = len;
                }
            } else if (code == 416 && existingLength > 0) {
                String contentRange = conn.getHeaderField("Content-Range");
                throw new IllegalStateException(
                    "Server rejected resume range (" + (contentRange != null ? contentRange : "HTTP 416") + "). Partial file preserved."
                );
            } else {
                throw new IllegalStateException("HTTP " + code);
            }

            String responseEtag = conn.getHeaderField("ETag");
            if (responseEtag != null && !responseEtag.trim().isEmpty() && !responseEtag.trim().startsWith("W/")) {
                task.etag = responseEtag.trim();
            }
            String responseLastModified = conn.getHeaderField("Last-Modified");
            if (responseLastModified != null && !responseLastModified.trim().isEmpty()) {
                task.lastModified = responseLastModified.trim();
            }

            String serverMime = conn.getContentType();
            if (serverMime != null && !serverMime.trim().isEmpty()) {
                int semi = serverMime.indexOf(';');
                String cleanMime = (semi > 0 ? serverMime.substring(0, semi) : serverMime).trim();
                if (!cleanMime.isEmpty() && !"application/octet-stream".equalsIgnoreCase(cleanMime)) {
                    task.mimeType = cleanMime;
                }
            }

            if (task.tempFile == null) {
                task.tempFile = new File(
                    getCacheDir(),
                    "orvix_part_" + task.id.replaceAll("[^a-zA-Z0-9_-]", "_") + ".tmp"
                );
            }
            if (!appendMode && task.tempFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                task.tempFile.delete();
            }

            in = conn.getInputStream();
            fos = new FileOutputStream(task.tempFile, appendMode);

            byte[] buffer = new byte[BUFFER_SIZE];
            int bytesRead;
            long lastReportTime = System.currentTimeMillis();
            long bytesSinceLastReport = 0L;

            // Emit initial active state immediately
            notifySafely(task.notificationId, buildOngoingNotification(task));
            emitTaskState(task);

            while ((bytesRead = in.read(buffer)) != -1) {
                if (task.cancelRequested.get()) {
                    return;
                }
                if (task.pauseRequested.get()) {
                    task.speedBps = 0L;
                    task.status = "paused";
                    fos.flush();
                    demoteForegroundIfMatches(task.notificationId);
                    notifySafely(task.notificationId, buildOngoingNotification(task));
                    emitTaskState(task);
                    return;
                }

                fos.write(buffer, 0, bytesRead);
                task.downloadedBytes += bytesRead;
                bytesSinceLastReport += bytesRead;

                long now = System.currentTimeMillis();
                long elapsed = now - lastReportTime;
                if (elapsed >= PROGRESS_INTERVAL_MS) {
                    task.speedBps = (bytesSinceLastReport * 1000L) / Math.max(1L, elapsed);
                    bytesSinceLastReport = 0L;
                    lastReportTime = now;

                    notifySafely(task.notificationId, buildOngoingNotification(task));
                    emitTaskState(task);
                }
            }

            fos.flush();
            fos.close();
            fos = null;

            if (task.cancelRequested.get()) {
                return;
            }
            if (task.pauseRequested.get()) {
                task.speedBps = 0L;
                task.status = "paused";
                demoteForegroundIfMatches(task.notificationId);
                notifySafely(task.notificationId, buildOngoingNotification(task));
                emitTaskState(task);
                return;
            }

            // Finalize into the public Downloads folder
            Uri savedUri = publishTempFileToDownloads(task);
            task.savedUri = savedUri;
            if (task.totalBytes <= 0 || task.downloadedBytes > task.totalBytes) {
                task.totalBytes = task.downloadedBytes;
            }
            task.speedBps = 0L;
            task.status = "completed";
            cleanupTempFile(task);
            clearHlsResumeState(task);
            tasks.remove(task.id);

            demoteForegroundIfMatches(task.notificationId);
            Notification completedNotif = buildCompletedNotification(
                task.filename,
                task.mimeType,
                savedUri
            );
            notifySafely(task.notificationId, completedNotif);
            showToast("Downloaded " + task.filename);
            emitTaskState(task);
        } catch (Exception e) {
            if (!task.cancelRequested.get() && !task.pauseRequested.get()) {
                task.speedBps = 0L;
                task.status = "failed";
                task.errorMessage = e.getMessage();
                demoteForegroundIfMatches(task.notificationId);
                notifySafely(task.notificationId, buildFailedNotification(task));
                emitTaskState(task);
            }
        } finally {
            try {
                if (in != null) in.close();
            } catch (Exception ignored) {
                // Ignore close error
            }
            try {
                if (fos != null) fos.close();
            } catch (Exception ignored) {
                // Ignore close error
            }
            if (conn != null) {
                conn.disconnect();
            }
            task.running.set(false);
            if (task.cancelRequested.get()) {
                cleanupTempFile(task);
                clearHlsResumeState(task);
            } else if ("active".equals(task.status) && !task.pauseRequested.get()) {
                // A rapid Resume can arrive just before this worker clears its running flag.
                // Re-check after clearing the flag so the task cannot remain active but idle.
                startTaskExecution(task);
            }
            promoteAnotherActiveOrStopForeground();
        }
    }

    private static boolean isHlsPlaylistDownload(String url, String mimeType, String filename) {
        String lowerUrl = url != null ? url.toLowerCase(Locale.ROOT) : "";
        String lowerMime = mimeType != null ? mimeType.toLowerCase(Locale.ROOT) : "";
        String lowerName = filename != null ? filename.toLowerCase(Locale.ROOT) : "";
        String pathOnly = lowerUrl;
        int q = pathOnly.indexOf('?');
        if (q >= 0) pathOnly = pathOnly.substring(0, q);
        return (
            pathOnly.endsWith(".m3u8") ||
            lowerUrl.contains("format=m3u8") ||
            lowerMime.contains("mpegurl") ||
            lowerName.endsWith(".m3u8")
        );
    }

    private void runHlsDownloadLoop(DownloadTask task) {
        FileOutputStream fos = null;
        try {
            if (task.tempFile == null) {
                task.tempFile = new File(
                    getCacheDir(),
                    "orvix_hls_" + task.id.replaceAll("[^a-zA-Z0-9_-]", "_") + ".tmp"
                );
            }

            // Keep the merged partial file and continue from the last fully written segment.
            task.downloadedBytes = task.tempFile.exists() ? task.tempFile.length() : 0L;
            task.totalBytes = -1L;
            notifySafely(task.notificationId, buildOngoingNotification(task));
            emitTaskState(task);

            String playlistUrl = task.url;
            String playlistBody = fetchTextWithHeaders(task, playlistUrl);
            if (playlistBody == null || playlistBody.trim().isEmpty()) {
                throw new IllegalStateException("Empty HLS playlist");
            }

            // If Master Playlist, select the highest-bandwidth playable variant stream
            if (playlistBody.contains("#EXT-X-STREAM-INF")) {
                String bestVariant = pickBestHlsVariant(playlistUrl, playlistBody);
                if (bestVariant != null && !bestVariant.isEmpty()) {
                    playlistUrl = bestVariant;
                    playlistBody = fetchTextWithHeaders(task, playlistUrl);
                }
            }

            List<String> segmentUrls = new ArrayList<>();
            String initMapUrl = null;
            String keyMethod = null;
            String keyUri = null;
            String keyIvHex = null;
            long mediaSequence = 0L;

            String[] lines = playlistBody.split("\\r?\\n");
            for (String rawLine : lines) {
                String line = rawLine.trim();
                if (line.isEmpty()) continue;
                if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
                    try {
                        mediaSequence = Long.parseLong(
                            line.substring("#EXT-X-MEDIA-SEQUENCE:".length()).trim()
                        );
                    } catch (NumberFormatException ignored) {
                        mediaSequence = 0L;
                    }
                } else if (line.startsWith("#EXT-X-MAP:")) {
                    String uriVal = extractQuotedAttr(line, "URI");
                    if (uriVal != null && !uriVal.isEmpty()) {
                        initMapUrl = resolveRelativeUrl(playlistUrl, uriVal);
                    }
                } else if (line.startsWith("#EXT-X-KEY:")) {
                    String methodVal = extractAttr(line, "METHOD");
                    String uriVal = extractQuotedAttr(line, "URI");
                    String ivVal = extractAttr(line, "IV");
                    if (methodVal != null) keyMethod = methodVal.trim().toUpperCase(Locale.ROOT);
                    if (uriVal != null && !uriVal.isEmpty()) {
                        keyUri = resolveRelativeUrl(playlistUrl, uriVal);
                    }
                    if (ivVal != null && !ivVal.isEmpty()) {
                        keyIvHex = ivVal.trim();
                    }
                } else if (!line.startsWith("#")) {
                    segmentUrls.add(resolveRelativeUrl(playlistUrl, line));
                }
            }

            if (segmentUrls.isEmpty()) {
                throw new IllegalStateException("No playable segments in HLS playlist");
            }

            boolean isFmp4 = initMapUrl != null && !initMapUrl.isEmpty();
            if (!isFmp4 && !segmentUrls.isEmpty()) {
                String firstSeg = segmentUrls.get(0).toLowerCase(Locale.ROOT);
                if (firstSeg.contains(".m4s") || firstSeg.contains(".mp4")) {
                    isFmp4 = true;
                }
            }

            // Rename output filename from .m3u8 -> playable .mp4 or .ts
            String targetExt = isFmp4 ? ".mp4" : ".ts";
            if (task.filename.toLowerCase(Locale.ROOT).endsWith(".m3u8")) {
                task.filename =
                    task.filename.substring(0, task.filename.length() - 5) + targetExt;
            } else if (
                !task.filename.toLowerCase(Locale.ROOT).endsWith(".mp4") &&
                !task.filename.toLowerCase(Locale.ROOT).endsWith(".ts")
            ) {
                task.filename = task.filename + targetExt;
            }
            task.mimeType = isFmp4 ? "video/mp4" : "video/mp2t";

            byte[] aesKeyBytes = null;
            if ("AES-128".equals(keyMethod) && keyUri != null && !keyUri.isEmpty()) {
                aesKeyBytes = fetchBytesWithHeaders(task, keyUri);
            }

            android.content.SharedPreferences hlsPrefs = getSharedPreferences("orvix_hls_resume", MODE_PRIVATE);
            String hlsKey = task.id.replaceAll("[^a-zA-Z0-9_-]", "_");
            int nextSegment = hlsPrefs.getInt("next_" + hlsKey, 0);
            if (nextSegment < 0 || nextSegment > segmentUrls.size()) {
                nextSegment = 0;
                task.downloadedBytes = 0L;
                if (task.tempFile.exists()) task.tempFile.delete();
                hlsPrefs.edit().remove("next_" + hlsKey).remove("init_" + hlsKey).apply();
            }
            fos = new FileOutputStream(task.tempFile, true);
            long lastReportTime = System.currentTimeMillis();
            long bytesSinceLastReport = 0L;

            if (nextSegment == 0 && initMapUrl != null && !initMapUrl.isEmpty() && !hlsPrefs.getBoolean("init_" + hlsKey, false)) {
                byte[] initBytes = fetchBytesWithHeaders(task, initMapUrl);
                if (initBytes != null && initBytes.length > 0) {
                    fos.write(initBytes);
                    task.downloadedBytes += initBytes.length;
                    bytesSinceLastReport += initBytes.length;
                    fos.flush();
                    hlsPrefs.edit().putBoolean("init_" + hlsKey, true).apply();
                }
            }

            int totalSegments = segmentUrls.size();
            for (int i = nextSegment; i < totalSegments; i++) {
                if (task.cancelRequested.get()) {
                    return;
                }
                if (task.pauseRequested.get()) {
                    task.speedBps = 0L;
                    task.status = "paused";
                    fos.flush();
                    demoteForegroundIfMatches(task.notificationId);
                    notifySafely(task.notificationId, buildOngoingNotification(task));
                    emitTaskState(task);
                    return;
                }

                byte[] segBytes = fetchBytesWithHeaders(task, segmentUrls.get(i));
                if (segBytes != null && segBytes.length > 0) {
                    if (aesKeyBytes != null && aesKeyBytes.length == 16) {
                        segBytes = decryptAes128Segment(segBytes, aesKeyBytes, keyIvHex, mediaSequence + i);
                    }
                    fos.write(segBytes);
                    task.downloadedBytes += segBytes.length;
                    bytesSinceLastReport += segBytes.length;
                }
                // Persist only after a complete segment has been appended to disk.
                fos.flush();
                hlsPrefs.edit().putInt("next_" + hlsKey, i + 1).apply();

                // Estimate total merged size dynamically for smooth progress bar
                long avgPerSeg = task.downloadedBytes / Math.max(1L, (long) (i + 1));
                task.totalBytes = Math.max(task.downloadedBytes, avgPerSeg * totalSegments);

                long now = System.currentTimeMillis();
                long elapsed = now - lastReportTime;
                if (elapsed >= PROGRESS_INTERVAL_MS || i == totalSegments - 1) {
                    task.speedBps = (bytesSinceLastReport * 1000L) / Math.max(1L, elapsed);
                    bytesSinceLastReport = 0L;
                    lastReportTime = now;
                    notifySafely(task.notificationId, buildOngoingNotification(task));
                    emitTaskState(task);
                }
            }

            fos.flush();
            fos.close();
            fos = null;

            if (task.cancelRequested.get()) {
                return;
            }
            if (task.pauseRequested.get()) {
                task.speedBps = 0L;
                task.status = "paused";
                fos.flush();
                notifySafely(task.notificationId, buildOngoingNotification(task));
                emitTaskState(task);
                return;
            }

            Uri savedUri = publishTempFileToDownloads(task);
            task.savedUri = savedUri;
            task.totalBytes = task.downloadedBytes;
            task.speedBps = 0L;
            task.status = "completed";
            cleanupTempFile(task);
            clearHlsResumeState(task);
            tasks.remove(task.id);

            demoteForegroundIfMatches(task.notificationId);
            Notification completedNotif = buildCompletedNotification(
                task.filename,
                task.mimeType,
                savedUri
            );
            notifySafely(task.notificationId, completedNotif);
            showToast("Downloaded " + task.filename);
            emitTaskState(task);
        } catch (Exception e) {
            if (!task.cancelRequested.get() && !task.pauseRequested.get()) {
                task.speedBps = 0L;
                task.status = "failed";
                demoteForegroundIfMatches(task.notificationId);
                notifySafely(task.notificationId, buildFailedNotification(task));
                emitTaskState(task);
            }
        } finally {
            try {
                if (fos != null) fos.close();
            } catch (Exception ignored) {
                // Ignore
            }
            task.running.set(false);
            if (task.cancelRequested.get()) {
                cleanupTempFile(task);
            } else if ("active".equals(task.status) && !task.pauseRequested.get()) {
                // A rapid Resume can arrive just before this worker clears its running flag.
                // Re-check after clearing the flag so the task cannot remain active but idle.
                startTaskExecution(task);
            }
            promoteAnotherActiveOrStopForeground();
        }
    }

    private void clearHlsResumeState(DownloadTask task) {
        if (task == null || task.id == null) return;
        String key = task.id.replaceAll("[^a-zA-Z0-9_-]", "_");
        getSharedPreferences("orvix_hls_resume", MODE_PRIVATE)
            .edit().remove("next_" + key).remove("init_" + key).apply();
    }

    private String fetchTextWithHeaders(DownloadTask task, String targetUrl) throws Exception {
        byte[] data = fetchBytesWithHeaders(task, targetUrl);
        return data != null ? new String(data, StandardCharsets.UTF_8) : "";
    }

    private byte[] fetchBytesWithHeaders(DownloadTask task, String targetUrl) throws Exception {
        String currentUrl = targetUrl;
        HttpURLConnection conn = null;
        try {
            for (int hops = 0; hops < MAX_REDIRECTS; hops++) {
                conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(18000);
                conn.setReadTimeout(25000);
                conn.setRequestMethod("GET");
                if (task.userAgent != null && !task.userAgent.isEmpty()) {
                    conn.setRequestProperty("User-Agent", task.userAgent);
                }
                if (task.cookies != null && !task.cookies.isEmpty()) {
                    conn.setRequestProperty("Cookie", task.cookies);
                }
                if (task.referer != null && !task.referer.isEmpty()) {
                    conn.setRequestProperty("Referer", task.referer);
                }
                conn.setRequestProperty("Accept", "*/*");

                int status = conn.getResponseCode();
                if (
                    status == HttpURLConnection.HTTP_MOVED_PERM ||
                    status == HttpURLConnection.HTTP_MOVED_TEMP ||
                    status == HttpURLConnection.HTTP_SEE_OTHER ||
                    status == 307 ||
                    status == 308
                ) {
                    String location = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (location == null || location.trim().isEmpty()) {
                        throw new IllegalStateException("Redirect missing Location");
                    }
                    currentUrl = new URL(new URL(currentUrl), location.trim()).toString();
                    continue;
                }
                if (status < 200 || status >= 300) {
                    throw new IllegalStateException("HTTP " + status);
                }
                try (
                    InputStream in = conn.getInputStream();
                    ByteArrayOutputStream baos = new ByteArrayOutputStream()
                ) {
                    byte[] buf = new byte[BUFFER_SIZE];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (task.cancelRequested.get()) {
                            return null;
                        }
                        baos.write(buf, 0, n);
                    }
                    return baos.toByteArray();
                }
            }
            throw new IllegalStateException("Too many redirects");
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String pickBestHlsVariant(String baseUrl, String masterBody) {
        String[] lines = masterBody.split("\\r?\\n");
        long bestBandwidth = -1L;
        String bestUrl = null;
        long pendingBandwidth = 0L;
        boolean expectUrl = false;

        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty()) continue;
            if (line.startsWith("#EXT-X-STREAM-INF:")) {
                expectUrl = true;
                pendingBandwidth = 0L;
                String bw = extractAttr(line, "BANDWIDTH");
                if (bw != null) {
                    try {
                        pendingBandwidth = Long.parseLong(bw.replaceAll("[^0-9]", ""));
                    } catch (NumberFormatException ignored) {
                        pendingBandwidth = 0L;
                    }
                }
            } else if (expectUrl && !line.startsWith("#")) {
                expectUrl = false;
                String resolved = resolveRelativeUrl(baseUrl, line);
                if (bestUrl == null || pendingBandwidth > bestBandwidth) {
                    bestBandwidth = pendingBandwidth;
                    bestUrl = resolved;
                }
            }
        }
        return bestUrl;
    }

    private static String resolveRelativeUrl(String baseUrl, String relative) {
        try {
            return new URL(new URL(baseUrl), relative.trim()).toString();
        } catch (Exception e) {
            return relative.trim();
        }
    }

    private static String extractQuotedAttr(String line, String attr) {
        String token = attr + "=\"";
        int idx = line.indexOf(token);
        if (idx < 0) return extractAttr(line, attr);
        int start = idx + token.length();
        int end = line.indexOf('"', start);
        return end > start ? line.substring(start, end) : null;
    }

    private static String extractAttr(String line, String attr) {
        String token = attr + "=";
        int idx = line.indexOf(token);
        if (idx < 0) return null;
        int start = idx + token.length();
        if (start < line.length() && line.charAt(start) == '"') {
            int end = line.indexOf('"', start + 1);
            return end > start ? line.substring(start + 1, end) : null;
        }
        int end = line.indexOf(',', start);
        return end > start ? line.substring(start, end).trim() : line.substring(start).trim();
    }

    private static byte[] decryptAes128Segment(
        byte[] encrypted,
        byte[] key,
        String ivHex,
        long sequenceNumber
    ) {
        try {
            byte[] iv = new byte[16];
            if (ivHex != null && !ivHex.isEmpty()) {
                String clean = ivHex.startsWith("0x") || ivHex.startsWith("0X")
                    ? ivHex.substring(2)
                    : ivHex;
                while (clean.length() < 32) clean = "0" + clean;
                for (int i = 0; i < 16; i++) {
                    iv[i] = (byte) Integer.parseInt(clean.substring(i * 2, i * 2 + 2), 16);
                }
            } else {
                for (int i = 0; i < 8; i++) {
                    iv[15 - i] = (byte) ((sequenceNumber >>> (i * 8)) & 0xFF);
                }
            }
            Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
            cipher.init(
                Cipher.DECRYPT_MODE,
                new SecretKeySpec(key, "AES"),
                new IvParameterSpec(iv)
            );
            return cipher.doFinal(encrypted);
        } catch (Exception e) {
            return encrypted;
        }
    }

    private HttpURLConnection openConnectionFollowingRedirects(
        DownloadTask task,
        long resumeFromByte
    ) throws Exception {
        String currentUrl = task.url;
        for (int hops = 0; hops < MAX_REDIRECTS; hops++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(currentUrl).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            conn.setRequestMethod("GET");
            if (task.userAgent != null && !task.userAgent.isEmpty()) {
                conn.setRequestProperty("User-Agent", task.userAgent);
            }
            if (task.cookies != null && !task.cookies.isEmpty()) {
                conn.setRequestProperty("Cookie", task.cookies);
            }
            if (task.referer != null && !task.referer.isEmpty()) {
                conn.setRequestProperty("Referer", task.referer);
            }
            conn.setRequestProperty("Accept", "*/*");
            // Byte offsets must refer to the exact stored representation, not a gzip variant.
            conn.setRequestProperty("Accept-Encoding", "identity");
            if (resumeFromByte > 0) {
                conn.setRequestProperty("Range", "bytes=" + resumeFromByte + "-");
                // Protect resume against a resource changing between Pause and Resume.
                if (task.etag != null && !task.etag.isEmpty()) {
                    conn.setRequestProperty("If-Range", task.etag);
                } else if (task.lastModified != null && !task.lastModified.isEmpty()) {
                    conn.setRequestProperty("If-Range", task.lastModified);
                }
            }

            int status = conn.getResponseCode();
            if (
                status == HttpURLConnection.HTTP_MOVED_PERM ||
                status == HttpURLConnection.HTTP_MOVED_TEMP ||
                status == HttpURLConnection.HTTP_SEE_OTHER ||
                status == 307 ||
                status == 308
            ) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IllegalStateException("Redirect missing Location header");
                }
                currentUrl = new URL(new URL(currentUrl), location.trim()).toString();
                task.url = currentUrl;
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects");
    }

    @SuppressWarnings("deprecation")
    private Uri publishTempFileToDownloads(DownloadTask task) throws Exception {
        String safeMime = (task.mimeType != null && !task.mimeType.isEmpty())
            ? task.mimeType
            : "application/octet-stream";

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver resolver = getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, task.filename);
            values.put(MediaStore.MediaColumns.MIME_TYPE, safeMime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);

            Uri itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (itemUri == null) {
                throw new IllegalStateException("Unable to create Downloads entry");
            }

            try (
                InputStream fis = new FileInputStream(task.tempFile);
                OutputStream out = resolver.openOutputStream(itemUri)
            ) {
                if (out == null) {
                    throw new IllegalStateException("Unable to open Downloads output stream");
                }
                byte[] buf = new byte[BUFFER_SIZE];
                int n;
                while ((n = fis.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
                out.flush();
            }

            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(itemUri, done, null, null);
            return itemUri;
        }

        File downloadsDir = Environment.getExternalStoragePublicDirectory(
            Environment.DIRECTORY_DOWNLOADS
        );
        if (downloadsDir != null && !downloadsDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            downloadsDir.mkdirs();
        }
        File destFile = resolveUniqueFile(downloadsDir, task.filename);
        try (
            InputStream fis = new FileInputStream(task.tempFile);
            FileOutputStream fos = new FileOutputStream(destFile)
        ) {
            byte[] buf = new byte[BUFFER_SIZE];
            int n;
            while ((n = fis.read(buf)) != -1) {
                fos.write(buf, 0, n);
            }
            fos.flush();
        }
        return Uri.fromFile(destFile);
    }

    private static File resolveUniqueFile(File dir, String filename) {
        File candidate = new File(dir, filename);
        if (!candidate.exists()) return candidate;
        int dot = filename.lastIndexOf('.');
        String base = dot > 0 ? filename.substring(0, dot) : filename;
        String ext = dot > 0 ? filename.substring(dot) : "";
        for (int i = 1; i < 1000; i++) {
            File next = new File(dir, base + " (" + i + ")" + ext);
            if (!next.exists()) return next;
        }
        return new File(dir, base + "_" + System.currentTimeMillis() + ext);
    }

    private Notification buildOngoingNotification(DownloadTask task) {
        boolean isPaused = "paused".equals(task.status);
        int progressPercent = computeProgressPercent(task);
        boolean indeterminate = !isPaused && task.totalBytes <= 0;

        String progressLine;
        if (isPaused) {
            progressLine = task.totalBytes > 0
                ? "Paused • " + formatBytes(task.downloadedBytes) + " / " + formatBytes(task.totalBytes)
                : "Paused • " + formatBytes(task.downloadedBytes);
        } else if (task.totalBytes > 0) {
            progressLine =
                formatBytes(task.downloadedBytes) +
                " / " +
                formatBytes(task.totalBytes) +
                (task.speedBps > 0 ? " • " + formatSpeed(task.speedBps) : "");
        } else {
            progressLine =
                formatBytes(task.downloadedBytes) +
                (task.speedBps > 0 ? " • " + formatSpeed(task.speedBps) : " • Downloading...");
        }

        PendingIntent openDownloadsIntent = createOpenDownloadsPendingIntent(task.notificationId);

        String toggleAction = isPaused ? ACTION_RESUME : ACTION_PAUSE;
        String toggleLabel = isPaused ? "Resume" : "Pause";
        PendingIntent togglePi = createServiceActionPendingIntent(
            toggleAction,
            task,
            task.notificationId * 10 + 1
        );
        PendingIntent cancelPi = createServiceActionPendingIntent(
            ACTION_CANCEL,
            task,
            task.notificationId * 10 + 2
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(getNotificationSmallIcon())
            .setContentTitle(task.filename)
            .setContentText(progressLine)
            .setSubText("Orvix Download Manager")
            .setWhen(task.createdAt)
            .setShowWhen(true)
            .setContentIntent(openDownloadsIntent)
            .setOnlyAlertOnce(true)
            .setOngoing(!isPaused)
            .setAutoCancel(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setProgress(100, progressPercent, indeterminate)
            .addAction(0, toggleLabel, togglePi)
            .addAction(0, "Cancel", cancelPi);

        return builder.build();
    }

    private Notification buildCompletedNotification(
        String filename,
        String mimeType,
        Uri savedUri
    ) {
        PendingIntent contentIntent;
        if (savedUri != null && "content".equals(savedUri.getScheme())) {
            Intent openFileIntent = new Intent(Intent.ACTION_VIEW);
            openFileIntent.setDataAndType(
                savedUri,
                (mimeType != null && !mimeType.isEmpty()) ? mimeType : "*/*"
            );
            openFileIntent.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION
            );
            if (openFileIntent.resolveActivity(getPackageManager()) != null) {
                contentIntent = PendingIntent.getActivity(
                    this,
                    notificationIdSeed.incrementAndGet(),
                    openFileIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
            } else {
                contentIntent = createOpenDownloadsPendingIntent(notificationIdSeed.incrementAndGet());
            }
        } else {
            contentIntent = createOpenDownloadsPendingIntent(notificationIdSeed.incrementAndGet());
        }

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(getNotificationSmallIcon())
            .setContentTitle(filename)
            .setContentText("Download complete • Orvix Download Manager")
            .setSubText("Orvix Download Manager")
            .setContentIntent(contentIntent)
            .setOngoing(false)
            .setAutoCancel(true)
            .setProgress(0, 0, false)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build();
    }

    private Notification buildFailedNotification(DownloadTask task) {
        PendingIntent openDownloadsIntent = createOpenDownloadsPendingIntent(task.notificationId);
        PendingIntent resumePi = createServiceActionPendingIntent(
            ACTION_RESUME,
            task,
            task.notificationId * 10 + 3
        );
        PendingIntent cancelPi = createServiceActionPendingIntent(
            ACTION_CANCEL,
            task,
            task.notificationId * 10 + 4
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(getNotificationSmallIcon())
            .setContentTitle(task.filename)
            .setContentText(
                task.errorMessage != null && !task.errorMessage.trim().isEmpty()
                    ? task.errorMessage.substring(0, Math.min(180, task.errorMessage.length()))
                    : "Download paused/failed • Orvix Download Manager"
            )
            .setSubText("Orvix Download Manager")
            .setContentIntent(openDownloadsIntent)
            .setOngoing(false)
            .setAutoCancel(true)
            .setProgress(0, 0, false)
            .addAction(0, "Resume", resumePi)
            .addAction(0, "Cancel", cancelPi)
            .build();
    }

    private PendingIntent createOpenDownloadsPendingIntent(int requestCode) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("orvix://downloads/"));
        intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private PendingIntent createServiceActionPendingIntent(
        String action,
        DownloadTask task,
        int requestCode
    ) {
        Intent actionIntent = new Intent(this, OrvixDownloadService.class);
        actionIntent.setAction(action);
        actionIntent.putExtra(EXTRA_ID, task.id);
        actionIntent.putExtra(EXTRA_URL, task.url);
        actionIntent.putExtra(EXTRA_FILENAME, task.filename);
        actionIntent.putExtra(EXTRA_MIME_TYPE, task.mimeType);
        actionIntent.putExtra(EXTRA_USER_AGENT, task.userAgent);
        actionIntent.putExtra(EXTRA_COOKIE, task.cookies);
        actionIntent.putExtra(EXTRA_REFERER, task.referer);
        actionIntent.putExtra(EXTRA_CONTENT_LENGTH, task.totalBytes);
        actionIntent.putExtra(EXTRA_NOTIFICATION_ID, task.notificationId);
        actionIntent.putExtra(EXTRA_CREATED_AT, task.createdAt);
        actionIntent.putExtra(EXTRA_ETAG, task.etag);
        actionIntent.putExtra(EXTRA_LAST_MODIFIED, task.lastModified);
        // Unique data URI prevents Android from ever aliasing two action PendingIntents.
        actionIntent.setData(Uri.parse("orvix-download://" + Uri.encode(task.id) + "/" + action));
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return PendingIntent.getForegroundService(this, requestCode, actionIntent, flags);
        }
        return PendingIntent.getService(this, requestCode, actionIntent, flags);
    }

    private int getNotificationSmallIcon() {
        int appIcon = getApplicationInfo().icon;
        return appIcon != 0 ? appIcon : android.R.drawable.stat_sys_download;
    }

    private void promoteToForeground(int notifId, Notification notification) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    notifId,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                );
            } else {
                startForeground(notifId, notification);
            }
            activeForegroundNotificationId = notifId;
        } catch (Exception e) {
            notifySafely(notifId, notification);
        }
    }

    private void demoteForegroundIfMatches(int notifId) {
        if (activeForegroundNotificationId == notifId) {
            activeForegroundNotificationId = -1;
            promoteAnotherActiveOrStopForeground();
        }
    }

    private void promoteAnotherActiveOrStopForeground() {
        for (DownloadTask other : tasks.values()) {
            if ("active".equals(other.status) && !other.pauseRequested.get() && !other.cancelRequested.get()) {
                if (activeForegroundNotificationId != other.notificationId) {
                    promoteToForeground(other.notificationId, buildOngoingNotification(other));
                }
                return;
            }
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_DETACH);
            } else {
                //noinspection deprecation
                stopForeground(false);
            }
        } catch (Exception ignored) {
            // Safe cleanup
        }
        activeForegroundNotificationId = -1;
        stopIfIdle();
    }

    private void stopIfIdle() {
        for (DownloadTask task : tasks.values()) {
            if ("active".equals(task.status) || "paused".equals(task.status)) {
                return;
            }
        }
        stopSelf();
    }

    private void notifySafely(int notifId, Notification notification) {
        if (notificationManager == null) return;
        try {
            notificationManager.notify(notifId, notification);
        } catch (SecurityException ignored) {
            // POST_NOTIFICATIONS not granted yet on Android 13+
        }
    }

    private void emitTaskState(DownloadTask task) {
        OrvixWebViewPlugin.dispatchDownloadProgress(
            task.id,
            task.url,
            task.filename,
            task.mimeType,
            task.status,
            task.downloadedBytes,
            task.totalBytes,
            task.speedBps,
            computeProgressPercent(task),
            task.savedUri != null ? task.savedUri.toString() : ""
        );
    }

    private void cleanupTempFile(DownloadTask task) {
        if (task.tempFile != null && task.tempFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            task.tempFile.delete();
        }
    }

    private void showToast(final String message) {
        mainHandler.post(() ->
            Toast.makeText(getApplicationContext(), message, Toast.LENGTH_SHORT).show()
        );
    }

    private static int computeProgressPercent(DownloadTask task) {
        if ("completed".equals(task.status)) return 100;
        if (task.totalBytes <= 0) return 0;
        return (int) Math.max(0L, Math.min(100L, (task.downloadedBytes * 100L) / task.totalBytes));
    }

    private static long getContentLengthCompat(HttpURLConnection conn) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            return conn.getContentLengthLong();
        }
        return conn.getContentLength();
    }

    private static String resolveMimeType(String url, String filename) {
        String ext = MimeTypeMap.getFileExtensionFromUrl(filename != null ? filename : url);
        if (ext != null && !ext.isEmpty()) {
            String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext.toLowerCase(Locale.ROOT));
            if (mime != null && !mime.isEmpty()) return mime;
        }
        return "application/octet-stream";
    }

    private static String sanitizeFilename(String raw) {
        String name = raw != null ? raw.trim() : "";
        if (name.isEmpty()) {
            return "orvix_download_" + System.currentTimeMillis();
        }
        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        if (name.length() > 140) {
            name = name.substring(0, 140);
        }
        return name;
    }

    private static String formatBytes(long bytes) {
        if (bytes <= 0) return "0 B";
        if (bytes < 1024L) return bytes + " B";
        if (bytes < 1024L * 1024L) {
            return String.format(Locale.US, "%.1f KB", bytes / 1024.0);
        }
        if (bytes < 1024L * 1024L * 1024L) {
            return String.format(Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0));
        }
        return String.format(Locale.US, "%.2f GB", bytes / (1024.0 * 1024.0 * 1024.0));
    }

    private static String formatSpeed(long bps) {
        if (bps <= 0) return "0 B/s";
        if (bps < 1024L) return bps + " B/s";
        if (bps < 1024L * 1024L) {
            return String.format(Locale.US, "%.1f KB/s", bps / 1024.0);
        }
        return String.format(Locale.US, "%.2f MB/s", bps / (1024.0 * 1024.0));
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        executor.shutdownNow();
    }
}
