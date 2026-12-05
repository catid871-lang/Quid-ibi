package com.cayonexus.quidibi.data

import com.cayonexus.quidibi.BuildConfig
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class SupabaseRealtimeClient(
    private val session: SessionProvider,
    private val baseUrl: String = BuildConfig.SUPABASE_URL,
    private val publishableKey: String = BuildConfig.SUPABASE_PUBLISHABLE_KEY
) {
    private val wsClient = OkHttpClient.Builder()
        .pingInterval(25, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private val refSeq = AtomicInteger(1)
    private var webSocket: WebSocket? = null
    private var heartbeatJob: Job? = null
    private var reconnectJob: Job? = null
    private var closedManually = false

    fun subscribeConversation(
        scope: CoroutineScope,
        conversationId: String,
        onNewMessage: (QiMessage) -> Unit,
        onAttachmentInserted: (messageId: String) -> Unit,
        onConnectionChanged: (Boolean) -> Unit
    ) {
        closedManually = false
        connect(scope, conversationId, 0, onNewMessage, onAttachmentInserted, onConnectionChanged)
    }

    private fun connect(
        scope: CoroutineScope,
        conversationId: String,
        attempt: Int,
        onNewMessage: (QiMessage) -> Unit,
        onAttachmentInserted: (messageId: String) -> Unit,
        onConnectionChanged: (Boolean) -> Unit
    ) {
        if (closedManually) return
        val accessToken = session.access() ?: return
        val wsBase = baseUrl.trimEnd('/')
            .replace("https://", "wss://")
            .replace("http://", "ws://")
        val url = "$wsBase/realtime/v1/websocket?apikey=$publishableKey&vsn=1.0.0"

        val msgTopic = "realtime:public:messages:conv_$conversationId"
        val attTopic = "realtime:public:message_attachments"

        val request = Request.Builder().url(url).build()
        webSocket = wsClient.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                onConnectionChanged(true)
                sendJoin(ws, msgTopic, accessToken, "public", "messages", "conversation_id=eq.$conversationId")
                sendJoin(ws, attTopic, accessToken, "public", "message_attachments", null)
                heartbeatJob?.cancel()
                heartbeatJob = scope.launch(Dispatchers.IO) {
                    while (isActive && !closedManually) {
                        delay(25_000L)
                        val hb = JsonObject().apply {
                            addProperty("topic", "phoenix")
                            addProperty("event", "heartbeat")
                            add("payload", JsonObject())
                            addProperty("ref", refSeq.getAndIncrement().toString())
                        }
                        ws.send(hb.toString())
                    }
                }
            }

            override fun onMessage(ws: WebSocket, text: String) {
                parseRealtimePayload(text, conversationId, onNewMessage, onAttachmentInserted)
            }

            override fun onClosing(ws: WebSocket, code: Int, reason: String) {
                onConnectionChanged(false)
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                onConnectionChanged(false)
                scheduleReconnect(scope, conversationId, attempt, onNewMessage, onAttachmentInserted, onConnectionChanged)
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                onConnectionChanged(false)
                scheduleReconnect(scope, conversationId, attempt, onNewMessage, onAttachmentInserted, onConnectionChanged)
            }
        })
    }

    private fun scheduleReconnect(
        scope: CoroutineScope,
        conversationId: String,
        attempt: Int,
        onNewMessage: (QiMessage) -> Unit,
        onAttachmentInserted: (messageId: String) -> Unit,
        onConnectionChanged: (Boolean) -> Unit
    ) {
        if (closedManually) return
        heartbeatJob?.cancel()
        reconnectJob?.cancel()
        reconnectJob = scope.launch(Dispatchers.IO) {
            val backoffMs = minOf(15_000L, 1_000L * (1 shl minOf(attempt, 4)))
            delay(backoffMs)
            connect(scope, conversationId, attempt + 1, onNewMessage, onAttachmentInserted, onConnectionChanged)
        }
    }

    private fun sendJoin(
        ws: WebSocket,
        topic: String,
        accessToken: String,
        schema: String,
        table: String,
        filter: String?
    ) {
        val pgBinding = JsonObject().apply {
            addProperty("event", "INSERT")
            addProperty("schema", schema)
            addProperty("table", table)
            if (!filter.isNullOrBlank()) addProperty("filter", filter)
        }
        val pgChanges = JsonArray().apply { add(pgBinding) }
        val config = JsonObject().apply {
            add("broadcast", JsonObject().apply { addProperty("self", false) })
            add("presence", JsonObject().apply { addProperty("key", "") })
            add("postgres_changes", pgChanges)
            addProperty("private", false)
        }
        val payload = JsonObject().apply {
            add("config", config)
            addProperty("access_token", accessToken)
        }
        val frame = JsonObject().apply {
            addProperty("topic", topic)
            addProperty("event", "phx_join")
            add("payload", payload)
            addProperty("ref", refSeq.getAndIncrement().toString())
        }
        ws.send(frame.toString())
    }

    fun close() {
        closedManually = true
        heartbeatJob?.cancel()
        reconnectJob?.cancel()
        runCatching { webSocket?.close(1000, "closed") }
        webSocket = null
    }

    companion object {
        fun parseRealtimePayload(
            rawJson: String,
            expectedConvId: String,
            onNewMessage: (QiMessage) -> Unit,
            onAttachmentInserted: (messageId: String) -> Unit
        ) {
            runCatching {
                val root = JsonParser.parseString(rawJson).asJsonObject
                val event = root.get("event")?.asString ?: return
                if (event != "postgres_changes") return
                val data = root.getAsJsonObject("payload")?.getAsJsonObject("data") ?: return
                val table = data.get("table")?.asString ?: return
                val record = data.getAsJsonObject("record") ?: return

                if (table == "messages") {
                    val convId = record.get("conversation_id")?.asString ?: return
                    if (convId != expectedConvId) return
                    val msgId = record.get("id")?.asString ?: return
                    val senderId = record.get("sender_id")?.asString ?: return
                    val msgType = record.get("message_type")?.takeIf { !it.isJsonNull }?.asString ?: "text"
                    val body = record.get("body")?.takeIf { !it.isJsonNull }?.asString ?: ""
                    val createdAt = record.get("created_at")?.takeIf { !it.isJsonNull }?.asString ?: ""
                    val clientMsgId = record.get("client_message_id")?.takeIf { !it.isJsonNull }?.asString
                    onNewMessage(
                        QiMessage(
                            id = msgId,
                            senderId = senderId,
                            body = body,
                            createdAt = createdAt,
                            messageType = msgType,
                            clientMessageId = clientMsgId
                        )
                    )
                } else if (table == "message_attachments") {
                    val msgId = record.get("message_id")?.asString ?: return
                    onAttachmentInserted(msgId)
                }
            }
        }
    }
}
