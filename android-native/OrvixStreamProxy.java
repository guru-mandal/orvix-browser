package com.mandal.orvix;

import android.net.Uri;
import android.webkit.CookieManager;
import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * OrvixStreamProxy
 *
 * Lightweight local loopback (127.0.0.1) HTTP streaming proxy for Orvix Browser's
 * in-app Audio/Video Preview player. Routes protected CDN streams (.m4a, .mp3, .aac,
 * .mp4, .webm, .m3u8 HLS playlists & segments) with captured Referer, Origin, Cookie,
 * and User-Agent headers, full HTTP Range seeking (206 Partial Content), CORS headers,
 * and on-the-fly HLS .m3u8 manifest rewriting.
 */
public final class OrvixStreamProxy {

    private static final int MAX_SESSIONS = 8192;
    private static final int MAX_REDIRECTS = 5;
    private static final int MAX_PLAYLIST_BYTES = 4 * 1024 * 1024;
    private static final Pattern HLS_URI_ATTR_PATTERN = Pattern.compile("URI=\"([^\"]+)\"");
    private static final Pattern CONTENT_RANGE_PATTERN = Pattern.compile(
        "bytes\\s+(\\d+)-(\\d+)/(\\d+|\\*)",
        Pattern.CASE_INSENSITIVE
    );

    private static final class StreamSession {
        final String token;
        final String url;
        final String referer;
        final String origin;
        final String userAgent;
        final String cookies;
        final String mimeType;
        final boolean isHls;
        final long createdAt;

        StreamSession(
            String token,
            String url,
            String referer,
            String origin,
            String userAgent,
            String cookies,
            String mimeType,
            boolean isHls
        ) {
            this.token = token;
            this.url = url;
            this.referer = referer != null ? referer : "";
            this.origin = origin != null ? origin : "";
            this.userAgent = userAgent != null ? userAgent : "";
            this.cookies = cookies != null ? cookies : "";
            this.mimeType = mimeType != null ? mimeType : "";
            this.isHls = isHls;
            this.createdAt = System.currentTimeMillis();
        }
    }

    private final SecureRandom secureRandom = new SecureRandom();
    private final Map<String, StreamSession> sessions = new ConcurrentHashMap<>();
    private final Object lifecycleLock = new Object();

    private volatile ServerSocket serverSocket = null;
    private volatile int port = -1;
    private volatile boolean running = false;
    private ExecutorService clientExecutor = null;
    private Thread acceptThread = null;

    public boolean ensureStarted() {
        synchronized (lifecycleLock) {
            if (running && serverSocket != null && !serverSocket.isClosed() && port > 0) {
                return true;
            }
            try {
                InetAddress loopback = InetAddress.getByName("127.0.0.1");
                ServerSocket ss = new ServerSocket(0, 32, loopback);
                serverSocket = ss;
                port = ss.getLocalPort();
                running = true;
                clientExecutor = Executors.newCachedThreadPool();

                acceptThread = new Thread(
                    () -> {
                        while (running) {
                            try {
                                final Socket client = ss.accept();
                                ExecutorService exec = clientExecutor;
                                if (exec != null && !exec.isShutdown()) {
                                    exec.execute(() -> handleClient(client));
                                } else {
                                    closeQuietly(client);
                                }
                            } catch (IOException e) {
                                if (!running) break;
                            }
                        }
                    },
                    "OrvixStreamProxy-Accept"
                );
                acceptThread.setDaemon(true);
                acceptThread.start();
                return true;
            } catch (Exception e) {
                stop();
                return false;
            }
        }
    }

    public String registerStream(
        String rawUrl,
        String referer,
        String userAgent,
        String cookies,
        String mimeType,
        boolean isHls
    ) {
        if (rawUrl == null) return null;
        String trimmedUrl = rawUrl.trim();
        String lower = trimmedUrl.toLowerCase(Locale.ROOT);
        if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
            return null;
        }
        if (!ensureStarted() || port <= 0) {
            return null;
        }

        String safeReferer = referer != null ? referer.trim() : "";
        String safeOrigin = deriveOrigin(safeReferer);
        String resolvedCookies = cookies != null ? cookies.trim() : "";
        if (resolvedCookies.isEmpty()) {
            try {
                String cm = CookieManager.getInstance().getCookie(trimmedUrl);
                if ((cm == null || cm.isEmpty()) && !safeReferer.isEmpty()) {
                    cm = CookieManager.getInstance().getCookie(safeReferer);
                }
                if (cm != null) resolvedCookies = cm;
            } catch (Exception ignored) {
                // CookieManager unavailable
            }
        }

        boolean hlsFlag =
            isHls ||
            isLikelyHlsUrl(trimmedUrl) ||
            (mimeType != null && mimeType.toLowerCase(Locale.ROOT).contains("mpegurl"));

        pruneSessionsIfNeeded();
        String token = generateToken();
        StreamSession session = new StreamSession(
            token,
            trimmedUrl,
            safeReferer,
            safeOrigin,
            userAgent,
            resolvedCookies,
            mimeType,
            hlsFlag
        );
        sessions.put(token, session);
        return "http://127.0.0.1:" + port + "/proxy?id=" + token;
    }

    public void releaseProxyUrl(String proxyUrl) {
        if (proxyUrl == null || proxyUrl.isEmpty()) return;
        String token = extractTokenFromPath(proxyUrl);
        if (token != null && !token.isEmpty()) {
            sessions.remove(token);
        }
    }

    public void stop() {
        synchronized (lifecycleLock) {
            running = false;
            port = -1;
            if (serverSocket != null) {
                try {
                    serverSocket.close();
                } catch (Exception ignored) {
                    // Ignore
                }
                serverSocket = null;
            }
            if (clientExecutor != null) {
                clientExecutor.shutdownNow();
                clientExecutor = null;
            }
            if (acceptThread != null) {
                acceptThread.interrupt();
                acceptThread = null;
            }
            sessions.clear();
        }
    }

    private void handleClient(Socket client) {
        try {
            client.setSoTimeout(20000);
            InputStream rawIn = new BufferedInputStream(client.getInputStream());
            OutputStream out = client.getOutputStream();

            BufferedReader reader = new BufferedReader(
                new InputStreamReader(rawIn, StandardCharsets.US_ASCII)
            );
            String requestLine = reader.readLine();
            if (requestLine == null || requestLine.trim().isEmpty()) {
                return;
            }

            String[] parts = requestLine.trim().split("\\s+");
            if (parts.length < 2) {
                writeSimpleResponse(out, 400, "Bad Request", "Bad request");
                return;
            }
            String method = parts[0].toUpperCase(Locale.ROOT);
            String requestPath = parts[1];

            Map<String, String> clientHeaders = new LinkedHashMap<>();
            String headerLine;
            while ((headerLine = reader.readLine()) != null && !headerLine.isEmpty()) {
                int colon = headerLine.indexOf(':');
                if (colon > 0) {
                    String k = headerLine.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                    String v = headerLine.substring(colon + 1).trim();
                    clientHeaders.put(k, v);
                }
            }

            if ("OPTIONS".equals(method)) {
                writeOptionsResponse(out);
                return;
            }

            if (!"GET".equals(method) && !"HEAD".equals(method)) {
                writeSimpleResponse(out, 405, "Method Not Allowed", "Method not allowed");
                return;
            }

            String token = extractTokenFromPath(requestPath);
            StreamSession session = token != null ? sessions.get(token) : null;
            if (session == null) {
                writeSimpleResponse(out, 404, "Not Found", "Stream session expired");
                return;
            }

            boolean isHead = "HEAD".equals(method);
            String rangeHeader = clientHeaders.get("range");
            boolean expectHls = session.isHls || requestPath.startsWith("/hls/");

            if (expectHls && !isHead) {
                proxyHlsManifest(session, out);
            } else {
                proxyBinaryStream(session, rangeHeader, isHead, out);
            }
        } catch (Exception ignored) {
            // Client disconnected or stream aborted during seek/close
        } finally {
            closeQuietly(client);
        }
    }

    private void proxyHlsManifest(StreamSession session, OutputStream out) throws IOException {
        HttpURLConnection conn = null;
        try {
            conn = openAuthenticatedConnection(session, null, false);
            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                writeSimpleResponse(out, status > 0 ? status : 502, "Bad Gateway", "Upstream error");
                return;
            }

            URL finalUrl = conn.getURL();
            String baseUrl = finalUrl != null ? finalUrl.toString() : session.url;
            String contentType = conn.getContentType();

            byte[] rawBytes = readLimitedBytes(conn.getInputStream(), MAX_PLAYLIST_BYTES);
            String text = new String(rawBytes, StandardCharsets.UTF_8);

            if (!text.trim().startsWith("#EXTM3U")) {
                // Upstream wasn't a playlist; serve raw bytes directly
                String resolvedCt = resolveMimeType(contentType, session.mimeType, baseUrl);
                StringBuilder hdr = new StringBuilder();
                hdr.append("HTTP/1.1 200 OK\r\n");
                appendCorsHeaders(hdr);
                hdr.append("Content-Type: ").append(resolvedCt).append("\r\n");
                hdr.append("Content-Length: ").append(rawBytes.length).append("\r\n");
                hdr.append("Cache-Control: no-store\r\n");
                hdr.append("Connection: close\r\n\r\n");
                out.write(hdr.toString().getBytes(StandardCharsets.US_ASCII));
                out.write(rawBytes);
                out.flush();
                return;
            }

            String rewritten = rewriteHlsPlaylist(text, baseUrl, session);
            byte[] payload = rewritten.getBytes(StandardCharsets.UTF_8);

            StringBuilder hdr = new StringBuilder();
            hdr.append("HTTP/1.1 200 OK\r\n");
            appendCorsHeaders(hdr);
            hdr.append("Content-Type: application/vnd.apple.mpegurl\r\n");
            hdr.append("Content-Length: ").append(payload.length).append("\r\n");
            hdr.append("Cache-Control: no-store\r\n");
            hdr.append("Connection: close\r\n\r\n");
            out.write(hdr.toString().getBytes(StandardCharsets.US_ASCII));
            out.write(payload);
            out.flush();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String rewriteHlsPlaylist(
        String playlistText,
        String baseUrl,
        StreamSession parentSession
    ) {
        String[] lines = playlistText.split("\\r?\\n");
        StringBuilder sb = new StringBuilder(playlistText.length() + 512);
        boolean nextLineIsVariantPlaylist = false;

        for (String rawLine : lines) {
            String trimmed = rawLine.trim();
            if (trimmed.isEmpty()) {
                sb.append('\n');
                continue;
            }

            if (trimmed.startsWith("#")) {
                if (trimmed.startsWith("#EXT-X-STREAM-INF")) {
                    nextLineIsVariantPlaylist = true;
                    sb.append(rawLine).append('\n');
                    continue;
                }

                // Rewrite URI="..." inside #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, #EXT-X-I-FRAME-STREAM-INF
                if (trimmed.contains("URI=\"")) {
                    boolean childIsPlaylist =
                        trimmed.startsWith("#EXT-X-MEDIA") ||
                        trimmed.startsWith("#EXT-X-I-FRAME-STREAM-INF");
                    Matcher matcher = HLS_URI_ATTR_PATTERN.matcher(rawLine);
                    StringBuffer replaced = new StringBuffer();
                    while (matcher.find()) {
                        String relUri = matcher.group(1);
                        String absUrl = resolveRelativeUrl(baseUrl, relUri);
                        String proxied = absUrl != null
                            ? registerChildStream(absUrl, parentSession, childIsPlaylist || isLikelyHlsUrl(absUrl))
                            : null;
                        String replacement = proxied != null
                            ? "URI=\"" + proxied + "\""
                            : matcher.group(0);
                        matcher.appendReplacement(replaced, Matcher.quoteReplacement(replacement));
                    }
                    matcher.appendTail(replaced);
                    sb.append(replaced).append('\n');
                } else {
                    sb.append(rawLine).append('\n');
                }
                continue;
            }

            // Non-comment line is a playlist or media segment URI
            String absUrl = resolveRelativeUrl(baseUrl, trimmed);
            boolean childIsPlaylist = nextLineIsVariantPlaylist || isLikelyHlsUrl(trimmed);
            nextLineIsVariantPlaylist = false;
            String proxied = absUrl != null
                ? registerChildStream(absUrl, parentSession, childIsPlaylist)
                : null;
            sb.append(proxied != null ? proxied : rawLine).append('\n');
        }

        return sb.toString();
    }

    private String registerChildStream(
        String absoluteUrl,
        StreamSession parentSession,
        boolean childIsHls
    ) {
        return registerStream(
            absoluteUrl,
            parentSession.referer,
            parentSession.userAgent,
            parentSession.cookies,
            childIsHls ? "application/vnd.apple.mpegurl" : "",
            childIsHls
        );
    }

    private void proxyBinaryStream(
        StreamSession session,
        String rangeHeader,
        boolean isHead,
        OutputStream out
    ) throws IOException {
        HttpURLConnection conn = null;
        try {
            conn = openAuthenticatedConnection(session, rangeHeader, isHead);
            int status = conn.getResponseCode();
            if (status <= 0) {
                writeSimpleResponse(out, 502, "Bad Gateway", "Upstream connection failed");
                return;
            }

            String reason = conn.getResponseMessage();
            if (reason == null || reason.isEmpty()) {
                reason = status == 206 ? "Partial Content" : (status == 200 ? "OK" : "Status");
            }

            String finalUrl = conn.getURL() != null ? conn.getURL().toString() : session.url;
            String contentType = resolveMimeType(conn.getContentType(), session.mimeType, finalUrl);

            // If upstream returns an HLS manifest even when the URL did not end with .m3u8,
            // rewrite playlist segment/variant URLs on the fly through this proxy.
            if (
                !isHead &&
                (rangeHeader == null || rangeHeader.isEmpty()) &&
                status >= 200 &&
                status < 300 &&
                isHlsContentType(contentType)
            ) {
                byte[] rawBytes = readLimitedBytes(conn.getInputStream(), MAX_PLAYLIST_BYTES);
                String text = new String(rawBytes, StandardCharsets.UTF_8);
                byte[] payload = text.trim().startsWith("#EXTM3U")
                    ? rewriteHlsPlaylist(text, finalUrl, session).getBytes(StandardCharsets.UTF_8)
                    : rawBytes;
                StringBuilder hlsHdr = new StringBuilder();
                hlsHdr.append("HTTP/1.1 200 OK\r\n");
                appendCorsHeaders(hlsHdr);
                hlsHdr.append("Content-Type: application/vnd.apple.mpegurl\r\n");
                hlsHdr.append("Content-Length: ").append(payload.length).append("\r\n");
                hlsHdr.append("Cache-Control: no-store\r\n");
                hlsHdr.append("Connection: close\r\n\r\n");
                out.write(hlsHdr.toString().getBytes(StandardCharsets.US_ASCII));
                out.write(payload);
                out.flush();
                return;
            }

            long contentLength = -1L;
            String clHeader = conn.getHeaderField("Content-Length");
            if (clHeader != null) {
                try {
                    contentLength = Long.parseLong(clHeader.trim());
                } catch (NumberFormatException ignored) {
                    // Ignore
                }
            }
            String contentRange = conn.getHeaderField("Content-Range");
            if (contentLength < 0 && contentRange != null && !contentRange.isEmpty()) {
                Matcher crMatcher = CONTENT_RANGE_PATTERN.matcher(contentRange.trim());
                if (crMatcher.find()) {
                    try {
                        long start = Long.parseLong(crMatcher.group(1));
                        long end = Long.parseLong(crMatcher.group(2));
                        if (end >= start) {
                            contentLength = (end - start) + 1L;
                        }
                    } catch (NumberFormatException ignored) {
                        // Ignore
                    }
                }
            }
            String acceptRanges = conn.getHeaderField("Accept-Ranges");

            StringBuilder hdr = new StringBuilder();
            hdr.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
            appendCorsHeaders(hdr);
            hdr.append("Content-Type: ").append(contentType).append("\r\n");
            hdr.append("Accept-Ranges: ")
                .append(acceptRanges != null && !acceptRanges.isEmpty() ? acceptRanges : "bytes")
                .append("\r\n");
            if (contentLength >= 0) {
                hdr.append("Content-Length: ").append(contentLength).append("\r\n");
            }
            if (contentRange != null && !contentRange.isEmpty()) {
                hdr.append("Content-Range: ").append(contentRange).append("\r\n");
            }
            hdr.append("Cache-Control: no-store\r\n");
            hdr.append("Connection: close\r\n\r\n");

            out.write(hdr.toString().getBytes(StandardCharsets.US_ASCII));
            out.flush();

            if (isHead) {
                return;
            }

            InputStream upstream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (upstream == null) {
                return;
            }

            try (InputStream in = new BufferedInputStream(upstream, 16384)) {
                byte[] buffer = new byte[16384];
                int bytesRead;
                while ((bytesRead = in.read(buffer)) != -1) {
                    out.write(buffer, 0, bytesRead);
                }
                out.flush();
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private HttpURLConnection openAuthenticatedConnection(
        StreamSession session,
        String rangeHeader,
        boolean isHead
    ) throws IOException {
        String currentUrl = session.url;
        for (int redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(currentUrl).openConnection();
            conn.setRequestMethod(isHead ? "HEAD" : "GET");
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(20000);
            conn.setRequestProperty("Accept", "*/*");
            conn.setRequestProperty("Accept-Encoding", "identity");

            if (!session.userAgent.isEmpty()) {
                conn.setRequestProperty("User-Agent", session.userAgent);
            }
            if (!session.referer.isEmpty()) {
                conn.setRequestProperty("Referer", session.referer);
            }
            if (!session.origin.isEmpty()) {
                conn.setRequestProperty("Origin", session.origin);
            }
            String cookieHeader = session.cookies;
            if (cookieHeader.isEmpty()) {
                try {
                    String cm = CookieManager.getInstance().getCookie(currentUrl);
                    if (cm != null && !cm.isEmpty()) {
                        cookieHeader = cm;
                    }
                } catch (Exception ignored) {
                    // Ignore
                }
            }
            if (!cookieHeader.isEmpty()) {
                conn.setRequestProperty("Cookie", cookieHeader);
            }
            if (rangeHeader != null && !rangeHeader.isEmpty()) {
                conn.setRequestProperty("Range", rangeHeader);
            }

            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.trim().isEmpty()) {
                    throw new IOException("Empty redirect location");
                }
                String resolved = resolveRelativeUrl(currentUrl, loc.trim());
                if (resolved == null) {
                    throw new IOException("Invalid redirect location");
                }
                currentUrl = resolved;
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects");
    }

    private static void appendCorsHeaders(StringBuilder hdr) {
        hdr.append("Access-Control-Allow-Origin: *\r\n");
        hdr.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
        hdr.append("Access-Control-Allow-Headers: Range, Origin, Accept, Content-Type\r\n");
        hdr.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\n");
    }

    private static void writeOptionsResponse(OutputStream out) throws IOException {
        StringBuilder hdr = new StringBuilder();
        hdr.append("HTTP/1.1 204 No Content\r\n");
        appendCorsHeaders(hdr);
        hdr.append("Content-Length: 0\r\n");
        hdr.append("Connection: close\r\n\r\n");
        out.write(hdr.toString().getBytes(StandardCharsets.US_ASCII));
        out.flush();
    }

    private static void writeSimpleResponse(
        OutputStream out,
        int code,
        String reason,
        String body
    ) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        StringBuilder hdr = new StringBuilder();
        hdr.append("HTTP/1.1 ").append(code).append(' ').append(reason).append("\r\n");
        appendCorsHeaders(hdr);
        hdr.append("Content-Type: text/plain; charset=utf-8\r\n");
        hdr.append("Content-Length: ").append(bytes.length).append("\r\n");
        hdr.append("Connection: close\r\n\r\n");
        out.write(hdr.toString().getBytes(StandardCharsets.US_ASCII));
        out.write(bytes);
        out.flush();
    }

    private static byte[] readLimitedBytes(InputStream in, int maxBytes) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int total = 0;
        int n;
        try (InputStream wrapped = new BufferedInputStream(in)) {
            while ((n = wrapped.read(buf)) != -1) {
                total += n;
                if (total > maxBytes) {
                    throw new IOException("Playlist exceeded size limit");
                }
                baos.write(buf, 0, n);
            }
        }
        return baos.toByteArray();
    }

    private static String resolveRelativeUrl(String baseUrl, String target) {
        if (target == null || target.trim().isEmpty()) return null;
        try {
            URL resolved = new URL(new URL(baseUrl), target.trim());
            String proto = resolved.getProtocol();
            if (!"http".equalsIgnoreCase(proto) && !"https".equalsIgnoreCase(proto)) {
                return null;
            }
            return resolved.toString();
        } catch (Exception e) {
            return null;
        }
    }

    private static String deriveOrigin(String referer) {
        if (referer == null || referer.isEmpty()) return "";
        try {
            Uri uri = Uri.parse(referer);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) return "";
            int p = uri.getPort();
            return p > 0 ? (scheme + "://" + host + ":" + p) : (scheme + "://" + host);
        } catch (Exception e) {
            return "";
        }
    }

    private static boolean isLikelyHlsUrl(String url) {
        if (url == null) return false;
        String lower = url.toLowerCase(Locale.ROOT);
        String path = lower;
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        int h = path.indexOf('#');
        if (h >= 0) path = path.substring(0, h);
        return path.endsWith(".m3u8") || lower.contains("format=m3u8");
    }

    private static boolean isHlsContentType(String contentType) {
        if (contentType == null) return false;
        String lower = contentType.toLowerCase(Locale.ROOT);
        return lower.contains("mpegurl") || lower.contains("vnd.apple.mpegurl");
    }

    private static String resolveMimeType(String upstreamCt, String hintMime, String url) {
        String cleanUp = upstreamCt != null ? upstreamCt.trim() : "";
        int semi = cleanUp.indexOf(';');
        if (semi > 0) cleanUp = cleanUp.substring(0, semi).trim();
        String lowerUp = cleanUp.toLowerCase(Locale.ROOT);

        if (
            !lowerUp.isEmpty() &&
            !lowerUp.equals("application/octet-stream") &&
            !lowerUp.equals("binary/octet-stream") &&
            !lowerUp.equals("text/plain")
        ) {
            return cleanUp;
        }

        if (hintMime != null && !hintMime.trim().isEmpty()) {
            return hintMime.trim();
        }

        String lowerUrl = url != null ? url.toLowerCase(Locale.ROOT) : "";
        String path = lowerUrl;
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        if (path.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
        if (path.endsWith(".m4a") || path.endsWith(".mp4a")) return "audio/mp4";
        if (path.endsWith(".mp3")) return "audio/mpeg";
        if (path.endsWith(".aac")) return "audio/aac";
        if (path.endsWith(".wav")) return "audio/wav";
        if (path.endsWith(".flac")) return "audio/flac";
        if (path.endsWith(".ogg") || path.endsWith(".opus")) return "audio/ogg";
        if (path.endsWith(".webm")) return "video/webm";
        if (path.endsWith(".ts")) return "video/mp2t";
        if (path.endsWith(".mov")) return "video/quicktime";
        if (path.endsWith(".mp4") || path.endsWith(".m4v") || path.endsWith(".m4s")) return "video/mp4";
        return !cleanUp.isEmpty() ? cleanUp : "application/octet-stream";
    }

    private static String extractTokenFromPath(String pathOrUrl) {
        if (pathOrUrl == null || pathOrUrl.isEmpty()) return null;
        String pathAndQuery = pathOrUrl;
        int schemeIdx = pathAndQuery.indexOf("://");
        if (schemeIdx >= 0) {
            int slash = pathAndQuery.indexOf('/', schemeIdx + 3);
            pathAndQuery = slash >= 0 ? pathAndQuery.substring(slash) : "";
        }

        String path = pathAndQuery;
        String query = "";
        int q = pathAndQuery.indexOf('?');
        if (q >= 0) {
            path = pathAndQuery.substring(0, q);
            query = pathAndQuery.substring(q + 1);
            int hash = query.indexOf('#');
            if (hash >= 0) {
                query = query.substring(0, hash);
            }
        }

        // Primary format: /proxy?id=<streamId>
        if ("/proxy".equals(path) && !query.isEmpty()) {
            String[] pairs = query.split("&");
            for (String pair : pairs) {
                int eq = pair.indexOf('=');
                if (eq > 0) {
                    String key = pair.substring(0, eq).trim();
                    if ("id".equals(key)) {
                        String val = Uri.decode(pair.substring(eq + 1).trim());
                        if (val != null && !val.isEmpty() && !val.contains("/")) {
                            return val;
                        }
                    }
                }
            }
        }

        // Backward-compatible path formats: /stream/<token> and /hls/<token>.m3u8
        String seg = null;
        if (path.startsWith("/stream/")) {
            seg = path.substring("/stream/".length());
        } else if (path.startsWith("/hls/")) {
            seg = path.substring("/hls/".length());
            if (seg.endsWith(".m3u8")) {
                seg = seg.substring(0, seg.length() - ".m3u8".length());
            }
        }
        if (seg == null || seg.isEmpty() || seg.contains("/")) {
            return null;
        }
        return seg;
    }

    private String generateToken() {
        byte[] bytes = new byte[16];
        secureRandom.nextBytes(bytes);
        StringBuilder sb = new StringBuilder(32);
        for (byte b : bytes) {
            sb.append(Character.forDigit((b >>> 4) & 0xF, 16));
            sb.append(Character.forDigit(b & 0xF, 16));
        }
        return sb.toString();
    }

    private void pruneSessionsIfNeeded() {
        if (sessions.size() < MAX_SESSIONS) return;
        long cutoff = System.currentTimeMillis() - (20L * 60L * 1000L);
        Iterator<Map.Entry<String, StreamSession>> it = sessions.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, StreamSession> entry = it.next();
            if (entry.getValue().createdAt < cutoff) {
                it.remove();
            }
        }
        if (sessions.size() >= MAX_SESSIONS) {
            java.util.List<Map.Entry<String, StreamSession>> entries =
                new java.util.ArrayList<>(sessions.entrySet());
            entries.sort((a, b) -> Long.compare(a.getValue().createdAt, b.getValue().createdAt));
            int toRemove = sessions.size() - (MAX_SESSIONS / 2);
            for (int i = 0; i < entries.size() && toRemove > 0; i++) {
                sessions.remove(entries.get(i).getKey());
                toRemove--;
            }
        }
    }

    private static void closeQuietly(Socket s) {
        if (s != null) {
            try {
                s.close();
            } catch (Exception ignored) {
                // Ignore
            }
        }
    }
}
