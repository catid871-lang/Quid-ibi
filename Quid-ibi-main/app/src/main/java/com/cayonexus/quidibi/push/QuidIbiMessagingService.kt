package com.cayonexus.quidibi.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.cayonexus.quidibi.MainActivity
import com.cayonexus.quidibi.data.SessionStore
import com.cayonexus.quidibi.data.SupabaseApi
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

class QuidIbiMessagingService : FirebaseMessagingService() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNewToken(token: String) {
        PushTokenSync.storePendingToken(this, token)
        val session = runCatching { SessionStore(this) }.getOrNull() ?: return
        val userId = session.userId()
        val hasAccess = !session.access().isNullOrBlank()
        if (!userId.isNullOrBlank() && hasAccess) {
            val api = SupabaseApi(session)
            val syncJob = serviceScope.launch {
                PushTokenSync.syncToken(applicationContext, userId, token) { uid, tok ->
                    api.registerDevice(uid, tok)
                }
            }
            if (Looper.myLooper() != Looper.getMainLooper()) {
                runBlocking {
                    withTimeoutOrNull(10_000L) {
                        syncJob.join()
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        serviceScope.cancel()
        super.onDestroy()
    }
    override fun onMessageReceived(message: RemoteMessage) {
        val channelId="qi_messages"
        val manager=getSystemService(NotificationManager::class.java)
        if(Build.VERSION.SDK_INT>=26) manager.createNotificationChannel(NotificationChannel(channelId,"Messages et appels",NotificationManager.IMPORTANCE_HIGH))
        val title=message.notification?.title ?: message.data["title"] ?: "QUID IBI"
        val body=message.notification?.body ?: message.data["body"] ?: "Nouvelle activité"
        val intent=Intent(this,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val pending=PendingIntent.getActivity(this,0,intent,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notification=NotificationCompat.Builder(this,channelId).setSmallIcon(android.R.drawable.sym_action_chat)
            .setContentTitle(title).setContentText(body).setAutoCancel(true).setContentIntent(pending).build()
        try { NotificationManagerCompat.from(this).notify((System.currentTimeMillis()%100000).toInt(),notification) } catch (_:SecurityException) {}
    }
}
