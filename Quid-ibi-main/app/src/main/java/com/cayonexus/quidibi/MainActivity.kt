package com.cayonexus.quidibi

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.cayonexus.quidibi.data.LocalPickedMedia
import com.cayonexus.quidibi.data.MediaLocalHelper
import com.cayonexus.quidibi.data.QiAttachment
import com.cayonexus.quidibi.data.QiConversation
import com.cayonexus.quidibi.data.QiMessage
import com.cayonexus.quidibi.data.QiProfile
import com.cayonexus.quidibi.data.SessionStore
import com.cayonexus.quidibi.data.SupabaseApi
import com.cayonexus.quidibi.data.SupabaseRealtimeClient
import com.cayonexus.quidibi.data.TransferState
import com.cayonexus.quidibi.media.AudioPlayerController
import com.cayonexus.quidibi.media.VoiceRecorderManager
import com.cayonexus.quidibi.push.PushTokenSync
import com.cayonexus.quidibi.ui.CameraCaptureMode
import com.cayonexus.quidibi.ui.CameraXCaptureScreen
import com.cayonexus.quidibi.ui.ChatComposerBar
import com.cayonexus.quidibi.ui.FullscreenImageModal
import com.cayonexus.quidibi.ui.FullscreenVideoModal
import com.cayonexus.quidibi.ui.MediaMessageBubble
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.UUID

private val Violet = Color(0xFF7C4DFF)
private val Pink = Color(0xFFFF4F9A)
private val Turquoise = Color(0xFF2EE6C5)
private val Paper = Color(0xFFF8F6FF)
private val Night = Color(0xFF1B1530)

private val ALLOWED_DOC_MIMES = arrayOf(
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.oasis.opendocument.text",
    "application/vnd.oasis.opendocument.spreadsheet",
    "text/plain",
    "text/csv",
    "text/markdown",
    "application/zip",
    "application/x-zip-compressed"
)

class MainActivity : ComponentActivity() {
    private lateinit var store: SessionStore
    private lateinit var api: SupabaseApi
    private val askNotif = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = SessionStore(this)
        api = SupabaseApi(store)
        if (Build.VERSION.SDK_INT >= 33) {
            askNotif.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Violet,
                    secondary = Pink,
                    background = Paper
                )
            ) {
                QuidIbiApp(api, store) { userId ->
                    lifecycleScope.launch {
                        PushTokenSync.syncPendingToken(applicationContext, userId) { uid, tok ->
                            api.registerDevice(uid, tok)
                        }
                    }
                    runCatching {
                        FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
                            lifecycleScope.launch {
                                PushTokenSync.syncToken(applicationContext, userId, token) { uid, tok ->
                                    api.registerDevice(uid, tok)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun rememberNetworkConnected(): Boolean {
    val context = LocalContext.current
    val cm = remember {
        context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    }
    var connected by remember {
        val active = cm.activeNetwork
        val caps = active?.let { cm.getNetworkCapabilities(it) }
        mutableStateOf(caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true)
    }

    DisposableEffect(cm) {
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                connected = true
            }

            override fun onLost(network: Network) {
                val active = cm.activeNetwork
                val caps = active?.let { cm.getNetworkCapabilities(it) }
                connected = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
            }
        }
        val req = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        runCatching { cm.registerNetworkCallback(req, cb) }
        onDispose { runCatching { cm.unregisterNetworkCallback(cb) } }
    }
    return connected
}

@Composable
private fun QuidIbiApp(
    api: SupabaseApi,
    store: SessionStore,
    onUserReady: (String) -> Unit
) {
    var profile by remember { mutableStateOf<QiProfile?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var selected by remember { mutableStateOf<QiConversation?>(null) }
    var conversations by remember { mutableStateOf<List<QiConversation>>(emptyList()) }
    var messages by remember { mutableStateOf<List<QiMessage>>(emptyList()) }
    var busy by remember { mutableStateOf(false) }

    val failedMediaByClientId = remember { mutableStateMapOf<String, Pair<LocalPickedMedia, String>>() }
    val isOnline = rememberNetworkConnected()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    val realtimeClient = remember(store) { SupabaseRealtimeClient(store) }
    var realtimeConnected by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        runCatching { api.restore() }
            .onSuccess {
                profile = it
                it?.let { p -> onUserReady(p.id) }
            }
            .onFailure { error = it.message }
        loading = false
    }

    LaunchedEffect(profile?.id, isOnline) {
        val p = profile ?: return@LaunchedEffect
        if (!isOnline) return@LaunchedEffect
        onUserReady(p.id)
        runCatching { api.conversations(p.id) }
            .onSuccess { conversations = it }
            .onFailure { error = it.message }
    }

    // Chargement initial + abonnement Realtime WebSocket + reconnexion réseau sur la conversation ouverte
    DisposableEffect(selected?.id, profile?.id, isOnline) {
        val conv = selected
        val p = profile
        if (conv == null || p == null) {
            onDispose { realtimeClient.close() }
        } else {
            scope.launch {
                runCatching { api.messages(conv.id) }
                    .onSuccess { serverMsgs ->
                        val failedOnes = messages.filter { it.transferState == TransferState.FAILED }
                        messages = serverMsgs + failedOnes.filter { f ->
                            serverMsgs.none { s -> s.clientMessageId != null && s.clientMessageId == f.clientMessageId }
                        }
                    }
                    .onFailure { error = it.message }
            }

            if (isOnline) {
                realtimeClient.subscribeConversation(
                    scope = scope,
                    conversationId = conv.id,
                    onNewMessage = { incoming ->
                        scope.launch {
                            val existingIdx = messages.indexOfFirst {
                                it.id == incoming.id ||
                                    (incoming.clientMessageId != null && it.clientMessageId == incoming.clientMessageId)
                            }
                            messages = if (existingIdx >= 0) {
                                messages.toMutableList().apply {
                                    val prev = this[existingIdx]
                                    this[existingIdx] = incoming.copy(
                                        attachment = incoming.attachment ?: prev.attachment
                                    )
                                }
                            } else {
                                messages + incoming
                            }
                            if (incoming.messageType != "text" && incoming.attachment == null) {
                                val msgTypeMap = mapOf(incoming.id to incoming.messageType)
                                for (delayMs in listOf(180L, 600L, 1400L, 2600L)) {
                                    delay(delayMs)
                                    val hydrated = api.fetchAttachmentsForMessageIds(listOf(incoming.id), msgTypeMap)[incoming.id]
                                    if (hydrated != null) {
                                        messages = messages.map { m ->
                                            if (m.id == incoming.id) m.copy(attachment = hydrated) else m
                                        }
                                        break
                                    }
                                }
                            }
                        }
                    },
                    onAttachmentInserted = { msgId ->
                        scope.launch {
                            val existingType = messages.firstOrNull { it.id == msgId }?.messageType
                            val msgTypeMap = if (existingType != null) mapOf(msgId to existingType) else emptyMap()
                            val hydrated = api.fetchAttachmentsForMessageIds(listOf(msgId), msgTypeMap)[msgId] ?: return@launch
                            messages = messages.map { m ->
                                if (m.id == msgId) m.copy(attachment = hydrated) else m
                            }
                        }
                    },
                    onConnectionChanged = { realtimeConnected = it }
                )
            }
            onDispose { realtimeClient.close() }
        }
    }

    if (loading) {
        Box(Modifier.fillMaxSize().background(Paper), Alignment.Center) {
            CircularProgressIndicator(color = Violet)
        }
        return
    }

    if (profile == null) {
        AuthScreen(
            error = error,
            busy = busy,
            onLogin = { creds ->
                error = null
                busy = true
                scope.launch {
                    runCatching { api.auth("login", creds.first, creds.second) }
                        .onSuccess {
                            profile = it
                            onUserReady(it.id)
                        }
                        .onFailure { error = it.message }
                    busy = false
                }
            },
            onRegister = { name, pass ->
                error = null
                busy = true
                scope.launch {
                    runCatching { api.auth("register", name, pass, name) }
                        .onSuccess {
                            profile = it
                            onUserReady(it.id)
                        }
                        .onFailure { error = it.message }
                    busy = false
                }
            }
        )
        return
    }

    val p = profile!!
    if (selected != null) {
        val conv = selected!!
        fun sendMediaInternal(media: LocalPickedMedia, caption: String, existingClientMsgId: String? = null) {
            val clientMsgId = existingClientMsgId ?: UUID.randomUUID().toString()
            val tempId = "temp_$clientMsgId"
            val optimisticAtt = QiAttachment(
                id = tempId,
                messageId = tempId,
                storagePath = "",
                mimeType = media.mimeType,
                originalFilename = media.originalFilename,
                byteSize = media.byteSize,
                durationMs = media.durationMs,
                width = media.width,
                height = media.height,
                signedUrl = media.uri?.toString() ?: media.cachedFile.toURI().toString(),
                kind = media.kind
            )
            val optimisticMsg = QiMessage(
                id = tempId,
                senderId = p.id,
                body = caption,
                createdAt = "",
                messageType = media.messageType,
                clientMessageId = clientMsgId,
                attachment = optimisticAtt,
                transferState = TransferState.UPLOADING,
                uploadProgress = 0.05f
            )

            messages = messages.filterNot { it.clientMessageId == clientMsgId } + optimisticMsg
            scope.launch {
                busy = true
                error = null
                runCatching {
                    api.sendMediaMessage(
                        userId = p.id,
                        conversationId = conv.id,
                        media = media,
                        caption = caption,
                        clientMessageId = clientMsgId,
                        onProgress = { ratio ->
                            messages = messages.map { m ->
                                if (m.clientMessageId == clientMsgId) m.copy(uploadProgress = ratio) else m
                            }
                        }
                    )
                }.onSuccess { confirmed ->
                    failedMediaByClientId.remove(clientMsgId)
                    if (media.cachedFile.parentFile?.name in setOf("voice", "media_staging")) {
                        media.cachedFile.delete()
                    }
                    messages = messages.map { m ->
                        if (m.clientMessageId == clientMsgId) confirmed else m
                    }.distinctBy { it.id }
                }.onFailure { ex ->
                    failedMediaByClientId[clientMsgId] = media to caption
                    val errText = ex.message ?: "Échec du transfert réseau."
                    error = errText
                    messages = messages.map { m ->
                        if (m.clientMessageId == clientMsgId) {
                            m.copy(transferState = TransferState.FAILED, uploadError = errText)
                        } else m
                    }
                }
                busy = false
            }
        }

        ChatScreen(
            conversation = conv,
            messages = messages,
            userId = p.id,
            isOnline = isOnline,
            realtimeConnected = realtimeConnected,
            busy = busy,
            error = error,
            onClearError = { error = null },
            onBack = {
                selected = null
                messages = emptyList()
                error = null
            },
            onSendText = { text ->
                if (!isOnline) {
                    error = "Hors ligne : reconnexion requise pour envoyer."
                    return@ChatScreen
                }
                val cid = UUID.randomUUID().toString()
                scope.launch {
                    busy = true
                    error = null
                    runCatching {
                        api.sendMessage(p.id, conv.id, text, clientMessageId = cid)
                    }.onSuccess { sent ->
                        if (messages.none { it.id == sent.id || it.clientMessageId == cid }) {
                            messages = messages + sent
                        }
                    }.onFailure { error = it.message }
                    busy = false
                }
            },
            onSendMedia = { media, caption ->
                if (!isOnline) {
                    val cid = UUID.randomUUID().toString()
                    val tempId = "temp_$cid"
                    val offlineErr = "Connexion perdue : appuie sur Réessayer dès que le réseau revient."
                    failedMediaByClientId[cid] = media to caption
                    messages = messages + QiMessage(
                        id = tempId,
                        senderId = p.id,
                        body = caption,
                        createdAt = "",
                        messageType = media.messageType,
                        clientMessageId = cid,
                        attachment = QiAttachment(
                            id = tempId,
                            messageId = tempId,
                            storagePath = "",
                            mimeType = media.mimeType,
                            originalFilename = media.originalFilename,
                            byteSize = media.byteSize,
                            durationMs = media.durationMs,
                            width = media.width,
                            height = media.height,
                            signedUrl = media.uri?.toString() ?: media.cachedFile.toURI().toString(),
                            kind = media.kind
                        ),
                        transferState = TransferState.FAILED,
                        uploadError = offlineErr
                    )
                    error = offlineErr
                } else {
                    sendMediaInternal(media, caption)
                }
            },
            onRetryFailedMedia = { failedMsg ->
                if (busy) return@ChatScreen
                val cid = failedMsg.clientMessageId ?: return@ChatScreen
                val saved = failedMediaByClientId[cid] ?: return@ChatScreen
                sendMediaInternal(saved.first, saved.second, existingClientMsgId = cid)
            },
            onRemoveFailedMedia = { failedMsg ->
                val cid = failedMsg.clientMessageId
                if (cid != null) {
                    val removed = failedMediaByClientId.remove(cid)
                    if (removed?.first?.cachedFile?.parentFile?.name in setOf("voice", "media_staging")) {
                        removed?.first?.cachedFile?.delete()
                    }
                }
                messages = messages.filterNot { it.id == failedMsg.id }
            },
            onDownloadDocument = { url, filename, mimeType ->
                scope.launch {
                    MediaLocalHelper.downloadAndOpenDocument(
                        context = context,
                        httpClient = api.httpClient,
                        signedUrl = url,
                        filename = filename,
                        mimeType = mimeType
                    ).onFailure {
                        error = it.message ?: "Téléchargement impossible."
                    }
                }
            },
            onMediaError = { msg -> error = msg }
        )
    } else {
        HomeScreen(
            profile = p,
            conversations = conversations,
            error = error,
            isOnline = isOnline,
            refresh = {
                error = null
                scope.launch {
                    runCatching { api.conversations(p.id) }
                        .onSuccess { conversations = it }
                        .onFailure { error = it.message }
                }
            },
            onOpen = {
                error = null
                selected = it
            },
            onLogout = {
                store.clear()
                PushTokenSync.clearSyncedState(context)
                profile = null
                conversations = emptyList()
                messages = emptyList()
            }
        )
    }
}

@Composable
private fun AuthScreen(
    error: String?,
    busy: Boolean,
    onLogin: (Pair<String, String>) -> Unit,
    onRegister: (String, String) -> Unit
) {
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var display by remember { mutableStateOf("") }
    var register by remember { mutableStateOf(false) }

    Column(
        Modifier.fillMaxSize().background(Paper).padding(26.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Text("QI", color = Violet, style = MaterialTheme.typography.displayLarge, fontWeight = FontWeight.Black)
        Text("QUID IBI", color = Night, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("La messagerie qui vous rapproche.", color = Color.Gray)
        Spacer(Modifier.height(28.dp))
        if (register) {
            OutlinedTextField(display, { display = it }, label = { Text("Nom affiché") }, modifier = Modifier.fillMaxWidth())
        }
        OutlinedTextField(username, { username = it }, label = { Text("@username") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(
            password,
            { password = it },
            label = { Text("Mot de passe") },
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            modifier = Modifier.fillMaxWidth()
        )
        if (error != null) Text(error, color = Pink, modifier = Modifier.padding(vertical = 8.dp))
        Button(
            onClick = { if (register) onRegister(username, password) else onLogin(username to password) },
            enabled = !busy && username.isNotBlank() && password.length >= 10,
            modifier = Modifier.fillMaxWidth().padding(top = 14.dp)
        ) {
            if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
            else Text(if (register) "Créer mon compte" else "Se connecter")
        }
        TextButton(onClick = { register = !register }) {
            Text(if (register) "J’ai déjà un compte" else "Créer un compte")
        }
    }
}

@Composable
private fun HomeScreen(
    profile: QiProfile,
    conversations: List<QiConversation>,
    error: String?,
    isOnline: Boolean,
    refresh: () -> Unit,
    onOpen: (QiConversation) -> Unit,
    onLogout: () -> Unit
) {
    Column(Modifier.fillMaxSize().background(Paper)) {
        Row(
            Modifier.fillMaxWidth().background(Night).padding(20.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                Text("QUID IBI", color = Color.White, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleLarge)
                Text("@${profile.username}", color = Turquoise)
            }
            TextButton(onClick = onLogout) { Text("Déconnexion", color = Color.White) }
        }
        if (!isOnline) {
            Surface(color = Pink.copy(alpha = 0.16f), modifier = Modifier.fillMaxWidth()) {
                Text("Mode hors ligne — reconnexion automatique en attente…", color = Pink, modifier = Modifier.padding(10.dp))
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Discussions", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            IconButton(onClick = refresh) { Icon(Icons.AutoMirrored.Filled.Chat, contentDescription = "Actualiser", tint = Violet) }
        }
        if (error != null) Text(error, color = Pink, modifier = Modifier.padding(horizontal = 18.dp))
        if (conversations.isEmpty()) {
            Box(Modifier.fillMaxSize(), Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Vos discussions apparaîtront ici.", color = Color.Gray)
                    Text("Aucun message pour le moment.", color = Color.Gray)
                }
            }
        } else {
            LazyColumn {
                items(conversations, key = { it.id }) { c ->
                    Row(
                        Modifier.fillMaxWidth().clickable { onOpen(c) }.padding(horizontal = 18.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            Modifier.size(48.dp).background(Violet.copy(alpha = .13f), RoundedCornerShape(16.dp)),
                            Alignment.Center
                        ) {
                            Text(c.title.take(1).uppercase(), color = Violet, fontWeight = FontWeight.Bold)
                        }
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(c.title, fontWeight = FontWeight.SemiBold, color = Night)
                            Text(c.lastMessage, color = Color.Gray, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    HorizontalDivider(color = Violet.copy(alpha = .08f))
                }
            }
        }
    }
}

@Composable
private fun ChatScreen(
    conversation: QiConversation,
    messages: List<QiMessage>,
    userId: String,
    isOnline: Boolean,
    realtimeConnected: Boolean,
    busy: Boolean,
    error: String?,
    onClearError: () -> Unit,
    onBack: () -> Unit,
    onSendText: (String) -> Unit,
    onSendMedia: (LocalPickedMedia, String) -> Unit,
    onRetryFailedMedia: (QiMessage) -> Unit,
    onRemoveFailedMedia: (QiMessage) -> Unit,
    onDownloadDocument: (String, String, String) -> Unit,
    onMediaError: (String) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    var draft by remember { mutableStateOf("") }
    var showAttachTray by remember { mutableStateOf(false) }
    var pendingMedia by remember { mutableStateOf<LocalPickedMedia?>(null) }

    // État enregistrement vocal
    val voiceRecorder = remember { VoiceRecorderManager(context) }
    val audioController = remember { AudioPlayerController(context, scope) }
    var isRecordingVoice by remember { mutableStateOf(false) }
    var recordingElapsedMs by remember { mutableLongStateOf(0L) }
    var voiceDraft by remember { mutableStateOf<LocalPickedMedia?>(null) }
    var isPreviewPlaying by remember { mutableStateOf(false) }

    // État modales médias & CameraX
    var cameraMode by remember { mutableStateOf<CameraCaptureMode?>(null) }
    var lightboxImage by remember { mutableStateOf<Pair<String, String>?>(null) }
    var videoModal by remember { mutableStateOf<Pair<String, String>?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            voiceRecorder.release()
            audioController.release()
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    LaunchedEffect(isRecordingVoice) {
        if (!isRecordingVoice) {
            recordingElapsedMs = 0L
            return@LaunchedEffect
        }
        while (isRecordingVoice) {
            recordingElapsedMs = voiceRecorder.elapsedMs()
            delay(200L)
        }
    }

    fun startVoiceCapture() {
        voiceRecorder.stopPreview()
        isPreviewPlaying = false
        voiceDraft?.cachedFile?.delete()
        voiceDraft = null
        pendingMedia?.cachedFile?.delete()
        pendingMedia = null
        voiceRecorder.startRecording()
            .onSuccess {
                isRecordingVoice = true
                showAttachTray = false
            }
            .onFailure { onMediaError(it.message ?: "Impossible de démarrer l'enregistrement.") }
    }

    // Permissions runtime Microphone & Caméra
    val askMicPerm = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            startVoiceCapture()
        } else {
            onMediaError("Autorisation du microphone refusée dans Android.")
        }
    }

    var pendingCamTarget by remember { mutableStateOf<CameraCaptureMode?>(null) }
    val askCamPerms = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { results ->
        val camOk = results[Manifest.permission.CAMERA] == true
        if (camOk) {
            cameraMode = pendingCamTarget
        } else {
            onMediaError("Autorisation de la caméra refusée dans Android.")
        }
        pendingCamTarget = null
    }

    // Sélecteurs Android natifs (Photo/Vidéo + OpenDocument)
    val pickVisualMedia = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        showAttachTray = false
        scope.launch {
            MediaLocalHelper.copyAndValidateUri(context, uri, "media")
                .onSuccess { pendingMedia = it }
                .onFailure { onMediaError(it.message ?: "Média refusé.") }
        }
    }

    val openDocumentLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        showAttachTray = false
        scope.launch {
            MediaLocalHelper.copyAndValidateUri(context, uri, "document")
                .onSuccess { pendingMedia = it }
                .onFailure { onMediaError(it.message ?: "Document refusé.") }
        }
    }

    if (cameraMode != null) {
        CameraXCaptureScreen(
            mode = cameraMode!!,
            onCaptured = { uri, filename ->
                cameraMode = null
                scope.launch {
                    MediaLocalHelper.copyAndValidateUri(context, uri, filename)
                        .onSuccess { pendingMedia = it }
                        .onFailure { onMediaError(it.message ?: "Fichier capturé invalide.") }
                }
            },
            onError = { err ->
                cameraMode = null
                onMediaError(err)
            },
            onClose = { cameraMode = null }
        )
        return
    }

    Column(Modifier.fillMaxSize().background(Paper)) {
        Row(
            Modifier.fillMaxWidth().background(Night).padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Retour", tint = Color.White)
            }
            Column(Modifier.weight(1f)) {
                Text(conversation.title, color = Color.White, fontWeight = FontWeight.Bold)
                Text(
                    when {
                        !isOnline -> "Hors ligne · reconnexion…"
                        realtimeConnected -> "Synchronisation temps réel active"
                        else -> "Connexion en cours…"
                    },
                    color = if (!isOnline) Pink else Turquoise,
                    style = MaterialTheme.typography.labelSmall
                )
            }
            Icon(Icons.Default.Call, null, tint = Turquoise)
            Spacer(Modifier.size(12.dp))
            Icon(Icons.Default.Videocam, null, tint = Pink)
        }

        if (error != null) {
            Surface(color = Pink.copy(alpha = 0.14f), modifier = Modifier.fillMaxWidth()) {
                Row(
                    Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(error, color = Pink, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                    TextButton(onClick = onClearError) { Text("OK", color = Pink) }
                }
            }
        }

        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)
        ) {
            items(messages, key = { it.id }) { m ->
                MediaMessageBubble(
                    msg = m,
                    isMine = m.senderId == userId,
                    audioController = audioController,
                    onOpenImage = { url, title -> lightboxImage = url to title },
                    onOpenVideo = { url, title -> videoModal = url to title },
                    onDownloadFile = onDownloadDocument,
                    onRetryTransfer = onRetryFailedMedia,
                    onRemoveFailed = onRemoveFailedMedia
                )
            }
        }

        ChatComposerBar(
            draftText = draft,
            onDraftChange = { draft = it },
            pendingMedia = pendingMedia,
            voiceDraft = voiceDraft,
            isRecordingVoice = isRecordingVoice,
            recordingElapsedMs = recordingElapsedMs,
            isPreviewPlaying = isPreviewPlaying,
            showAttachTray = showAttachTray,
            busy = busy,
            onToggleAttachTray = { showAttachTray = !showAttachTray },
            onPickGallery = {
                pickVisualMedia.launch(
                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)
                )
            },
            onCapturePhoto = {
                showAttachTray = false
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    cameraMode = CameraCaptureMode.PHOTO
                } else {
                    pendingCamTarget = CameraCaptureMode.PHOTO
                    askCamPerms.launch(arrayOf(Manifest.permission.CAMERA))
                }
            },
            onCaptureVideo = {
                showAttachTray = false
                val camOk = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                val micOk = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                if (camOk && micOk) {
                    cameraMode = CameraCaptureMode.VIDEO
                } else {
                    pendingCamTarget = CameraCaptureMode.VIDEO
                    askCamPerms.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
                }
            },
            onPickDocument = {
                openDocumentLauncher.launch(ALLOWED_DOC_MIMES)
            },
            onStartVoice = {
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    startVoiceCapture()
                } else {
                    askMicPerm.launch(Manifest.permission.RECORD_AUDIO)
                }
            },
            onStopVoiceToPreview = {
                isRecordingVoice = false
                voiceRecorder.stopToDraft()
                    .onSuccess { voiceDraft = it }
                    .onFailure { onMediaError(it.message ?: "Vocal trop court ou vide.") }
            },
            onCancelVoice = {
                isRecordingVoice = false
                voiceRecorder.cancelRecording()
            },
            onToggleVoicePreview = {
                val vd = voiceDraft ?: return@ChatComposerBar
                voiceRecorder.togglePreviewPlayback(
                    file = vd.cachedFile,
                    onStateChanged = { isPreviewPlaying = it },
                    onError = { onMediaError(it) }
                )
            },
            onDeleteVoiceDraft = {
                voiceRecorder.stopPreview()
                isPreviewPlaying = false
                voiceDraft?.cachedFile?.delete()
                voiceDraft = null
            },
            onSendVoiceDraft = {
                val vd = voiceDraft ?: return@ChatComposerBar
                voiceRecorder.stopPreview()
                isPreviewPlaying = false
                voiceDraft = null
                onSendMedia(vd, "")
            },
            onClearPendingMedia = {
                pendingMedia?.cachedFile?.delete()
                pendingMedia = null
            },
            onSendTextOrMedia = {
                val media = pendingMedia
                val text = draft.trim()
                if (media != null) {
                    pendingMedia = null
                    draft = ""
                    onSendMedia(media, text)
                } else if (text.isNotBlank()) {
                    draft = ""
                    onSendText(text)
                }
            }
        )
    }

    lightboxImage?.let { (url, title) ->
        FullscreenImageModal(
            url = url,
            title = title,
            onDownload = { onDownloadDocument(url, title, "image/*") },
            onDismiss = { lightboxImage = null }
        )
    }

    videoModal?.let { (url, title) ->
        FullscreenVideoModal(
            url = url,
            title = title,
            onDismiss = { videoModal = null }
        )
    }
}
