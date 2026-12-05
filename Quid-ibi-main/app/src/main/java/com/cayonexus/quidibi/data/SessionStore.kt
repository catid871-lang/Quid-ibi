package com.cayonexus.quidibi.data

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

interface SessionProvider {
    fun save(access: String, refresh: String, userId: String, username: String)
    fun access(): String?
    fun refresh(): String?
    fun userId(): String?
    fun username(): String?
    fun clear()
}

class SessionStore(context: Context) : SessionProvider {
    private val prefs = EncryptedSharedPreferences.create(
        context,
        "qi_secure_session",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    override fun save(access: String, refresh: String, userId: String, username: String) {
        prefs.edit()
            .putString("access", access)
            .putString("refresh", refresh)
            .putString("user_id", userId)
            .putString("username", username)
            .apply()
    }

    override fun access(): String? = prefs.getString("access", null)
    override fun refresh(): String? = prefs.getString("refresh", null)
    override fun userId(): String? = prefs.getString("user_id", null)
    override fun username(): String? = prefs.getString("username", null)
    override fun clear() = prefs.edit().clear().apply()
}
