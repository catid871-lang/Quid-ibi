package com.cayonexus.quidibi.data

import com.cayonexus.quidibi.BuildConfig
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.net.URLEncoder
import java.util.Locale
import java.util.UUID
import java.util.concurrent.TimeUnit

data class QiProfile(val id: String, val username: String, val displayName: String)

data class QiConversation(
    val id: String,
    val title: String,
    val kind: String,
    val lastMessage: String,
    val peerUserId: String? = null
)

data class QiAttachment(
    val id: String,
    val messageId: String,
    val storagePath: String,
    val mimeType: String,
    val originalFilename: String,
    val byteSize: Long,
    val durationMs: Int? = null,
    val width: Int? = null,
    val height: Int? = null,
    val signedUrl: String? = null,
    val kind: MediaKind = MediaKind.FILE
)

enum class TransferState { READY, UPLOADING, FAILED }

data class QiMessage(
    val id: String,
    val senderId: String,
    val body: String,
    val createdAt: String,
    val messageType: String = "text",
    val clientMessageId: String? = null,
    val attachment: QiAttachment? = null,
    val transferState: TransferState = TransferState.READY,
    val uploadProgress: Float = 0f,
    val uploadError: String? = null
)

class SupabaseApi(
    private val session: SessionProvider,
    baseUrlOverride: String? = null,
    publishableKeyOverride: String? = null
) {
    companion object {
        const val CHAT_MEDIA_BUCKET = "quiibi-chat-media"
        const val SIGNED_TTL_SECONDS = 3600
        const val MESSAGE_SELECT =
            "id,conversation_id,sender_id,message_type,client_message_id,reply_to_message_id,body,ciphertext,encryption_nonce,encryption_version,created_at,edited_at,deleted_at"
        const val ATTACHMENT_SELECT =
            "id,message_id,storage_path,mime_type,original_filename,byte_size,duration_ms,width,height,created_at"
    }

    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    private val jsonType = "application/json; charset=utf-8".toMediaType()
    private val base = (baseUrlOverride ?: BuildConfig.SUPABASE_URL).trimEnd('/')
    private val key = publishableKeyOverride ?: BuildConfig.SUPABASE_PUBLISHABLE_KEY

    private fun ensureKeyConfigured() {
        if (key.startsWith("REPLACE_") || key.isBlank()) {
            throw IOException("Clé Supabase publishable absente. Configure SUPABASE_PUBLISHABLE_KEY dans gradle.properties.")
        }
    }

    private suspend fun refreshSessionIfPossible(): Boolean = withContext(Dispatchers.IO) {
        val refreshTok = session.refresh() ?: return@withContext false
        val body = JsonObject().apply { addProperty("refresh_token", refreshTok) }.toString()
        val req = Request.Builder()
            .url("$base/auth/v1/token?grant_type=refresh_token")
            .header("apikey", key)
            .header("Authorization", "Bearer $key")
            .header("Accept", "application/json")
            .post(body.toRequestBody(jsonType))
            .build()
        runCatching {
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use false
                val obj = JsonParser.parseString(resp.body?.string().orEmpty()).asJsonObject
                val newAccess = obj.get("access_token")?.asString ?: return@use false
                val newRefresh = obj.get("refresh_token")?.asString ?: refreshTok
                val userObj = obj.getAsJsonObject("user")
                val uid = userObj?.get("id")?.asString ?: session.userId() ?: return@use false
                val uname = session.username() ?: ""
                session.save(newAccess, newRefresh, uid, uname)
                true
            }
        }.getOrDefault(false)
    }

    private suspend fun request(
        path: String,
        method: String = "GET",
        body: String? = null,
        auth: Boolean = true,
        prefer: String? = null,
        retryOnUnauthorized: Boolean = true
    ): String = withContext(Dispatchers.IO) {
        ensureKeyConfigured()
        val b = Request.Builder()
            .url("$base$path")
            .header("apikey", key)
            .header("Accept", "application/json")
        if (auth) {
            val access = session.access() ?: throw IOException("Session expirée. Reconnecte-toi.")
            b.header("Authorization", "Bearer $access")
        } else {
            b.header("Authorization", "Bearer $key")
        }
        if (prefer != null) b.header("Prefer", prefer)
        val rb = body?.toRequestBody(jsonType)
        when (method) {
            "POST" -> b.post(rb ?: "{}".toRequestBody(jsonType))
            "PATCH" -> b.patch(rb ?: "{}".toRequestBody(jsonType))
            "DELETE" -> b.delete(rb)
            else -> b.get()
        }
        httpClient.newCall(b.build()).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (response.code == 401 && auth && retryOnUnauthorized && refreshSessionIfPossible()) {
                return@withContext request(path, method, body, auth, prefer, retryOnUnauthorized = false)
            }
            if (!response.isSuccessful) {
                throw SupabaseHttpException(response.code, parseError(text))
            }
            text
        }
    }

    private fun parseError(s: String): String = try {
        val obj = JsonParser.parseString(s).asJsonObject
        obj.get("message")?.asString ?: obj.get("error")?.asString ?: s
    } catch (_: Exception) {
        s
    }

    suspend fun auth(action: String, username: String, password: String, displayName: String = ""): QiProfile {
        val payload = JsonObject().apply {
            addProperty("action", action)
            addProperty("username", username.trim().removePrefix("@").lowercase())
            addProperty("password", password)
            if (displayName.isNotBlank()) addProperty("display_name", displayName)
        }
        val raw = request("/functions/v1/quiibi-auth", "POST", payload.toString(), auth = false)
        val root = JsonParser.parseString(raw).asJsonObject
        val sessionObj = root.getAsJsonObject("session")
            ?: throw IOException(root.get("message")?.asString ?: "Authentification refusée.")
        val user = root.getAsJsonObject("user") ?: throw IOException("Profil utilisateur absent.")
        val id = user.get("id").asString
        session.save(
            sessionObj.get("access_token").asString,
            sessionObj.get("refresh_token").asString,
            id,
            user.get("username").asString
        )
        val rows = JsonParser.parseString(
            request("/rest/v1/profiles?id=eq.${enc(id)}&select=id,username,display_name")
        ).asJsonArray
        val p = rows.firstOrNull()?.asJsonObject
        return QiProfile(
            id,
            p?.get("username")?.asString ?: user.get("username").asString,
            p?.get("display_name")?.asString ?: displayName.ifBlank { user.get("username").asString }
        )
    }

    suspend fun restore(): QiProfile? {
        val id = session.userId() ?: return null
        val rows = JsonParser.parseString(
            request("/rest/v1/profiles?id=eq.${enc(id)}&select=id,username,display_name")
        ).asJsonArray
        val p = rows.firstOrNull()?.asJsonObject ?: return null
        return QiProfile(
            id,
            p.get("username").asString,
            p.get("display_name")?.asString ?: p.get("username").asString
        )
    }

    suspend fun conversations(userId: String): List<QiConversation> {
        val memberships = JsonParser.parseString(
            request("/rest/v1/conversation_members?user_id=eq.${enc(userId)}&left_at=is.null&archived_at=is.null&select=conversation_id")
        ).asJsonArray
        val ids = memberships.mapNotNull { it.asJsonObject.get("conversation_id")?.asString }
        if (ids.isEmpty()) return emptyList()
        val inValue = ids.joinToString(",")
        val rows = JsonParser.parseString(
            request("/rest/v1/conversations?id=in.(${enc(inValue)})&select=id,title,kind,last_message_at&order=last_message_at.desc.nullslast")
        ).asJsonArray

        // Charger les autres participants actifs pour afficher le nom réel du contact en direct
        val allMembers = runCatching {
            JsonParser.parseString(
                request("/rest/v1/conversation_members?conversation_id=in.(${enc(inValue)})&left_at=is.null&select=conversation_id,user_id")
            ).asJsonArray
        }.getOrDefault(JsonArray())

        val peerIds = allMembers.mapNotNull { el ->
            val obj = el.asJsonObject
            val uid = obj.get("user_id")?.asString
            if (uid != null && uid != userId) uid else null
        }.distinct()

        val peerMap = mutableMapOf<String, String>()
        if (peerIds.isNotEmpty()) {
            runCatching {
                val pRows = JsonParser.parseString(
                    request("/rest/v1/profiles?id=in.(${enc(peerIds.joinToString(","))})&select=id,username,display_name")
                ).asJsonArray
                pRows.forEach { el ->
                    val o = el.asJsonObject
                    val pid = o.get("id")?.asString ?: return@forEach
                    val label = o.get("display_name")?.asString?.takeIf { it.isNotBlank() }
                        ?: "@${o.get("username")?.asString ?: "contact"}"
                    peerMap[pid] = label
                }
            }
        }

        return rows.map { r ->
            val o = r.asJsonObject
            val cid = o.get("id").asString
            val convKind = o.get("kind")?.takeIf { !it.isJsonNull }?.asString ?: "direct"
            val rawTitle = o.get("title")?.takeIf { !it.isJsonNull }?.asString
            val otherMemberIds = allMembers.mapNotNull { el ->
                val m = el.asJsonObject
                if (m.get("conversation_id")?.asString == cid) {
                    m.get("user_id")?.takeIf { !it.isJsonNull }?.asString?.takeIf { it != userId && it.isNotBlank() }
                } else {
                    null
                }
            }.distinct()
            val peerForConv = otherMemberIds.firstOrNull()
            val validPeerUserId = if (convKind == "direct" && otherMemberIds.size == 1 && peerForConv != null && peerForConv != cid && isUuid(peerForConv)) {
                peerForConv
            } else {
                null
            }
            val resolvedTitle = rawTitle?.takeIf { it.isNotBlank() }
                ?: peerForConv?.let { peerMap[it] }
                ?: "Discussion"
            QiConversation(
                id = cid,
                title = resolvedTitle,
                kind = convKind,
                lastMessage = "Ouvrir la discussion",
                peerUserId = validPeerUserId
            )
        }
    }

    private fun isUuid(value: String): Boolean =
        runCatching { UUID.fromString(value.trim()) }.isSuccess

    suspend fun messages(conversationId: String): List<QiMessage> {
        val rows = JsonParser.parseString(
            request("/rest/v1/messages?conversation_id=eq.${enc(conversationId)}&deleted_at=is.null&select=$MESSAGE_SELECT&order=created_at.asc&limit=300")
        ).asJsonArray

        val msgIds = rows.mapNotNull { it.asJsonObject.get("id")?.asString }
        val msgTypesById = rows.mapNotNull { r ->
            val o = r.asJsonObject
            val id = o.get("id")?.asString ?: return@mapNotNull null
            val t = o.get("message_type")?.takeIf { !it.isJsonNull }?.asString ?: return@mapNotNull null
            id to t
        }.toMap()
        val attachmentsByMsgId = fetchAttachmentsForMessageIds(msgIds, msgTypesById)

        return rows.map { r ->
            val o = r.asJsonObject
            val msgId = o.get("id").asString
            val msgType = o.get("message_type")?.takeIf { !it.isJsonNull }?.asString ?: "text"
            val body = o.get("body")?.takeIf { !it.isJsonNull }?.asString ?: ""
            QiMessage(
                id = msgId,
                senderId = o.get("sender_id").asString,
                body = body,
                createdAt = o.get("created_at")?.takeIf { !it.isJsonNull }?.asString ?: "",
                messageType = msgType,
                clientMessageId = o.get("client_message_id")?.takeIf { !it.isJsonNull }?.asString,
                attachment = attachmentsByMsgId[msgId]
            )
        }
    }

    suspend fun fetchAttachmentsForMessageIds(
        messageIds: List<String>,
        messageTypeByMsgId: Map<String, String> = emptyMap()
    ): Map<String, QiAttachment> {
        if (messageIds.isEmpty()) return emptyMap()
        val attRows = runCatching {
            JsonParser.parseString(
                request("/rest/v1/message_attachments?message_id=in.(${enc(messageIds.joinToString(","))})&select=$ATTACHMENT_SELECT")
            ).asJsonArray
        }.getOrNull() ?: return emptyMap()

        if (attRows.size() == 0) return emptyMap()

        val paths = attRows.mapNotNull { it.asJsonObject.get("storage_path")?.takeIf { p -> !p.isJsonNull }?.asString }.distinct()
        val signedMap = signChatMediaUrls(paths)

        val result = mutableMapOf<String, QiAttachment>()
        for (el in attRows) {
            val o = el.asJsonObject
            val msgId = o.get("message_id")?.asString ?: continue
            val storagePath = o.get("storage_path")?.asString ?: continue
            val mime = o.get("mime_type")?.takeIf { !it.isJsonNull }?.asString ?: "application/octet-stream"
            val origName = o.get("original_filename")?.takeIf { !it.isJsonNull }?.asString
                ?: storagePath.substringAfterLast('/')
            val kind = MediaValidation.inferKindFromMetadata(mime, origName, messageTypeByMsgId[msgId])
            result[msgId] = QiAttachment(
                id = o.get("id")?.asString ?: storagePath,
                messageId = msgId,
                storagePath = storagePath,
                mimeType = mime,
                originalFilename = origName,
                byteSize = o.get("byte_size")?.takeIf { !it.isJsonNull }?.asLong ?: 0L,
                durationMs = o.get("duration_ms")?.takeIf { !it.isJsonNull }?.asInt,
                width = o.get("width")?.takeIf { !it.isJsonNull }?.asInt,
                height = o.get("height")?.takeIf { !it.isJsonNull }?.asInt,
                signedUrl = signedMap[storagePath],
                kind = kind
            )
        }
        return result
    }

    suspend fun signChatMediaUrls(storagePaths: List<String>): Map<String, String> = withContext(Dispatchers.IO) {
        val out = mutableMapOf<String, String>()
        if (storagePaths.isEmpty()) return@withContext out
        val payload = JsonObject().apply {
            addProperty("expiresIn", SIGNED_TTL_SECONDS)
            val arr = JsonArray()
            storagePaths.forEach { arr.add(it) }
            add("paths", arr)
        }
        val batchOk = runCatching {
            val raw = request("/storage/v1/object/sign/$CHAT_MEDIA_BUCKET", "POST", payload.toString(), auth = true)
            val arr = JsonParser.parseString(raw).asJsonArray
            for (el in arr) {
                val o = el.asJsonObject
                val p = o.get("path")?.asString ?: continue
                val rel = o.get("signedURL")?.takeIf { !it.isJsonNull }?.asString ?: continue
                out[p] = if (rel.startsWith("http")) rel else "$base/storage/v1$rel"
            }
            true
        }.getOrDefault(false)

        if (!batchOk) {
            for (p in storagePaths) {
                runCatching {
                    val singlePayload = JsonObject().apply { addProperty("expiresIn", SIGNED_TTL_SECONDS) }
                    val raw = request("/storage/v1/object/sign/$CHAT_MEDIA_BUCKET/$p", "POST", singlePayload.toString(), auth = true)
                    val rel = JsonParser.parseString(raw).asJsonObject.get("signedURL")?.asString
                    if (!rel.isNullOrBlank()) {
                        out[p] = if (rel.startsWith("http")) rel else "$base/storage/v1$rel"
                    }
                }
            }
        }
        out
    }

    suspend fun sendMessage(
        userId: String,
        conversationId: String,
        body: String,
        clientMessageId: String = UUID.randomUUID().toString(),
        messageType: String = "text"
    ): QiMessage {
        val rawType = messageType.trim().lowercase(Locale.US)
        val dbMessageType = if (rawType == "voice") "audio" else rawType.ifBlank { "text" }

        val obj = JsonObject().apply {
            addProperty("conversation_id", conversationId)
            addProperty("sender_id", userId)
            addProperty("message_type", dbMessageType)
            addProperty("client_message_id", clientMessageId)
            if (body.isNotBlank()) addProperty("body", body) else add("body", null)
            add("ciphertext", null)
            add("encryption_nonce", null)
            addProperty("encryption_version", 0)
        }
        val raw = try {
            request("/rest/v1/messages?select=$MESSAGE_SELECT", "POST", obj.toString(), prefer = "return=representation")
        } catch (ex: SupabaseHttpException) {
            if (ex.code == 409) {
                request("/rest/v1/messages?conversation_id=eq.${enc(conversationId)}&client_message_id=eq.${enc(clientMessageId)}&select=$MESSAGE_SELECT")
            } else {
                throw ex
            }
        }
        val arr = JsonParser.parseString(raw).asJsonArray
        val row = arr.firstOrNull()?.asJsonObject ?: throw IOException("Réponse serveur vide après insertion.")
        return QiMessage(
            id = row.get("id").asString,
            senderId = row.get("sender_id").asString,
            body = row.get("body")?.takeIf { !it.isJsonNull }?.asString ?: "",
            createdAt = row.get("created_at")?.takeIf { !it.isJsonNull }?.asString ?: "",
            messageType = row.get("message_type")?.takeIf { !it.isJsonNull }?.asString ?: dbMessageType,
            clientMessageId = row.get("client_message_id")?.takeIf { !it.isJsonNull }?.asString
        )
    }

    suspend fun uploadStorageObject(
        storagePath: String,
        media: LocalPickedMedia,
        onProgress: (Float) -> Unit,
        onCallCreated: (Call) -> Unit = {}
    ) = withContext(Dispatchers.IO) {
        ensureKeyConfigured()
        val access = session.access() ?: throw IOException("Session expirée. Reconnecte-toi.")
        val reqBody = ProgressFileRequestBody(media.cachedFile, media.mimeType, onProgress)
        val req = Request.Builder()
            .url("$base/storage/v1/object/$CHAT_MEDIA_BUCKET/$storagePath")
            .header("apikey", key)
            .header("Authorization", "Bearer $access")
            .header("x-upsert", "false")
            .header("cache-control", "3600")
            .post(reqBody)
            .build()
        val call = httpClient.newCall(req)
        onCallCreated(call)
        call.execute().use { resp ->
            val txt = resp.body?.string().orEmpty()
            if (resp.code == 401 && refreshSessionIfPossible()) {
                val refreshedAccess = session.access() ?: throw IOException("Session expirée (HTTP 401).")
                val retryReq = req.newBuilder().header("Authorization", "Bearer $refreshedAccess").build()
                val retryCall = httpClient.newCall(retryReq)
                onCallCreated(retryCall)
                retryCall.execute().use { retryResp ->
                    val retryTxt = retryResp.body?.string().orEmpty()
                    if (!retryResp.isSuccessful) {
                        throw SupabaseHttpException(retryResp.code, parseError(retryTxt))
                    }
                }
                return@use
            }
            if (!resp.isSuccessful) {
                throw SupabaseHttpException(resp.code, parseError(txt))
            }
        }
    }

    suspend fun deleteStorageObjectQuietly(storagePath: String) {
        runCatching {
            request("/storage/v1/object/$CHAT_MEDIA_BUCKET/$storagePath", "DELETE")
        }
    }

    suspend fun sendMediaMessage(
        userId: String,
        conversationId: String,
        media: LocalPickedMedia,
        caption: String = "",
        clientMessageId: String = UUID.randomUUID().toString(),
        onProgress: (Float) -> Unit = {},
        onActiveCall: (Call) -> Unit = {}
    ): QiMessage {
        val storagePath = MediaValidation.buildChatMediaStoragePath(
            conversationId = conversationId,
            senderId = userId,
            clientMessageId = clientMessageId,
            originalFilename = media.originalFilename,
            fallbackExt = media.extension
        )

        // Étape 1 : Upload vers quiibi-chat-media (0% -> 80%), tolérant à une reprise idempotente HTTP 409 sur le même clientMessageId
        onProgress(0.05f)
        var preExistingSignedUrl: String? = null
        try {
            uploadStorageObject(
                storagePath = storagePath,
                media = media,
                onProgress = { ratio -> onProgress(0.05f + ratio * 0.75f) },
                onCallCreated = onActiveCall
            )
        } catch (ex: SupabaseHttpException) {
            if (ex.code == 409) {
                preExistingSignedUrl = signChatMediaUrls(listOf(storagePath))[storagePath]
                if (preExistingSignedUrl == null) throw ex
            } else {
                throw ex
            }
        }

        // Étape 2 : Insertion dans public.messages (rollback Storage si échec)
        onProgress(0.85f)
        val insertedMsg = try {
            sendMessage(
                userId = userId,
                conversationId = conversationId,
                body = caption,
                clientMessageId = clientMessageId,
                messageType = media.messageType
            )
        } catch (ex: Exception) {
            deleteStorageObjectQuietly(storagePath)
            throw ex
        }

        // Étape 3 : Insertion dans public.message_attachments (reprise 409 ou rollback Storage si échec)
        onProgress(0.92f)
        val attPayload = JsonObject().apply {
            addProperty("message_id", insertedMsg.id)
            addProperty("storage_path", storagePath)
            addProperty("mime_type", media.mimeType)
            addProperty("original_filename", media.originalFilename)
            addProperty("byte_size", media.byteSize)
            if (media.durationMs != null) addProperty("duration_ms", media.durationMs) else add("duration_ms", null)
            if (media.width != null) addProperty("width", media.width) else add("width", null)
            if (media.height != null) addProperty("height", media.height) else add("height", null)
        }

        val attRow = try {
            val rawAtt = try {
                request(
                    "/rest/v1/message_attachments?select=$ATTACHMENT_SELECT",
                    "POST",
                    attPayload.toString(),
                    prefer = "return=representation"
                )
            } catch (ex: SupabaseHttpException) {
                if (ex.code == 409) {
                    request("/rest/v1/message_attachments?message_id=eq.${enc(insertedMsg.id)}&select=$ATTACHMENT_SELECT")
                } else {
                    throw ex
                }
            }
            JsonParser.parseString(rawAtt).asJsonArray.firstOrNull()?.asJsonObject
                ?: throw IOException("Réponse vide lors de l'enregistrement de la pièce jointe.")
        } catch (ex: Exception) {
            deleteStorageObjectQuietly(storagePath)
            throw ex
        }

        val signedUrl = preExistingSignedUrl ?: signChatMediaUrls(listOf(storagePath))[storagePath]
        onProgress(1f)

        return insertedMsg.copy(
            attachment = QiAttachment(
                id = attRow.get("id")?.asString ?: storagePath,
                messageId = insertedMsg.id,
                storagePath = storagePath,
                mimeType = media.mimeType,
                originalFilename = media.originalFilename,
                byteSize = media.byteSize,
                durationMs = media.durationMs,
                width = media.width,
                height = media.height,
                signedUrl = signedUrl,
                kind = media.kind
            ),
            transferState = TransferState.READY,
            uploadProgress = 1f
        )
    }

    suspend fun registerDevice(userId: String, token: String) {
        val cleanUserId = userId.trim()
        val cleanToken = token.trim()
        require(cleanUserId.isNotEmpty() && isUuid(cleanUserId)) { "Identifiant utilisateur invalide." }
        require(cleanToken.isNotEmpty()) { "Jeton push vide." }

        val obj = JsonObject().apply {
            addProperty("user_id", cleanUserId)
            addProperty("platform", "android")
            addProperty("push_token", cleanToken)
        }
        request(
            path = "/rest/v1/user_devices?on_conflict=user_id,push_token",
            method = "POST",
            body = obj.toString(),
            prefer = "resolution=merge-duplicates,return=minimal"
        )
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")
}

class SupabaseHttpException(val code: Int, message: String) : IOException("Supabase HTTP $code : $message")
