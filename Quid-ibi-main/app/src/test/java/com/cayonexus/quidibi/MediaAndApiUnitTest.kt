package com.cayonexus.quidibi

import com.cayonexus.quidibi.data.LocalPickedMedia
import com.cayonexus.quidibi.data.MediaKind
import com.cayonexus.quidibi.data.MediaValidation
import com.cayonexus.quidibi.data.SessionProvider
import com.cayonexus.quidibi.data.SupabaseApi
import com.cayonexus.quidibi.data.SupabaseHttpException
import com.cayonexus.quidibi.data.SupabaseRealtimeClient
import com.google.gson.JsonParser
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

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
                    "message_type": "voice",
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
        assertEquals("voice", receivedType)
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
}
