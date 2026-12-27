package com.noonari.ai;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Handles picking PDFs, text documents, and images via Android Storage Access Framework
 * (works on Android 7.0+ without requiring dangerous storage permissions).
 */
public class DocumentHelper {
    public static final int REQUEST_CODE_PICK_DOC = 2001;
    private static final long MAX_PDF_BYTES = 6L * 1024L * 1024L;
    private static final int MAX_TEXT_CHARS = 60000;
    private static final int MAX_IMAGE_DIM = 1600;

    public interface Callback {
        void onDocumentReady(String jsonPayload);
        void onDocumentError(String errorMessage);
    }

    public static void openPicker(Activity activity) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                "application/pdf",
                "text/plain",
                "text/markdown",
                "text/csv",
                "application/json",
                "text/html",
                "image/jpeg",
                "image/png",
                "image/webp"
        });
        try {
            activity.startActivityForResult(intent, REQUEST_CODE_PICK_DOC);
        } catch (Exception e) {
            // Fallback without EXTRA_MIME_TYPES for rare older OEM pickers
            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
            fallback.addCategory(Intent.CATEGORY_OPENABLE);
            fallback.setType("*/*");
            activity.startActivityForResult(Intent.createChooser(fallback, "File chunein"), REQUEST_CODE_PICK_DOC);
        }
    }

    public static void processPickedUri(Activity activity, Uri uri, Callback callback) {
        new Thread(() -> {
            try {
                ContentResolver resolver = activity.getContentResolver();
                String name = queryDisplayName(resolver, uri);
                String mime = resolver.getType(uri);
                mime = normalizeMime(name, mime);

                JSONObject out = new JSONObject();
                out.put("name", name);
                out.put("mimeType", mime);

                if ("application/pdf".equals(mime)) {
                    byte[] bytes = readAllBytes(resolver, uri, MAX_PDF_BYTES);
                    int pages = countPdfPages(resolver, uri);
                    out.put("size", bytes.length);
                    if (pages > 0) out.put("pages", pages);
                    out.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
                } else if (mime.startsWith("image/")) {
                    byte[] compressed = compressImage(resolver, uri);
                    out.put("mimeType", "image/jpeg");
                    out.put("size", compressed.length);
                    out.put("data", Base64.encodeToString(compressed, Base64.NO_WRAP));
                } else {
                    byte[] bytes = readAllBytes(resolver, uri, 2L * 1024L * 1024L);
                    String text = new String(bytes, StandardCharsets.UTF_8);
                    if (text.length() > MAX_TEXT_CHARS) {
                        text = text.substring(0, MAX_TEXT_CHARS);
                    }
                    out.put("size", bytes.length);
                    out.put("text", text);
                }

                String json = out.toString();
                activity.runOnUiThread(() -> callback.onDocumentReady(json));
            } catch (IllegalArgumentException e) {
                activity.runOnUiThread(() -> callback.onDocumentError(e.getMessage()));
            } catch (Exception e) {
                activity.runOnUiThread(() -> callback.onDocumentError("File parhi nahi ja saki. PDF, TXT ya image chunein."));
            }
        }).start();
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri) {
        Cursor cursor = null;
        try {
            cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String n = cursor.getString(idx);
                    if (n != null && !n.trim().isEmpty()) return n.trim();
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
        String last = uri.getLastPathSegment();
        return (last != null && !last.isEmpty()) ? last : "document";
    }

    private static String normalizeMime(String name, String rawMime) {
        String mime = rawMime == null ? "" : rawMime.toLowerCase(Locale.US).trim();
        if (mime.contains(";")) mime = mime.substring(0, mime.indexOf(';')).trim();
        String lower = name.toLowerCase(Locale.US);
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".md")) return "text/markdown";
        if (lower.endsWith(".csv")) return "text/csv";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".txt") || lower.endsWith(".log")) return "text/plain";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (!mime.isEmpty()) return mime;
        return "text/plain";
    }

    private static byte[] readAllBytes(ContentResolver resolver, Uri uri, long maxBytes) throws Exception {
        try (InputStream in = resolver.openInputStream(uri);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) throw new IllegalArgumentException("File open nahi hui.");
            byte[] buf = new byte[8192];
            long total = 0;
            int read;
            while ((read = in.read(buf)) != -1) {
                total += read;
                if (total > maxBytes) {
                    throw new IllegalArgumentException("File 6 MB se bari hai. Chhoti file chunein.");
                }
                out.write(buf, 0, read);
            }
            return out.toByteArray();
        }
    }

    private static int countPdfPages(ContentResolver resolver, Uri uri) {
        try (ParcelFileDescriptor pfd = resolver.openFileDescriptor(uri, "r")) {
            if (pfd == null) return 0;
            try (PdfRenderer renderer = new PdfRenderer(pfd)) {
                return renderer.getPageCount();
            }
        } catch (Exception ignored) {
            return 0;
        }
    }

    private static byte[] compressImage(ContentResolver resolver, Uri uri) throws Exception {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream in = resolver.openInputStream(uri)) {
            BitmapFactory.decodeStream(in, null, bounds);
        }
        int sample = 1;
        while ((bounds.outWidth / sample) > MAX_IMAGE_DIM || (bounds.outHeight / sample) > MAX_IMAGE_DIM) {
            sample *= 2;
        }
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        Bitmap bmp;
        try (InputStream in = resolver.openInputStream(uri)) {
            bmp = BitmapFactory.decodeStream(in, null, opts);
        }
        if (bmp == null) throw new IllegalArgumentException("Image open nahi hui.");
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.JPEG, 82, baos);
        bmp.recycle();
        return baos.toByteArray();
    }
}
