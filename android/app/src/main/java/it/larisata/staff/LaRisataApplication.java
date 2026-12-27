package it.larisata.staff;

import android.app.Application;
import android.content.Context;
import android.os.Build;
import android.util.Log;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;

public final class LaRisataApplication extends Application {
    private static final String TAG = "LaRisataStaff";
    private static final String CRASH_FILE = "la_risata_last_crash.txt";

    @Override
    public void onCreate() {
        super.onCreate();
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
