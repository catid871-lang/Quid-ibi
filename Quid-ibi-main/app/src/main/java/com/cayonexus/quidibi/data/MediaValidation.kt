package com.cayonexus.quidibi.data

import java.text.Normalizer
import java.util.Locale

enum class MediaKind {
    VOICE, IMAGE, VIDEO, PDF, DOCUMENT, FILE;

    fun toDbMessageType(): String = when (this) {
        VOICE -> "audio"
        IMAGE -> "image"
        VIDEO -> "video"
        PDF, DOCUMENT, FILE -> "file"
    }
}

data class AllowedDescriptor(
    val extension: String,
    val canonicalMime: String,
    val kind: MediaKind,
    val maxBytes: Long,
    val acceptedMimes: Set<String>,
    val magicKind: String
)

data class MediaValidationResult(
    val valid: Boolean,
    val kind: MediaKind? = null,
    val messageType: String? = null,
    val extension: String? = null,
    val mimeType: String? = null,
    val originalFilename: String? = null,
    val byteSize: Long? = null,
    val error: String? = null
)

object MediaValidation {
    const val MAX_VOICE_BYTES = 15L * 1024L * 1024L
    const val MAX_IMAGE_BYTES = 15L * 1024L * 1024L
    const val MAX_VIDEO_BYTES = 50L * 1024L * 1024L
    const val MAX_DOCUMENT_BYTES = 25L * 1024L * 1024L

    val BLOCKED_EXTENSIONS = setOf(
        "exe", "dll", "bat", "cmd", "com", "msi", "msp", "scr", "pif", "vbs", "vbe",
        "js", "jse", "mjs", "cjs", "wsf", "wsh", "ps1", "psm1", "sh", "bash", "zsh",
        "apk", "aab", "ipa", "jar", "war", "app", "dmg", "pkg", "deb", "rpm", "iso",
        "img", "reg", "inf", "lnk", "url", "hta", "html", "htm", "xhtml", "svg", "svgz",
        "php", "phtml", "py", "rb", "pl", "cgi", "asp", "aspx", "jsp", "wasm", "sys", "drv"
    )

    val BLOCKED_MIMES = setOf(
        "application/x-msdownload", "application/x-msdos-program", "application/x-dosexec",
        "application/vnd.android.package-archive", "application/x-sh", "application/x-shellscript",
        "text/javascript", "application/javascript", "application/x-javascript",
        "text/html", "application/xhtml+xml", "image/svg+xml",
        "application/x-executable", "application/x-elf"
    )

    private val ALLOWED_BY_EXT: Map<String, AllowedDescriptor> = mapOf(
        "jpg" to AllowedDescriptor("jpg", "image/jpeg", MediaKind.IMAGE, MAX_IMAGE_BYTES, setOf("image/jpeg", "image/jpg", "image/pjpeg"), "image_jpeg"),
        "jpeg" to AllowedDescriptor("jpg", "image/jpeg", MediaKind.IMAGE, MAX_IMAGE_BYTES, setOf("image/jpeg", "image/jpg", "image/pjpeg"), "image_jpeg"),
        "png" to AllowedDescriptor("png", "image/png", MediaKind.IMAGE, MAX_IMAGE_BYTES, setOf("image/png"), "image_png"),
        "webp" to AllowedDescriptor("webp", "image/webp", MediaKind.IMAGE, MAX_IMAGE_BYTES, setOf("image/webp"), "image_webp"),
        "gif" to AllowedDescriptor("gif", "image/gif", MediaKind.IMAGE, MAX_IMAGE_BYTES, setOf("image/gif"), "image_gif"),
        "heic" to AllowedDescriptor("heic", "image/heic", MediaKind.IMAGE, MAX_IMAGE_BYTES, setOf("image/heic", "image/heif"), "iso_bmff"),
        "heif" to AllowedDescriptor("heif", "image/heif", MediaKind.IMAGE, MAX_IMAGE_BYTES, setOf("image/heif", "image/heic"), "iso_bmff"),
        "avif" to AllowedDescriptor("avif", "image/avif", MediaKind.IMAGE, MAX_IMAGE_BYTES, setOf("image/avif"), "iso_bmff"),
        "mp4" to AllowedDescriptor("mp4", "video/mp4", MediaKind.VIDEO, MAX_VIDEO_BYTES, setOf("video/mp4", "video/quicktime", "audio/mp4"), "video_mp4"),
        "m4v" to AllowedDescriptor("m4v", "video/mp4", MediaKind.VIDEO, MAX_VIDEO_BYTES, setOf("video/mp4", "video/x-m4v"), "video_mp4"),
        "mov" to AllowedDescriptor("mov", "video/quicktime", MediaKind.VIDEO, MAX_VIDEO_BYTES, setOf("video/quicktime", "video/mp4"), "video_mp4"),
        "webm" to AllowedDescriptor("webm", "video/webm", MediaKind.VIDEO, MAX_VIDEO_BYTES, setOf("video/webm", "audio/webm"), "video_webm"),
        "3gp" to AllowedDescriptor("3gp", "video/3gpp", MediaKind.VIDEO, MAX_VIDEO_BYTES, setOf("video/3gpp", "audio/3gpp"), "video_mp4"),
        "m4a" to AllowedDescriptor("m4a", "audio/mp4", MediaKind.VOICE, MAX_VOICE_BYTES, setOf("audio/mp4", "audio/x-m4a", "audio/m4a", "audio/aac"), "audio_mp4"),
        "ogg" to AllowedDescriptor("ogg", "audio/ogg", MediaKind.VOICE, MAX_VOICE_BYTES, setOf("audio/ogg", "application/ogg", "audio/opus"), "audio_ogg"),
        "opus" to AllowedDescriptor("opus", "audio/ogg", MediaKind.VOICE, MAX_VOICE_BYTES, setOf("audio/opus", "audio/ogg"), "audio_ogg"),
        "aac" to AllowedDescriptor("aac", "audio/aac", MediaKind.VOICE, MAX_VOICE_BYTES, setOf("audio/aac", "audio/x-aac", "audio/mp4"), "audio_mp4"),
        "mp3" to AllowedDescriptor("mp3", "audio/mpeg", MediaKind.VOICE, MAX_VOICE_BYTES, setOf("audio/mpeg", "audio/mp3"), "audio_mp3"),
        "wav" to AllowedDescriptor("wav", "audio/wav", MediaKind.VOICE, MAX_VOICE_BYTES, setOf("audio/wav", "audio/x-wav", "audio/wave"), "audio_wav"),
        "amr" to AllowedDescriptor("amr", "audio/amr", MediaKind.VOICE, MAX_VOICE_BYTES, setOf("audio/amr"), "audio_amr"),
        "pdf" to AllowedDescriptor("pdf", "application/pdf", MediaKind.PDF, MAX_DOCUMENT_BYTES, setOf("application/pdf", "application/x-pdf"), "pdf"),
        "doc" to AllowedDescriptor("doc", "application/msword", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("application/msword"), "ole2"),
        "docx" to AllowedDescriptor("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/zip"), "zip"),
        "xls" to AllowedDescriptor("xls", "application/vnd.ms-excel", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("application/vnd.ms-excel"), "ole2"),
        "xlsx" to AllowedDescriptor("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/zip"), "zip"),
        "ppt" to AllowedDescriptor("ppt", "application/vnd.ms-powerpoint", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("application/vnd.ms-powerpoint"), "ole2"),
        "pptx" to AllowedDescriptor("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/zip"), "zip"),
        "odt" to AllowedDescriptor("odt", "application/vnd.oasis.opendocument.text", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("application/vnd.oasis.opendocument.text", "application/zip"), "zip"),
        "ods" to AllowedDescriptor("ods", "application/vnd.oasis.opendocument.spreadsheet", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("application/vnd.oasis.opendocument.spreadsheet", "application/zip"), "zip"),
        "txt" to AllowedDescriptor("txt", "text/plain", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("text/plain"), "text_utf8"),
        "csv" to AllowedDescriptor("csv", "text/csv", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("text/csv", "text/plain", "application/vnd.ms-excel"), "text_utf8"),
        "md" to AllowedDescriptor("md", "text/markdown", MediaKind.DOCUMENT, MAX_DOCUMENT_BYTES, setOf("text/markdown", "text/plain"), "text_utf8"),
        "zip" to AllowedDescriptor("zip", "application/zip", MediaKind.FILE, MAX_DOCUMENT_BYTES, setOf("application/zip", "application/x-zip-compressed", "multipart/x-zip"), "zip")
    )

    private val MIME_TO_DEFAULT_EXT = mapOf(
        "image/jpeg" to "jpg", "image/jpg" to "jpg", "image/png" to "png", "image/webp" to "webp",
        "image/gif" to "gif", "image/heic" to "heic", "image/heif" to "heif", "image/avif" to "avif",
        "video/mp4" to "mp4", "video/quicktime" to "mov", "video/webm" to "webm", "video/3gpp" to "3gp",
        "audio/webm" to "webm", "audio/mp4" to "m4a", "audio/x-m4a" to "m4a", "audio/m4a" to "m4a",
        "audio/ogg" to "ogg", "audio/opus" to "opus", "audio/aac" to "aac", "audio/mpeg" to "mp3",
        "audio/wav" to "wav", "audio/3gpp" to "3gp", "audio/amr" to "amr",
        "application/pdf" to "pdf", "application/msword" to "doc",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" to "docx",
        "application/vnd.ms-excel" to "xls",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" to "xlsx",
        "application/vnd.ms-powerpoint" to "ppt",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation" to "pptx",
        "application/vnd.oasis.opendocument.text" to "odt",
        "application/vnd.oasis.opendocument.spreadsheet" to "ods",
        "text/plain" to "txt", "text/csv" to "csv", "text/markdown" to "md",
        "application/zip" to "zip", "application/x-zip-compressed" to "zip"
    )

    fun stripMimeParameters(rawMime: String?): String =
        (rawMime ?: "").substringBefore(";").trim().lowercase(Locale.US)

    fun getFileExtension(fileName: String?): String {
        if (fileName.isNullOrBlank()) return ""
        val base = fileName.trim().substringAfterLast("/").substringAfterLast("\\")
        val dot = base.lastIndexOf('.')
        if (dot <= 0 || dot == base.length - 1) return ""
        return base.substring(dot + 1).lowercase(Locale.US)
    }

    fun sanitizeStorageFileName(rawName: String, fallbackExt: String): String {
        val baseOnly = rawName.trim().substringAfterLast("/").substringAfterLast("\\").ifBlank { "fichier" }
        val extFromName = getFileExtension(baseOnly)
        val ext = (extFromName.ifBlank { fallbackExt.ifBlank { "bin" } })
            .replace(Regex("[^a-zA-Z0-9]"), "")
            .lowercase(Locale.US)
        val stemRaw = if (extFromName.isNotEmpty()) {
            baseOnly.dropLast(extFromName.length + 1)
        } else {
            baseOnly
        }
        val normalized = Normalizer.normalize(stemRaw, Normalizer.Form.NFKD)
            .replace(Regex("[\\u0300-\\u036f]"), "")
            .replace(Regex("[^a-zA-Z0-9_-]+"), "_")
            .trim('_')
            .take(64)
            .ifBlank { "media" }
        return "$normalized.$ext"
    }

    fun buildChatMediaStoragePath(
        conversationId: String,
        senderId: String,
        clientMessageId: String,
        originalFilename: String,
        fallbackExt: String
    ): String {
        val safeName = sanitizeStorageFileName(originalFilename, fallbackExt)
        return "$conversationId/$senderId/${clientMessageId}_$safeName"
    }

    fun formatFileSize(bytes: Long?): String {
        if (bytes == null || bytes < 0L) return "0 o"
        if (bytes < 1024L) return "$bytes o"
        if (bytes < 1024L * 1024L) return "${(bytes / 1024L)} Ko"
        val mo = bytes.toDouble() / (1024.0 * 1024.0)
        return String.format(Locale.FRANCE, "%.1f Mo", mo)
    }

    private fun bytesMatch(bytes: ByteArray, offset: Int, vararg prefix: Int): Boolean {
        if (bytes.size < offset + prefix.size) return false
        for (i in prefix.indices) {
            if ((bytes[offset + i].toInt() and 0xFF) != prefix[i]) return false
        }
        return true
    }

    private fun asciiSlice(bytes: ByteArray, start: Int, len: Int): String {
        if (start >= bytes.size) return ""
        val end = minOf(bytes.size, start + len)
        return String(bytes, start, end - start, Charsets.ISO_8859_1)
    }

    fun detectBlockedExecutableSignature(bytes: ByteArray): String? {
        if (bytesMatch(bytes, 0, 0x4D, 0x5A)) return "Exécutable Windows (MZ) détecté"
        if (bytesMatch(bytes, 0, 0x7F, 0x45, 0x4C, 0x46)) return "Binaire exécutable ELF détecté"
        if (
            bytesMatch(bytes, 0, 0xFE, 0xED, 0xFA, 0xCE) ||
            bytesMatch(bytes, 0, 0xFE, 0xED, 0xFA, 0xCF) ||
            bytesMatch(bytes, 0, 0xCF, 0xFA, 0xED, 0xFE) ||
            bytesMatch(bytes, 0, 0xCE, 0xFA, 0xED, 0xFE)
        ) return "Binaire exécutable Mach-O détecté"
        if (bytesMatch(bytes, 0, 0x23, 0x21) && !asciiSlice(bytes, 0, 6).startsWith("#!AMR")) {
            return "Script shell exécutable (#!) détecté"
        }
        val head = asciiSlice(bytes, 0, 256).replace("\uFEFF", "").trimStart().lowercase(Locale.US)
        if (
            head.startsWith("<!doctype html") ||
            head.startsWith("<html") ||
            head.startsWith("<script") ||
            head.startsWith("<svg")
        ) {
            return "Contenu HTML ou SVG potentiellement exécutable bloqué"
        }
        return null
    }

    fun verifyMagicBytes(headBytes: ByteArray, descriptor: AllowedDescriptor): String? {
        if (headBytes.isEmpty()) return "Le fichier sélectionné est vide."
        detectBlockedExecutableSignature(headBytes)?.let { return "$it." }

        val ok = when (descriptor.magicKind) {
            "image_jpeg" -> bytesMatch(headBytes, 0, 0xFF, 0xD8, 0xFF)
            "image_png" -> bytesMatch(headBytes, 0, 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
            "image_gif" -> bytesMatch(headBytes, 0, 0x47, 0x49, 0x46, 0x38)
            "image_webp" -> bytesMatch(headBytes, 0, 0x52, 0x49, 0x46, 0x46) && asciiSlice(headBytes, 8, 4) == "WEBP"
            "iso_bmff", "video_mp4" -> asciiSlice(headBytes, 4, 4) == "ftyp"
            "video_webm", "audio_ogg" -> bytesMatch(headBytes, 0, 0x1A, 0x45, 0xDF, 0xA3) || bytesMatch(headBytes, 0, 0x4F, 0x67, 0x67, 0x53)
            "audio_mp4" -> asciiSlice(headBytes, 4, 4) == "ftyp" ||
                (headBytes.size >= 2 && (headBytes[0].toInt() and 0xFF) == 0xFF && (headBytes[1].toInt() and 0xF0) == 0xF0)
            "audio_mp3" -> asciiSlice(headBytes, 0, 3) == "ID3" ||
                (headBytes.size >= 2 && (headBytes[0].toInt() and 0xFF) == 0xFF && (headBytes[1].toInt() and 0xE0) == 0xE0)
            "audio_wav" -> bytesMatch(headBytes, 0, 0x52, 0x49, 0x46, 0x46) && asciiSlice(headBytes, 8, 4) == "WAVE"
            "audio_amr" -> asciiSlice(headBytes, 0, 6) == "#!AMR\n" || asciiSlice(headBytes, 0, 9) == "#!AMR-WB\n"
            "pdf" -> asciiSlice(headBytes, 0, 16).contains("%PDF-")
            "zip" -> bytesMatch(headBytes, 0, 0x50, 0x4B, 0x03, 0x04) || bytesMatch(headBytes, 0, 0x50, 0x4B, 0x05, 0x06)
            "ole2" -> bytesMatch(headBytes, 0, 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1)
            "text_utf8" -> headBytes.none { it == 0.toByte() }
            else -> false
        }
        return if (ok) null else "Signature binaire invalide pour le format .${descriptor.extension}."
    }

    fun validate(
        filename: String?,
        rawMimeType: String?,
        byteSize: Long,
        headBytes: ByteArray,
        forceVoice: Boolean = false
    ): MediaValidationResult {
        val origName = (filename ?: "").trim().ifBlank { "piece_jointe" }
        val ext = getFileExtension(origName)
        val mime = stripMimeParameters(rawMimeType)

        if (ext.isNotEmpty() && BLOCKED_EXTENSIONS.contains(ext)) {
            return MediaValidationResult(false, error = "Format interdit pour ta sécurité (.$ext).")
        }
        if (mime.isNotEmpty() && BLOCKED_MIMES.contains(mime)) {
            return MediaValidationResult(false, error = "Type MIME interdit pour ta sécurité ($mime).")
        }

        val descriptor = ALLOWED_BY_EXT[ext]
            ?: MIME_TO_DEFAULT_EXT[mime]?.let { ALLOWED_BY_EXT[it] }
            ?: return MediaValidationResult(false, error = "Format non pris en charge.")

        var kind = if (forceVoice) MediaKind.VOICE else descriptor.kind
        var canonicalMime = descriptor.canonicalMime

        if (forceVoice) {
            canonicalMime = when {
                mime == "audio/webm" || mime == "video/webm" || mime == "audio/x-matroska" || ext == "webm" -> "audio/webm"
                mime == "audio/mp4" || mime == "video/mp4" || mime == "audio/x-m4a" || mime == "audio/m4a" || ext == "m4a" || ext == "mp4" -> "audio/mp4"
                mime == "audio/ogg" || mime == "application/ogg" || mime == "audio/opus" || ext == "ogg" || ext == "opus" -> "audio/ogg"
                mime == "audio/3gpp" || mime == "video/3gpp" || ext == "3gp" -> "audio/3gpp"
                mime == "audio/aac" || mime == "audio/x-aac" || ext == "aac" -> "audio/aac"
                else -> canonicalMime
            }
        } else if (mime.isNotEmpty() && descriptor.acceptedMimes.contains(mime)) {
            if (mime == "audio/webm") {
                canonicalMime = "audio/webm"
                kind = MediaKind.VOICE
            } else if (mime == "audio/3gpp") {
                canonicalMime = "audio/3gpp"
                kind = MediaKind.VOICE
            } else if (mime == "audio/mp4") {
                canonicalMime = "audio/mp4"
                kind = MediaKind.VOICE
            }
        } else if (mime.isNotEmpty() && !descriptor.acceptedMimes.contains(mime) && mime != "application/octet-stream") {
            return MediaValidationResult(
                false,
                error = "Le type MIME ($mime) ne correspond pas à l’extension .${descriptor.extension}."
            )
        }

        if (byteSize <= 0L) {
            return MediaValidationResult(false, error = "Le fichier sélectionné est vide.")
        }
        val maxLimit = if (forceVoice) MAX_VOICE_BYTES else descriptor.maxBytes
        if (byteSize > maxLimit) {
            return MediaValidationResult(
                false,
                error = "Fichier trop volumineux (${formatFileSize(byteSize)}). Limite : ${formatFileSize(maxLimit)}."
            )
        }

        verifyMagicBytes(headBytes, descriptor)?.let { reason ->
            return MediaValidationResult(false, error = reason)
        }

        return MediaValidationResult(
            valid = true,
            kind = kind,
            messageType = kind.toDbMessageType(),
            extension = descriptor.extension,
            mimeType = canonicalMime,
            originalFilename = origName,
            byteSize = byteSize
        )
    }

    fun inferKindFromMetadata(mimeType: String?, filename: String?, messageType: String?): MediaKind {
        val mime = stripMimeParameters(mimeType)
        val ext = getFileExtension(filename)
        val msgType = (messageType ?: "").lowercase(Locale.US)
        return when {
            msgType == "voice" || msgType == "audio" || mime.startsWith("audio/") -> MediaKind.VOICE
            mime == "application/pdf" || ext == "pdf" -> MediaKind.PDF
            msgType == "image" || mime.startsWith("image/") -> MediaKind.IMAGE
            msgType == "video" || mime.startsWith("video/") -> MediaKind.VIDEO
            ext.isNotEmpty() && ALLOWED_BY_EXT.containsKey(ext) -> ALLOWED_BY_EXT.getValue(ext).kind
            else -> MediaKind.FILE
        }
    }
}
