package com.memodesk.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private boolean isAllowedDownloadUrl(String rawUrl) {
        if (rawUrl == null) return false;
        return rawUrl.startsWith("https://github.com/Alexandros509/MemoDesk/")
                || rawUrl.startsWith("https://objects.githubusercontent.com/")
                || rawUrl.startsWith("https://release-assets.githubusercontent.com/");
    }

    @PluginMethod
    public void readLatestManifest(PluginCall call) {
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openFollowingRedirects(
                        "https://github.com/Alexandros509/MemoDesk/releases/latest/download/latest.json", 5);
                int status = conn.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) {
                    call.reject("업데이트 정보 조회 실패 (HTTP " + status + ")");
                    return;
                }
                try (InputStream in = conn.getInputStream();
                     ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[4096];
                    int count;
                    while ((count = in.read(buffer)) != -1) {
                        if (bytes.size() + count > 256 * 1024) {
                            call.reject("업데이트 정보가 너무 큽니다.");
                            return;
                        }
                        bytes.write(buffer, 0, count);
                    }
                    call.resolve(new JSObject(bytes.toString(StandardCharsets.UTF_8.name())));
                }
            } catch (Exception e) {
                call.reject("업데이트 정보를 읽지 못했습니다. 네트워크 연결을 확인해주세요.", e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("url");
        if (!isAllowedDownloadUrl(downloadUrl)) {
            call.reject("허용되지 않은 업데이트 다운로드 주소입니다.");
            return;
        }

        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + ctx.getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);

            JSObject res = new JSObject();
            res.put("status", "permission-required");
            call.resolve(res);
            return;
        }

        executor.execute(() -> {
            try {
                File updateDir = new File(ctx.getCacheDir(), "updates");
                if (!updateDir.exists() && !updateDir.mkdirs()) {
                    call.reject("업데이트 임시 폴더를 생성하지 못했습니다.");
                    return;
                }
                File apkFile = new File(updateDir, "memodesk-update.apk");
                if (apkFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    apkFile.delete();
                }

                HttpURLConnection conn = openFollowingRedirects(downloadUrl, 5);
                int statusCode = conn.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    conn.disconnect();
                    call.reject("APK 다운로드 실패 (HTTP " + statusCode + ")");
                    return;
                }

                long totalLength = conn.getContentLengthLong();
                long downloaded = 0;
                int lastReportedPct = -1;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(apkFile)) {
                    byte[] buffer = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        if (totalLength > 0) {
                            int pct = (int) Math.min(99, (downloaded * 100L) / totalLength);
                            if (pct != lastReportedPct) {
                                lastReportedPct = pct;
                                JSObject progress = new JSObject();
                                progress.put("percent", pct);
                                notifyListeners("downloadProgress", progress);
                            }
                        }
                    }
                    out.flush();
                } finally {
                    conn.disconnect();
                }

                JSObject doneProgress = new JSObject();
                doneProgress.put("percent", 100);
                notifyListeners("downloadProgress", doneProgress);

                Uri contentUri = FileProvider.getUriForFile(
                        ctx,
                        ctx.getPackageName() + ".fileprovider",
                        apkFile
                );

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(installIntent);

                JSObject result = new JSObject();
                result.put("status", "installer-launched");
                call.resolve(result);
            } catch (Exception e) {
                call.reject("APK 업데이트 오류: " + e.getMessage(), e);
            }
        });
    }

    private HttpURLConnection openFollowingRedirects(String targetUrl, int maxRedirects) throws Exception {
        String current = targetUrl;
        for (int i = 0; i <= maxRedirects; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(30_000);
            conn.setRequestProperty("User-Agent", "MemoDesk-Android-Updater");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (!isAllowedDownloadUrl(location)) {
                    throw new IllegalStateException("안전하지 않은 리다이렉트 주소입니다.");
                }
                current = location;
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("업데이트 다운로드 리다이렉트 횟수를 초과했습니다.");
    }
}
