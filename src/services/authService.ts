import type { Session, User } from '@supabase/supabase-js';
import { supabase, supabaseConfig } from '../lib/supabase';
import type { AvatarStyleId, UserProfile, VisibilityScope } from '../types/quidibi';
import { normalizeUsername, validatePassword, validateUsername } from '../utils/quidibiLogic';
import { createSignedAvatarUrl, isOwnedAvatarPath, updateProfileDetails } from './profileService';

interface QuiibiAuthErrorPayload {
  error?: string;
  message?: string;
}

interface QuiibiAuthSuccessPayload {
  session?: {
    access_token?: string;
    refresh_token?: string;
  };
  access_token?: string;
  refresh_token?: string;
  user?: User;
  profile?: Record<string, unknown>;
}

export type ProfileFetchStatus = 'synced' | 'missing' | 'error';

export interface FetchProfileResult {
  profile: UserProfile;
  syncedFromDb: boolean;
  status: ProfileFetchStatus;
  error?: string;
}

export type InitialProfileUpdates = Partial<
  Pick<UserProfile, 'displayName' | 'bio' | 'city' | 'avatarStyle' | 'discoverability'>
>;

export interface AuthSessionResult {
  session: Session;
  profile: UserProfile;
  profileSynced: boolean;
  profileFetchStatus: ProfileFetchStatus;
  profileSyncError?: string;
  pendingProfileUpdates?: InitialProfileUpdates;
}

export class AuthServiceError extends Error {
  code: string;
  status?: number;

  constructor(message: string, code = 'auth_error', status?: number) {
    super(message);
    this.name = 'AuthServiceError';
    this.code = code;
    this.status = status;
  }
}

const AVATAR_STYLES: AvatarStyleId[] = ['orbit', 'wave', 'prism', 'pulse', 'horizon', 'grid'];

function computeInitials(displayName: string, username: string): string {
  const fromName = displayName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  if (fromName) return fromName;
  return username.slice(0, 2).toUpperCase() || 'QI';
}

function resolveAvatarStyle(raw: unknown, fallback?: AvatarStyleId): AvatarStyleId {
  if (typeof raw === 'string' && AVATAR_STYLES.includes(raw as AvatarStyleId)) {
    return raw as AvatarStyleId;
  }
  return fallback ?? 'orbit';
}

function mapSupabaseError(status: number, payload: QuiibiAuthErrorPayload): AuthServiceError {
  const code = payload.error ?? 'auth_error';
  if (status === 429 || code === 'too_many_attempts') {
    return new AuthServiceError(
      'Trop de tentatives. Patiente quelques instants avant de réessayer.',
      'too_many_attempts',
      429
    );
  }
  if (code === 'username_unavailable') {
    return new AuthServiceError(
      'Ce @username n’est pas disponible.',
      'username_unavailable',
      409
    );
  }
  if (code === 'invalid_credentials') {
    return new AuthServiceError(
      'Identifiant @username ou mot de passe incorrect.',
      'invalid_credentials',
      401
    );
  }
  if (code === 'invalid_username' || code === 'invalid_password') {
    return new AuthServiceError(
      payload.message ?? 'Vérifie ton @username et ton mot de passe.',
      code,
      400
    );
  }
  return new AuthServiceError(
    payload.message ?? 'Erreur d’authentification avec Supabase.',
    code,
    status
  );
}

export function mapDatabaseProfile(
  row: Record<string, unknown> | null | undefined,
  user: User,
  localHints?: Partial<UserProfile>
): UserProfile {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const metaDisplayName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.displayName === 'string' && meta.displayName.trim()) ||
    '';

  const rawUsername =
    (typeof row?.username === 'string' && row.username) ||
    localHints?.username ||
    (typeof meta.username === 'string' && meta.username) ||
    'utilisateur';
  const username = normalizeUsername(rawUsername);

  const hasRow = Boolean(row);

  const displayName = hasRow
    ? (typeof row?.display_name === 'string' && row.display_name.trim()) ||
      metaDisplayName ||
      localHints?.displayName?.trim() ||
      username
    : localHints?.displayName?.trim() || metaDisplayName || username;

  const bio = hasRow
    ? (typeof row?.bio === 'string' ? row.bio : undefined) ??
      localHints?.bio ??
      'Disponible sur QUID IBI'
    : localHints?.bio ?? 'Disponible sur QUID IBI';

  const city = hasRow
    ? (typeof row?.city === 'string' && row.city.trim()) ||
      localHints?.city?.trim() ||
      'Kinshasa'
    : localHints?.city?.trim() || 'Kinshasa';

  const avatarStyle = hasRow
    ? resolveAvatarStyle(row?.avatar_style ?? meta.avatar_style ?? localHints?.avatarStyle)
    : resolveAvatarStyle(localHints?.avatarStyle ?? meta.avatar_style);

  const avatarPath = hasRow
    ? typeof row?.avatar_path === 'string' && row.avatar_path.trim()
      ? row.avatar_path.trim()
      : null
    : localHints?.avatarPath ?? null;

  const rawDiscoverability = row?.discoverability;
  const discoverability: VisibilityScope =
    rawDiscoverability === 'everyone' ||
    rawDiscoverability === 'contacts' ||
    rawDiscoverability === 'nobody'
      ? rawDiscoverability
      : localHints?.discoverability ?? 'everyone';

  return {
    id: user.id,
    username,
    displayName,
    bio,
    city,
    avatarStyle,
    avatarPath,
    avatarUrl: hasRow
      ? avatarPath && avatarPath === localHints?.avatarPath
        ? localHints?.avatarUrl ?? null
        : null
      : localHints?.avatarUrl ?? null,
    discoverability,
    initials: computeInitials(displayName, username),
    isOnline: true,
    lastSeenLabel: 'En ligne',
  };
}

async function invokeQuiibiAuth(
  body: Record<string, unknown>
): Promise<QuiibiAuthSuccessPayload> {
  if (!supabaseConfig.isConfigured) {
    throw new AuthServiceError(
      'Configuration Supabase manquante (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).',
      'missing_config'
    );
  }

  let response: Response;
  try {
    response = await fetch(`${supabaseConfig.url}/functions/v1/quiibi-auth`, {
      method: 'POST',
      headers: {
        apikey: supabaseConfig.publishableKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthServiceError(
      'Impossible de joindre le serveur QUID IBI. Vérifie ta connexion Internet.',
      'network_error'
    );
  }

  const rawText = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }

  if (!response.ok) {
    throw mapSupabaseError(response.status, parsed as QuiibiAuthErrorPayload);
  }

  return parsed as QuiibiAuthSuccessPayload;
}

async function establishClientSession(payload: QuiibiAuthSuccessPayload): Promise<Session> {
  if (!supabase) {
    throw new AuthServiceError('Client Supabase non initialisé.', 'missing_config');
  }

  const accessToken = payload.session?.access_token ?? payload.access_token;
  const refreshToken = payload.session?.refresh_token ?? payload.refresh_token;

  if (!accessToken || !refreshToken) {
    throw new AuthServiceError(
      'Réponse de session incomplète depuis quiibi-auth.',
      'invalid_session_payload'
    );
  }

  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error || !data.session) {
    throw new AuthServiceError(
      error?.message ?? 'Impossible d’initialiser la session sécurisée.',
      'session_init_failed'
    );
  }

  return data.session;
}

type ProfileReadClient = Pick<NonNullable<typeof supabase>, 'from'>;

export async function fetchMyProfile(
  user: User,
  localHints?: Partial<UserProfile>,
  deps?: {
    client?: ProfileReadClient | null;
    signAvatar?: (path?: string | null) => Promise<string | null>;
  }
): Promise<FetchProfileResult> {
  const preserved = mapDatabaseProfile(null, user, localHints);
  const client = deps && 'client' in deps ? deps.client : supabase;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      profile: preserved,
      syncedFromDb: false,
      status: 'error',
      error: 'Hors connexion : impossible de vérifier ton profil sur Supabase.',
    };
  }

  if (!client) {
    return {
      profile: preserved,
      syncedFromDb: false,
      status: 'error',
      error: 'Client Supabase indisponible.',
    };
  }

  let data: Record<string, unknown> | null = null;
  let error: { message: string } | null = null;
  try {
    const res = await client
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();
    data = (res.data as Record<string, unknown> | null) ?? null;
    error = res.error;
  } catch (err) {
    return {
      profile: preserved,
      syncedFromDb: false,
      status: 'error',
      error:
        err instanceof Error
          ? err.message
          : 'Erreur réseau lors de la récupération du profil.',
    };
  }

  if (error) {
    return {
      profile: preserved,
      syncedFromDb: false,
      status: 'error',
      error: error.message,
    };
  }

  if (!data) {
    return {
      profile: preserved,
      syncedFromDb: false,
      status: 'missing',
    };
  }

  const profile = mapDatabaseProfile(
    data as Record<string, unknown>,
    user,
    localHints
  );

  if (profile.avatarPath && isOwnedAvatarPath(user.id, profile.avatarPath)) {
    const signAvatar = deps?.signAvatar ?? createSignedAvatarUrl;
    const signedUrl = await signAvatar(profile.avatarPath);
    profile.avatarUrl =
      signedUrl ??
      (profile.avatarPath === localHints?.avatarPath ? localHints?.avatarUrl ?? null : null);
  } else {
    profile.avatarUrl = null;
  }

  return {
    profile,
    syncedFromDb: true,
    status: 'synced',
  };
}

export async function updateMyProfile(
  userId: string,
  updates: InitialProfileUpdates
): Promise<{ profileRow: Record<string, unknown> | null; syncedToDb: boolean; error?: string }> {
  const result = await updateProfileDetails(userId, updates);
  return {
    profileRow: result.row ?? null,
    syncedToDb: result.ok,
    error: result.error,
  };
}

export const authService = {
  async registerWithUsername(
    params: {
      username: string;
      password: string;
      displayName: string;
      bio?: string;
      city?: string;
      avatarStyle?: AvatarStyleId;
    },
    deps?: {
      invokeAuth?: typeof invokeQuiibiAuth;
      establishSession?: typeof establishClientSession;
      syncProfile?: typeof updateMyProfile;
      fetchProfile?: typeof fetchMyProfile;
    }
  ): Promise<AuthSessionResult> {
    const usernameCheck = validateUsername(params.username);
    if (!usernameCheck.valid) {
      throw new AuthServiceError(
        usernameCheck.error ?? 'Nom d’utilisateur invalide.',
        'invalid_username',
        400
      );
    }
    const passwordCheck = validatePassword(params.password);
    if (!passwordCheck.valid) {
      throw new AuthServiceError(
        passwordCheck.error ?? 'Mot de passe invalide.',
        'invalid_password',
        400
      );
    }

    const displayName = params.displayName.trim();
    if (!displayName) {
      throw new AuthServiceError('Le nom affiché est requis.', 'invalid_display_name', 400);
    }

    const invokeAuth = deps?.invokeAuth ?? invokeQuiibiAuth;
    const establishSession = deps?.establishSession ?? establishClientSession;
    const syncProfile = deps?.syncProfile ?? updateMyProfile;
    const fetchProfile = deps?.fetchProfile ?? fetchMyProfile;

    const payload = await invokeAuth({
      action: 'register',
      username: usernameCheck.normalized,
      password: params.password,
      displayName,
      display_name: displayName,
    });

    const session = await establishSession(payload);

    const initialUpdates: InitialProfileUpdates = {
      displayName,
      bio: params.bio?.trim() ?? '',
      city: params.city?.trim() || 'Kinshasa',
      avatarStyle: params.avatarStyle ?? 'orbit',
    };

    const syncResult = await syncProfile(session.user.id, initialUpdates);
    const localHints: Partial<UserProfile> = {
      id: session.user.id,
      username: usernameCheck.normalized,
      ...initialUpdates,
    };

    const fetched = await fetchProfile(session.user, localHints);

    if (!syncResult.syncedToDb) {
      return {
        session,
        profile: fetched.profile,
        profileSynced: false,
        profileFetchStatus: fetched.status,
        profileSyncError:
          syncResult.error ??
          'Compte créé, mais la synchronisation complète du profil a échoué.',
        pendingProfileUpdates: initialUpdates,
      };
    }

    if (fetched.syncedFromDb) {
      return {
        session,
        profile: fetched.profile,
        profileSynced: true,
        profileFetchStatus: 'synced',
      };
    }

    if (syncResult.profileRow) {
      return {
        session,
        profile: mapDatabaseProfile(syncResult.profileRow, session.user, localHints),
        profileSynced: true,
        profileFetchStatus: 'synced',
      };
    }

    return {
      session,
      profile: fetched.profile,
      profileSynced: false,
      profileFetchStatus: fetched.status,
      profileSyncError: fetched.error ?? 'Impossible de relire le profil synchronisé.',
      pendingProfileUpdates: initialUpdates,
    };
  },

  async retryProfileSync(
    user: User,
    pendingUpdates: InitialProfileUpdates,
    currentLocalProfile?: Partial<UserProfile>,
    deps?: {
      syncProfile?: typeof updateMyProfile;
      fetchProfile?: typeof fetchMyProfile;
    }
  ): Promise<{
    profile: UserProfile;
    syncedToDb: boolean;
    status: ProfileFetchStatus;
    error?: string;
  }> {
    const syncProfile = deps?.syncProfile ?? updateMyProfile;
    const fetchProfile = deps?.fetchProfile ?? fetchMyProfile;
    const hints: Partial<UserProfile> = {
      ...currentLocalProfile,
      ...pendingUpdates,
      id: user.id,
    };

    const syncResult = await syncProfile(user.id, pendingUpdates);
    if (!syncResult.syncedToDb) {
      return {
        profile: mapDatabaseProfile(null, user, hints),
        syncedToDb: false,
        status: 'error',
        error: syncResult.error ?? 'Échec de synchronisation du profil.',
      };
    }

    const fetched = await fetchProfile(user, hints);
    if (fetched.syncedFromDb) {
      return {
        profile: fetched.profile,
        syncedToDb: true,
        status: 'synced',
      };
    }

    if (syncResult.profileRow) {
      return {
        profile: mapDatabaseProfile(syncResult.profileRow, user, hints),
        syncedToDb: true,
        status: 'synced',
      };
    }

    return {
      profile: fetched.profile,
      syncedToDb: false,
      status: fetched.status,
      error: fetched.error,
    };
  },

  async loginWithUsername(params: {
    username: string;
    password: string;
  }): Promise<AuthSessionResult> {
    const usernameCheck = validateUsername(params.username);
    if (!usernameCheck.valid) {
      throw new AuthServiceError(
        usernameCheck.error ?? 'Nom d’utilisateur invalide.',
        'invalid_username',
        400
      );
    }
    if (!params.password) {
      throw new AuthServiceError('Entre ton mot de passe.', 'invalid_password', 400);
    }

    const payload = await invokeQuiibiAuth({
      action: 'login',
      username: usernameCheck.normalized,
      password: params.password,
    });

    const session = await establishClientSession(payload);
    const fetched = await fetchMyProfile(session.user, {
      id: session.user.id,
      username: usernameCheck.normalized,
    });

    return {
      session,
      profile: fetched.profile,
      profileSynced: fetched.syncedFromDb,
      profileFetchStatus: fetched.status,
      profileSyncError: fetched.error,
    };
  },

  async restoreSession(localHints?: Partial<UserProfile>): Promise<AuthSessionResult | null> {
    if (!supabase) return null;

    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) return null;

    const getScopedHints = (userId: string): Partial<UserProfile> | undefined =>
      localHints && (!localHints.id || localHints.id === userId) ? localHints : undefined;

    // Validate the JWT against Supabase Auth so revoked/expired sessions don't stay active
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (!refreshed.session) {
        await supabase.auth.signOut({ scope: 'local' });
        return null;
      }
      const fetched = await fetchMyProfile(
        refreshed.session.user,
        getScopedHints(refreshed.session.user.id)
      );
      return {
        session: refreshed.session,
        profile: fetched.profile,
        profileSynced: fetched.syncedFromDb,
        profileFetchStatus: fetched.status,
        profileSyncError: fetched.error,
      };
    }

    const fetched = await fetchMyProfile(
      userData.user,
      getScopedHints(userData.user.id)
    );
    return {
      session: data.session,
      profile: fetched.profile,
      profileSynced: fetched.syncedFromDb,
      profileFetchStatus: fetched.status,
      profileSyncError: fetched.error,
    };
  },

  async refreshSession(): Promise<Session | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.refreshSession();
    if (error) return null;
    return data.session;
  },

  async logout(): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      await supabase.auth.signOut({ scope: 'local' });
    }
  },

  onAuthStateChange(
    callback: (event: string, session: Session | null) => void
  ): () => void {
    if (!supabase) return () => {};
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      callback(event, session);
    });
    return () => subscription.unsubscribe();
  },
};
