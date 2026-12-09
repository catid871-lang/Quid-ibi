import { supabase } from '../lib/supabase';
import type {
  StatusAudience,
  StatusItem,
  StatusViewVisibility,
  StatusViewerEntry,
} from '../types/quidibi';
import { isUuid } from '../utils/quidibiLogic';
import { CHAT_MEDIA_BUCKET, isValidChatMediaPath } from './mediaService';
import { validateChatAttachmentFile } from '../utils/mediaValidation';

export const STATUS_MEDIA_BUCKET = 'quiibi-status-media';
export const STATUS_MEDIA_SIGNED_TTL_SEC = 86400; // 24 heures
export const STATUS_MAX_MEDIA_BYTES = 50 * 1024 * 1024; // 50 MiB (limite du bucket)
export const STATUS_ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
]);

export type StatusMediaSignErrorCode =
  | 'invalid_path'
  | 'not_found'
  | 'permission_denied'
  | 'unauthorized'
  | 'invalid_url'
  | 'storage_error';

export interface SignedStatusMediaResult {
  signedUrl: string | null;
  error?: string;
  errorCode?: StatusMediaSignErrorCode;
}

export interface StatusMediaValidationResult {
  valid: boolean;
  buffer?: ArrayBuffer;
  mimeType?: string;
  extension?: string;
  originalFilename?: string;
  byteSize?: number;
  convertedFrom?: string;
  error?: string;
}

export interface StatusRow {
  id: string;
  user_id: string;
  status_type: 'text' | 'image' | 'video';
  text_content: string | null;
  background_token: StatusItem['backgroundToken'];
  storage_path: string | null;
  audience: StatusAudience;
  allowed_user_ids: string[] | null;
  views_visibility?: StatusViewVisibility | null;
  public_view_count?: number | null;
  created_at: string;
  expires_at: string;
}

export interface StatusViewRow {
  status_id: string;
  viewer_id: string;
  viewed_at: string;
}

export interface CreateStatusParams {
  authorId: string;
  kind: 'text' | 'photo' | 'video';
  text: string;
  caption?: string;
  backgroundToken: StatusItem['backgroundToken'];
  audience: StatusAudience;
  excludedUserIds: string[];
  allowedUserIds: string[];
  viewsVisibility?: StatusViewVisibility;
  file?: File | Blob | null;
  prebufferedBytes?: ArrayBuffer;
  originalFilename?: string;
}

type ClientType = NonNullable<typeof supabase>;

export type ImageToJpegConverter = (
  buffer: ArrayBuffer,
  mimeType: string
) => Promise<ArrayBuffer | null>;

export function generateStatusId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function isUsableSignedUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed === 'null' || trimmed === 'undefined') return false;
  return /^https?:\/\/\S+/i.test(trimmed) || trimmed.startsWith('/');
}

export function formatStatusStorageError(err: unknown): string {
  if (!err || typeof err !== 'object') {
    return 'Échec de téléversement Storage.';
  }
  const record = err as {
    message?: unknown;
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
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
  const lower = message.toLowerCase();

  if (statusNum === 401 || lower.includes('jwt') || lower.includes('unauthorized')) {
    return 'Session expirée ou non authentifiée (HTTP 401). Reconnecte-toi puis réessaie.';
  }
  if (
    statusNum === 403 ||
    code === 'AccessDenied' ||
    lower.includes('row-level security') ||
    lower.includes('permission')
  ) {
    return `Échec de téléversement Storage : accès refusé (${statusNum || 403}).`;
  }
  if (statusNum === 404 || code === 'NoSuchBucket' || lower.includes('bucket not found')) {
    return `Échec de téléversement Storage : bucket privé « ${STATUS_MEDIA_BUCKET} » introuvable (HTTP 404).`;
  }
  if (
    statusNum === 413 ||
    lower.includes('exceeded the maximum allowed size') ||
    lower.includes('payload too large')
  ) {
    return 'Fichier trop volumineux pour le stockage des statuts (HTTP 413).';
  }
  if (statusNum === 415 || lower.includes('mime type')) {
    return `Format non pris en charge par le serveur Storage (${message || 'HTTP 415'}).`;
  }

  return `Échec de téléversement Storage : ${message || 'erreur réseau ou serveur.'}`;
}

export function classifyStatusMediaSignError(err: unknown): {
  errorCode: StatusMediaSignErrorCode;
  error: string;
} {
  if (!err) {
    return {
      errorCode: 'storage_error',
      error: 'Impossible de générer l’URL signée du média.',
    };
  }

  const message =
    typeof err === 'string'
      ? err.trim()
      : typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
      ? ((err as { message: string }).message).trim()
      : '';
  const statusRaw =
    typeof err === 'object' && err
      ? (err as { statusCode?: unknown; status?: unknown }).statusCode ??
        (err as { status?: unknown }).status
      : undefined;
  const statusNum =
    typeof statusRaw === 'number'
      ? statusRaw
      : typeof statusRaw === 'string'
      ? Number.parseInt(statusRaw, 10)
      : NaN;
  const code =
    typeof err === 'object' && err && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const lower = `${code} ${message}`.toLowerCase();

  if (statusNum === 401 || lower.includes('jwt') || lower.includes('unauthorized')) {
    return {
      errorCode: 'unauthorized',
      error: 'Session expirée ou non authentifiée pour afficher ce média (HTTP 401).',
    };
  }
  if (
    statusNum === 403 ||
    lower.includes('accessdenied') ||
    lower.includes('row-level security') ||
    lower.includes('permission') ||
    lower.includes('forbidden') ||
    lower.includes('not authorized')
  ) {
    return {
      errorCode: 'permission_denied',
      error: 'Accès refusé au média dans le stockage privé (RLS / permissions).',
    };
  }
  if (
    statusNum === 404 ||
    lower.includes('nosuchkey') ||
    lower.includes('object not found') ||
    lower.includes('not found')
  ) {
    return {
      errorCode: 'not_found',
      error: 'Fichier média introuvable dans le stockage privé (Object not found).',
    };
  }

  return {
    errorCode: 'storage_error',
    error: message
      ? `Erreur Storage lors de la lecture du média : ${message}`
      : 'Impossible de générer l’URL signée du média.',
  };
}

async function defaultConvertImageBufferToJpeg(
  buffer: ArrayBuffer,
  mimeType: string
): Promise<ArrayBuffer | null> {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }

  const blob = new Blob([buffer], { type: mimeType });

  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, bitmap.width);
        canvas.height = Math.max(1, bitmap.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0);
        const outBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', 0.92)
        );
        if (!outBlob || outBlob.size === 0) return null;
        return await outBlob.arrayBuffer();
      } finally {
        bitmap.close();
      }
    }
  } catch {
    // Fallback to HTMLImageElement below
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, img.naturalWidth || img.width);
    canvas.height = Math.max(1, img.naturalHeight || img.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (!outBlob || outBlob.size === 0) return null;
    return await outBlob.arrayBuffer();
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function validateAndPrepareStatusMedia(
  file: File | Blob,
  statusKind: 'photo' | 'video',
  options?: {
    name?: string;
    prebufferedBytes?: ArrayBuffer;
    convertImage?: ImageToJpegConverter;
  }
): Promise<StatusMediaValidationResult> {
  const check = await validateChatAttachmentFile(file, {
    name: options?.name,
    prebufferedBytes: options?.prebufferedBytes,
  });

  if (!check.valid || !check.buffer || !check.mimeType) {
    return {
      valid: false,
      error: check.error || 'Format non pris en charge pour un statut.',
    };
  }

  if (
    (statusKind === 'photo' && check.kind !== 'image') ||
    (statusKind === 'video' && check.kind !== 'video')
  ) {
    return {
      valid: false,
      error:
        statusKind === 'photo'
          ? 'Format non pris en charge : sélectionne une image (JPEG, PNG ou WebP).'
          : 'Format non pris en charge : sélectionne une vidéo MP4 (video/mp4).',
    };
  }

  const byteSize = check.byteSize ?? check.buffer.byteLength;
  if (byteSize > STATUS_MAX_MEDIA_BYTES) {
    return {
      valid: false,
      error: 'Fichier trop volumineux : la limite pour un statut est de 50 Mo.',
    };
  }

  if (STATUS_ALLOWED_MIMES.has(check.mimeType)) {
    return {
      valid: true,
      buffer: check.buffer,
      mimeType: check.mimeType,
      extension: check.extension || (statusKind === 'photo' ? 'jpg' : 'mp4'),
      originalFilename: check.originalFilename,
      byteSize,
    };
  }

  if (statusKind === 'photo' && check.kind === 'image') {
    const converter = options?.convertImage ?? defaultConvertImageBufferToJpeg;
    try {
      const converted = await converter(check.buffer, check.mimeType);
      if (converted && converted.byteLength > 0 && converted.byteLength <= STATUS_MAX_MEDIA_BYTES) {
        const recheck = await validateChatAttachmentFile(
          new Blob([converted], { type: 'image/jpeg' }),
          {
            name: replaceExtension(check.originalFilename || 'statut.jpg', 'jpg'),
            prebufferedBytes: converted,
          }
        );
        if (recheck.valid && recheck.buffer && recheck.mimeType === 'image/jpeg') {
          return {
            valid: true,
            buffer: recheck.buffer,
            mimeType: 'image/jpeg',
            extension: 'jpg',
            originalFilename: recheck.originalFilename,
            byteSize: recheck.buffer.byteLength,
            convertedFrom: check.mimeType,
          };
        }
      }
    } catch {
      // Handled by explicit rejection below
    }

    return {
      valid: false,
      error: `Format image (${check.mimeType}) non pris en charge pour les statuts. Sélectionne une image JPEG, PNG ou WebP.`,
    };
  }

  return {
    valid: false,
    error: `Format vidéo (${check.mimeType}) non pris en charge pour les statuts. Seul le format MP4 (video/mp4) est accepté.`,
  };
}

function replaceExtension(filename: string, ext: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return `${filename}.${ext}`;
  return `${filename.slice(0, dot)}.${ext}`;
}

async function signSingleInBucket(
  client: ClientType,
  bucket: string,
  storagePath: string
): Promise<SignedStatusMediaResult> {
  try {
    const { data, error } = await client.storage
      .from(bucket)
      .createSignedUrl(storagePath, STATUS_MEDIA_SIGNED_TTL_SEC);

    if (error) {
      const classified = classifyStatusMediaSignError(error);
      console.warn('[QUID IBI Status] Signed URL failed', {
        bucket,
        storagePath,
        errorCode: classified.errorCode,
        error: classified.error,
      });
      return {
        signedUrl: null,
        errorCode: classified.errorCode,
        error: classified.error,
      };
    }

    if (!isUsableSignedUrl(data?.signedUrl)) {
      console.warn('[QUID IBI Status] Empty or invalid signed URL returned', {
        bucket,
        storagePath,
      });
      return {
        signedUrl: null,
        errorCode: 'invalid_url',
        error: 'URL signée invalide retournée par le serveur Storage.',
      };
    }

    return { signedUrl: data.signedUrl };
  } catch (err: unknown) {
    const classified = classifyStatusMediaSignError(err);
    console.warn('[QUID IBI Status] Signed URL exception', {
      bucket,
      storagePath,
      errorCode: classified.errorCode,
      error: classified.error,
    });
    return {
      signedUrl: null,
      errorCode: classified.errorCode,
      error: classified.error,
    };
  }
}

export async function createSignedStatusMediaUrlDetailed(
  client: ClientType,
  storagePath: string
): Promise<SignedStatusMediaResult> {
  if (!isValidChatMediaPath(storagePath)) {
    console.warn('[QUID IBI Status] Invalid storage path refused for signing:', storagePath);
    return {
      signedUrl: null,
      errorCode: 'invalid_path',
      error: 'Chemin de média de statut invalide.',
    };
  }

  // Legacy paths under `statuses/...` used the chat media bucket in earlier builds
  if (storagePath.startsWith('statuses/')) {
    const legacy = await signSingleInBucket(client, CHAT_MEDIA_BUCKET, storagePath);
    if (legacy.signedUrl || legacy.errorCode !== 'not_found') {
      return legacy;
    }
    return signSingleInBucket(client, STATUS_MEDIA_BUCKET, storagePath);
  }

  // Standard status media paths live exclusively in `quiibi-status-media`
  return signSingleInBucket(client, STATUS_MEDIA_BUCKET, storagePath);
}

export async function createSignedStatusMediaUrls(
  client: ClientType,
  storagePaths: string[]
): Promise<Map<string, SignedStatusMediaResult>> {
  const result = new Map<string, SignedStatusMediaResult>();
  const uniquePaths = Array.from(new Set(storagePaths));

  const validPaths: string[] = [];
  for (const p of uniquePaths) {
    if (!isValidChatMediaPath(p)) {
      result.set(p, {
        signedUrl: null,
        errorCode: 'invalid_path',
        error: 'Chemin de média de statut invalide.',
      });
    } else {
      validPaths.push(p);
    }
  }

  if (validPaths.length === 0) return result;

  // Keep status media bucket and legacy chat-bucket paths strictly separated
  const primaryPaths = validPaths.filter((p) => !p.startsWith('statuses/'));
  const legacyPaths = validPaths.filter((p) => p.startsWith('statuses/'));

  const signBucketBatch = async (bucket: string, paths: string[]) => {
    if (paths.length === 0) return;

    const unresolved = new Set(paths);
    try {
      const storageBucket = client.storage.from(bucket);
      if (typeof storageBucket.createSignedUrls === 'function') {
        const { data, error } = await storageBucket.createSignedUrls(
          paths,
          STATUS_MEDIA_SIGNED_TTL_SEC
        );

        if (error) {
          const classified = classifyStatusMediaSignError(error);
          console.warn('[QUID IBI Status] Batch createSignedUrls failed, falling back per item', {
            bucket,
            count: paths.length,
            errorCode: classified.errorCode,
          });
        } else if (Array.isArray(data)) {
          for (const item of data as Array<{
            path?: string | null;
            signedUrl?: string | null;
            error?: unknown;
          }>) {
            const itemPath = typeof item?.path === 'string' ? item.path : null;
            if (!itemPath || !unresolved.has(itemPath)) continue;

            if (!item.error && isUsableSignedUrl(item.signedUrl)) {
              result.set(itemPath, { signedUrl: item.signedUrl });
              unresolved.delete(itemPath);
            } else {
              const classified = item.error
                ? classifyStatusMediaSignError(item.error)
                : {
                    errorCode: 'invalid_url' as const,
                    error: 'URL signée manquante dans le lot Storage.',
                  };
              console.warn('[QUID IBI Status] Batch item unresolved, retrying individually', {
                bucket,
                storagePath: itemPath,
                errorCode: classified.errorCode,
              });
            }
          }
        }
      }
    } catch (err: unknown) {
      const classified = classifyStatusMediaSignError(err);
      console.warn('[QUID IBI Status] Batch createSignedUrls exception, falling back per item', {
        bucket,
        count: paths.length,
        errorCode: classified.errorCode,
      });
    }

    if (unresolved.size > 0) {
      await Promise.all(
        Array.from(unresolved).map(async (p) => {
          let single = await signSingleInBucket(client, bucket, p);
          if (!single.signedUrl && bucket === CHAT_MEDIA_BUCKET && single.errorCode === 'not_found') {
            single = await signSingleInBucket(client, STATUS_MEDIA_BUCKET, p);
          }
          result.set(p, single);
        })
      );
    }
  };

  await Promise.all([
    signBucketBatch(STATUS_MEDIA_BUCKET, primaryPaths),
    signBucketBatch(CHAT_MEDIA_BUCKET, legacyPaths),
  ]);

  return result;
}

export type StatusMediaViewPhase =
  | 'not_applicable'
  | 'loading'
  | 'ready'
  | 'missing_url'
  | 'load_error';

export function resolveStatusMediaViewState(params: {
  kind: StatusItem['kind'];
  mediaUrl?: string;
  storagePath?: string;
  mediaError?: string;
  isMediaLoading?: boolean;
  isRetrying?: boolean;
  domLoadError?: boolean;
}): {
  phase: StatusMediaViewPhase;
  errorMessage?: string;
  canRetry: boolean;
} {
  if (params.kind === 'text') {
    return { phase: 'not_applicable', canRetry: false };
  }

  const canRetry = Boolean(params.storagePath && isValidChatMediaPath(params.storagePath));

  if (params.isRetrying || params.isMediaLoading) {
    return { phase: 'loading', canRetry };
  }

  if (params.domLoadError) {
    return {
      phase: 'load_error',
      errorMessage:
        params.kind === 'photo'
          ? 'Impossible d’afficher cette photo (lien expiré ou format non décodable).'
          : 'Impossible de lire cette vidéo (lien expiré ou codec non pris en charge).',
      canRetry,
    };
  }

  if (!isUsableSignedUrl(params.mediaUrl)) {
    return {
      phase: 'missing_url',
      errorMessage:
        params.mediaError ||
        (params.storagePath
          ? 'URL signée du média absente ou indisponible.'
          : 'Aucun fichier média associé à ce statut.'),
      canRetry,
    };
  }

  return { phase: 'ready', canRetry };
}

export function getStatusViewStatsForViewer(
  status: Pick<StatusItem, 'authorId' | 'viewers' | 'viewsVisibility' | 'viewCount'>,
  viewerUserId: string
): {
  isOwner: boolean;
  viewsVisibility: StatusViewVisibility;
  canSeeCount: boolean;
  canSeeViewersList: boolean;
  viewCount: number | null;
  viewers: StatusViewerEntry[];
} {
  const isOwner = Boolean(viewerUserId) && status.authorId === viewerUserId;
  const viewsVisibility: StatusViewVisibility =
    status.viewsVisibility === 'public' ? 'public' : 'private';

  if (isOwner) {
    const ownerViewers = Array.isArray(status.viewers) ? status.viewers : [];
    const rawCount =
      typeof status.viewCount === 'number' && Number.isFinite(status.viewCount)
        ? Math.max(0, status.viewCount)
        : 0;
    return {
      isOwner: true,
      viewsVisibility,
      canSeeCount: true,
      canSeeViewersList: true,
      viewCount: Math.max(rawCount, ownerViewers.length),
      viewers: ownerViewers,
    };
  }

  // Non-owners NEVER receive the nominative viewers list
  if (viewsVisibility === 'public') {
    const publicCount =
      typeof status.viewCount === 'number' && Number.isFinite(status.viewCount)
        ? Math.max(0, status.viewCount)
        : 0;
    return {
      isOwner: false,
      viewsVisibility: 'public',
      canSeeCount: true,
      canSeeViewersList: false,
      viewCount: publicCount,
      viewers: [],
    };
  }

  return {
    isOwner: false,
    viewsVisibility: 'private',
    canSeeCount: false,
    canSeeViewersList: false,
    viewCount: null,
    viewers: [],
  };
}

export function mapStatusRow(
  row: StatusRow,
  views: StatusViewRow[],
  currentUserId: string,
  signedUrl?: string | null,
  mediaError?: string
): StatusItem {
  const createdAtMs = new Date(row.created_at).getTime() || Date.now();
  const expiresAtMs = new Date(row.expires_at).getTime() || createdAtMs + 24 * 3_600_000;

  const viewersList = views.map((v) => ({
    userId: v.viewer_id,
    viewedAt: new Date(v.viewed_at).getTime() || Date.now(),
  }));

  const isOwner = row.user_id === currentUserId;
  const isViewed =
    isOwner ||
    viewersList.some((v) => v.userId === currentUserId);

  const kind: StatusItem['kind'] =
    row.status_type === 'image' ? 'photo' : row.status_type === 'video' ? 'video' : 'text';

  const audience: StatusAudience =
    row.audience === 'everyone' ||
    row.audience === 'contacts' ||
    row.audience === 'contacts_except' ||
    row.audience === 'custom'
      ? row.audience
      : 'contacts';
  const allowedUserIds =
    audience === 'custom'
      ? Array.isArray(row.allowed_user_ids)
        ? row.allowed_user_ids
        : []
      : [];
  const excludedUserIds =
    audience === 'contacts_except'
      ? Array.isArray(row.allowed_user_ids)
        ? row.allowed_user_ids
        : []
      : [];

  const viewsVisibility: StatusViewVisibility =
    row.views_visibility === 'public' ? 'public' : 'private';

  const viewCount = isOwner
    ? Math.max(
        typeof row.public_view_count === 'number' && Number.isFinite(row.public_view_count)
          ? Math.max(0, row.public_view_count)
          : 0,
        viewersList.length
      )
    : viewsVisibility === 'public'
    ? typeof row.public_view_count === 'number' && Number.isFinite(row.public_view_count)
      ? Math.max(0, row.public_view_count)
      : 0
    : undefined;

  const usableUrl = isUsableSignedUrl(signedUrl) ? signedUrl : undefined;
  const resolvedMediaError =
    kind !== 'text' && !usableUrl
      ? mediaError || (!row.storage_path ? 'Aucun fichier média associé à ce statut.' : undefined)
      : undefined;

  return {
    id: row.id,
    authorId: row.user_id,
    kind,
    text: row.text_content ?? '',
    caption: undefined,
    backgroundToken: row.background_token || 'violet',
    storagePath: row.storage_path ?? undefined,
    mediaUrl: usableUrl,
    mediaError: resolvedMediaError,
    createdAt: createdAtMs,
    expiresAt: expiresAtMs,
    audience,
    allowedUserIds,
    excludedUserIds,
    viewsVisibility,
    viewCount,
    viewers: viewersList,
    viewedByMe: isViewed,
  };
}

export const statusService = {
  async fetchActiveStatuses(
    currentUserId: string,
    deps?: { client?: ClientType | null }
  ): Promise<{ statuses: StatusItem[]; error?: string }> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client || !isUuid(currentUserId)) {
      return { statuses: [] };
    }

    try {
      const nowIso = new Date().toISOString();

      const { data: statusRows, error: statusError } = await client
        .from('statuses')
        .select('*')
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false });

      if (statusError) {
        console.error('[QUID IBI Status] fetchActiveStatuses error:', statusError.message);
        return { statuses: [], error: statusError.message };
      }

      const rows = (statusRows as unknown as StatusRow[]) || [];
      if (rows.length === 0) {
        return { statuses: [] };
      }

      const myStatusIds = rows
        .filter((r) => r.user_id === currentUserId)
        .map((r) => r.id);
      const otherStatusIds = rows
        .filter((r) => r.user_id !== currentUserId)
        .map((r) => r.id);
      const publicOtherStatusIds = rows
        .filter((r) => r.user_id !== currentUserId && r.views_visibility === 'public')
        .map((r) => r.id);

      const viewsByStatus = new Map<string, StatusViewRow[]>();
      if (myStatusIds.length > 0) {
        const { data: viewRows, error: viewError } = await client
          .from('status_views')
          .select('*')
          .in('status_id', myStatusIds);

        if (viewError) {
          console.warn('[QUID IBI Status] fetch owner status_views warning:', viewError.message);
        } else {
          for (const v of ((viewRows as unknown as StatusViewRow[]) || [])) {
            const list = viewsByStatus.get(v.status_id) ?? [];
            list.push(v);
            viewsByStatus.set(v.status_id, list);
          }
        }
      }

      // Only fetch the current user's own view rows for other users' statuses (never other visitors' IDs)
      const myOwnViewedStatusIds = new Set<string>();
      if (otherStatusIds.length > 0) {
        const { data: myViewRows, error: myViewError } = await client
          .from('status_views')
          .select('status_id')
          .eq('viewer_id', currentUserId)
          .in('status_id', otherStatusIds);

        if (myViewError) {
          console.warn('[QUID IBI Status] fetch own viewed statuses warning:', myViewError.message);
        } else {
          for (const row of ((myViewRows as Array<{ status_id?: string }>) || [])) {
            if (row?.status_id) {
              myOwnViewedStatusIds.add(row.status_id);
            }
          }
        }
      }

      // Fetch aggregate public view counts ONLY for peers' statuses where views_visibility === 'public'
      const publicCountByStatus = new Map<string, number>();
      if (publicOtherStatusIds.length > 0 && typeof client.rpc === 'function') {
        try {
          const { data: countRows, error: rpcError } = await client.rpc(
            'get_public_status_view_counts',
            { p_status_ids: publicOtherStatusIds }
          );
          if (rpcError) {
            console.warn('[QUID IBI Status] public view count RPC warning:', rpcError.message);
          } else if (Array.isArray(countRows)) {
            for (const entry of countRows as Array<{ status_id?: string; view_count?: number }>) {
              if (entry?.status_id && typeof entry.view_count === 'number') {
                publicCountByStatus.set(entry.status_id, Math.max(0, Number(entry.view_count)));
              }
            }
          }
        } catch (rpcErr) {
          console.warn('[QUID IBI Status] public view count RPC skipped:', rpcErr);
        }
      }

      const mediaPaths = rows
        .map((r) => r.storage_path)
        .filter((p): p is string => Boolean(p && typeof p === 'string'));

      const signedUrlMap = await createSignedStatusMediaUrls(client, mediaPaths);

      const items = rows.map((row) => {
        const isOwner = row.user_id === currentUserId;
        const stViews = isOwner ? viewsByStatus.get(row.id) ?? [] : [];
        const signedResult = row.storage_path ? signedUrlMap.get(row.storage_path) : undefined;
        // Public counts for non-owners come exclusively from get_public_status_view_counts RPC
        const publicCount = isOwner
          ? undefined
          : row.views_visibility === 'public'
          ? publicCountByStatus.get(row.id) ?? 0
          : undefined;
        const item = mapStatusRow(
          { ...row, public_view_count: publicCount },
          stViews,
          currentUserId,
          signedResult?.signedUrl ?? null,
          signedResult?.error
        );
        if (!isOwner) {
          item.viewedByMe = myOwnViewedStatusIds.has(row.id);
          item.viewers = [];
        }
        return item;
      });

      return { statuses: items };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Impossible de charger les statuts.';
      console.error('[QUID IBI Status] fetchActiveStatuses exception:', msg);
      return { statuses: [], error: msg };
    }
  },

  async fetchPublicStatusViewCount(
    statusId: string,
    deps?: { client?: ClientType | null }
  ): Promise<number | null> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client || !isUuid(statusId) || typeof client.rpc !== 'function') {
      return null;
    }
    try {
      const { data, error } = await client.rpc('get_public_status_view_counts', {
        p_status_ids: [statusId],
      });
      if (error || !Array.isArray(data)) return null;
      const match = (data as Array<{ status_id?: string; view_count?: number }>).find(
        (d) => d?.status_id === statusId
      );
      return typeof match?.view_count === 'number' ? Math.max(0, Number(match.view_count)) : null;
    } catch {
      return null;
    }
  },

  async refreshStatusMediaUrl(
    storagePath: string,
    deps?: { client?: ClientType | null }
  ): Promise<SignedStatusMediaResult> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) {
      return {
        signedUrl: null,
        errorCode: 'storage_error',
        error: 'Client Supabase non connecté.',
      };
    }
    return createSignedStatusMediaUrlDetailed(client, storagePath);
  },

  async publishStatus(
    params: CreateStatusParams,
    deps?: { client?: ClientType | null; convertImage?: ImageToJpegConverter }
  ): Promise<{ ok: boolean; status?: StatusItem; warning?: string; error?: string }> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) {
      return { ok: false, error: 'Client Supabase non connecté.' };
    }

    if (!isUuid(params.authorId)) {
      return {
        ok: false,
        error: 'Session authentifiée requise pour publier un statut.',
      };
    }

    let authenticatedUserId = params.authorId;
    if (client.auth && typeof client.auth.getSession === 'function') {
      try {
        const { data: sessionData, error: sessionErr } = await client.auth.getSession();
        if (sessionErr || !sessionData?.session?.user?.id) {
          return {
            ok: false,
            error: 'Session expirée ou non authentifiée. Reconnecte-toi puis réessaie.',
          };
        }
        authenticatedUserId = sessionData.session.user.id;
      } catch {
        return {
          ok: false,
          error: 'Impossible de vérifier ta session Supabase.',
        };
      }
    }

    // Validate text constraint before any Storage work
    const trimmedText = params.text.trim();
    if (params.kind === 'text' && !trimmedText) {
      return {
        ok: false,
        error: 'Écris un texte pour publier ce statut.',
      };
    }

    // Validate audience & UUIDs before uploading media to avoid orphan files on validation errors
    const validAudiences: StatusAudience[] = ['everyone', 'contacts', 'contacts_except', 'custom'];
    if (!validAudiences.includes(params.audience)) {
      return {
        ok: false,
        error: 'Audience de statut invalide.',
      };
    }

    let resolvedAllowedUserIds: string[] = [];
    if (params.audience === 'custom') {
      const validCustomIds = Array.from(
        new Set(
          (params.allowedUserIds || []).filter(
            (id) => typeof id === 'string' && isUuid(id)
          )
        )
      );
      if (validCustomIds.length === 0) {
        return {
          ok: false,
          error: 'Sélectionne au moins une personne autorisée pour cette audience personnalisée.',
        };
      }
      resolvedAllowedUserIds = validCustomIds;
    } else if (params.audience === 'contacts_except') {
      resolvedAllowedUserIds = Array.from(
        new Set(
          (params.excludedUserIds || []).filter(
            (id) => typeof id === 'string' && isUuid(id)
          )
        )
      );
    } else {
      resolvedAllowedUserIds = [];
    }

    const statusId = generateStatusId();
    let storagePath: string | null = null;

    const cleanupUploadedMedia = async () => {
      if (
        storagePath &&
        storagePath.startsWith(`${authenticatedUserId}/`) &&
        client.storage
      ) {
        try {
          await client.storage.from(STATUS_MEDIA_BUCKET).remove([storagePath]);
        } catch (cleanupErr) {
          console.warn('[QUID IBI Status] Failed orphan storage cleanup:', cleanupErr);
        }
      }
    };

    try {
      // 1. Validate & upload media first (without signing yet!)
      if (params.kind !== 'text') {
        if (!params.file && !params.prebufferedBytes) {
          return {
            ok: false,
            error: 'Fichier inaccessible sur cet appareil. Sélectionne-le à nouveau.',
          };
        }

        const fallbackBlob =
          params.file ?? new Blob([params.prebufferedBytes as ArrayBuffer]);

        const mediaKind = params.kind === 'photo' ? 'photo' : 'video';
        const prepared = await validateAndPrepareStatusMedia(fallbackBlob, mediaKind, {
          name:
            params.originalFilename ||
            (params.file instanceof File ? params.file.name : undefined) ||
            (params.kind === 'photo' ? 'status.jpg' : 'status.mp4'),
          prebufferedBytes: params.prebufferedBytes,
          convertImage: deps?.convertImage,
        });

        if (!prepared.valid || !prepared.buffer || !prepared.mimeType) {
          console.error('[QUID IBI Status] Media validation failed:', prepared.error);
          return {
            ok: false,
            error: prepared.error || 'Format non pris en charge pour un statut.',
          };
        }

        const ext = prepared.extension || (params.kind === 'photo' ? 'jpg' : 'mp4');
        storagePath = `${authenticatedUserId}/${statusId}_media.${ext}`;

        const uploadRes = await client.storage
          .from(STATUS_MEDIA_BUCKET)
          .upload(storagePath, prepared.buffer, {
            contentType: prepared.mimeType,
            cacheControl: '86400',
            upsert: false,
          });

        if (uploadRes.error) {
          console.error('[QUID IBI Status] Storage upload error:', uploadRes.error);
          return {
            ok: false,
            error: formatStatusStorageError(uploadRes.error),
          };
        }
      }

      // 2. Insert status row in `public.statuses` BEFORE generating signed URL
      // so the Storage RLS policy sees the active status row!
      const now = new Date();
      const expires = new Date(now.getTime() + 24 * 3_600_000);
      const dbStatusType: StatusRow['status_type'] =
        params.kind === 'photo' ? 'image' : params.kind === 'video' ? 'video' : 'text';
      const requestedViewsVisibility: StatusViewVisibility =
        params.viewsVisibility === 'public' ? 'public' : 'private';

      const statusRow: StatusRow = {
        id: statusId,
        user_id: authenticatedUserId,
        status_type: dbStatusType,
        text_content: trimmedText ? trimmedText : null,
        background_token: params.backgroundToken,
        storage_path: storagePath,
        audience: params.audience,
        allowed_user_ids: resolvedAllowedUserIds,
        views_visibility: requestedViewsVisibility,
        created_at: now.toISOString(),
        expires_at: expires.toISOString(),
      };

      const { error: insertError } = await client.from('statuses').insert([statusRow]);

      if (insertError) {
        console.error('[QUID IBI Status] DB insert error:', insertError);
        await cleanupUploadedMedia();
        return {
          ok: false,
          error: `Échec d’enregistrement du statut : ${insertError.message}`,
        };
      }

      // 3. Now generate signed URL after DB insert succeeded
      let signedUrl: string | null = null;
      let mediaError: string | undefined;

      if (storagePath) {
        const signedRes = await createSignedStatusMediaUrlDetailed(client, storagePath);
        if (signedRes.signedUrl) {
          signedUrl = signedRes.signedUrl;
        } else {
          mediaError =
            signedRes.error ||
            'Statut enregistré, mais la génération de l’URL signée du média a échoué.';
          console.error('[QUID IBI Status] Post-insert signed URL error:', {
            statusId,
            storagePath,
            errorCode: signedRes.errorCode,
            error: mediaError,
          });
        }
      }

      const createdItem = mapStatusRow(
        statusRow,
        [],
        authenticatedUserId,
        signedUrl,
        mediaError
      );
      return {
        ok: true,
        status: createdItem,
        warning: mediaError,
      };
    } catch (err: unknown) {
      await cleanupUploadedMedia();
      const msg = err instanceof Error ? err.message : 'Erreur inattendue lors de la publication.';
      console.error('[QUID IBI Status] publishStatus exception:', msg);
      return { ok: false, error: `Échec d’enregistrement du statut : ${msg}` };
    }
  },

  async updateStatusViewsVisibility(
    statusId: string,
    authorId: string,
    viewsVisibility: StatusViewVisibility,
    deps?: { client?: ClientType | null }
  ): Promise<{
    ok: boolean;
    viewsVisibility?: StatusViewVisibility;
    error?: string;
  }> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) {
      return { ok: false, error: 'Client Supabase non connecté.' };
    }
    if (!isUuid(statusId) || !isUuid(authorId)) {
      return { ok: false, error: 'Identifiant de statut ou utilisateur invalide.' };
    }

    let authenticatedUserId = authorId;
    if (client.auth && typeof client.auth.getSession === 'function') {
      try {
        const { data: sessionData, error: sessionErr } = await client.auth.getSession();
        if (sessionErr || !sessionData?.session?.user?.id) {
          return {
            ok: false,
            error: 'Session expirée ou non authentifiée.',
          };
        }
        authenticatedUserId = sessionData.session.user.id;
      } catch {
        return { ok: false, error: 'Impossible de vérifier ta session Supabase.' };
      }
    }

    if (authenticatedUserId !== authorId) {
      return {
        ok: false,
        error: 'Seul le propriétaire du statut peut modifier ce réglage.',
      };
    }

    try {
      const { data, error } = await client
        .from('statuses')
        .update({ views_visibility: viewsVisibility })
        .eq('id', statusId)
        .eq('user_id', authenticatedUserId)
        .select('id, views_visibility')
        .maybeSingle();

      if (error) {
        return {
          ok: false,
          error: `Impossible de mettre à jour la visibilité des vues : ${error.message}`,
        };
      }

      if (!data) {
        return {
          ok: false,
          error: 'Seul le propriétaire du statut peut modifier la visibilité des vues.',
        };
      }

      const resolved: StatusViewVisibility =
        (data as { views_visibility?: unknown }).views_visibility === 'public'
          ? 'public'
          : 'private';
      return { ok: true, viewsVisibility: resolved };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de mise à jour.';
      return { ok: false, error: msg };
    }
  },

  async recordStatusView(
    statusId: string,
    viewerId: string,
    deps?: { client?: ClientType | null }
  ): Promise<{ ok: boolean; error?: string }> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client || !isUuid(statusId) || !isUuid(viewerId)) {
      return { ok: false };
    }

    try {
      const nowIso = new Date().toISOString();
      const { error } = await client.from('status_views').upsert(
        {
          status_id: statusId,
          viewer_id: viewerId,
          viewed_at: nowIso,
        },
        { onConflict: 'status_id,viewer_id' }
      );

      if (error) {
        return { ok: false, error: error.message };
      }
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur enregistrement vue.';
      return { ok: false, error: msg };
    }
  },

  subscribeToStatuses(
    currentUserId: string,
    callbacks: {
      onStatusInserted?: (status: StatusItem) => void;
      onStatusUpdated?: (update: { statusId: string; viewsVisibility: StatusViewVisibility }) => void;
      onStatusDeleted?: (statusId: string) => void;
      onViewRecorded?: (view: { statusId: string; viewerId: string; viewedAt: number }) => void;
    },
    deps?: { client?: ClientType | null }
  ): () => void {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client || !isUuid(currentUserId)) {
      return () => {};
    }

    const channelName = `realtime_statuses_${currentUserId}_${Date.now()}`;
    const channel = client.channel(channelName);

    channel
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'statuses' },
        async (payload) => {
          const row = payload.new as StatusRow;
          if (!row || !row.id) return;
          const signedRes = row.storage_path
            ? await createSignedStatusMediaUrlDetailed(client, row.storage_path)
            : null;
          const publicCount =
            row.user_id !== currentUserId && row.views_visibility === 'public'
              ? await statusService.fetchPublicStatusViewCount(row.id, { client })
              : null;
          const item = mapStatusRow(
            publicCount !== null ? { ...row, public_view_count: publicCount } : row,
            [],
            currentUserId,
            signedRes?.signedUrl ?? null,
            signedRes?.error
          );
          callbacks.onStatusInserted?.(item);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'statuses' },
        (payload) => {
          const row = payload.new as Partial<StatusRow>;
          if (!row || !row.id) return;
          callbacks.onStatusUpdated?.({
            statusId: row.id,
            viewsVisibility: row.views_visibility === 'public' ? 'public' : 'private',
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'statuses' },
        (payload) => {
          const old = payload.old as { id?: string };
          if (old?.id) {
            callbacks.onStatusDeleted?.(old.id);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'status_views' },
        (payload) => {
          const row = payload.new as StatusViewRow;
          if (!row || !row.status_id || !row.viewer_id) return;
          callbacks.onViewRecorded?.({
            statusId: row.status_id,
            viewerId: row.viewer_id,
            viewedAt: new Date(row.viewed_at).getTime() || Date.now(),
          });
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  },
};
