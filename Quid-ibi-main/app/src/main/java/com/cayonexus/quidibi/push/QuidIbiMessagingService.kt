package com.cayonexus.quidibi.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.cayonexus.quidibi.MainActivity
import com.cayonexus.quidibi.R
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class QuidIbiMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        getSharedPreferences("qi_pending", Context.MODE_PRIVATE).edit().putString("fcm_token",token).apply()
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
