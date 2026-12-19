package tech.shomoy.app;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

// Shares one photo file in the app's private cache: the camera app writes it through a
// one-time URI grant, then the WebView reads it as the upload. Nothing goes to the gallery.
public class CameraProvider extends ContentProvider {
    static final String AUTHORITY = "tech.shomoy.app.camera";

    static File dir(Context context) {
        File dir = new File(context.getCacheDir(), "camera");
        dir.mkdirs();
        return dir;
    }

    static File file(Context context, Uri uri) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        if (!AUTHORITY.equals(uri.getAuthority()) || name == null || !name.matches("photo-\\d+\\.jpg"))
            throw new FileNotFoundException();
        return new File(dir(context), name);
    }

    static Uri uri(String name) { return Uri.parse("content://" + AUTHORITY + "/" + name); }

    @Override public boolean onCreate() { return true; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(getContext(), uri), ParcelFileDescriptor.parseMode(mode));
    }

    @Override public String getType(Uri uri) { return "image/jpeg"; }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        File file;
        try { file = file(getContext(), uri); } catch (FileNotFoundException e) { return null; }
        if (projection == null) projection = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(projection, 1);
        Object[] row = new Object[projection.length];
        for (int i = 0; i < projection.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(projection[i])) row[i] = file.getName();
            else if (OpenableColumns.SIZE.equals(projection[i])) row[i] = file.length();
        }
        cursor.addRow(row);
        return cursor;
    }

    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
}
