package it.larisata.staff;

import android.app.ActivityManager;
import android.app.Application;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.os.Build;
import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.List;

public final class LaRisataApplication extends Application {
    private static final String TAG = "LaRisataStaff";
    private static final String CRASH_FILE = "la_risata_last_crash.txt";

    @Override
    public void onCreate() {
        super.onCreate();
        capturePreviousProcessExit();
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                record(this, "FATAL JAVA EXCEPTION on thread " + thread.getName(), error);
            } catch (Throwable loggingError) {
                Log.e(TAG, "Unable to persist crash report", loggingError);
            }
            if (previous != null) {
                previous.uncaughtException(thread, error);
            } else {
                android.os.Process.killProcess(android.os.Process.myPid());
                System.exit(10);
            }
        });
    }

    private void capturePreviousProcessExit() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        try {
            ActivityManager manager = getSystemService(ActivityManager.class);
            if (manager == null) return;
            List<ApplicationExitInfo> exits = manager.getHistoricalProcessExitReasons(getPackageName(), 0, 5);
            if (exits == null || exits.isEmpty()) return;
            long lastSeen = getSharedPreferences("la_risata_staff", MODE_PRIVATE)
                .getLong("last_exit_reported_at", 0L);
            for (ApplicationExitInfo info : exits) {
                long timestamp = info.getTimestamp();
                if (timestamp <= lastSeen) continue;
                int reason = info.getReason();
                if (reason != ApplicationExitInfo.REASON_CRASH
                    && reason != ApplicationExitInfo.REASON_CRASH_NATIVE
                    && reason != ApplicationExitInfo.REASON_ANR
                    && reason != ApplicationExitInfo.REASON_LOW_MEMORY
                    && reason != ApplicationExitInfo.REASON_INITIALIZATION_FAILURE) {
                    continue;
                }

                StringBuilder details = new StringBuilder();
                details.append("USCITA PROCESSO REGISTRATA DA ANDROID\\n");
                details.append("Timestamp: ").append(timestamp).append("\\n");
                details.append("Reason code: ").append(reason).append("\\n");
                details.append("Descrizione: ").append(info.getDescription()).append("\\n");
                details.append("Processo: ").append(info.getProcessName()).append("\\n");
                details.append("Status: ").append(info.getStatus()).append("\\n");
                InputStream trace = null;
                try {
                    trace = info.getTraceInputStream();
                    if (trace != null) {
                        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                        byte[] buffer = new byte[4096];
                        int total = 0;
                        int count;
                        while ((count = trace.read(buffer)) != -1 && total < 32768) {
                            int allowed = Math.min(count, 32768 - total);
                            bytes.write(buffer, 0, allowed);
                            total += allowed;
                        }
                        if (total > 0) {
                            details.append("\\nTRACCIA DI SISTEMA:\\n")
                                .append(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
                        }
                    }
                } catch (Exception traceError) {
                    details.append("\\nTraccia di sistema non disponibile: ").append(traceError.getClass().getSimpleName());
                } finally {
                    if (trace != null) {
                        try { trace.close(); } catch (Exception ignored) { }
                    }
                }
                recordText(this, details.toString());
                getSharedPreferences("la_risata_staff", MODE_PRIVATE)
                    .edit().putLong("last_exit_reported_at", timestamp).apply();
                break;
            }
        } catch (RuntimeException error) {
            Log.e(TAG, "Unable to read Android process exit history", error);
        }
    }

    private static void recordText(Context context, String report) {
        try (FileOutputStream output = context.openFileOutput(CRASH_FILE, Context.MODE_PRIVATE)) {
            output.write(report.getBytes(StandardCharsets.UTF_8));
            output.flush();
            Log.e(TAG, report);
        } catch (Exception error) {
            Log.e(TAG, "Unable to save process exit report", error);
        }
    }

    static void record(Context context, String message, Throwable error) {
        try {
            StringBuilder report = new StringBuilder();
            report.append("LA RISATA STAFF - DIAGNOSTICA\n");
            report.append("Data: ").append(System.currentTimeMillis()).append("\n");
            report.append("Dispositivo: ").append(Build.MANUFACTURER).append(" ").append(Build.MODEL).append("\n");
            report.append("Android API: ").append(Build.VERSION.SDK_INT).append("\n");
            report.append("Messaggio: ").append(message).append("\n");
            if (error != null) {
                StringWriter trace = new StringWriter();
                error.printStackTrace(new PrintWriter(trace));
                report.append("\nSTACK TRACE:\n").append(trace);
            }
            try (FileOutputStream output = context.openFileOutput(CRASH_FILE, Context.MODE_PRIVATE)) {
                output.write(report.toString().getBytes(StandardCharsets.UTF_8));
                output.flush();
            }
            Log.e(TAG, message, error);
        } catch (Throwable loggingError) {
            Log.e(TAG, "Crash diagnostic could not be saved", loggingError);
        }
    }

    static String readLastCrash(Context context) {
        try (FileInputStream input = context.openFileInput(CRASH_FILE)) {
            byte[] buffer = new byte[input.available()];
            int count = input.read(buffer);
            return new String(buffer, 0, Math.max(0, count), StandardCharsets.UTF_8);
        } catch (Exception ignored) {
            return "";
        }
    }

    static void clearLastCrash(Context context) {
        try {
            context.deleteFile(CRASH_FILE);
        } catch (Exception ignored) {
            // The report is diagnostic only; failure to clear it must not affect the app.
        }
    }
}
