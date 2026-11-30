package com.vaultplay.music

import android.Manifest
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.widget.Toast
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class NativeAudioBridge(
    private val context: Context,
    private val onRequestAudioPermission: () -> Unit,
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun hasAudioPermission(): Boolean {
        val permission = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_AUDIO
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        return ContextCompat.checkSelfPermission(context, permission) ==
            PackageManager.PERMISSION_GRANTED
    }

    @JavascriptInterface
    fun requestAudioPermission() {
        mainHandler.post {
            onRequestAudioPermission()
        }
    }

    @JavascriptInterface
    fun scanAllAudio(): String {
        if (!hasAudioPermission()) {
            return "[]"
        }

        val results = JSONArray()
        val projection = buildList {
            add(MediaStore.Audio.Media._ID)
            add(MediaStore.Audio.Media.DISPLAY_NAME)
            add(MediaStore.Audio.Media.MIME_TYPE)
            add(MediaStore.Audio.Media.SIZE)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                add(MediaStore.Audio.Media.RELATIVE_PATH)
            } else {
                @Suppress("DEPRECATION")
                add(MediaStore.Audio.Media.DATA)
            }
        }.toTypedArray()

        val sortOrder = "${MediaStore.Audio.Media.DATE_ADDED} DESC"
        try {
            context.contentResolver.query(
                MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                projection,
                null,
                null,
                sortOrder,
            )?.use { cursor ->
                val idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
                val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME)
                val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE)
                val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE)
                val relPathCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                } else {
                    -1
                }
                @Suppress("DEPRECATION")
                val dataCol = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                    cursor.getColumnIndex(MediaStore.Audio.Media.DATA)
                } else {
                    -1
                }

                while (cursor.moveToNext()) {
                    val id = cursor.getLong(idCol)
                    val fileName = cursor.getString(nameCol)?.trim().orEmpty()
                    val size = cursor.getLong(sizeCol)
                    if (fileName.isEmpty() || size <= 0L) continue

                    val mimeType = cursor.getString(mimeCol)?.trim().takeUnless { it.isNullOrEmpty() }
                        ?: "audio/mpeg"

                    val folderPath = if (relPathCol >= 0) {
                        val rel = cursor.getString(relPathCol)?.trim()?.trimEnd('/').orEmpty()
                        if (rel.isEmpty()) "Internal Storage" else "Internal Storage/$rel"
                    } else if (dataCol >= 0) {
                        val rawPath = cursor.getString(dataCol).orEmpty()
                        val parent = File(rawPath).parent.orEmpty()
                        val rootPath = Environment.getExternalStorageDirectory().absolutePath
                        val cleaned = if (parent.startsWith(rootPath)) {
                            parent.removePrefix(rootPath).trimStart('/')
                        } else {
                            parent.trimStart('/')
                        }
                        if (cleaned.isEmpty()) "Internal Storage" else "Internal Storage/$cleaned"
                    } else {
                        "Internal Storage/Music"
                    }

                    val item = JSONObject().apply {
                        put("id", id)
                        put("fileName", fileName)
                        put("folderPath", folderPath)
                        put("mimeType", mimeType)
                        put("url", "https://appassets.androidplatform.net/android-media/$id")
                    }
                    results.put(item)
                }
            }
        } catch (_: Exception) {
            return "[]"
        }

        return results.toString()
    }

    @JavascriptInterface
    fun saveBase64File(base64Data: String, mimeType: String, filename: String): Boolean {
        return try {
            val bytes = Base64.decode(base64Data, Base64.DEFAULT)
            val safeName = filename.replace(Regex("[^a-zA-Z0-9._ -]"), "_").ifBlank {
                "vaultplay-export.bin"
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/VaultPlay")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = context.contentResolver.insert(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                    values,
                ) ?: return false

                context.contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(bytes)
                } ?: return false

                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                context.contentResolver.update(uri, values, null, null)
            } else {
                @Suppress("DEPRECATION")
                val downloadsDir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "VaultPlay",
                )
                if (!downloadsDir.exists()) downloadsDir.mkdirs()
                val outFile = File(downloadsDir, safeName)
                FileOutputStream(outFile).use { it.write(bytes) }
                MediaScannerConnection.scanFile(context, arrayOf(outFile.absolutePath), arrayOf(mimeType), null)
            }

            mainHandler.post {
                Toast.makeText(context, "Saved to Downloads/VaultPlay/$safeName", Toast.LENGTH_SHORT).show()
            }
            true
        } catch (_: Exception) {
            mainHandler.post {
                Toast.makeText(context, "Unable to save export file", Toast.LENGTH_SHORT).show()
            }
            false
        }
    }

    fun openMediaStream(mediaId: Long): Pair<String, java.io.InputStream>? {
        return try {
            val uri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId)
            val mime = context.contentResolver.getType(uri) ?: "audio/mpeg"
            val stream = context.contentResolver.openInputStream(uri) ?: return null
            mime to stream
        } catch (_: Exception) {
            null
        }
    }
}
