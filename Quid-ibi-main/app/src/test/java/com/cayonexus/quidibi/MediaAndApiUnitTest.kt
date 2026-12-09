package com.cayonexus.quidibi

import com.cayonexus.quidibi.data.LocalPickedMedia
import com.cayonexus.quidibi.data.MediaKind
import com.cayonexus.quidibi.data.MediaValidation
import com.cayonexus.quidibi.data.SessionProvider
import com.cayonexus.quidibi.data.SupabaseApi
import com.cayonexus.quidibi.data.SupabaseHttpException
import com.cayonexus.quidibi.data.SupabaseRealtimeClient
import com.cayonexus.quidibi.push.PushTokenPrefs
import com.cayonexus.quidibi.push.PushTokenSyncCoordinator
import com.google.gson.JsonParser
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException
import java.util.concurrent.atomic.AtomicInteger

class MediaAndApiUnitTest {

    private class InMemorySessionProvider(
        private var accessTok: String? = "jwt-test",
        private var refreshTok: String? = "refresh-test",
        private var uid: String? = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        private var uname: String? = "cayo_test"
    ) : SessionProvider {
        override fun save(access: String, refresh: String, userId: String, username: String) {
            accessTok = access
            refreshTok = refresh
            uid = userId
            uname = username
        }

        override fun access(): String? = accessTok
        override fun refresh(): String? = refreshTok
        override fun userId(): String? = uid
        override fun username(): String? = uname
        override fun clear() {
            accessTok = null
            refreshTok = null
            uid = null
            uname = null
        }
    }

    @Test
    fun mediaValidation_blocksDangerousExtensionsAndSpoofedExecutables() {
        val pngHeader = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00)
        val okPng = MediaValidation.validate("photo.png", "image/png", 1024L, pngHeader)
        assertTrue(okPng.valid)
        assertEquals(MediaKind.IMAGE, okPng.kind)
        assertEquals("image", okPng.messageType)

        val pdfHeader = "%PDF-1.7\n".toByteArray(Charsets.ISO_8859_1)
        val okPdf = MediaValidation.validate("contrat.pdf", "application/pdf", 2048L, pdfHeader)
        assertTrue(okPdf.valid)
        assertEquals(MediaKind.PDF, okPdf.kind)
        assertEquals("file", okPdf.messageType)

        for (badName in listOf("malware.apk", "payload.exe", "xss.html", "icon.svg", "run.sh")) {
            val res = MediaValidation.validate(badName, "image/png", 500L, pngHeader)
            assertFalse("Expected $badName to be blocked", res.valid)
        }

        val mzBytes = byteArrayOf(0x4D, 0x5A, 0x90.toByte(), 0x00)
        val spoofed = MediaValidation.validate("innocent.png", "image/png", 500L, mzBytes)
        assertFalse(spoofed.valid)
        assertTrue(spoofed.error?.contains("MZ") == true)

        val htmlBytes = "<script>alert(1)</script>".toByteArray(Charsets.UTF_8)
        val spoofHtml = MediaValidation.validate("notes.txt", "text/plain", 500L, htmlBytes)
        assertFalse(spoofHtml.valid)

        val path = MediaValidation.buildChatMediaStoragePath("conv-1", "user-1", "msg-1", "Mon Rapport (2026) é.pdf", "pdf")
        assertEquals("conv-1/user-1/msg-1_Mon_Rapport_2026_e.pdf", path)
    }

    @Test
    fun realtimePayloadParser_extractsInsertedMessagesAndAttachments() {
        val frame = """
            {
              "topic": "realtime:public:messages:conv_c1",
              "event": "postgres_changes",
              "payload": {
                "data": {
                  "table": "messages",
                  "type": "INSERT",
                  "record": {
                    "id": "m-1",
                    "conversation_id": "c1",
                    "sender_id": "u-peer",
                    "message_type": "audio",
                    "body": null,
                    "client_message_id": "cm-1",
                    "created_at": "2026-12-05T10:00:00Z"
                  }
                }
              }
            }
        """.trimIndent()

        var receivedType: String? = null
        SupabaseRealtimeClient.parseRealtimePayload(
            rawJson = frame,
            expectedConvId = "c1",
            onNewMessage = { receivedType = it.messageType },
            onAttachmentInserted = {}
        )
        assertEquals("audio", receivedType)
    }

    @Test
    fun sendMediaMessage_executesStrictSequenceAndSignsUrl() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val api = SupabaseApi(
                session = InMemorySessionProvider(),
                baseUrlOverride = server.url("/").toString(),
                publishableKeyOverride = "pk-test"
            )
            val pdfFile = File.createTempFile("quidibi_ok_", ".pdf").apply {
                writeText("%PDF-1.7\n1 0 obj\n")
                deleteOnExit()
            }

            // 1. Storage upload
            server.enqueue(MockResponse().setResponseCode(200).setBody("""{"Key":"quiibi-chat-media/c1/u1/cm1_test.pdf"}"""))
            // 2. messages insert
            server.enqueue(MockResponse().setResponseCode(201).setBody("""[{"id":"msg-1","conversation_id":"c1","sender_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","message_type":"file","client_message_id":"cm-1","body":null,"created_at":"2026-12-05T10:00:00Z"}]"""))
            // 3. message_attachments insert
            server.enqueue(MockResponse().setResponseCode(201).setBody("""[{"id":"att-1","message_id":"msg-1","storage_path":"c1/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/cm-1_test.pdf","mime_type":"application/pdf","original_filename":"test.pdf","byte_size":16}]"""))
            // 4. createSignedUrls
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"path":"c1/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/cm-1_test.pdf","signedURL":"/object/sign/quiibi-chat-media/c1/u1/cm-1_test.pdf?token=abc"}]"""))

            val media = LocalPickedMedia(
                uri = null,
                cachedFile = pdfFile,
                originalFilename = "test.pdf",
                mimeType = "application/pdf",
                byteSize = pdfFile.length(),
                kind = MediaKind.PDF,
                messageType = "file",
                extension = "pdf"
            )

            val res = api.sendMediaMessage(
                userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                conversationId = "c1",
                media = media,
                caption = "",
                clientMessageId = "cm-1"
            )

            assertEquals("msg-1", res.id)
            assertNotNull(res.attachment)
            assertTrue(res.attachment!!.signedUrl!!.contains("/storage/v1/object/sign/quiibi-chat-media/"))

            val r1 = server.takeRequest()
            assertEquals("POST", r1.method)
            assertTrue(r1.path!!.startsWith("/storage/v1/object/quiibi-chat-media/c1/"))

            val r2 = server.takeRequest()
            assertEquals("POST", r2.method)
            assertTrue(r2.path!!.startsWith("/rest/v1/messages"))
            val msgJson = JsonParser.parseString(r2.body.readUtf8()).asJsonObject
            assertEquals(0, msgJson.get("encryption_version").asInt)
            assertEquals("cm-1", msgJson.get("client_message_id").asString)

            val r3 = server.takeRequest()
            assertEquals("POST", r3.method)
            assertTrue(r3.path!!.startsWith("/rest/v1/message_attachments"))

            val r4 = server.takeRequest()
            assertEquals("POST", r4.method)
            assertEquals("/storage/v1/object/sign/quiibi-chat-media", r4.path)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun sendMediaMessage_rollsBackOrphanStorageWhenAttachmentInsertFails() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val api = SupabaseApi(
                session = InMemorySessionProvider(),
                baseUrlOverride = server.url("/").toString(),
                publishableKeyOverride = "pk-test"
            )
            val pdfFile = File.createTempFile("quidibi_fail_", ".pdf").apply {
                writeText("%PDF-1.7\n1 0 obj\n")
                deleteOnExit()
            }

            server.enqueue(MockResponse().setResponseCode(200).setBody("""{"Key":"ok"}"""))
            server.enqueue(MockResponse().setResponseCode(201).setBody("""[{"id":"msg-1","sender_id":"u1","message_type":"file","client_message_id":"cm-2","body":null,"created_at":"2026-12-05T10:00:00Z"}]"""))
            server.enqueue(MockResponse().setResponseCode(403).setBody("""{"message":"rls violation"}"""))
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[]"""))

            val media = LocalPickedMedia(
                uri = null,
                cachedFile = pdfFile,
                originalFilename = "test.pdf",
                mimeType = "application/pdf",
                byteSize = pdfFile.length(),
                kind = MediaKind.PDF,
                messageType = "file",
                extension = "pdf"
            )

            var threw = false
            try {
                api.sendMediaMessage("u1", "c1", media, clientMessageId = "cm-2")
            } catch (ex: SupabaseHttpException) {
                threw = true
                assertEquals(403, ex.code)
            }
            assertTrue(threw)

            server.takeRequest() // storage upload
            server.takeRequest() // messages insert
            server.takeRequest() // message_attachments insert (403)
            val rollbackDelete = server.takeRequest()
            assertEquals("DELETE", rollbackDelete.method)
            assertTrue(rollbackDelete.path!!.startsWith("/storage/v1/object/quiibi-chat-media/c1/u1/cm-2_"))
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun voiceValidation_normalizesContainerMimesAndInfersVoiceKind() {
        val ebmlHeader = byteArrayOf(0x1A, 0x45, 0xDF.toByte(), 0xA3.toByte(), 0x9F.toByte(), 0x42, 0x86.toByte(), 0x81.toByte())
        val webmVoice = MediaValidation.validate(
            filename = "vocal_test.webm",
            rawMimeType = "video/webm;codecs=opus",
            byteSize = 4096L,
            headBytes = ebmlHeader,
            forceVoice = true
        )
        assertTrue(webmVoice.valid)
        assertEquals(MediaKind.VOICE, webmVoice.kind)
        assertEquals("audio", webmVoice.messageType)
        assertEquals("audio/webm", webmVoice.mimeType)

        val mkvVoice = MediaValidation.validate(
            filename = "vocal_android.webm",
            rawMimeType = "audio/x-matroska",
            byteSize = 2048L,
            headBytes = ebmlHeader,
            forceVoice = true
        )
        assertTrue(mkvVoice.valid)
        assertEquals("audio/webm", mkvVoice.mimeType)
        assertEquals("audio", mkvVoice.messageType)

        val ftypHeader = byteArrayOf(0x00, 0x00, 0x00, 0x18, 'f'.code.toByte(), 't'.code.toByte(), 'y'.code.toByte(), 'p'.code.toByte(), 'M'.code.toByte(), '4'.code.toByte(), 'A'.code.toByte(), ' '.code.toByte())
        val m4aVoice = MediaValidation.validate(
            filename = "vocal_mobile.m4a",
            rawMimeType = "audio/x-m4a",
            byteSize = 3200L,
            headBytes = ftypHeader,
            forceVoice = true
        )
        assertTrue(m4aVoice.valid)
        assertEquals("audio/mp4", m4aVoice.mimeType)
        assertEquals("audio", m4aVoice.messageType)

        assertEquals(
            MediaKind.VOICE,
            MediaValidation.inferKindFromMetadata("video/webm", "vocal.webm", "audio")
        )
    }

    @Test
    fun sendMediaMessage_voiceUploadPersistsAudioTypeAndSupportsIdempotentRetry() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val api = SupabaseApi(
                session = InMemorySessionProvider(),
                baseUrlOverride = server.url("/").toString(),
                publishableKeyOverride = "pk-test"
            )
            val m4aFile = File.createTempFile("vocal_test_", ".m4a").apply {
                writeBytes(byteArrayOf(0x00, 0x00, 0x00, 0x18, 'f'.code.toByte(), 't'.code.toByte(), 'y'.code.toByte(), 'p'.code.toByte(), 'M'.code.toByte(), '4'.code.toByte(), 'A'.code.toByte(), ' '.code.toByte()))
                deleteOnExit()
            }

            // Sequence: Storage upload -> messages insert (audio) -> message_attachments insert -> sign URL
            server.enqueue(MockResponse().setResponseCode(200).setBody("""{"Key":"quiibi-chat-media/c1/u1/cmv1_vocal.m4a"}"""))
            server.enqueue(MockResponse().setResponseCode(201).setBody("""[{"id":"msg-v1","conversation_id":"c1","sender_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","message_type":"audio","client_message_id":"cmv1","body":null,"created_at":"2026-12-05T10:00:00Z"}]"""))
            server.enqueue(MockResponse().setResponseCode(201).setBody("""[{"id":"att-v1","message_id":"msg-v1","storage_path":"c1/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/cmv1_vocal_test.m4a","mime_type":"audio/mp4","original_filename":"vocal_test.m4a","byte_size":12,"duration_ms":4000}]"""))
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"path":"c1/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/cmv1_vocal_test.m4a","signedURL":"/object/sign/quiibi-chat-media/c1/u1/cmv1_vocal_test.m4a?token=vtok"}]"""))

            val voiceMedia = LocalPickedMedia(
                uri = null,
                cachedFile = m4aFile,
                originalFilename = "vocal_test.m4a",
                mimeType = "audio/mp4",
                byteSize = m4aFile.length(),
                kind = MediaKind.VOICE,
                messageType = "audio",
                extension = "m4a",
                durationMs = 4000
            )

            val res = api.sendMediaMessage(
                userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                conversationId = "c1",
                media = voiceMedia,
                caption = "",
                clientMessageId = "cmv1"
            )

            assertEquals("audio", res.messageType)
            assertEquals(MediaKind.VOICE, res.attachment?.kind)
            assertEquals(4000, res.attachment?.durationMs)

            server.takeRequest() // storage upload
            val msgReq = server.takeRequest()
            val msgJson = JsonParser.parseString(msgReq.body.readUtf8()).asJsonObject
            assertEquals("audio", msgJson.get("message_type").asString)
            assertEquals("cmv1", msgJson.get("client_message_id").asString)
            assertEquals(0, msgJson.get("encryption_version").asInt)

            val attReq = server.takeRequest()
            val attJson = JsonParser.parseString(attReq.body.readUtf8()).asJsonObject
            assertEquals("audio/mp4", attJson.get("mime_type").asString)
            assertEquals(4000, attJson.get("duration_ms").asInt)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun sendMediaMessage_retryRecoversIdempotentlyOn409Conflicts() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val api = SupabaseApi(
                session = InMemorySessionProvider(),
                baseUrlOverride = server.url("/").toString(),
                publishableKeyOverride = "pk-test"
            )
            val m4aFile = File.createTempFile("vocal_retry_", ".m4a").apply {
                writeBytes(byteArrayOf(0x00, 0x00, 0x00, 0x18, 'f'.code.toByte(), 't'.code.toByte(), 'y'.code.toByte(), 'p'.code.toByte(), 'M'.code.toByte(), '4'.code.toByte(), 'A'.code.toByte(), ' '.code.toByte()))
                deleteOnExit()
            }

            // 1. Storage upload returns 409 already exists -> 2. sign existing object
            server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"Duplicate","message":"The resource already exists"}"""))
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"path":"c1/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/cmv-retry_vocal_retry.m4a","signedURL":"/object/sign/quiibi-chat-media/c1/u1/cmv-retry_vocal_retry.m4a?token=retryok"}]"""))
            // 3. messages POST returns 409 -> 4. GET existing message by client_message_id
            server.enqueue(MockResponse().setResponseCode(409).setBody("""{"code":"23505","message":"duplicate key"}"""))
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"id":"msg-retry-1","conversation_id":"c1","sender_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","message_type":"audio","client_message_id":"cmv-retry","body":null,"created_at":"2026-12-05T10:00:00Z"}]"""))
            // 5. message_attachments POST returns 409 -> 6. GET existing attachment by message_id
            server.enqueue(MockResponse().setResponseCode(409).setBody("""{"code":"23505","message":"duplicate key"}"""))
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"id":"att-retry-1","message_id":"msg-retry-1","storage_path":"c1/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/cmv-retry_vocal_retry.m4a","mime_type":"audio/mp4","original_filename":"vocal_retry.m4a","byte_size":12,"duration_ms":3500}]"""))

            val voiceMedia = LocalPickedMedia(
                uri = null,
                cachedFile = m4aFile,
                originalFilename = "vocal_retry.m4a",
                mimeType = "audio/mp4",
                byteSize = m4aFile.length(),
                kind = MediaKind.VOICE,
                messageType = "audio",
                extension = "m4a",
                durationMs = 3500
            )

            val res = api.sendMediaMessage(
                userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                conversationId = "c1",
                media = voiceMedia,
                caption = "",
                clientMessageId = "cmv-retry"
            )

            assertEquals("msg-retry-1", res.id)
            assertEquals("audio", res.messageType)
            assertEquals("att-retry-1", res.attachment?.id)
            assertTrue(res.attachment?.signedUrl?.contains("token=retryok") == true)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun registerDevice_sendsPushTokenSchemaAndUserIdPushTokenConflictTarget() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val uid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            val api = SupabaseApi(
                session = InMemorySessionProvider(uid = uid),
                baseUrlOverride = server.url("/").toString(),
                publishableKeyOverride = "pk-test"
            )
            server.enqueue(MockResponse().setResponseCode(201))

            api.registerDevice(uid, "fcm-token-sample-123")

            val req = server.takeRequest()
            assertEquals("POST", req.method)
            assertEquals("/rest/v1/user_devices?on_conflict=user_id,push_token", req.path)
            assertEquals("resolution=merge-duplicates,return=minimal", req.getHeader("Prefer"))

            val json = JsonParser.parseString(req.body.readUtf8()).asJsonObject
            assertEquals(uid, json.get("user_id").asString)
            assertEquals("android", json.get("platform").asString)
            assertEquals("fcm-token-sample-123", json.get("push_token").asString)
            assertFalse(json.has("fcm_token"))
            assertFalse(json.has("is_active"))
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun conversations_populatesPeerUserIdForDirectOnlyAndLeavesGroupNull() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val me = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            val peer = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
            val third = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
            val directConvId = "11111111-1111-4111-8111-111111111111"
            val groupConvId = "22222222-2222-4222-8222-222222222222"

            val api = SupabaseApi(
                session = InMemorySessionProvider(uid = me),
                baseUrlOverride = server.url("/").toString(),
                publishableKeyOverride = "pk-test"
            )

            // 1. user memberships
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"conversation_id":"$directConvId"},{"conversation_id":"$groupConvId"}]"""))
            // 2. conversations rows
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"id":"$directConvId","title":null,"kind":"direct","last_message_at":null},{"id":"$groupConvId","title":"Équipe","kind":"group","last_message_at":null}]"""))
            // 3. all members for those conversations
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"conversation_id":"$directConvId","user_id":"$me"},{"conversation_id":"$directConvId","user_id":"$peer"},{"conversation_id":"$groupConvId","user_id":"$me"},{"conversation_id":"$groupConvId","user_id":"$peer"},{"conversation_id":"$groupConvId","user_id":"$third"}]"""))
            // 4. peer profiles
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"id":"$peer","username":"marie","display_name":"Marie K."},{"id":"$third","username":"paul","display_name":"Paul"}]"""))

            val list = api.conversations(me)
            assertEquals(2, list.size)

            val direct = list.first { it.id == directConvId }
            assertEquals("direct", direct.kind)
            assertEquals("Marie K.", direct.title)
            assertEquals(peer, direct.peerUserId)

            val group = list.first { it.id == groupConvId }
            assertEquals("group", group.kind)
            assertEquals("Équipe", group.title)
            assertNull(group.peerUserId)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun pushTokenSync_retainsPendingOnErrorClearsOnSuccessAndDeduplicates() = runBlocking {
        class InMemoryTokenPrefs : PushTokenPrefs {
            var pending: String? = null
            var syncedHash: String? = null
            override fun getPendingToken(): String? = pending
            override fun setPendingToken(token: String) { pending = token }
            override fun clearPendingTokenIfMatches(token: String) {
                if (pending == token) pending = null
            }
            override fun getSyncedHash(): String? = syncedHash
            override fun setSyncedHash(hash: String) { syncedHash = hash }
            override fun clearSyncedHash() { syncedHash = null }
        }

        val prefs = InMemoryTokenPrefs()
        var shouldFail = true
        var calls = 0
        val coordinator = PushTokenSyncCoordinator(
            prefs = prefs,
            registerRemote = { _, _ ->
                calls++
                if (shouldFail) throw IOException("network down")
            }
        )

        val userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        val userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        val tok1 = "tok-device-1"

        // 1. Token arrives while offline / before login -> retained in qi_pending
        coordinator.storePendingToken(tok1)
        assertEquals(tok1, prefs.pending)

        // 2. Sync attempt fails due to network -> pending token MUST remain
        assertFalse(coordinator.syncPendingToken(userA))
        assertEquals(1, calls)
        assertEquals(tok1, prefs.pending)
        assertNull(prefs.syncedHash)

        // 3. Network returns -> sync succeeds, pending token cleared, hash saved
        shouldFail = false
        assertTrue(coordinator.syncPendingToken(userA))
        assertEquals(2, calls)
        assertNull(prefs.pending)
        assertNotNull(prefs.syncedHash)

        // 4. Subsequent sync with same (userA, tok1) is deduplicated (no extra network call)
        assertTrue(coordinator.syncToken(userA, tok1))
        assertEquals(2, calls)

        // 5. Logout clears synced marker so logging in as userB registers the token
        coordinator.clearSyncedStateOnLogout()
        assertTrue(coordinator.syncToken(userB, tok1))
        assertEquals(3, calls)
        assertNull(prefs.pending)
    }

    @Test
    fun pushTokenSync_rotatesTokenFromTok1ToTok2AndDeduplicatesNewToken() = runBlocking {
        class InMemoryTokenPrefs : PushTokenPrefs {
            var pending: String? = null
            var syncedHash: String? = null
            override fun getPendingToken(): String? = pending
            override fun setPendingToken(token: String) { pending = token }
            override fun clearPendingTokenIfMatches(token: String) {
                if (pending == token) pending = null
            }
            override fun getSyncedHash(): String? = syncedHash
            override fun setSyncedHash(hash: String) { syncedHash = hash }
            override fun clearSyncedHash() { syncedHash = null }
        }

        val prefs = InMemoryTokenPrefs()
        val syncedTokens = mutableListOf<String>()
        val coordinator = PushTokenSyncCoordinator(
            prefs = prefs,
            registerRemote = { _, tok ->
                syncedTokens += tok
            }
        )
        val userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

        assertTrue(coordinator.syncToken(userA, "tok1"))
        assertEquals(listOf("tok1"), syncedTokens)
        assertNull(prefs.pending)

        // Rotation tok1 -> tok2 for the same user must trigger remote registration
        coordinator.storePendingToken("tok2")
        assertTrue(coordinator.syncPendingToken(userA))
        assertEquals(listOf("tok1", "tok2"), syncedTokens)
        assertNull(prefs.pending)

        // Calling syncToken again with tok2 is deduplicated
        assertTrue(coordinator.syncToken(userA, "tok2"))
        assertEquals(listOf("tok1", "tok2"), syncedTokens)
    }

    @Test
    fun pushTokenSync_concurrentSyncCallsOnlyInvokeRemoteOnce() = runBlocking {
        class InMemoryTokenPrefs : PushTokenPrefs {
            var pending: String? = null
            var syncedHash: String? = null
            override fun getPendingToken(): String? = pending
            override fun setPendingToken(token: String) { pending = token }
            override fun clearPendingTokenIfMatches(token: String) {
                if (pending == token) pending = null
            }
            override fun getSyncedHash(): String? = syncedHash
            override fun setSyncedHash(hash: String) { syncedHash = hash }
            override fun clearSyncedHash() { syncedHash = null }
        }

        val prefs = InMemoryTokenPrefs()
        val calls = AtomicInteger(0)
        val coordinator = PushTokenSyncCoordinator(
            prefs = prefs,
            registerRemote = { _, _ ->
                calls.incrementAndGet()
                delay(60L)
            }
        )
        val userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

        val results = listOf(
            async { coordinator.syncToken(userA, "tok-concurrent") },
            async { coordinator.syncToken(userA, "tok-concurrent") }
        ).awaitAll()

        assertEquals(listOf(true, true), results)
        assertEquals(1, calls.get())
        assertNull(prefs.pending)
    }

    @Test
    fun pushTokenSync_preservesRotatedTok2WhenInFlightTok1CompletesAfterRotation() = runBlocking {
        class InMemoryTokenPrefs : PushTokenPrefs {
            var pending: String? = null
            var syncedHash: String? = null
            override fun getPendingToken(): String? = pending
            override fun setPendingToken(token: String) { pending = token }
            override fun clearPendingTokenIfMatches(token: String) {
                if (pending == token) pending = null
            }
            override fun getSyncedHash(): String? = syncedHash
            override fun setSyncedHash(hash: String) { syncedHash = hash }
            override fun clearSyncedHash() { syncedHash = null }
        }

        val prefs = InMemoryTokenPrefs()
        val firstCallStarted = CompletableDeferred<Unit>()
        val allowFirstCallToFinish = CompletableDeferred<Unit>()
        val synced = mutableListOf<String>()

        val coordinator = PushTokenSyncCoordinator(
            prefs = prefs,
            registerRemote = { _, tok ->
                if (tok == "tok1") {
                    firstCallStarted.complete(Unit)
                    allowFirstCallToFinish.await()
                }
                synced += tok
            }
        )
        val userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

        val firstJob = async { coordinator.syncToken(userA, "tok1") }
        firstCallStarted.await()

        // Token rotates to tok2 while tok1 HTTP request is still in flight
        coordinator.storePendingToken("tok2")
        assertEquals("tok2", prefs.pending)

        allowFirstCallToFinish.complete(Unit)
        assertTrue(firstJob.await())

        // tok2 MUST NOT be wiped out when tok1 finishes
        assertEquals("tok2", prefs.pending)

        // Subsequent pending sync registers tok2 and clears qi_pending
        assertTrue(coordinator.syncPendingToken(userA))
        assertEquals(listOf("tok1", "tok2"), synced)
        assertNull(prefs.pending)
    }

    @Test
    fun registerDevice_andSync_rejectInvalidUserIdAndEmptyTokenWithoutNetworkCall() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val validUid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            val api = SupabaseApi(
                session = InMemorySessionProvider(uid = validUid),
                baseUrlOverride = server.url("/").toString(),
                publishableKeyOverride = "pk-test"
            )

            var badUidThrew = false
            try {
                api.registerDevice("not-a-uuid", "valid-token")
            } catch (_: IllegalArgumentException) {
                badUidThrew = true
            }
            assertTrue(badUidThrew)

            var emptyTokThrew = false
            try {
                api.registerDevice(validUid, "   ")
            } catch (_: IllegalArgumentException) {
                emptyTokThrew = true
            }
            assertTrue(emptyTokThrew)

            assertEquals(0, server.requestCount)
        } finally {
            server.shutdown()
        }

        class InMemoryTokenPrefs : PushTokenPrefs {
            var pending: String? = null
            var syncedHash: String? = null
            override fun getPendingToken(): String? = pending
            override fun setPendingToken(token: String) { pending = token }
            override fun clearPendingTokenIfMatches(token: String) {
                if (pending == token) pending = null
            }
            override fun getSyncedHash(): String? = syncedHash
            override fun setSyncedHash(hash: String) { syncedHash = hash }
            override fun clearSyncedHash() { syncedHash = null }
        }

        var remoteCalls = 0
        val coordinator = PushTokenSyncCoordinator(
            prefs = InMemoryTokenPrefs(),
            registerRemote = { _, _ -> remoteCalls++ }
        )
        assertFalse(coordinator.syncToken("   ", "valid-token"))
        assertFalse(coordinator.syncToken("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "   "))
        assertEquals(0, remoteCalls)
    }

    @Test
    fun conversations_handlesAmbiguousDirectChatsAndFiltersLeftAtNull() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val me = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            val peer1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
            val peer2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
            val multiDirectId = "11111111-1111-4111-8111-111111111111"
            val soloDirectId = "22222222-2222-4222-8222-222222222222"
            val badPeerDirectId = "33333333-3333-4333-8333-333333333333"

            val api = SupabaseApi(
                session = InMemorySessionProvider(uid = me),
                baseUrlOverride = server.url("/").toString(),
                publishableKeyOverride = "pk-test"
            )

            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"conversation_id":"$multiDirectId"},{"conversation_id":"$soloDirectId"},{"conversation_id":"$badPeerDirectId"}]"""))
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"id":"$multiDirectId","title":null,"kind":"direct","last_message_at":null},{"id":"$soloDirectId","title":null,"kind":"direct","last_message_at":null},{"id":"$badPeerDirectId","title":null,"kind":"direct","last_message_at":null}]"""))
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"conversation_id":"$multiDirectId","user_id":"$me"},{"conversation_id":"$multiDirectId","user_id":"$peer1"},{"conversation_id":"$multiDirectId","user_id":"$peer2"},{"conversation_id":"$soloDirectId","user_id":"$me"},{"conversation_id":"$badPeerDirectId","user_id":"$me"},{"conversation_id":"$badPeerDirectId","user_id":"not-a-uuid"}]"""))
            server.enqueue(MockResponse().setResponseCode(200).setBody("""[{"id":"$peer1","username":"p1","display_name":"Peer 1"},{"id":"$peer2","username":"p2","display_name":"Peer 2"}]"""))

            val list = api.conversations(me)
            assertEquals(3, list.size)

            // Ambiguous direct conversation (>1 active peer) must yield null peerUserId
            assertNull(list.first { it.id == multiDirectId }.peerUserId)
            // Solo direct conversation (0 active peer) must yield null peerUserId
            assertNull(list.first { it.id == soloDirectId }.peerUserId)
            // Non-UUID peer id must yield null peerUserId
            assertNull(list.first { it.id == badPeerDirectId }.peerUserId)

            server.takeRequest() // memberships
            server.takeRequest() // conversations
            val allMembersReq = server.takeRequest()
            assertTrue(allMembersReq.path!!.contains("left_at=is.null"))
        } finally {
            server.shutdown()
        }
    }
}
