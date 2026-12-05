package com.cayonexus.quidibi.ui

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FiberManualRecord
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.delay
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

enum class CameraCaptureMode { PHOTO, VIDEO }

@Composable
fun CameraXCaptureScreen(
    mode: CameraCaptureMode,
    onCaptured: (Uri, String) -> Unit,
    onError: (String) -> Unit,
    onClose: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val mainExecutor = remember { ContextCompat.getMainExecutor(context) }

    var lensFacing by remember { mutableIntStateOf(CameraSelector.LENS_FACING_BACK) }
    var activeRecording by remember { mutableStateOf<Recording?>(null) }
    var isRecordingVideo by remember { mutableStateOf(false) }
    var recElapsedSec by remember { mutableLongStateOf(0L) }

    val previewView = remember { PreviewView(context) }
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }
    var videoCapture by remember { mutableStateOf<VideoCapture<Recorder>?>(null) }

    LaunchedEffect(isRecordingVideo) {
        if (!isRecordingVideo) {
            recElapsedSec = 0L
            return@LaunchedEffect
        }
        while (isRecordingVideo) {
            delay(1000L)
            recElapsedSec += 1L
        }
    }

    DisposableEffect(lensFacing, mode) {
        val future = ProcessCameraProvider.getInstance(context)
        var providerRef: ProcessCameraProvider? = null
        future.addListener({
            runCatching {
                val provider = future.get()
                providerRef = provider
                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = previewView.surfaceProvider
                }
                val selector = CameraSelector.Builder().requireLensFacing(lensFacing).build()
                provider.unbindAll()

                if (mode == CameraCaptureMode.PHOTO) {
                    val imgCap = ImageCapture.Builder()
                        .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                        .build()
                    provider.bindToLifecycle(lifecycleOwner, selector, preview, imgCap)
                    imageCapture = imgCap
                    videoCapture = null
                } else {
                    val recorder = Recorder.Builder()
                        .setQualitySelector(QualitySelector.from(Quality.HD))
                        .build()
                    val vidCap = VideoCapture.withOutput(recorder)
                    provider.bindToLifecycle(lifecycleOwner, selector, preview, vidCap)
                    videoCapture = vidCap
                    imageCapture = null
                }
            }.onFailure {
                onError("Caméra indisponible : ${it.message ?: "erreur matérielle"}")
            }
        }, mainExecutor)

        onDispose {
            runCatching { activeRecording?.stop() }
            runCatching { providerRef?.unbindAll() }
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(Color(0xFF1B1530))) {
        AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .padding(16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(
                onClick = onClose,
                modifier = Modifier.background(Color(0x881B1530), CircleShape)
            ) {
                Icon(Icons.Default.Close, contentDescription = "Fermer la caméra", tint = Color.White)
            }

            if (isRecordingVideo) {
                Text(
                    text = String.format(Locale.US, "REC %02d:%02d", recElapsedSec / 60, recElapsedSec % 60),
                    color = Color(0xFFFF4F9A)
                )
            }

            IconButton(
                onClick = {
                    if (!isRecordingVideo) {
                        lensFacing = if (lensFacing == CameraSelector.LENS_FACING_BACK) {
                            CameraSelector.LENS_FACING_FRONT
                        } else {
                            CameraSelector.LENS_FACING_BACK
                        }
                    }
                },
                modifier = Modifier.background(Color(0x881B1530), CircleShape)
            ) {
                Icon(Icons.Default.Cameraswitch, contentDescription = "Changer de caméra", tint = Color.White)
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .padding(bottom = 36.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (mode == CameraCaptureMode.PHOTO) {
                IconButton(
                    onClick = {
                        val cap = imageCapture ?: return@IconButton
                        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
                        val stamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
                        val file = File(dir, "photo_$stamp.jpg")
                        val outOpts = ImageCapture.OutputFileOptions.Builder(file).build()
                        cap.takePicture(
                            outOpts,
                            mainExecutor,
                            object : ImageCapture.OnImageSavedCallback {
                                override fun onImageSaved(outputFileResults: ImageCapture.OutputFileResults) {
                                    onCaptured(Uri.fromFile(file), file.name)
                                }

                                override fun onError(exception: ImageCaptureException) {
                                    onError("Échec capture photo : ${exception.message}")
                                }
                            }
                        )
                    },
                    modifier = Modifier.size(72.dp).background(Color(0xFF7C4DFF), CircleShape)
                ) {
                    Icon(Icons.Default.PhotoCamera, contentDescription = "Prendre une photo", tint = Color.White, modifier = Modifier.size(32.dp))
                }
            } else {
                IconButton(
                    onClick = {
                        val existing = activeRecording
                        if (existing != null) {
                            existing.stop()
                            activeRecording = null
                            isRecordingVideo = false
                            return@IconButton
                        }
                        val vidCap = videoCapture ?: return@IconButton
                        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
                        val stamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
                        val file = File(dir, "video_$stamp.mp4")
                        val fileOpts = FileOutputOptions.Builder(file).build()
                        val hasAudioPerm = ContextCompat.checkSelfPermission(
                            context,
                            Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED

                        val pending = vidCap.output.prepareRecording(context, fileOpts).let {
                            if (hasAudioPerm) it.withAudioEnabled() else it
                        }
                        isRecordingVideo = true
                        activeRecording = pending.start(mainExecutor) { ev ->
                            if (ev is VideoRecordEvent.Finalize) {
                                isRecordingVideo = false
                                activeRecording = null
                                if (ev.hasError()) {
                                    file.delete()
                                    onError("Erreur capture vidéo (${ev.error}).")
                                } else {
                                    onCaptured(Uri.fromFile(file), file.name)
                                }
                            }
                        }
                    },
                    modifier = Modifier.size(72.dp).background(Color(0xFFFF4F9A), CircleShape)
                ) {
                    Icon(
                        if (isRecordingVideo) Icons.Default.Stop else Icons.Default.FiberManualRecord,
                        contentDescription = if (isRecordingVideo) "Arrêter la vidéo" else "Démarrer la vidéo",
                        tint = Color.White,
                        modifier = Modifier.size(34.dp)
                    )
                }
                Spacer(Modifier.width(8.dp))
            }
        }
    }
}
