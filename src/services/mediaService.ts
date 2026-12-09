import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  buildChatMediaStoragePath,
  computeWaveformPeaks,
  getFileExtension,
  inferAttachmentKindFromMetadata,
  validateChatAttachmentFile,
  type ChatMediaKind,
} from '../utils/mediaValidation';

export const CHAT_MEDIA_BUCKET = 'quiibi-chat-media';
export const CHAT_MEDIA_SIGNED_TTL_SEC = 3600;

export interface ChatMediaMetadataProbe {
  durationMs?: number;
  width?: number;
  height?: number;
  waveform?: number[];
}

export interface UploadedChatMediaResult {
  ok: boolean;
  storagePath?: string;
  mimeType?: string;
  originalFilename?: string;
  byteSize?: number;
  extension?: string;
  kind?: ChatMediaKind;
  messageType?: 'audio' | 'image' | 'video' | 'file';
  durationMs?: number;
  width?: number;
  height?: number;
  signedUrl?: string | null;
  error?: string;
}

type MediaClient = NonNullable<typeof supabase>;

export function formatChatMediaStorageError(
  err: unknown,
  fallbackPrefix = 'Échec de l’envoi du média'
): string {
  if (!err || typeof err !== 'object') {
    return `${fallbackPrefix} : erreur inattendue.`;
  }

  const record = err as {
    message?: unknown;
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    originalError?: unknown;
  };
  const message = typeof record.message === 'string' ? record.message.trim() : '';
  const statusRaw = record.statusCode ?? record.status;
  const statusNum =
    typeof statusRaw === 'number'
      ? statusRaw
      : typeof statusRaw === 'string'
      ? Number.parseInt(statusRaw, 10)
      : NaN;
  const code = typeof record.code === 'string' ? record.code : '';
  const lowerMsg = message.toLowerCase();

  if (statusNum === 401 || lowerMsg.includes('jwt') || lowerMsg.includes('unauthorized')) {
    return 'Session expirée ou non authentifiée (HTTP 401). Reconnecte-toi puis réessaie.';
  }
  if (
    statusNum === 403 ||
    code === 'AccessDenied' ||
    lowerMsg.includes('row-level security') ||
    lowerMsg.includes('permission')
  ) {
    return `Accès Storage refusé par la sécurité Supabase (${statusNum || 403}) : ${
      message || 'vérifie les permissions du bucket quiibi-chat-media'
    }.`;
  }
  if (statusNum === 404 || code === 'NoSuchBucket' || lowerMsg.includes('bucket not found')) {
    return 'Bucket Storage privé « quiibi-chat-media » introuvable (HTTP 404).';
  }
  if (
    statusNum === 413 ||
    lowerMsg.includes('exceeded the maximum allowed size') ||
    lowerMsg.includes('payload too large')
  ) {
    return 'Fichier trop volumineux pour le bucket « quiibi-chat-media » (HTTP 413).';
  }
  if (statusNum === 415 || lowerMsg.includes('mime type')) {
    return `Format de fichier refusé par le bucket Storage (${message || 'HTTP 415'}).`;
  }

  const isNetworkFailure =
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('networkerror') ||
    lowerMsg.includes('load failed') ||
    lowerMsg.includes('aborterror') ||
    record.originalError instanceof TypeError;

  if (isNetworkFailure && !Number.isFinite(statusNum)) {
    return 'Connexion au serveur Storage impossible. Vérifie ton réseau et réessaie.';
  }

  if (Number.isFinite(statusNum)) {
    return `${fallbackPrefix} (HTTP ${statusNum}) : ${message || 'erreur serveur'}`;
  }

  return `${fallbackPrefix} : ${message || 'erreur inconnue.'}`;
}

async function ensureActiveAuthenticatedSession(
  authClient: Pick<MediaClient['auth'], 'getSession' | 'refreshSession'>,
  expectedUserId: string
): Promise<{ ok: true; session: Session } | { ok: false; error: string }> {
  try {
    const { data, error } = await authClient.getSession();
    let session = data.session;

    const nowSec = Math.floor(Date.now() / 1000);
    const isNearExpiry =
      session?.expires_at !== undefined && session.expires_at <= nowSec + 30;

    if (error || !session || !session.access_token || isNearExpiry) {
      const refreshed = await authClient.refreshSession();
      if (refreshed.error || !refreshed.data.session?.access_token) {
        return {
          ok: false,
          error: 'Session authentifiée absente ou expirée. Reconnecte-toi puis réessaie.',
        };
      }
      session = refreshed.data.session;
    }

    if (!session.user?.id || session.user.id !== expectedUserId) {
      return {
        ok: false,
        error: 'Action refusée : le compte actif ne correspond pas à l’expéditeur.',
      };
    }

    return { ok: true, session };
  } catch {
    return {
      ok: false,
      error: 'Impossible de vérifier ta session authentifiée avant l’envoi.',
    };
  }
}

export async function probeBrowserMediaMetadata(
  blob: Blob,
  kindHint: ChatMediaKind
): Promise<ChatMediaMetadataProbe> {
  if (typeof window === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return {};
  }

  if (kindHint === 'image') {
    return new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(blob);
      const img = new window.Image();
      const timeout = window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
        resolve({});
      }, 3000);

      img.onload = () => {
        window.clearTimeout(timeout);
        const width = img.naturalWidth || undefined;
        const height = img.naturalHeight || undefined;
        URL.revokeObjectURL(objectUrl);
        resolve({ width, height });
      };
      img.onerror = () => {
        window.clearTimeout(timeout);
        URL.revokeObjectURL(objectUrl);
        resolve({});
      };
      img.src = objectUrl;
    });
  }

  if (kindHint === 'video') {
    return new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(blob);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      const timeout = window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
        resolve({});
      }, 4000);

      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        const durationMs =
          Number.isFinite(video.duration) && video.duration > 0
            ? Math.round(video.duration * 1000)
            : undefined;
        const width = video.videoWidth || undefined;
        const height = video.videoHeight || undefined;
        URL.revokeObjectURL(objectUrl);
        resolve({ durationMs, width, height });
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        URL.revokeObjectURL(objectUrl);
        resolve({});
      };
      video.src = objectUrl;
    });
  }

  if (kindHint === 'voice') {
    const durationPromise = new Promise<number | undefined>((resolve) => {
      const objectUrl = URL.createObjectURL(blob);
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      let settled = false;
      const finish = (dur?: number) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        URL.revokeObjectURL(objectUrl);
        resolve(dur);
      };
      const timeout = window.setTimeout(() => {
        finish(undefined);
      }, 900);

      audio.onloadedmetadata = () => {
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.round(audio.duration * 1000)
            : undefined;
        if (dur !== undefined) {
          finish(dur);
        }
      };
      audio.ondurationchange = () => {
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.round(audio.duration * 1000)
            : undefined;
        if (dur !== undefined) {
          finish(dur);
        }
      };
      audio.onerror = () => {
        finish(undefined);
      };
      audio.src = objectUrl;
    });

    let waveform: number[] | undefined;
    let decodedDurationMs: number | undefined;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        try {
          const arr = await blob.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr.slice(0));
          if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
            decodedDurationMs = Math.round(decoded.duration * 1000);
          }
          const channel = decoded.getChannelData(0);
          const step = Math.max(1, Math.floor(channel.length / 80));
          const sampled: number[] = [];
          for (let i = 0; i < channel.length; i += step) {
            sampled.push(Math.min(100, Math.round(Math.abs(channel[i]) * 180)));
          }
          waveform = computeWaveformPeaks(sampled, 20);
        } finally {
          await ctx.close().catch(() => {});
        }
      }
    } catch {
      waveform = undefined;
    }

    const domDurationMs = await durationPromise;
    return { durationMs: domDurationMs ?? decodedDurationMs, waveform };
  }

  return {};
}

export function isValidChatMediaPath(storagePath?: string | null): storagePath is string {
  if (!storagePath || typeof storagePath !== 'string') return false;
  if (storagePath.includes('..') || !storagePath.includes('/')) return false;
  return true;
}

export async function createSignedChatMediaUrl(
  storagePath?: string | null,
  expiresInSec = CHAT_MEDIA_SIGNED_TTL_SEC,
  deps?: { client?: MediaClient | null }
): Promise<string | null> {
  const client = deps && 'client' in deps ? deps.client : supabase;
  if (!client || !isValidChatMediaPath(storagePath)) {
    return null;
  }
  try {
    const { data, error } = await client.storage
      .from(CHAT_MEDIA_BUCKET)
      .createSignedUrl(storagePath, expiresInSec);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function createSignedChatMediaUrls(
  storagePaths: string[],
  expiresInSec = CHAT_MEDIA_SIGNED_TTL_SEC,
  deps?: { client?: MediaClient | null }
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const client = deps && 'client' in deps ? deps.client : supabase;
  const uniquePaths = Array.from(new Set(storagePaths.filter(isValidChatMediaPath)));

  if (!client || uniquePaths.length === 0) {
    return result;
  }

  try {
    const storageBucket = client.storage.from(CHAT_MEDIA_BUCKET);
    if (typeof storageBucket.createSignedUrls === 'function') {
      const { data, error } = await storageBucket.createSignedUrls(uniquePaths, expiresInSec);
      if (!error && Array.isArray(data)) {
        for (const item of data) {
          if (item?.path && item?.signedUrl) {
            result.set(item.path, item.signedUrl);
          }
        }
        return result;
      }
    }
  } catch {
    // Fall back to individual signing below
  }

  await Promise.all(
    uniquePaths.map(async (path) => {
      const signed = await createSignedChatMediaUrl(path, expiresInSec, { client });
      if (signed) {
        result.set(path, signed);
      }
    })
  );

  return result;
}

export async function removeChatMediaObject(
  storagePath: string,
  deps?: { client?: MediaClient | null }
): Promise<{ ok: boolean }> {
  const client = deps && 'client' in deps ? deps.client : supabase;
  if (!client || !isValidChatMediaPath(storagePath)) {
    return { ok: false };
  }
  try {
    const { error } = await client.storage.from(CHAT_MEDIA_BUCKET).remove([storagePath]);
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export async function uploadChatMedia(
  params: {
    conversationId: string;
    senderId: string;
    clientMessageId: string;
    file: File | Blob;
    originalFilename: string;
    forceVoice?: boolean;
    prebufferedBytes?: ArrayBuffer;
    durationMs?: number;
    width?: number;
    height?: number;
    onProgress?: (percent: number) => void;
  },
  deps?: {
    client?: MediaClient | null;
    signUrl?: (path: string) => Promise<string | null>;
  }
): Promise<UploadedChatMediaResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Connexion Internet requise pour envoyer une pièce jointe.',
    };
  }

  const client = deps && 'client' in deps ? deps.client : supabase;
  if (!client) {
    return { ok: false, error: 'Client Supabase indisponible.' };
  }

  params.onProgress?.(10);

  const check = await validateChatAttachmentFile(params.file, {
    name: params.originalFilename,
    forceVoice: params.forceVoice,
    prebufferedBytes: params.prebufferedBytes,
  });

  if (
    !check.valid ||
    !check.buffer ||
    !check.mimeType ||
    !check.extension ||
    !check.kind ||
    !check.messageType
  ) {
    return {
      ok: false,
      error: check.error ?? 'Fichier invalide ou non autorisé.',
    };
  }

  params.onProgress?.(25);

  const sessionCheck = await ensureActiveAuthenticatedSession(client.auth, params.senderId);
  if (!sessionCheck.ok) {
    return { ok: false, error: sessionCheck.error };
  }

  const authenticatedUserId = sessionCheck.session.user.id;
  const storagePath = buildChatMediaStoragePath({
    conversationId: params.conversationId,
    senderId: authenticatedUserId,
    clientMessageId: params.clientMessageId,
    fileName: params.originalFilename,
    fallbackExtension: check.extension,
  });

  if (!isValidChatMediaPath(storagePath)) {
    return { ok: false, error: 'Chemin de stockage invalide.' };
  }

  params.onProgress?.(45);

  let uploadError: unknown = null;
  try {
    const res = await client.storage
      .from(CHAT_MEDIA_BUCKET)
      .upload(storagePath, check.buffer, {
        cacheControl: '3600',
        contentType: check.mimeType,
        upsert: false,
      });
    uploadError = res.error;
  } catch (err) {
    uploadError = err;
  }

  if (uploadError) {
    const errRecord = uploadError as { status?: unknown; statusCode?: unknown; message?: unknown };
    const statusRaw = String(errRecord.statusCode ?? errRecord.status ?? '');
    const msgLower = String(errRecord.message ?? '').toLowerCase();
    const isAlreadyUploadedSameClientMsg =
      statusRaw === '409' ||
      msgLower.includes('already exists') ||
      msgLower.includes('duplicate');

    if (isAlreadyUploadedSameClientMsg) {
      const signFnRetry =
        deps?.signUrl ??
        ((p: string) => createSignedChatMediaUrl(p, CHAT_MEDIA_SIGNED_TTL_SEC, { client }));
      const existingSignedUrl = await signFnRetry(storagePath);
      if (existingSignedUrl) {
        params.onProgress?.(75);
        return {
          ok: true,
          storagePath,
          mimeType: check.mimeType,
          originalFilename: check.originalFilename ?? params.originalFilename,
          byteSize: check.byteSize ?? check.buffer.byteLength,
          extension: check.extension || getFileExtension(params.originalFilename),
          kind: check.kind,
          messageType: check.messageType,
          durationMs: params.durationMs,
          width: params.width,
          height: params.height,
          signedUrl: existingSignedUrl,
        };
      }
    }

    return {
      ok: false,
      error: formatChatMediaStorageError(uploadError),
    };
  }

  params.onProgress?.(75);

  const signFn =
    deps?.signUrl ??
    ((p: string) => createSignedChatMediaUrl(p, CHAT_MEDIA_SIGNED_TTL_SEC, { client }));
  const signedUrl = await signFn(storagePath);

  return {
    ok: true,
    storagePath,
    mimeType: check.mimeType,
    originalFilename: check.originalFilename ?? params.originalFilename,
    byteSize: check.byteSize ?? check.buffer.byteLength,
    extension: check.extension || getFileExtension(params.originalFilename),
    kind: check.kind,
    messageType: check.messageType,
    durationMs: params.durationMs,
    width: params.width,
    height: params.height,
    signedUrl,
  };
}

export function mapDatabaseAttachmentRow(
  row: Record<string, unknown>,
  signedUrl?: string | null,
  messageType?: string | null
) {
  const storagePath = typeof row.storage_path === 'string' ? row.storage_path : undefined;
  const mimeType = typeof row.mime_type === 'string' ? row.mime_type : undefined;
  const rawOriginal =
    typeof row.original_filename === 'string' && row.original_filename.trim()
      ? row.original_filename.trim()
      : storagePath
      ? storagePath.split('/').pop() ?? 'piece_jointe'
      : 'piece_jointe';
  const extension = getFileExtension(rawOriginal);
  const kind = inferAttachmentKindFromMetadata({
    mimeType,
    fileName: rawOriginal,
    messageType,
  });
  const byteSize =
    typeof row.byte_size === 'number' && Number.isFinite(row.byte_size)
      ? row.byte_size
      : undefined;
  const durationMs =
    typeof row.duration_ms === 'number' && Number.isFinite(row.duration_ms)
      ? row.duration_ms
      : undefined;
  const durationSec =
    durationMs !== undefined ? Math.max(1, Math.round(durationMs / 1000)) : undefined;
  const width =
    typeof row.width === 'number' && Number.isFinite(row.width) ? row.width : undefined;
  const height =
    typeof row.height === 'number' && Number.isFinite(row.height) ? row.height : undefined;

  return {
    id: String(row.id ?? storagePath ?? 'att'),
    messageId: typeof row.message_id === 'string' ? row.message_id : undefined,
    type: kind,
    title: rawOriginal,
    storagePath,
    mimeType,
    originalFilename: rawOriginal,
    extension,
    byteSize,
    durationMs,
    durationSec,
    width,
    height,
    signedUrl: signedUrl ?? null,
  };
}
