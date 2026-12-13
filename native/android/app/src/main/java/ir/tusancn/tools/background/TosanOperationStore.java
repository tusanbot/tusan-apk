package ir.tusancn.tools.background;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;
import org.json.JSONArray;

/** Small durable index for operation history; WorkManager remains the execution authority. */
public final class TosanOperationStore {
    private static final String PREFS = "tusan_background_operation_history";
    private static final String PREFIX = "op:";
    private static final String DISMISSED_PREFIX = "dismissed:";
    private static final int MAX_RECORDS = 100;

    private TosanOperationStore() {}

    public static synchronized void save(Context context, String id, String state, int progress,
            String error, String outputPath, String outputName, String operationType) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}")) return;
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String key = PREFIX + id;
        JSONObject record;
        try {
            String previous = prefs.getString(key, null);
            record = previous == null ? new JSONObject() : new JSONObject(previous);
            record.put("id", id);
            record.put("state", state);
            record.put("progress", Math.max(0, Math.min(100, progress)));
            record.put("updatedAt", System.currentTimeMillis());
            if (error != null) record.put("error", error); else record.remove("error");
            if (outputPath != null) record.put("outputPath", outputPath);
            if (outputName != null) record.put("outputName", outputName);
            if (operationType != null) record.put("operationType", operationType);
            SharedPreferences.Editor editor = prefs.edit().putString(key, record.toString());
            boolean terminal = "SUCCEEDED".equals(state) || "FAILED".equals(state) || "CANCELLED".equals(state);
            if (terminal) {
                editor.commit();
                // Persist terminal state first, then release staged inputs. This also
                // closes the crash window between a Worker finishing and its cleanup.
                cleanupInputs(context, id);
                if ("FAILED".equals(state) || "CANCELLED".equals(state)) cleanupPartial(context, id);
            } else {
                editor.apply();
            }
            trim(context.getApplicationContext(), prefs);
        } catch (Exception ignored) {
            // History persistence must never crash or fail the actual background operation.
        }
    }


    /**
     * Finalizes an operation output without replacing an existing user's file.
     * WorkManager workers share this process-wide lock, closing the check/rename race.
     */
    public static synchronized boolean commitOutput(File partial, File output) {
        if (partial == null || output == null) return false;
        try {
            File source = partial.getCanonicalFile();
            File target = output.getCanonicalFile();
            File sourceParent = source.getParentFile();
            File targetParent = target.getParentFile();
            if (sourceParent == null || targetParent == null ||
                !sourceParent.getCanonicalPath().equals(targetParent.getCanonicalPath()) ||
                !source.isFile() || target.exists()) return false;
            return source.renameTo(target);
        } catch (IOException ignored) {
            return false;
        }
    }

    public static synchronized void saveProcessedPages(Context context, String id, int pages) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}") || pages < 1) return;
        try {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String key = PREFIX + id;
            String value = prefs.getString(key, null);
            if (value == null) return;
            JSONObject record = new JSONObject(value);
            record.put("processedPages", pages);
            prefs.edit().putString(key, record.toString()).commit();
        } catch (Exception ignored) {}
    }

    public static synchronized void saveProcessedImages(Context context, String id, int images) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}") || images < 1) return;
        try {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String key = PREFIX + id;
            String value = prefs.getString(key, null);
            if (value == null) return;
            JSONObject record = new JSONObject(value);
            record.put("processedImages", images);
            prefs.edit().putString(key, record.toString()).commit();
        } catch (Exception ignored) {}
    }

    public static synchronized void saveProcessedMinutes(Context context, String id, int minutes) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}") || minutes < 1) return;
        try {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String key = PREFIX + id;
            String value = prefs.getString(key, null);
            if (value == null) return;
            JSONObject record = new JSONObject(value);
            record.put("processedMinutes", minutes);
            prefs.edit().putString(key, record.toString()).commit();
        } catch (Exception ignored) {}
    }

    public static synchronized boolean saveInputs(Context context, String id, String[] paths) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}") || paths == null) return false;
        try {
            JSONArray values = new JSONArray();
            File root = context.getApplicationContext().getFilesDir().getCanonicalFile();
            File inputDir = new File(root, "background-inputs").getCanonicalFile();
            for (String path : paths) {
                if (path == null) return false;
                File input = new File(path).getCanonicalFile();
                if (!input.getPath().startsWith(inputDir.getPath() + File.separator) ||
                    !input.isFile() || input.length() <= 0) return false;
                values.put(input.getAbsolutePath());
            }
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String key = PREFIX + id;
            String previous = prefs.getString(key, null);
            if (previous == null || values.length() != paths.length) return false;
            JSONObject record = new JSONObject(previous);
            record.put("inputPaths", values);
            return prefs.edit().putString(key, record.toString()).commit();
        } catch (Exception ignored) { return false; }
    }


    /**
     * Remove abandoned staged files without touching inputs referenced by queued or
     * running operations. This is called when a new file is staged, so crashes
     * between import and enqueue cannot accumulate private files forever.
     */
    public static synchronized void cleanupOrphanedInputs(Context context, long maxAgeMs) {
        try {
            Context app = context.getApplicationContext();
            File root = app.getFilesDir().getCanonicalFile();
            File dir = new File(root, "background-inputs").getCanonicalFile();
            if (!dir.isDirectory()) return;
            long cutoff = System.currentTimeMillis() - Math.max(60L * 60 * 1000, maxAgeMs);
            Set<String> retained = new HashSet<>();
            Set<String> activeIds = new HashSet<>();
            SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
                if (!entry.getKey().startsWith(PREFIX) || !(entry.getValue() instanceof String)) continue;
                try {
                    JSONObject record = new JSONObject((String) entry.getValue());
                    String state = record.optString("state", "");
                    if ("SUCCEEDED".equals(state) || "FAILED".equals(state) || "CANCELLED".equals(state)) continue;
                    String activeId = record.optString("id", "");
                    if (!activeId.isEmpty()) activeIds.add(activeId);
                    JSONArray paths = record.optJSONArray("inputPaths");
                    if (paths == null) continue;
                    for (int i = 0; i < paths.length(); i++) {
                        String path = paths.optString(i, "");
                        if (!path.isEmpty()) retained.add(new File(path).getCanonicalPath());
                    }
                } catch (Exception ignored) {}
            }
            File[] files = dir.listFiles();
            if (files == null) return;
            for (File file : files) {
                if (!file.isFile() || file.lastModified() <= 0 || file.lastModified() >= cutoff) continue;
                String canonical = file.getCanonicalPath();
                if (!retained.contains(canonical)) file.delete();
            }
            File results = new File(root, "background-results").getCanonicalFile();
            File[] partials = results.listFiles();
            if (partials != null) {
                for (File file : partials) {
                    String name = file.getName();
                    if (!file.isFile() || !name.startsWith(".") ||
                        !(name.endsWith(".partial") || name.endsWith(".partial.mp4") || name.endsWith(".partial.docx")) ||
                        file.lastModified() <= 0 || file.lastModified() >= cutoff) continue;
                    boolean active = false;
                    for (String id : activeIds) {
                        if (name.startsWith("." + id + ".partial")) { active = true; break; }
                    }
                    if (!active) file.delete();
                }
            }
        } catch (Exception ignored) {}
    }

    public static synchronized void cleanupInputs(Context context, String id) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}")) return;
        try {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String key = PREFIX + id;
            String value = prefs.getString(key, null);
            if (value == null) return;
            JSONObject record = new JSONObject(value);
            JSONArray paths = record.optJSONArray("inputPaths");
            if (paths != null) {
                String[] staged = new String[paths.length()];
                for (int i = 0; i < paths.length(); i++) staged[i] = paths.optString(i, null);
                deleteStagedInputs(context, staged);
                record.remove("inputPaths");
                prefs.edit().putString(key, record.toString()).commit();
            }
        } catch (Exception ignored) {}
    }

    public static synchronized List<JSONObject> list(Context context) {
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        List<JSONObject> records = new ArrayList<>();
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (!entry.getKey().startsWith(PREFIX) || !(entry.getValue() instanceof String)) continue;
            try { records.add(new JSONObject((String) entry.getValue())); }
            catch (Exception ignored) {}
        }
        Collections.sort(records, (a, b) -> Long.compare(
            b.optLong("updatedAt", 0), a.optLong("updatedAt", 0)));
        return records;
    }

    public static synchronized boolean isDismissed(Context context, String id) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}")) return false;
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getLong(DISMISSED_PREFIX + id, 0L) > 0L;
    }

    /** Hide a terminal operation from the queue/history without deleting its output file. */
    public static synchronized boolean dismiss(Context context, String id) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}")) return false;
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String value = prefs.getString(PREFIX + id, null);
        if (value == null) return false;
        try {
            JSONObject record = new JSONObject(value);
            String state = record.optString("state", "");
            if (!("SUCCEEDED".equals(state) || "FAILED".equals(state) || "CANCELLED".equals(state))) return false;
            // Remove staged inputs while the operation record still exists; cleanupInputs
            // reads inputPaths from that record. Removing the record first would leak them.
            cleanupInputs(context, id);
            prefs.edit().putLong(DISMISSED_PREFIX + id, System.currentTimeMillis()).remove(PREFIX + id).commit();
            trimDismissed(prefs);
            return true;
        } catch (Exception ignored) { return false; }
    }

    private static void trimDismissed(SharedPreferences prefs) {
        long cutoff = System.currentTimeMillis() - 30L * 24 * 60 * 60 * 1000;
        List<Map.Entry<String, ?>> entries = new ArrayList<>();
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (entry.getKey().startsWith(DISMISSED_PREFIX) && entry.getValue() instanceof Long) {
                if ((Long) entry.getValue() < cutoff) entries.add(entry);
            }
        }
        SharedPreferences.Editor editor = prefs.edit();
        for (Map.Entry<String, ?> entry : entries) editor.remove(entry.getKey());
        if (!entries.isEmpty()) editor.apply();
    }

    public static synchronized JSONObject get(Context context, String id) {
        String value = context.getApplicationContext()
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(PREFIX + id, null);
        if (value == null) return null;
        try { return new JSONObject(value); } catch (Exception ignored) { return null; }
    }

    public static void cleanupPartial(Context context, String id) {
        if (id == null || !id.matches("[A-Fa-f0-9-]{36}")) return;
        try {
            File dir = new File(context.getApplicationContext().getFilesDir(), "background-results").getCanonicalFile();
            File partial = new File(dir, "." + id + ".partial").getCanonicalFile();
            File partialMp4 = new File(dir, "." + id + ".partial.mp4").getCanonicalFile();
            File partialDocx = new File(dir, "." + id + ".partial.docx").getCanonicalFile();
            if (partial.getPath().startsWith(dir.getPath() + File.separator)) partial.delete();
            if (partialMp4.getPath().startsWith(dir.getPath() + File.separator)) partialMp4.delete();
            if (partialDocx.getPath().startsWith(dir.getPath() + File.separator)) partialDocx.delete();
        } catch (Exception ignored) {}
    }

    public static void deleteStagedInput(Context context, String path) {
        if (path == null) return;
        try {
            File root = context.getApplicationContext().getFilesDir().getCanonicalFile();
            File dir = new File(root, "background-inputs").getCanonicalFile();
            File input = new File(path).getCanonicalFile();
            if (input.getPath().startsWith(dir.getPath() + File.separator)) input.delete();
        } catch (Exception ignored) {}
    }

    public static void deleteStagedInputs(Context context, String[] paths) {
        if (paths == null) return;
        for (String path : paths) deleteStagedInput(context, path);
    }

    private static void trim(Context context, SharedPreferences prefs) {
        List<JSONObject> records = new ArrayList<>();
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (!entry.getKey().startsWith(PREFIX) || !(entry.getValue() instanceof String)) continue;
            try { records.add(new JSONObject((String) entry.getValue())); }
            catch (Exception ignored) {}
        }
        if (records.size() <= MAX_RECORDS) return;
        List<JSONObject> removable = new ArrayList<>();
        for (JSONObject record : records) {
            String state = record.optString("state", "");
            if ("SUCCEEDED".equals(state) || "FAILED".equals(state) || "CANCELLED".equals(state)) {
                removable.add(record);
            }
        }
        Collections.sort(removable, (a, b) -> Long.compare(
            a.optLong("updatedAt", 0), b.optLong("updatedAt", 0)));
        int excess = records.size() - MAX_RECORDS;
        SharedPreferences.Editor editor = prefs.edit();
        for (int i = 0; i < Math.min(excess, removable.size()); i++) {
            JSONObject record = removable.get(i);
            String id = record.optString("id", "");
            // Trimming history must not delete completed user outputs. Those files
            // remain available for export independently of the history record.
            cleanupInputs(context, id);
            cleanupPartial(context, id);
            // WorkManager may still return this completed WorkInfo from its tag query.
            // Keep a tombstone so trimmed history entries do not reappear in the UI.
            editor.putLong(DISMISSED_PREFIX + id, System.currentTimeMillis()).remove(PREFIX + id);
        }
        editor.apply();
        trimDismissed(prefs);
    }
}
