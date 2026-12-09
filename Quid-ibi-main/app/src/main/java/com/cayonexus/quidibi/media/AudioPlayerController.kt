package com.cayonexus.quidibi.media

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

class AudioPlayerController(
    context: Context,
    private val scope: CoroutineScope
) {
    private val player: ExoPlayer = ExoPlayer.Builder(context.applicationContext).build()
    private var progressJob: Job? = null

    var activeMessageId by mutableStateOf<String?>(null)
        private set
    var isPlaying by mutableStateOf(false)
        private set
    var currentPositionMs by mutableLongStateOf(0L)
        private set
    var totalDurationMs by mutableLongStateOf(0L)
        private set
    var playbackError by mutableStateOf<String?>(null)
        private set
    var errorMessageId by mutableStateOf<String?>(null)
        private set

    init {
        player.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(playing: Boolean) {
                isPlaying = playing
                if (playing) {
                    playbackError = null
                    errorMessageId = null
                    startTicker()
                } else {
                    progressJob?.cancel()
                }
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_READY && player.duration > 0) {
                    totalDurationMs = player.duration
                } else if (playbackState == Player.STATE_ENDED) {
                    isPlaying = false
                    currentPositionMs = 0L
                    player.seekTo(0)
                    player.pause()
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                isPlaying = false
                errorMessageId = activeMessageId
                playbackError = "Lecture audio impossible sur cet appareil."
            }
        })
    }

    private fun startTicker() {
        progressJob?.cancel()
        progressJob = scope.launch {
            while (isActive && player.isPlaying) {
                currentPositionMs = player.currentPosition.coerceAtLeast(0L)
                if (player.duration > 0) totalDurationMs = player.duration
                delay(200L)
            }
        }
    }

    fun toggle(messageId: String, sourceUrl: String?, fallbackDurationMs: Int?) {
        playbackError = null
        errorMessageId = null
        if (sourceUrl.isNullOrBlank()) {
            errorMessageId = messageId
            playbackError = "Fichier audio en attente de signature…"
            return
        }
        if (activeMessageId == messageId) {
            if (player.isPlaying) {
                player.pause()
            } else {
                player.play()
            }
            return
        }
        activeMessageId = messageId
        currentPositionMs = 0L
        totalDurationMs = (fallbackDurationMs ?: 1000).toLong()
        player.setMediaItem(MediaItem.fromUri(sourceUrl))
        player.prepare()
        player.play()
    }

    fun seekToFraction(messageId: String, fraction: Float) {
        if (activeMessageId != messageId) return
        val dur = if (player.duration > 0) player.duration else totalDurationMs
        if (dur > 0) {
            val pos = (fraction.coerceIn(0f, 1f) * dur).toLong()
            player.seekTo(pos)
            currentPositionMs = pos
        }
    }

    fun release() {
        progressJob?.cancel()
        player.release()
    }
}
