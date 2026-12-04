import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { UserProfile, VisibilityScope } from '../types/quidibi';

export const AVATAR_BUCKET = 'quiibi-avatars';
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 Mo

const ALLOWED_MIME_MAP: Record<string, { extension: string; canonicalMime: string }> = {
  'image/jpeg': { extension: 'jpg', canonicalMime: 'image/jpeg' },
  'image/jpg': { extension: 'jpg', canonicalMime: 'image/jpeg' },
  'image/png': { extension: 'png', canonicalMime: 'image/png' },
  'image/webp': { extension: 'webp', canonicalMime: 'image/webp' },
};

const EXTENSION_MIME_FALLBACK: Record<string, { extension: string; canonicalMime: string }> = {
  jpg: { extension: 'jpg', canonicalMime: 'image/jpeg' },
  jpeg: { extension: 'jpg', canonicalMime: 'image/jpeg' },
  png: { extension: 'png', canonicalMime: 'image/png' },
  webp: { extension: 'webp', canonicalMime: 'image/webp' },
};

const VALID_DISCOVERABILITY: VisibilityScope[] = ['everyone', 'contacts', 'nobody'];

export interface AvatarValidationResult {
  valid: boolean;
  extension?: string;
  mimeType?: string;
  error?: string;
}

export function validateAvatarFile(
  file: Pick<File, 'type' | 'size'> & { name?: string }
): AvatarValidationResult {
  const normalizedType = (file.type ?? '').trim().toLowerCase();
  let resolved = ALLOWED_MIME_MAP[normalizedType];

  if (!resolved && !normalizedType && typeof file.name === 'string') {
    const extMatch = file.name.trim().toLowerCase().match(/\.([a-z0-9]+)$/);
    if (extMatch) {
      resolved = EXTENSION_MIME_FALLBACK[extMatch[1]];
    }
  }

  if (!resolved) {
    return {
      valid: false,
      error: 'Format non supporté. Choisis une image JPEG, PNG ou WebP.',
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      error: 'Le fichier sélectionné est vide.',
    };
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return {
      valid: false,
      error: 'Image trop volumineuse (maximum 5 Mo).',
    };
  }
  return {
    valid: true,
    extension: resolved.extension,
    mimeType: resolved.canonicalMime,
  };
}

export function isOwnedAvatarPath(userId: string, path?: string | null): path is string {
  if (!path || !userId) return false;
  return path.startsWith(`${userId}/`) && !path.includes('..');
}

export function formatStorageErrorMessage(
  err: unknown,
  fallbackPrefix = 'Échec du téléversement'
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
    return 'Session expirée ou non autorisée (HTTP 401). Reconnecte-toi puis réessaie.';
  }
  if (
    statusNum === 403 ||
    code === 'AccessDenied' ||
    lowerMsg.includes('row-level security') ||
    lowerMsg.includes('permission')
  ) {
    return `Accès refusé par la sécurité Storage (${statusNum || 403}) : ${message || 'autorisation insuffisante'}.`;
  }
  if (statusNum === 404 || code === 'NoSuchBucket' || lowerMsg.includes('bucket not found')) {
    return 'Bucket Storage « quiibi-avatars » introuvable (HTTP 404).';
  }
  if (statusNum === 413 || lowerMsg.includes('exceeded the maximum allowed size') || lowerMsg.includes('payload too large')) {
    return 'Image trop volumineuse pour le serveur (HTTP 413, max 5 Mo).';
  }
  if (statusNum === 415 || lowerMsg.includes('mime type')) {
    return 'Format d’image refusé par le serveur Storage (HTTP 415).';
  }

  const isNetworkFailure =
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('networkerror') ||
    lowerMsg.includes('load failed') ||
    lowerMsg.includes('aborterror') ||
    record.originalError instanceof TypeError;

  if (isNetworkFailure && !Number.isFinite(statusNum)) {
    return 'Connexion au serveur Storage impossible (réseau interrompu ou accès au fichier refusé). Vérifie ta connexion et réessaie.';
  }

  if (Number.isFinite(statusNum)) {
    return `${fallbackPrefix} (HTTP ${statusNum}) : ${message || 'erreur serveur'}`;
  }

  return `${fallbackPrefix} : ${message || 'erreur inconnue.'}`;
}

async function ensureActiveAuthenticatedSession(
  authClient: Pick<NonNullable<typeof supabase>['auth'], 'getSession' | 'refreshSession'>,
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
        error: 'Action refusée : le compte actif ne correspond pas au propriétaire de l’avatar.',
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

export async function createSignedAvatarUrl(
  avatarPath?: string | null,
  expiresInSec = 3600
): Promise<string | null> {
  if (!supabase || !avatarPath || avatarPath.includes('..') || !avatarPath.includes('/')) {
    return null;
  }
  try {
    const { data, error } = await supabase.storage
      .from(AVATAR_BUCKET)
      .createSignedUrl(avatarPath, expiresInSec);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function uploadAndSaveAvatar(
  params: {
    userId: string;
    file: File;
    prebufferedBytes?: ArrayBuffer;
    previousAvatarPath?: string | null;
  },
  deps?: {
    client?: NonNullable<typeof supabase> | null;
    signAvatar?: (path?: string | null) => Promise<string | null>;
  }
): Promise<{
  ok: boolean;
  avatarPath?: string;
  avatarUrl?: string | null;
  error?: string;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Connexion Internet requise pour téléverser ta photo de profil.',
    };
  }

  const client = deps && 'client' in deps ? deps.client : supabase;
  if (!client) {
    return { ok: false, error: 'Client Supabase indisponible.' };
  }

  const check = validateAvatarFile(params.file);
  if (!check.valid || !check.extension || !check.mimeType) {
    return { ok: false, error: check.error ?? 'Fichier invalide.' };
  }

  const sessionCheck = await ensureActiveAuthenticatedSession(client.auth, params.userId);
  if (!sessionCheck.ok) {
    return { ok: false, error: sessionCheck.error };
  }

  const authenticatedUserId = sessionCheck.session.user.id;
  const newPath = `${authenticatedUserId}/avatar_${Date.now()}.${check.extension}`;
  if (!isOwnedAvatarPath(authenticatedUserId, newPath)) {
    return {
      ok: false,
      error: 'Chemin de stockage invalide pour cet utilisateur.',
    };
  }

  let filePayload: ArrayBuffer;
  try {
    filePayload = params.prebufferedBytes ?? (await params.file.arrayBuffer());
  } catch {
    return {
      ok: false,
      error: 'Impossible de lire le fichier sélectionné sur cet appareil. Choisis à nouveau la photo.',
    };
  }

  if (filePayload.byteLength <= 0) {
    return { ok: false, error: 'Le fichier image sélectionné est vide.' };
  }
  if (filePayload.byteLength > MAX_AVATAR_BYTES) {
    return { ok: false, error: 'Image trop volumineuse (maximum 5 Mo).' };
  }

  let uploadError: unknown = null;
  try {
    const res = await client.storage
      .from(AVATAR_BUCKET)
      .upload(newPath, filePayload, {
        cacheControl: '3600',
        contentType: check.mimeType,
        upsert: false,
      });
    uploadError = res.error;
  } catch (err) {
    uploadError = err;
  }

  if (uploadError) {
    return {
      ok: false,
      error: formatStorageErrorMessage(uploadError, 'Échec du téléversement'),
    };
  }

  let dbError: { message: string } | null = null;
  let updatedRow: Record<string, unknown> | null = null;
  try {
    const res = await client
      .from('profiles')
      .update({ avatar_path: newPath })
      .eq('id', authenticatedUserId)
      .select('id, avatar_path')
      .maybeSingle();
    dbError = res.error;
    updatedRow = (res.data as Record<string, unknown> | null) ?? null;
  } catch (err) {
    dbError = {
      message: err instanceof Error ? err.message : 'Erreur réseau lors de la mise à jour du profil.',
    };
  }

  if (dbError || !updatedRow) {
    // Roll back orphaned Storage object while keeping previous avatar intact
    try {
      await client.storage.from(AVATAR_BUCKET).remove([newPath]);
    } catch {
      // Best-effort cleanup
    }
    return {
      ok: false,
      error: `Photo envoyée mais profil non mis à jour : ${
        dbError?.message ?? 'ligne de profil introuvable.'
      }`,
    };
  }

  // Delete previous avatar strictly inside the user's own folder after DB confirmation
  if (
    isOwnedAvatarPath(authenticatedUserId, params.previousAvatarPath) &&
    params.previousAvatarPath !== newPath
  ) {
    try {
      await client.storage.from(AVATAR_BUCKET).remove([params.previousAvatarPath]);
    } catch {
      // Do not fail upload if old file cleanup fails
    }
  }

  const signAvatar = deps?.signAvatar ?? createSignedAvatarUrl;
  let signedUrl = await signAvatar(newPath);
  if (!signedUrl) {
    signedUrl = await signAvatar(newPath);
  }

  return {
    ok: true,
    avatarPath: newPath,
    avatarUrl: signedUrl,
  };
}

export async function removeMyAvatar(params: {
  userId: string;
  previousAvatarPath?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Connexion Internet requise pour supprimer ta photo de profil.',
    };
  }
  if (!supabase) {
    return { ok: false, error: 'Client Supabase indisponible.' };
  }

  const sessionCheck = await ensureActiveAuthenticatedSession(supabase.auth, params.userId);
  if (!sessionCheck.ok) {
    return { ok: false, error: sessionCheck.error };
  }

  const authenticatedUserId = sessionCheck.session.user.id;
  let dbError: { message: string } | null = null;
  try {
    const res = await supabase
      .from('profiles')
      .update({ avatar_path: null })
      .eq('id', authenticatedUserId);
    dbError = res.error;
  } catch (err) {
    dbError = {
      message: err instanceof Error ? err.message : 'Erreur réseau lors de la suppression.',
    };
  }

  if (dbError) {
    return { ok: false, error: dbError.message };
  }

  if (isOwnedAvatarPath(authenticatedUserId, params.previousAvatarPath)) {
    try {
      await supabase.storage.from(AVATAR_BUCKET).remove([params.previousAvatarPath]);
    } catch {
      // Best-effort cleanup
    }
  }

  return { ok: true };
}

export async function updateProfileDetails(
  userId: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'city' | 'avatarStyle' | 'discoverability'>>
): Promise<{
  ok: boolean;
  row?: Record<string, unknown> | null;
  error?: string;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Hors connexion : modification impossible sans serveur Supabase.',
    };
  }
  if (!supabase) {
    return { ok: false, error: 'Client Supabase indisponible.' };
  }

  const patch: Record<string, unknown> = {};
  if (updates.displayName !== undefined) {
    const trimmed = updates.displayName.trim();
    if (!trimmed) {
      return { ok: false, error: 'Le nom affiché ne peut pas être vide.' };
    }
    patch.display_name = trimmed;
  }
  if (updates.bio !== undefined) {
    patch.bio = updates.bio.trim();
  }
  if (updates.city !== undefined) {
    patch.city = updates.city.trim();
  }
  if (updates.avatarStyle !== undefined) {
    patch.avatar_style = updates.avatarStyle;
  }
  if (
    updates.discoverability !== undefined &&
    VALID_DISCOVERABILITY.includes(updates.discoverability)
  ) {
    patch.discoverability = updates.discoverability;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: true };
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message };
  }
  if (!data) {
    return { ok: false, error: 'Profil introuvable ou mise à jour refusée.' };
  }

  return {
    ok: true,
    row: data as Record<string, unknown>,
  };
}
