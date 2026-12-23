package app.chaze.journal;

import android.content.Context;
import android.net.Uri;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * A second copy of what the page saves, written the moment it is saved. The page's own storage
 * reaches the disk a few seconds late, so a phone that closes the app straight after a save would
 * lose it. While this copy exists it is the one to trust; bridge.js puts it back at every start.
 * It lives in the app's private folder, next to the page's storage.
 */
class Keep {
    private final File folder;
    private final File saved;

    Keep(Context c) {
        folder = new File(c.getFilesDir(), "keep");
        saved = new File(c.getFilesDir(), "site-saved");
    }

    /** Whether the phone has its own saved copy of the site, so it opens without internet. */
    boolean siteSaved() { return saved.exists(); }
    void setSiteSaved() {
        try { saved.createNewFile(); } catch (IOException e) { /* asked again next time */ }
    }

    synchronized boolean on() { return folder.isDirectory(); }

    synchronized String keys() {
        JSONArray keys = new JSONArray();
        String[] names = folder.list();
        if (names != null) for (String n : names) if (!n.endsWith("~")) keys.put(Uri.decode(n));
        return keys.toString();
    }

    synchronized String get(String key) {
        try (FileInputStream in = new FileInputStream(file(key))) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[65536];
            int n;
            while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }

    /** A null value removes the key. */
    synchronized void set(String key, String value) {
        folder.mkdirs();
        File file = file(key);
        if (value == null) {
            if (file.exists() && !file.delete()) clear();
            return;
        }
        // written beside the old file and then swapped in, so a sudden stop can't leave half a file
        File next = new File(folder, file.getName() + "~");
        try (FileOutputStream out = new FileOutputStream(next)) {
            out.write(value.getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            clear();
            return;
        }
        if (!next.renameTo(file)) clear();
    }

    /** An out-of-date copy must never win over the page's own storage, so when in doubt there is none. */
    synchronized void clear() {
        File[] files = folder.listFiles();
        if (files != null) for (File f : files) f.delete();
        folder.delete();
    }

    private File file(String key) { return new File(folder, Uri.encode(key)); }
}
