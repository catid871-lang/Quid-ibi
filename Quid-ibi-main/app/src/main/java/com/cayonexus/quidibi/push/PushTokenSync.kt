package com.cayonexus.quidibi.push

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.security.MessageDigest

interface PushTokenPrefs {
    fun getPendingToken(): String?
    fun setPendingToken(token: String)
    fun clearPendingTokenIfMatches(token: String)
    fun getSyncedHash(): String?
    fun setSyncedHash(hash: String)
    fun clearSyncedHash()
}

class SharedPreferencesPushTokenPrefs(context: Context) : PushTokenPrefs {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override fun getPendingToken(): String? = prefs.getString(KEY_PENDING_FCM_TOKEN, null)

    override fun setPendingToken(token: String) {
        prefs.edit().putString(KEY_PENDING_FCM_TOKEN, token).apply()
    }

    override fun clearPendingTokenIfMatches(token: String) {
        val current = prefs.getString(KEY_PENDING_FCM_TOKEN, null)
        if (current == token) {
            prefs.edit().remove(KEY_PENDING_FCM_TOKEN).apply()
        }
    }

    override fun getSyncedHash(): String? = prefs.getString(KEY_SYNCED_HASH, null)

    override fun setSyncedHash(hash: String) {
        prefs.edit().putString(KEY_SYNCED_HASH, hash).apply()
    }

    override fun clearSyncedHash() {
        prefs.edit().remove(KEY_SYNCED_HASH).apply()
    }

    companion object {
        const val PREFS_NAME = "qi_pending"
        const val KEY_PENDING_FCM_TOKEN = "fcm_token"
        const val KEY_SYNCED_HASH = "synced_user_token_sha256"
    }
}

class PushTokenSyncCoordinator(
    private val prefs: PushTokenPrefs,
    private val registerRemote: suspend (userId: String, token: String) -> Unit,
    private val syncMutex: Mutex = Mutex()
) {
    fun storePendingToken(token: String) {
        val clean = token.trim()
        if (clean.isEmpty()) return
        prefs.setPendingToken(clean)
    }

    fun clearSyncedStateOnLogout() {
        prefs.clearSyncedHash()
    }

    suspend fun syncToken(userId: String, token: String): Boolean = syncMutex.withLock {
        val cleanUserId = userId.trim()
        val cleanToken = token.trim()
        if (cleanUserId.isEmpty() || cleanToken.isEmpty()) return false

        val expectedHash = fingerprint(cleanUserId, cleanToken)
        if (prefs.getSyncedHash() == expectedHash) {
            prefs.clearPendingTokenIfMatches(cleanToken)
            return true
        }

        prefs.setPendingToken(cleanToken)
        return try {
            registerRemote(cleanUserId, cleanToken)
            prefs.setSyncedHash(expectedHash)
            prefs.clearPendingTokenIfMatches(cleanToken)
            true
        } catch (_: Exception) {
            // Keep token in qi_pending so next login or network recovery retries safely.
            false
        }
    }

    suspend fun syncPendingToken(userId: String): Boolean {
        val pending = prefs.getPendingToken()?.trim().orEmpty()
        if (pending.isEmpty()) return false
        return syncToken(userId, pending)
    }

    companion object {
        fun fingerprint(userId: String, token: String): String {
            val digest = MessageDigest.getInstance("SHA-256")
                .digest("$userId:$token".toByteArray(Charsets.UTF_8))
            return digest.joinToString("") { "%02x".format(it) }
        }
    }
}

object PushTokenSync {
    private val sharedMutex = Mutex()

    fun storePendingToken(context: Context, token: String) {
        val clean = token.trim()
        if (clean.isEmpty()) return
        SharedPreferencesPushTokenPrefs(context).setPendingToken(clean)
    }

    fun clearSyncedState(context: Context) {
        SharedPreferencesPushTokenPrefs(context).clearSyncedHash()
    }

    suspend fun syncPendingToken(
        context: Context,
        userId: String,
        registerRemote: suspend (String, String) -> Unit
    ): Boolean {
        val coordinator = PushTokenSyncCoordinator(
            prefs = SharedPreferencesPushTokenPrefs(context),
            registerRemote = registerRemote,
            syncMutex = sharedMutex
        )
        return coordinator.syncPendingToken(userId)
    }

    suspend fun syncToken(
        context: Context,
        userId: String,
        token: String,
        registerRemote: suspend (String, String) -> Unit
    ): Boolean {
        val coordinator = PushTokenSyncCoordinator(
            prefs = SharedPreferencesPushTokenPrefs(context),
            registerRemote = registerRemote,
            syncMutex = sharedMutex
        )
        return coordinator.syncToken(userId, token)
    }
}
