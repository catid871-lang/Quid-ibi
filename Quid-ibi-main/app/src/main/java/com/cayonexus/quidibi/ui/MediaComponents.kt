package com.cayonexus.quidibi.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import com.cayonexus.quidibi.data.LocalPickedMedia
import com.cayonexus.quidibi.data.MediaKind
import com.cayonexus.quidibi.data.MediaValidation
import com.cayonexus.quidibi.data.QiMessage
import com.cayonexus.quidibi.data.TransferState
import com.cayonexus.quidibi.media.AudioPlayerController
import java.util.Locale

private val QiViolet = Color(0xFF7C4DFF)
private val QiPink = Color(0xFFFF4F9A)
private val QiTurquoise = Color(0xFF2EE6C5)
private val QiPaper = Color(0xFFF8F6FF)
private val QiSurface = Color(0xFFECE8F8)
private val QiNight = Color(0xFF1B1530)

fun formatDurationSec(ms: Long?): String {
    val sec = ((ms ?: 0L) / 1000L).coerceAtLeast(0L)
    return String.format(Locale.US, "%02d:%02d", sec / 60, sec % 60)
}

@Composable
fun MediaMessageBubble(
    msg: QiMessage,
    isMine: Boolean,
    audioController: AudioPlayerController,
    onOpenImage: (String, String) -> Unit,
    onOpenVideo: (String, String) -> Unit,
    onDownloadFile: (url: String, filename: String, mimeType: String) -> Unit,
    onRetryTransfer: (QiMessage) -> Unit,
    onRemoveFailed: (QiMessage) -> Unit
) {
    val bubbleBg = if (isMine) QiViolet else QiSurface
    val contentColor = if (isMine) QiPaper else QiNight
    val att = msg.attachment

    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = if (isMine) Arrangement.End else Arrangement.Start
    ) {
        Surface(
            color = bubbleBg,
            shape = RoundedCornerShape(20.dp),
            modifier = Modifier.widthIn(min = 120.dp, max = 310.dp)
        ) {
            Column(modifier = Modifier.padding(10.dp)) {
                if (att != null) {
                    when (att.kind) {
                        MediaKind.VOICE -> {
                            val isActive = audioController.activeMessageId == msg.id
                            val playing = isActive && audioController.isPlaying
                            val totalMs = if (isActive && audioController.totalDurationMs > 0L) {
                                audioController.totalDurationMs
                            } else {
                                (att.durationMs ?: 1000).toLong()
                            }
                            val posMs = if (isActive) audioController.currentPositionMs else 0L
                            val sliderVal = if (totalMs > 0L) (posMs.toFloat() / totalMs.toFloat()).coerceIn(0f, 1f) else 0f

                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(
                                    onClick = { audioController.toggle(msg.id, att.signedUrl, att.durationMs) },
                                    modifier = Modifier
                                        .size(38.dp)
                                        .background(if (isMine) QiPaper else QiViolet, CircleShape)
                                ) {
                                    Icon(
                                        if (playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                                        contentDescription = if (playing) "Pause" else "Lire le vocal",
                                        tint = if (isMine) QiViolet else QiPaper
                                    )
                                }
                                Spacer(Modifier.width(8.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Slider(
                                        value = sliderVal,
                                        onValueChange = { audioController.seekToFraction(msg.id, it) },
                                        colors = SliderDefaults.colors(
                                            thumbColor = QiTurquoise,
                                            activeTrackColor = QiTurquoise,
                                            inactiveTrackColor = contentColor.copy(alpha = 0.25f)
                                        ),
                                        modifier = Modifier.height(26.dp)
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(
                                            text = if (isActive && posMs > 0L) formatDurationSec(posMs) else formatDurationSec(totalMs),
                                            color = contentColor.copy(alpha = 0.85f),
                                            style = MaterialTheme.typography.labelSmall
                                        )
                                        Text(
                                            text = MediaValidation.formatFileSize(att.byteSize),
                                            color = contentColor.copy(alpha = 0.75f),
                                            style = MaterialTheme.typography.labelSmall
                                        )
                                    }
                                    val voiceErr = if (audioController.errorMessageId == msg.id) audioController.playbackError else null
                                    if (!voiceErr.isNullOrBlank()) {
                                        Spacer(Modifier.height(2.dp))
                                        Text(
                                            text = voiceErr,
                                            color = if (isMine) QiTurquoise else QiPink,
                                            style = MaterialTheme.typography.labelSmall
                                        )
                                    }
                                }
                            }
                        }

                        MediaKind.IMAGE -> {
                            val src = att.signedUrl
                            if (!src.isNullOrBlank()) {
                                AsyncImage(
                                    model = src,
                                    contentDescription = att.originalFilename,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 120.dp, max = 230.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                        .clickable { onOpenImage(src, att.originalFilename) }
                                )
                            } else {
                                Text(
                                    "Chargement sécurisé de la photo…",
                                    color = contentColor.copy(alpha = 0.8f),
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                        }

                        MediaKind.VIDEO -> {
                            val src = att.signedUrl
                            Surface(
                                color = QiNight,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(enabled = !src.isNullOrBlank()) {
                                        if (!src.isNullOrBlank()) onOpenVideo(src, att.originalFilename)
                                    }
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(48.dp)
                                            .background(QiViolet, CircleShape),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Default.PlayArrow, contentDescription = "Lire la vidéo", tint = Color.White, modifier = Modifier.size(28.dp))
                                    }
                                    Spacer(Modifier.height(6.dp))
                                    Text(
                                        text = att.originalFilename,
                                        color = Color.White,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        style = MaterialTheme.typography.labelMedium
                                    )
                                    Text(
                                        text = buildString {
                                            append("Vidéo · ${MediaValidation.formatFileSize(att.byteSize)}")
                                            att.durationMs?.let { append(" · ${formatDurationSec(it.toLong())}") }
                                        },
                                        color = QiTurquoise,
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                }
                            }
                        }

                        MediaKind.PDF, MediaKind.DOCUMENT, MediaKind.FILE -> {
                            val ext = MediaValidation.getFileExtension(att.originalFilename).uppercase(Locale.US).ifBlank { "FICHIER" }
                            Surface(
                                color = if (isMine) QiNight.copy(alpha = 0.22f) else QiPaper,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .background(if (ext == "PDF") QiPink else QiViolet, RoundedCornerShape(10.dp)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Default.Description, contentDescription = null, tint = Color.White)
                                    }
                                    Spacer(Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = att.originalFilename,
                                            color = contentColor,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        Text(
                                            text = "$ext · ${MediaValidation.formatFileSize(att.byteSize)}",
                                            color = contentColor.copy(alpha = 0.75f),
                                            style = MaterialTheme.typography.labelSmall
                                        )
                                    }
                                    val dlUrl = att.signedUrl
                                    if (!dlUrl.isNullOrBlank()) {
                                        IconButton(onClick = { onDownloadFile(dlUrl, att.originalFilename, att.mimeType) }) {
                                            Icon(Icons.Default.Download, contentDescription = "Télécharger", tint = contentColor)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (msg.body.isNotBlank()) {
                    if (att != null) Spacer(Modifier.height(6.dp))
                    Text(msg.body, color = contentColor, style = MaterialTheme.typography.bodyMedium)
                }

                if (msg.transferState == TransferState.UPLOADING) {
                    Spacer(Modifier.height(6.dp))
                    LinearProgressIndicator(
                        progress = { msg.uploadProgress.coerceIn(0.05f, 1f) },
                        color = QiTurquoise,
                        trackColor = contentColor.copy(alpha = 0.25f),
                        modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(4.dp))
                    )
                    Text(
                        text = "Envoi ${(msg.uploadProgress * 100).toInt()}%",
                        color = contentColor.copy(alpha = 0.85f),
                        style = MaterialTheme.typography.labelSmall
                    )
                }

                if (msg.transferState == TransferState.FAILED) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = msg.uploadError ?: "Échec d'envoi",
                        color = if (isMine) QiPink else Color.Red,
                        style = MaterialTheme.typography.labelSmall
                    )
                    Row {
                        TextButton(onClick = { onRetryTransfer(msg) }) {
                            Icon(Icons.Default.Refresh, contentDescription = null, tint = QiTurquoise, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Réessayer", color = QiTurquoise)
                        }
                        TextButton(onClick = { onRemoveFailed(msg) }) {
                            Text("Retirer", color = contentColor.copy(alpha = 0.8f))
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ChatComposerBar(
    draftText: String,
    onDraftChange: (String) -> Unit,
    pendingMedia: LocalPickedMedia?,
    voiceDraft: LocalPickedMedia?,
    isRecordingVoice: Boolean,
    recordingElapsedMs: Long,
    isPreviewPlaying: Boolean,
    showAttachTray: Boolean,
    busy: Boolean,
    onToggleAttachTray: () -> Unit,
    onPickGallery: () -> Unit,
    onCapturePhoto: () -> Unit,
    onCaptureVideo: () -> Unit,
    onPickDocument: () -> Unit,
    onStartVoice: () -> Unit,
    onStopVoiceToPreview: () -> Unit,
    onCancelVoice: () -> Unit,
    onToggleVoicePreview: () -> Unit,
    onDeleteVoiceDraft: () -> Unit,
    onSendVoiceDraft: () -> Unit,
    onClearPendingMedia: () -> Unit,
    onSendTextOrMedia: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(QiPaper)
            .padding(horizontal = 10.dp, vertical = 8.dp)
    ) {
        if (pendingMedia != null) {
            Surface(
                color = QiSurface,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp)
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            pendingMedia.originalFilename,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            color = QiNight,
                            style = MaterialTheme.typography.bodySmall
                        )
                        Text(
                            "${pendingMedia.extension.uppercase(Locale.US)} · ${MediaValidation.formatFileSize(pendingMedia.byteSize)}",
                            color = QiViolet,
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                    IconButton(onClick = onClearPendingMedia) {
                        Icon(Icons.Default.Close, contentDescription = "Retirer", tint = QiNight)
                    }
                }
            }
        }

        if (showAttachTray && !isRecordingVoice && voiceDraft == null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp)
                    .background(QiSurface, RoundedCornerShape(16.dp))
                    .padding(8.dp),
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                AttachOption(Icons.Default.PhotoLibrary, "Galerie", QiViolet, onPickGallery)
                AttachOption(Icons.Default.CameraAlt, "Photo", QiPink, onCapturePhoto)
                AttachOption(Icons.Default.Videocam, "Vidéo", QiTurquoise, onCaptureVideo)
                AttachOption(Icons.Default.Description, "Document", QiViolet, onPickDocument)
            }
        }

        if (voiceDraft != null) {
            Surface(
                color = QiSurface,
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onDeleteVoiceDraft) {
                        Icon(Icons.Default.Delete, contentDescription = "Supprimer l'enregistrement", tint = QiPink)
                    }
                    IconButton(
                        onClick = onToggleVoicePreview,
                        modifier = Modifier.size(40.dp).background(QiViolet, CircleShape)
                    ) {
                        Icon(
                            if (isPreviewPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                            contentDescription = "Écouter l'aperçu vocal",
                            tint = Color.White
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            "Aperçu vocal · ${formatDurationSec(voiceDraft.durationMs?.toLong())}",
                            fontWeight = FontWeight.SemiBold,
                            color = QiNight,
                            style = MaterialTheme.typography.bodySmall
                        )
                        Text(
                            "${MediaValidation.formatFileSize(voiceDraft.byteSize)} · Écoute avant envoi",
                            color = QiViolet,
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                    IconButton(
                        onClick = onSendVoiceDraft,
                        enabled = !busy,
                        modifier = Modifier.size(42.dp).background(QiPink, CircleShape)
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Envoyer le message vocal", tint = Color.White)
                    }
                }
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onToggleAttachTray, enabled = !isRecordingVoice && !busy) {
                    Icon(Icons.Default.AttachFile, contentDescription = "Joindre", tint = QiViolet)
                }

                if (isRecordingVoice) {
                    Surface(
                        color = QiPink.copy(alpha = 0.14f),
                        shape = RoundedCornerShape(24.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                "● ${formatDurationSec(recordingElapsedMs)} · ■ aperçu",
                                color = QiPink,
                                fontWeight = FontWeight.Bold,
                                style = MaterialTheme.typography.bodySmall
                            )
                            TextButton(onClick = onCancelVoice) {
                                Text("Annuler", color = QiPink)
                            }
                        }
                    }
                    Spacer(Modifier.width(6.dp))
                    IconButton(
                        onClick = onStopVoiceToPreview,
                        modifier = Modifier.size(44.dp).background(QiViolet, CircleShape)
                    ) {
                        Icon(Icons.Default.Stop, contentDescription = "Arrêter et préécouter", tint = Color.White)
                    }
                } else {
                    OutlinedTextField(
                        value = draftText,
                        onValueChange = onDraftChange,
                        modifier = Modifier.weight(1f),
                        placeholder = {
                            Text(if (pendingMedia != null) "Légende (facultatif)…" else "Écrire un message…")
                        },
                        maxLines = 4,
                        shape = RoundedCornerShape(24.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    if (draftText.isNotBlank() || pendingMedia != null) {
                        IconButton(
                            onClick = onSendTextOrMedia,
                            enabled = !busy,
                            modifier = Modifier.size(44.dp).background(QiPink, CircleShape)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Envoyer", tint = Color.White)
                        }
                    } else {
                        IconButton(
                            onClick = onStartVoice,
                            enabled = !busy,
                            modifier = Modifier.size(44.dp).background(QiViolet, CircleShape)
                        ) {
                            Icon(Icons.Default.Mic, contentDescription = "Message vocal", tint = Color.White)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AttachOption(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    tint: Color,
    onClick: () -> Unit
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 6.dp)
    ) {
        Box(
            modifier = Modifier.size(38.dp).background(tint.copy(alpha = 0.16f), CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, contentDescription = label, tint = if (tint == QiTurquoise) QiNight else tint)
        }
        Spacer(Modifier.height(4.dp))
        Text(label, style = MaterialTheme.typography.labelSmall, color = QiNight)
    }
}

@Composable
fun FullscreenImageModal(url: String, title: String, onDownload: () -> Unit, onDismiss: () -> Unit) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(modifier = Modifier.fillMaxSize().background(QiNight)) {
            AsyncImage(
                model = url,
                contentDescription = title,
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize().padding(16.dp)
            )
            Row(
                modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter).padding(16.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    title,
                    color = Color.White,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = onDownload) {
                    Icon(Icons.Default.Download, contentDescription = "Télécharger", tint = QiTurquoise)
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Fermer", tint = Color.White)
                }
            }
        }
    }
}

@Composable
fun FullscreenVideoModal(url: String, title: String, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val player = remember(url) {
        ExoPlayer.Builder(context).build().apply {
            setMediaItem(MediaItem.fromUri(url))
            prepare()
            playWhenReady = true
        }
    }
    DisposableEffect(player) {
        onDispose { player.release() }
    }
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
            AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        this.player = player
                        useController = true
                    }
                },
                modifier = Modifier.fillMaxSize()
            )
            Row(
                modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter).padding(14.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(title, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Fermer", tint = Color.White)
                }
            }
        }
    }
}
