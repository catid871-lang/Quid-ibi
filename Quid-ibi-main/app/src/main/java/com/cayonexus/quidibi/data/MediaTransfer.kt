package com.cayonexus.quidibi.data

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okio.BufferedSink
import java.io.File
import java.io.FileInputStream
import java.io.IOException

data class LocalPickedMedia(
    val uri: Uri? = null,
    val cachedFile: File,
    val originalFilename: String,
    val mimeType: String,
    val byteSize: Long,
    val kind: MediaKind,
    val messageType: String,
    val extension: String,
    val durationMs: Int? = null,
    val width: Int? = null,
    val height: Int? = null
)

class ProgressFileRequestBody(
    private val file: File,
    private val contentType: String,
    private val onProgress: (Float) -> Unit
) : RequestBody() {
    override fun contentType(): MediaType? = contentType.toMediaTypeOrNull()

    override fun contentLength(): Long = file.length()

    override fun writeTo(sink: BufferedSink) {
        val total = contentLength().coerceAtLeast(1L)
        val buffer = ByteArray(16 * 1024)
        var uploaded = 0L
        FileInputStream(file).use { input ->
            var read: Int
            while (input.read(buffer).also { read = it } != -1) {
                sink.write(buffer, 0, read)
                uploaded += read
                onProgress((uploaded.toFloat() / total.toFloat()).coerceIn(0f, 1f))
            }
        }
    }
}

object MediaLocalHelper {
    fun resolveDisplayName(resolver: ContentResolver, uri: Uri): String? {
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) return cursor.getString(idx)
            }
        }
        return uri.lastPathSegment
    }

    suspend fun copyAndValidateUri(
        context: Context,
        uri: Uri,
        fallbackName: String = "piece_jointe",
        forceVoice: Boolean = false
    ): Result<LocalPickedMedia> = withContext(Dispatchers.IO) {
        runCatching {
            val resolver = context.contentResolver
            val rawName = resolveDisplayName(resolver, uri)?.ifBlank { fallbackName } ?: fallbackName
            val rawMime = resolver.getType(uri)

            val tempDir = File(context.cacheDir, "media_staging").apply { mkdirs() }
            val tempFile = File(tempDir, "stage_${System.currentTimeMillis()}_${MediaValidation.sanitizeStorageFileName(rawName, "bin")}")

            resolver.openInputStream(uri)?.use { input ->
                tempFile.outputStream().use { output ->
                    input.copyTo(output, bufferSize = 16 * 1024)
                }
            } ?: throw IOException("Impossible de lire le fichier sélectionné sur cet appareil.")

            val byteSize = tempFile.length()
            val headBytes = tempFile.inputStream().use { inp ->
                val buf = ByteArray(minOf(4096L, byteSize).toInt().coerceAtLeast(0))
                if (buf.isNotEmpty()) {
                    val read = inp.read(buf)
                    if (read > 0 && read < buf.size) buf.copyOf(read) else buf
                } else ByteArray(0)
            }

            val check = MediaValidation.validate(
                filename = rawName,
                rawMimeType = rawMime,
                byteSize = byteSize,
                headBytes = headBytes,
                forceVoice = forceVoice
            )

            if (!check.valid || check.kind == null || check.mimeType == null || check.messageType == null || check.extension == null) {
                tempFile.delete()
                throw IOException(check.error ?: "Fichier invalide ou non autorisé.")
            }

            var width: Int? = null
            var height: Int? = null
            var durationMs: Int? = null

            if (check.kind == MediaKind.IMAGE) {
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(tempFile.absolutePath, opts)
                if (opts.outWidth > 0 && opts.outHeight > 0) {
                    width = opts.outWidth
                    height = opts.outHeight
                }
            } else if (check.kind == MediaKind.VIDEO || check.kind == MediaKind.VOICE) {
                val retriever = MediaMetadataRetriever()
                try {
                    retriever.setDataSource(tempFile.absolutePath)
                    durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toIntOrNull()
                    if (check.kind == MediaKind.VIDEO) {
                        width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()
                        height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()
                    }
                } catch (_: Exception) {
                } finally {
                    runCatching { retriever.release() }
                }
            }

            LocalPickedMedia(
                uri = Uri.fromFile(tempFile),
                cachedFile = tempFile,
                originalFilename = check.originalFilename ?: rawName,
                mimeType = check.mimeType,
                byteSize = byteSize,
                kind = check.kind,
                messageType = check.messageType,
                extension = check.extension,
                durationMs = durationMs,
                width = width,
                height = height
            )
        }
    }

    suspend fun downloadAndOpenDocument(
        context: Context,
        httpClient: OkHttpClient,
        signedUrl: String,
        filename: String,
        mimeType: String?,
        onProgress: (Float) -> Unit = {}
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val downloadsDir = File(context.filesDir, "downloads").apply { mkdirs() }
            val safeName = MediaValidation.sanitizeStorageFileName(filename, "bin")
            val destFile = File(downloadsDir, safeName)

            val request = Request.Builder().url(signedUrl).get().build()
            httpClient.newCall(request).execute().use { resp ->
                if (!resp.isSuccessful) {
                    throw IOException("Téléchargement refusé (HTTP ${resp.code}).")
                }
                val body = resp.body ?: throw IOException("Réponse vide du serveur.")
                val total = body.contentLength().coerceAtLeast(1L)
                body.byteStream().use { input ->
                    destFile.outputStream().use { output ->
                        val buf = ByteArray(16 * 1024)
                        var copied = 0L
                        var read: Int
                        while (input.read(buf).also { read = it } != -1) {
                            output.write(buf, 0, read)
                            copied += read
                            onProgress((copied.toFloat() / total.toFloat()).coerceIn(0f, 1f))
                        }
                    }
                }
            }

            withContext(Dispatchers.Main) {
                val contentUri = FileProvider.getUriForFile(
                    context,
                    "${context.packageName}.fileprovider",
                    destFile
                )
                val openIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(contentUri, mimeType ?: "*/*")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                val chooser = Intent.createChooser(openIntent, "Ouvrir $filename").apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(chooser)
            }
            destFile
        }
    }
}
