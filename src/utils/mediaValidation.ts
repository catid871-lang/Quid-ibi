export type ChatMediaKind = 'voice' | 'image' | 'video' | 'pdf' | 'document' | 'file';

export interface AllowedFileDescriptor {
  extension: string;
  canonicalMime: string;
  kind: ChatMediaKind;
  maxBytes: number;
  acceptedMimes: string[];
  magicKind:
    | 'image_jpeg'
    | 'image_png'
    | 'image_webp'
    | 'image_gif'
    | 'iso_bmff_image'
    | 'video_mp4'
    | 'video_webm'
    | 'audio_webm_or_ogg'
    | 'audio_mp4'
    | 'audio_mp3'
    | 'audio_wav'
    | 'audio_amr'
    | 'pdf'
    | 'zip_container'
    | 'ole2_office'
    | 'text_utf8';
}

export const MAX_VOICE_BYTES = 15 * 1024 * 1024; // 15 Mo
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 Mo
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 Mo
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // 25 Mo

export const BLOCKED_DANGEROUS_EXTENSIONS = new Set([
  'exe',
  'dll',
  'bat',
  'cmd',
  'com',
  'msi',
  'msp',
  'scr',
  'pif',
  'vbs',
  'vbe',
  'js',
  'jse',
  'mjs',
  'cjs',
  'wsf',
  'wsh',
  'ps1',
  'psm1',
  'sh',
  'bash',
  'zsh',
  'apk',
  'aab',
  'ipa',
  'jar',
  'war',
  'app',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'iso',
  'img',
  'reg',
  'inf',
  'lnk',
  'url',
  'hta',
  'html',
  'htm',
  'xhtml',
  'svg',
  'svgz',
  'php',
  'phtml',
  'py',
  'rb',
  'pl',
  'cgi',
  'asp',
  'aspx',
  'jsp',
  'wasm',
  'sys',
  'drv',
]);

export const BLOCKED_DANGEROUS_MIMES = new Set([
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-dosexec',
  'application/vnd.android.package-archive',
  'application/x-sh',
  'application/x-shellscript',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/x-executable',
  'application/x-elf',
]);

const ALLOWED_BY_EXTENSION: Record<string, AllowedFileDescriptor> = {
  // Images
  jpg: {
    extension: 'jpg',
    canonicalMime: 'image/jpeg',
    kind: 'image',
    maxBytes: MAX_IMAGE_BYTES,
    acceptedMimes: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
    magicKind: 'image_jpeg',
  },
  jpeg: {
    extension: 'jpg',
    canonicalMime: 'image/jpeg',
    kind: 'image',
    maxBytes: MAX_IMAGE_BYTES,
    acceptedMimes: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
    magicKind: 'image_jpeg',
  },
  png: {
    extension: 'png',
    canonicalMime: 'image/png',
    kind: 'image',
    maxBytes: MAX_IMAGE_BYTES,
    acceptedMimes: ['image/png'],
    magicKind: 'image_png',
  },
  webp: {
    extension: 'webp',
    canonicalMime: 'image/webp',
    kind: 'image',
    maxBytes: MAX_IMAGE_BYTES,
    acceptedMimes: ['image/webp'],
    magicKind: 'image_webp',
  },
  gif: {
    extension: 'gif',
    canonicalMime: 'image/gif',
    kind: 'image',
    maxBytes: MAX_IMAGE_BYTES,
    acceptedMimes: ['image/gif'],
    magicKind: 'image_gif',
  },
  heic: {
    extension: 'heic',
    canonicalMime: 'image/heic',
    kind: 'image',
    maxBytes: MAX_IMAGE_BYTES,
    acceptedMimes: ['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'],
    magicKind: 'iso_bmff_image',
  },
  heif: {
    extension: 'heif',
    canonicalMime: 'image/heif',
    kind: 'image',
    maxBytes: MAX_IMAGE_BYTES,
    acceptedMimes: ['image/heif', 'image/heic', 'image/heif-sequence', 'image/heic-sequence'],
    magicKind: 'iso_bmff_image',
  },
  avif: {
    extension: 'avif',
    canonicalMime: 'image/avif',
    kind: 'image',
    maxBytes: MAX_IMAGE_BYTES,
    acceptedMimes: ['image/avif'],
    magicKind: 'iso_bmff_image',
  },

  // Videos
  mp4: {
    extension: 'mp4',
    canonicalMime: 'video/mp4',
    kind: 'video',
    maxBytes: MAX_VIDEO_BYTES,
    acceptedMimes: ['video/mp4', 'video/quicktime', 'video/3gpp', 'video/x-m4v', 'audio/mp4'],
    magicKind: 'video_mp4',
  },
  m4v: {
    extension: 'm4v',
    canonicalMime: 'video/mp4',
    kind: 'video',
    maxBytes: MAX_VIDEO_BYTES,
    acceptedMimes: ['video/mp4', 'video/x-m4v', 'video/quicktime'],
    magicKind: 'video_mp4',
  },
  mov: {
    extension: 'mov',
    canonicalMime: 'video/quicktime',
    kind: 'video',
    maxBytes: MAX_VIDEO_BYTES,
    acceptedMimes: ['video/quicktime', 'video/mp4', 'video/x-m4v'],
    magicKind: 'video_mp4',
  },
  webm: {
    extension: 'webm',
    canonicalMime: 'video/webm',
    kind: 'video',
    maxBytes: MAX_VIDEO_BYTES,
    acceptedMimes: ['video/webm', 'audio/webm'],
    magicKind: 'video_webm',
  },
  '3gp': {
    extension: '3gp',
    canonicalMime: 'video/3gpp',
    kind: 'video',
    maxBytes: MAX_VIDEO_BYTES,
    acceptedMimes: ['video/3gpp', 'video/3gp', 'video/mp4', 'audio/3gpp'],
    magicKind: 'video_mp4',
  },

  // Audio / Voice notes
  m4a: {
    extension: 'm4a',
    canonicalMime: 'audio/mp4',
    kind: 'voice',
    maxBytes: MAX_VOICE_BYTES,
    acceptedMimes: ['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac'],
    magicKind: 'audio_mp4',
  },
  ogg: {
    extension: 'ogg',
    canonicalMime: 'audio/ogg',
    kind: 'voice',
    maxBytes: MAX_VOICE_BYTES,
    acceptedMimes: ['audio/ogg', 'application/ogg', 'audio/opus'],
    magicKind: 'audio_webm_or_ogg',
  },
  opus: {
    extension: 'opus',
    canonicalMime: 'audio/ogg',
    kind: 'voice',
    maxBytes: MAX_VOICE_BYTES,
    acceptedMimes: ['audio/opus', 'audio/ogg'],
    magicKind: 'audio_webm_or_ogg',
  },
  aac: {
    extension: 'aac',
    canonicalMime: 'audio/aac',
    kind: 'voice',
    maxBytes: MAX_VOICE_BYTES,
    acceptedMimes: ['audio/aac', 'audio/x-aac', 'audio/mp4'],
    magicKind: 'audio_mp4',
  },
  mp3: {
    extension: 'mp3',
    canonicalMime: 'audio/mpeg',
    kind: 'voice',
    maxBytes: MAX_VOICE_BYTES,
    acceptedMimes: ['audio/mpeg', 'audio/mp3'],
    magicKind: 'audio_mp3',
  },
  wav: {
    extension: 'wav',
    canonicalMime: 'audio/wav',
    kind: 'voice',
    maxBytes: MAX_VOICE_BYTES,
    acceptedMimes: ['audio/wav', 'audio/x-wav', 'audio/wave'],
    magicKind: 'audio_wav',
  },
  amr: {
    extension: 'amr',
    canonicalMime: 'audio/amr',
    kind: 'voice',
    maxBytes: MAX_VOICE_BYTES,
    acceptedMimes: ['audio/amr'],
    magicKind: 'audio_amr',
  },

  // PDF & Documents
  pdf: {
    extension: 'pdf',
    canonicalMime: 'application/pdf',
    kind: 'pdf',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['application/pdf', 'application/x-pdf'],
    magicKind: 'pdf',
  },
  doc: {
    extension: 'doc',
    canonicalMime: 'application/msword',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['application/msword'],
    magicKind: 'ole2_office',
  },
  docx: {
    extension: 'docx',
    canonicalMime:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
    ],
    magicKind: 'zip_container',
  },
  xls: {
    extension: 'xls',
    canonicalMime: 'application/vnd.ms-excel',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['application/vnd.ms-excel'],
    magicKind: 'ole2_office',
  },
  xlsx: {
    extension: 'xlsx',
    canonicalMime:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip',
    ],
    magicKind: 'zip_container',
  },
  ppt: {
    extension: 'ppt',
    canonicalMime: 'application/vnd.ms-powerpoint',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['application/vnd.ms-powerpoint'],
    magicKind: 'ole2_office',
  },
  pptx: {
    extension: 'pptx',
    canonicalMime:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: [
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/zip',
    ],
    magicKind: 'zip_container',
  },
  odt: {
    extension: 'odt',
    canonicalMime: 'application/vnd.oasis.opendocument.text',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['application/vnd.oasis.opendocument.text', 'application/zip'],
    magicKind: 'zip_container',
  },
  ods: {
    extension: 'ods',
    canonicalMime: 'application/vnd.oasis.opendocument.spreadsheet',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['application/vnd.oasis.opendocument.spreadsheet', 'application/zip'],
    magicKind: 'zip_container',
  },
  txt: {
    extension: 'txt',
    canonicalMime: 'text/plain',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['text/plain'],
    magicKind: 'text_utf8',
  },
  csv: {
    extension: 'csv',
    canonicalMime: 'text/csv',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['text/csv', 'text/plain', 'application/vnd.ms-excel'],
    magicKind: 'text_utf8',
  },
  md: {
    extension: 'md',
    canonicalMime: 'text/markdown',
    kind: 'document',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['text/markdown', 'text/plain'],
    magicKind: 'text_utf8',
  },
  zip: {
    extension: 'zip',
    canonicalMime: 'application/zip',
    kind: 'file',
    maxBytes: MAX_DOCUMENT_BYTES,
    acceptedMimes: ['application/zip', 'application/x-zip-compressed', 'multipart/x-zip'],
    magicKind: 'zip_container',
  },
};

const MIME_TO_DEFAULT_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heic-sequence': 'heic',
  'image/heif': 'heif',
  'image/heif-sequence': 'heif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/x-m4v': 'm4v',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/3gpp': '3gp',
  'video/3gp': '3gp',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/3gpp': '3gp',
  'audio/amr': 'amr',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/markdown': 'md',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
};

export function stripMimeParameters(rawMime?: string | null): string {
  return (rawMime ?? '').split(';')[0].trim().toLowerCase();
}

export function getFileExtension(fileName?: string | null): string {
  if (!fileName) return '';
  const base = fileName.trim().split(/[/\\]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function formatFileSize(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return '0 o';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} o`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export function sanitizeStorageFileName(rawName: string, fallbackExt: string): string {
  const baseOnly = (rawName || 'fichier')
    .trim()
    .split(/[/\\]/)
    .pop() ?? 'fichier';
  const extFromName = getFileExtension(baseOnly);
  const ext = (extFromName || fallbackExt || 'bin')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
  const stemRaw = extFromName
    ? baseOnly.slice(0, -(extFromName.length + 1))
    : baseOnly;
  const stemAscii = stemRaw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);

  const safeStem = stemAscii || 'media';
  return `${safeStem}.${ext}`;
}

export function buildChatMediaStoragePath(params: {
  conversationId: string;
  senderId: string;
  clientMessageId: string;
  fileName: string;
  fallbackExtension: string;
}): string {
  const safeName = sanitizeStorageFileName(params.fileName, params.fallbackExtension);
  return `${params.conversationId}/${params.senderId}/${params.clientMessageId}_${safeName}`;
}

function bytesMatchPrefix(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function readAsciiSlice(bytes: Uint8Array, start: number, len: number): string {
  const end = Math.min(bytes.length, start + len);
  let out = '';
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export function hasBlockedExecutableSignature(bytes: Uint8Array): string | null {
  // Windows MZ/PE executable
  if (bytesMatchPrefix(bytes, [0x4d, 0x5a])) {
    return 'Exécutable Windows (MZ) détecté';
  }
  // ELF executable / shared library
  if (bytesMatchPrefix(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return 'Binaire exécutable ELF détecté';
  }
  // Mach-O executables
  if (
    bytesMatchPrefix(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    bytesMatchPrefix(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    bytesMatchPrefix(bytes, [0xcf, 0xfa, 0xed, 0xfe]) ||
    bytesMatchPrefix(bytes, [0xce, 0xfa, 0xed, 0xfe])
  ) {
    return 'Binaire exécutable Mach-O détecté';
  }
  // Shebang script (#!)
  if (bytesMatchPrefix(bytes, [0x23, 0x21])) {
    return 'Script shell exécutable (#!) détecté';
  }

  // Active HTML / SVG / Script sniff at start (after optional whitespace/BOM)
  const head = readAsciiSlice(bytes, 0, 256)
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  if (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<script') ||
    head.startsWith('<svg')
  ) {
    return 'Contenu HTML ou SVG potentiellement exécutable bloqué';
  }

  return null;
}

export function verifyMagicBytesForDescriptor(
  bytes: Uint8Array,
  descriptor: AllowedFileDescriptor
): { valid: boolean; reason?: string } {
  if (bytes.length === 0) {
    return { valid: false, reason: 'Le fichier sélectionné est vide.' };
  }

  const dangerous = hasBlockedExecutableSignature(bytes);
  if (dangerous) {
    return { valid: false, reason: `${dangerous}.` };
  }

  switch (descriptor.magicKind) {
    case 'image_jpeg':
      return bytesMatchPrefix(bytes, [0xff, 0xd8, 0xff])
        ? { valid: true }
        : { valid: false, reason: 'En-tête JPEG invalide ou fichier corrompu.' };

    case 'image_png':
      return bytesMatchPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ? { valid: true }
        : { valid: false, reason: 'En-tête PNG invalide.' };

    case 'image_gif':
      return bytesMatchPrefix(bytes, [0x47, 0x49, 0x46, 0x38])
        ? { valid: true }
        : { valid: false, reason: 'En-tête GIF invalide.' };

    case 'image_webp':
      return bytesMatchPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        readAsciiSlice(bytes, 8, 4) === 'WEBP'
        ? { valid: true }
        : { valid: false, reason: 'En-tête WebP invalide.' };

    case 'iso_bmff_image':
      return readAsciiSlice(bytes, 4, 4) === 'ftyp'
        ? { valid: true }
        : { valid: false, reason: 'En-tête image HEIC/AVIF invalide.' };

    case 'video_mp4': {
      const box = readAsciiSlice(bytes, 4, 4);
      return box === 'ftyp' || box === 'moov' || box === 'wide' || box === 'mdat' || box === 'free' || box === 'skip'
        ? { valid: true }
        : { valid: false, reason: 'En-tête vidéo MP4/MOV/3GP invalide.' };
    }

    case 'video_webm':
      // WebM/MKV EBML (1A 45 DF A3) or OGG fallback for recorded streams
      return bytesMatchPrefix(bytes, [0x1a, 0x45, 0xdf, 0xa3]) ||
        bytesMatchPrefix(bytes, [0x4f, 0x67, 0x67, 0x53])
        ? { valid: true }
        : { valid: false, reason: 'En-tête média WebM invalide.' };

    case 'audio_webm_or_ogg':
      return bytesMatchPrefix(bytes, [0x1a, 0x45, 0xdf, 0xa3]) ||
        bytesMatchPrefix(bytes, [0x4f, 0x67, 0x67, 0x53])
        ? { valid: true }
        : { valid: false, reason: 'En-tête audio OGG/WebM invalide.' };

    case 'audio_mp4':
      return readAsciiSlice(bytes, 4, 4) === 'ftyp' ||
        // ADTS AAC frame sync (FFFx)
        (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0)
        ? { valid: true }
        : { valid: false, reason: 'En-tête audio MP4/M4A/AAC invalide.' };

    case 'audio_mp3':
      return readAsciiSlice(bytes, 0, 3) === 'ID3' ||
        (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
        ? { valid: true }
        : { valid: false, reason: 'En-tête audio MP3 invalide.' };

    case 'audio_wav':
      return bytesMatchPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        readAsciiSlice(bytes, 8, 4) === 'WAVE'
        ? { valid: true }
        : { valid: false, reason: 'En-tête audio WAV invalide.' };

    case 'audio_amr':
      return readAsciiSlice(bytes, 0, 6) === '#!AMR\n' ||
        readAsciiSlice(bytes, 0, 9) === '#!AMR-WB\n'
        ? { valid: true }
        : { valid: false, reason: 'En-tête audio AMR invalide.' };

    case 'pdf': {
      // Allow optional leading whitespace/BOM before %PDF-
      const pdfHeader = readAsciiSlice(bytes, 0, 16);
      return pdfHeader.includes('%PDF-')
        ? { valid: true }
        : { valid: false, reason: 'Ce fichier ne possède pas une signature PDF valide (%PDF-).' };
    }

    case 'zip_container':
      return bytesMatchPrefix(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
        bytesMatchPrefix(bytes, [0x50, 0x4b, 0x05, 0x06])
        ? { valid: true }
        : { valid: false, reason: 'Signature de fichier archive/Office invalide.' };

    case 'ole2_office':
      return bytesMatchPrefix(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
        ? { valid: true }
        : { valid: false, reason: 'Signature de document Office (.doc/.xls/.ppt) invalide.' };

    case 'text_utf8': {
      const sampleLen = Math.min(bytes.length, 4096);
      for (let i = 0; i < sampleLen; i++) {
        if (bytes[i] === 0x00) {
          return {
            valid: false,
            reason: 'Fichier binaire non autorisé sous extension texte.',
          };
        }
      }
      return { valid: true };
    }
  }
}

export interface ChatFileValidationResult {
  valid: boolean;
  kind?: ChatMediaKind;
  extension?: string;
  mimeType?: string;
  messageType?: 'audio' | 'image' | 'video' | 'file';
  originalFilename?: string;
  byteSize?: number;
  error?: string;
}

export function validateChatAttachmentMetadata(
  file: { name?: string; type?: string; size: number },
  options?: { forceVoice?: boolean }
): ChatFileValidationResult {
  const originalFilename = (file.name ?? '').trim() || 'piece_jointe';
  const ext = getFileExtension(originalFilename);
  const rawMime = stripMimeParameters(file.type);

  if (ext && BLOCKED_DANGEROUS_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Format interdit pour ta sécurité (.${ext}).`,
    };
  }
  if (rawMime && BLOCKED_DANGEROUS_MIMES.has(rawMime)) {
    return {
      valid: false,
      error: `Type de fichier interdit pour ta sécurité (${rawMime}).`,
    };
  }

  let descriptor: AllowedFileDescriptor | undefined = ext
    ? ALLOWED_BY_EXTENSION[ext]
    : undefined;

  if (!descriptor && rawMime) {
    const inferredExt = MIME_TO_DEFAULT_EXTENSION[rawMime];
    if (inferredExt) {
      descriptor = ALLOWED_BY_EXTENSION[inferredExt];
    }
  }

  if (!descriptor) {
    return {
      valid: false,
      error:
        'Format non pris en charge. Formats acceptés : photos, vidéos, audio, PDF, Word, Excel, PowerPoint, TXT, CSV, MD ou ZIP.',
    };
  }

  // Handle voice recordings saved as audio/webm, video/webm, audio/x-matroska, audio/mp4, or audio/ogg
  let resolvedKind: ChatMediaKind = options?.forceVoice ? 'voice' : descriptor.kind;
  let canonicalMime = descriptor.canonicalMime;
  if (options?.forceVoice) {
    if (
      rawMime === 'audio/webm' ||
      rawMime === 'video/webm' ||
      rawMime === 'audio/x-matroska' ||
      ext === 'webm'
    ) {
      canonicalMime = 'audio/webm';
    } else if (
      rawMime === 'audio/mp4' ||
      rawMime === 'video/mp4' ||
      rawMime === 'audio/x-m4a' ||
      rawMime === 'audio/m4a' ||
      ext === 'mp4' ||
      ext === 'm4a'
    ) {
      canonicalMime = 'audio/mp4';
    } else if (
      rawMime === 'audio/ogg' ||
      rawMime === 'application/ogg' ||
      rawMime === 'audio/opus' ||
      ext === 'ogg' ||
      ext === 'opus'
    ) {
      canonicalMime = 'audio/ogg';
    } else if (rawMime === 'audio/3gpp' || rawMime === 'video/3gpp' || ext === '3gp') {
      canonicalMime = 'audio/3gpp';
    } else if (rawMime === 'audio/aac' || rawMime === 'audio/x-aac' || ext === 'aac') {
      canonicalMime = 'audio/aac';
    }
  } else if (rawMime && descriptor.acceptedMimes.includes(rawMime)) {
    // Preserve audio/webm if file claims audio/webm
    if (rawMime === 'audio/webm') {
      canonicalMime = 'audio/webm';
      resolvedKind = 'voice';
    } else if (rawMime === 'audio/3gpp') {
      canonicalMime = 'audio/3gpp';
      resolvedKind = 'voice';
    } else if (rawMime === 'audio/mp4') {
      canonicalMime = 'audio/mp4';
      resolvedKind = 'voice';
    }
  } else if (rawMime && !descriptor.acceptedMimes.includes(rawMime) && rawMime !== 'application/octet-stream') {
    return {
      valid: false,
      error: `Le type MIME (${rawMime}) ne correspond pas à l’extension .${descriptor.extension}.`,
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'Le fichier sélectionné est vide.',
    };
  }

  const effectiveMax = options?.forceVoice ? MAX_VOICE_BYTES : descriptor.maxBytes;
  if (file.size > effectiveMax) {
    return {
      valid: false,
      error: `Fichier trop volumineux (${formatFileSize(file.size)}). Limite : ${formatFileSize(effectiveMax)}.`,
    };
  }

  const messageType: 'audio' | 'image' | 'video' | 'file' =
    resolvedKind === 'voice'
      ? 'audio'
      : resolvedKind === 'image'
      ? 'image'
      : resolvedKind === 'video'
      ? 'video'
      : 'file';

  return {
    valid: true,
    kind: resolvedKind,
    extension: descriptor.extension,
    mimeType: canonicalMime,
    messageType,
    originalFilename,
    byteSize: file.size,
  };
}

export function detectMediaExtensionFromMagicBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 4) return null;
  if (bytesMatchPrefix(bytes, [0xff, 0xd8, 0xff])) return 'jpg';
  if (bytesMatchPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (bytesMatchPrefix(bytes, [0x47, 0x49, 0x46, 0x38])) return 'gif';
  if (bytesMatchPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) && readAsciiSlice(bytes, 8, 4) === 'WEBP') {
    return 'webp';
  }
  if (bytesMatchPrefix(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return 'webm';

  const box = readAsciiSlice(bytes, 4, 4);
  if (box === 'ftyp') {
    const brand = readAsciiSlice(bytes, 8, 4).toLowerCase();
    if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx') return 'heic';
    if (brand === 'mif1' || brand === 'msf1' || brand === 'heif') return 'heif';
    if (brand === 'avif') return 'avif';
    if (brand === 'qt  ') return 'mov';
    if (brand.startsWith('3gp') || brand.startsWith('3g2')) return '3gp';
    return 'mp4';
  }
  if (box === 'moov' || box === 'wide' || box === 'mdat' || box === 'free') {
    return 'mov';
  }
  return null;
}

export interface SafeFileReadResult {
  buffer?: ArrayBuffer;
  errorCode?: 'empty_file' | 'file_inaccessible' | 'read_failed';
  error?: string;
}

function readViaFileReader(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('FileReader unavailable'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('FileReader returned non-ArrayBuffer result'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('FileReader failed'));
    };
    reader.onabort = () => {
      reject(new Error('FileReader aborted'));
    };
    reader.readAsArrayBuffer(blob);
  });
}

function classifyFileReadError(err: unknown): {
  errorCode: 'file_inaccessible' | 'read_failed';
  error: string;
} {
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name ?? '')
      : '';
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';
  const lower = `${name} ${msg}`.toLowerCase();

  if (
    lower.includes('notreadable') ||
    lower.includes('notfound') ||
    lower.includes('security') ||
    lower.includes('permission') ||
    lower.includes('content://')
  ) {
    return {
      errorCode: 'file_inaccessible',
      error:
        'Fichier inaccessible sur cet appareil (permission expirée ou fichier distant). Sélectionne-le à nouveau depuis ta galerie.',
    };
  }
  return {
    errorCode: 'read_failed',
    error:
      'Échec de lecture du fichier sur cet appareil. Vérifie qu’il est bien téléchargé localement puis réessaie.',
  };
}

export async function readFileAsArrayBufferSafe(file: Blob): Promise<SafeFileReadResult> {
  let lastErr: unknown = null;

  if (typeof file.arrayBuffer === 'function') {
    try {
      const buf = await file.arrayBuffer();
      if (buf && buf.byteLength > 0) {
        return { buffer: buf };
      }
      if (buf && buf.byteLength === 0) {
        return { errorCode: 'empty_file', error: 'Le fichier sélectionné est vide (0 octet).' };
      }
    } catch (err) {
      lastErr = err;
      if (typeof console !== 'undefined') {
        console.warn('[QUID IBI Media] arrayBuffer() failed, attempting FileReader fallback:', err);
      }
    }
  }

  if (typeof FileReader !== 'undefined') {
    try {
      const buf = await readViaFileReader(file);
      if (buf && buf.byteLength > 0) {
        return { buffer: buf };
      }
      if (buf && buf.byteLength === 0) {
        return { errorCode: 'empty_file', error: 'Le fichier sélectionné est vide (0 octet).' };
      }
    } catch (err) {
      lastErr = err;
      if (typeof console !== 'undefined') {
        console.warn('[QUID IBI Media] FileReader fallback failed, attempting Response fallback:', err);
      }
    }
  }

  if (typeof Response !== 'undefined') {
    try {
      const buf = await new Response(file).arrayBuffer();
      if (buf && buf.byteLength > 0) {
        return { buffer: buf };
      }
      if (buf && buf.byteLength === 0) {
        return { errorCode: 'empty_file', error: 'Le fichier sélectionné est vide (0 octet).' };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  if (typeof console !== 'undefined' && lastErr) {
    console.error('[QUID IBI Media] All local file read methods failed:', lastErr);
  }
  return classifyFileReadError(lastErr);
}

export async function validateChatAttachmentFile(
  file: File | Blob,
  options?: { name?: string; forceVoice?: boolean; prebufferedBytes?: ArrayBuffer }
): Promise<ChatFileValidationResult & { buffer?: ArrayBuffer }> {
  const fileName =
    options?.name ?? (file instanceof File ? file.name : undefined) ?? 'media';
  const extFromName = getFileExtension(fileName);
  const rawMime = stripMimeParameters(file.type);

  // Immediately read bytes safely when prebufferedBytes isn't provided, or when MIME/extension is missing (common for Android content:// picks)
  let buffer: ArrayBuffer | undefined = options?.prebufferedBytes;
  if (!buffer) {
    const readRes = await readFileAsArrayBufferSafe(file);
    if (!readRes.buffer) {
      return {
        valid: false,
        error:
          readRes.error ??
          'Échec de lecture du fichier sur cet appareil. Réessaie en sélectionnant à nouveau le fichier.',
      };
    }
    buffer = readRes.buffer;
  }

  if (buffer.byteLength <= 0) {
    return { valid: false, error: 'Le fichier sélectionné est vide (0 octet).' };
  }

  const headBytes = new Uint8Array(buffer.slice(0, Math.min(4096, buffer.byteLength)));

  // Infer extension from magic bytes when Android gallery/picker omits filename extension & MIME type
  let resolvedFileName = fileName;
  let resolvedMime = file.type;
  if (!extFromName && (!rawMime || rawMime === 'application/octet-stream')) {
    const detectedExt = detectMediaExtensionFromMagicBytes(headBytes);
    if (detectedExt) {
      resolvedFileName = `${fileName}.${detectedExt}`;
      resolvedMime = ALLOWED_BY_EXTENSION[detectedExt]?.canonicalMime ?? resolvedMime;
    }
  }

  const effectiveSize =
    Number.isFinite(file.size) && file.size > 0 ? file.size : buffer.byteLength;

  const metaCheck = validateChatAttachmentMetadata(
    {
      name: resolvedFileName,
      type: resolvedMime,
      size: effectiveSize,
    },
    { forceVoice: options?.forceVoice }
  );

  if (!metaCheck.valid || !metaCheck.extension) {
    return metaCheck;
  }

  const descriptor = ALLOWED_BY_EXTENSION[metaCheck.extension];
  if (!descriptor) {
    return { valid: false, error: 'Format non pris en charge.' };
  }

  const magic = verifyMagicBytesForDescriptor(headBytes, descriptor);
  if (!magic.valid) {
    return {
      valid: false,
      error: magic.reason ?? 'Signature du fichier invalide ou fichier potentiellement dangereux.',
    };
  }

  return {
    ...metaCheck,
    byteSize: buffer.byteLength,
    buffer,
  };
}

export interface RecorderCodecChoice {
  recorderMimeType: string;
  storageMimeType: string;
  extension: string;
}

const VOICE_CODEC_CANDIDATES: RecorderCodecChoice[] = [
  {
    recorderMimeType: 'audio/webm;codecs=opus',
    storageMimeType: 'audio/webm',
    extension: 'webm',
  },
  {
    recorderMimeType: 'audio/mp4;codecs=mp4a.40.2',
    storageMimeType: 'audio/mp4',
    extension: 'm4a',
  },
  {
    recorderMimeType: 'audio/mp4',
    storageMimeType: 'audio/mp4',
    extension: 'm4a',
  },
  {
    recorderMimeType: 'audio/ogg;codecs=opus',
    storageMimeType: 'audio/ogg',
    extension: 'ogg',
  },
  {
    recorderMimeType: 'audio/webm',
    storageMimeType: 'audio/webm',
    extension: 'webm',
  },
  {
    recorderMimeType: 'audio/aac',
    storageMimeType: 'audio/aac',
    extension: 'aac',
  },
  {
    recorderMimeType: 'audio/3gpp',
    storageMimeType: 'audio/3gpp',
    extension: '3gp',
  },
];

export function selectSupportedVoiceRecorderMimeType(
  isTypeSupported?: (mime: string) => boolean
): RecorderCodecChoice | null {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : undefined);

  if (!checker) return null;

  for (const candidate of VOICE_CODEC_CANDIDATES) {
    try {
      if (checker(candidate.recorderMimeType)) {
        return candidate;
      }
    } catch {
      // Ignore browser quirks throwing inside isTypeSupported
    }
  }
  return null;
}

export function resolveVoiceExtensionAndMime(
  recorderMimeType?: string | null,
  selectedCodec?: RecorderCodecChoice | null
): { extension: string; storageMimeType: string } {
  const clean = stripMimeParameters(recorderMimeType);
  if (clean.includes('ogg') || clean.includes('opus')) {
    if (!clean.includes('webm') && !clean.includes('matroska')) {
      return { extension: 'ogg', storageMimeType: 'audio/ogg' };
    }
  }
  if (clean.includes('mp4') || clean.includes('m4a')) {
    return { extension: 'm4a', storageMimeType: 'audio/mp4' };
  }
  if (clean.includes('aac')) {
    return { extension: 'aac', storageMimeType: 'audio/aac' };
  }
  if (clean.includes('3gp')) {
    return { extension: '3gp', storageMimeType: 'audio/3gpp' };
  }
  if (clean.includes('webm') || clean.includes('matroska')) {
    return { extension: 'webm', storageMimeType: 'audio/webm' };
  }
  if (clean.includes('wav')) {
    return { extension: 'wav', storageMimeType: 'audio/wav' };
  }
  if (clean.includes('mpeg') || clean.includes('mp3')) {
    return { extension: 'mp3', storageMimeType: 'audio/mpeg' };
  }
  if (selectedCodec) {
    return {
      extension: selectedCodec.extension,
      storageMimeType: selectedCodec.storageMimeType,
    };
  }
  return { extension: 'webm', storageMimeType: 'audio/webm' };
}

export function inferAttachmentKindFromMetadata(params: {
  mimeType?: string | null;
  fileName?: string | null;
  messageType?: string | null;
}): ChatMediaKind {
  const mime = stripMimeParameters(params.mimeType);
  const ext = getFileExtension(params.fileName);
  const msgType = (params.messageType ?? '').toLowerCase();

  if (msgType === 'voice' || msgType === 'audio' || mime.startsWith('audio/')) {
    return 'voice';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (msgType === 'image' || mime.startsWith('image/')) {
    return 'image';
  }
  if (msgType === 'video' || mime.startsWith('video/')) {
    return 'video';
  }
  if (ext && ALLOWED_BY_EXTENSION[ext]) {
    return ALLOWED_BY_EXTENSION[ext].kind;
  }
  return 'file';
}

export function computeWaveformPeaks(samples: number[], barCount = 20): number[] {
  if (barCount <= 0) return [];
  if (samples.length === 0) {
    return Array.from({ length: barCount }, () => 28);
  }
  const result: number[] = [];
  const step = Math.max(1, samples.length / barCount);
  for (let i = 0; i < barCount; i++) {
    const start = Math.floor(i * step);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * step)));
    let maxAmp = 0;
    for (let j = start; j < end; j++) {
      maxAmp = Math.max(maxAmp, Math.abs(samples[j]));
    }
    const clamped = Math.max(18, Math.min(100, Math.round(maxAmp)));
    result.push(clamped);
  }
  return result;
}

export type VoiceComposerPhase = 'idle' | 'recording' | 'preparing_voice' | 'voice_preview';

export function resolveVoiceComposerPhase(state: {
  isRecording: boolean;
  isPreparingVoice: boolean;
  hasVoiceDraft: boolean;
}): VoiceComposerPhase {
  if (state.isRecording) return 'recording';
  if (state.isPreparingVoice) return 'preparing_voice';
  if (state.hasVoiceDraft) return 'voice_preview';
  return 'idle';
}

