package com.cayonexus.quidibi.media

import android.content.Context
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import com.cayonexus.quidibi.data.LocalPickedMedia
import com.cayonexus.quidibi.data.MediaKind
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class VoiceRecorderManager(private val context: Context) {
    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null
    private var startedAtMs: Long = 0L
    private var previewPlayer: MediaPlayer? = null

    fun startRecording(): Result<Unit> = runCatching {
        stopRecordingInternal(deleteFile = true)
        stopPreview()

        val dir = File(context.cacheDir, "voice").apply { mkdirs() }
        val stamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        val file = File(dir, "vocal_$stamp.m4a")
        outputFile = file

        val mr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            MediaRecorder(context)
        } else {
            @Suppress("DEPRECATION")
            MediaRecorder()
        }
        mr.setAudioSource(MediaRecorder.AudioSource.MIC)
        mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
        mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
        mr.setAudioSamplingRate(44_100)
        mr.setAudioEncodingBitRate(96_000)
        mr.setOutputFile(file.absolutePath)
        mr.prepare()
        mr.start()

        recorder = mr
        startedAtMs = System.currentTimeMillis()
    }

    fun currentAmplitudeNormalized(): Int {
        val raw = runCatching { recorder?.maxAmplitude ?: 0 }.getOrDefault(0)
        val pct = ((raw.toFloat() / 22_000f) * 100f).toInt()
        return pct.coerceIn(18, 100)
    }

    fun elapsedMs(): Long =
        if (startedAtMs > 0L) (System.currentTimeMillis() - startedAtMs).coerceAtLeast(0L) else 0L

    fun stopToDraft(): Result<LocalPickedMedia> = runCatching {
        val file = outputFile ?: throw IllegalStateException("Aucun enregistrement en cours.")
        val dur = elapsedMs().coerceAtLeast(500L).toInt()
        stopRecordingInternal(deleteFile = false)
        if (!file.exists() || file.length() <= 0L) {
            file.delete()
            throw IllegalStateException("Enregistrement audio vide.")
        }
        LocalPickedMedia(
            uri = Uri.fromFile(file),
            cachedFile = file,
            originalFilename = file.name,
            mimeType = "audio/mp4",
            byteSize = file.length(),
            kind = MediaKind.VOICE,
            messageType = "voice",
            extension = "m4a",
            durationMs = dur
        )
    }

    fun cancelRecording() {
        stopRecordingInternal(deleteFile = true)
    }

    fun togglePreviewPlayback(
        file: File,
        onStateChanged: (playing: Boolean) -> Unit,
        onError: (String) -> Unit
    ) {
        val existing = previewPlayer
        if (existing != null && existing.isPlaying) {
            existing.pause()
            onStateChanged(false)
            return
        }
        if (existing != null) {
            runCatching { existing.start() }.onSuccess { onStateChanged(true) }
                .onFailure { onError("Lecture de l'aperçu audio impossible.") }
            return
        }
        runCatching {
            val mp = MediaPlayer()
            mp.setDataSource(file.absolutePath)
            mp.setOnCompletionListener {
                onStateChanged(false)
            }
            mp.setOnErrorListener { _, _, _ ->
                onStateChanged(false)
                onError("Erreur de lecture de l'aperçu audio.")
                true
            }
            mp.prepare()
            mp.start()
            previewPlayer = mp
            onStateChanged(true)
        }.onFailure {
            onError(it.message ?: "Impossible de lire l'enregistrement.")
        }
    }

    fun stopPreview() {
        runCatching { previewPlayer?.stop() }
        runCatching { previewPlayer?.release() }
        previewPlayer = null
    }

    private fun stopRecordingInternal(deleteFile: Boolean) {
        runCatching { recorder?.stop() }
        runCatching { recorder?.reset() }
        runCatching { recorder?.release() }
        recorder = null
        startedAtMs = 0L
        if (deleteFile) {
            outputFile?.delete()
            outputFile = null
        }
    }

    fun release() {
        stopRecordingInternal(deleteFile = false)
        stopPreview()
    }
}
