import { supabase } from '../lib/supabase';
import type {
  AppLanguage,
  ThemeMode,
  UserSettings,
  VisibilityScope,
} from '../types/quidibi';

const VALID_THEMES: ThemeMode[] = ['light', 'dark', 'system'];
const VALID_LANGS: AppLanguage[] = ['fr', 'ln', 'sw', 'en'];
const VALID_VISIBILITY: VisibilityScope[] = ['everyone', 'contacts', 'nobody'];

function normalizeDbTime(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const match = raw.trim().match(/^(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : fallback;
}

export function mapDatabaseUserSettings(
  row: Record<string, unknown> | null | undefined,
  base: UserSettings
): UserSettings {
  if (!row) return base;

  const theme = VALID_THEMES.includes(row.theme as ThemeMode)
    ? (row.theme as ThemeMode)
    : base.theme;
  const language = VALID_LANGS.includes(row.language_code as AppLanguage)
    ? (row.language_code as AppLanguage)
    : 'fr';

  const lastSeenVisibility = VALID_VISIBILITY.includes(
    row.last_seen_visibility as VisibilityScope
  )
    ? (row.last_seen_visibility as VisibilityScope)
    : base.privacy.lastSeenVisibility;

  const onlineVisibility = VALID_VISIBILITY.includes(
    row.online_visibility as VisibilityScope
  )
    ? (row.online_visibility as VisibilityScope)
    : base.privacy.onlineVisibility;

  const avatarVisibility = VALID_VISIBILITY.includes(
    row.avatar_visibility as VisibilityScope
  )
    ? (row.avatar_visibility as VisibilityScope)
    : base.privacy.profilePhotoVisibility;

  const dndEnabled =
    typeof row.do_not_disturb_enabled === 'boolean'
      ? row.do_not_disturb_enabled
      : base.dodo.enabled;

  const dndStart = normalizeDbTime(row.do_not_disturb_start, base.dodo.startTime);
  const dndEnd = normalizeDbTime(row.do_not_disturb_end, base.dodo.endTime);

  const dailyLimit =
    typeof row.daily_data_limit_mb === 'number' && Number.isFinite(row.daily_data_limit_mb)
      ? row.daily_data_limit_mb
      : null;

  return {
    ...base,
    theme,
    language,
    dodo: {
      ...base.dodo,
      enabled: dndEnabled,
      startTime: dndStart,
      endTime: dndEnd,
    },
    privacy: {
      ...base.privacy,
      readReceipts:
        typeof row.read_receipts_enabled === 'boolean'
          ? row.read_receipts_enabled
          : base.privacy.readReceipts,
      lastSeenVisibility,
      onlineVisibility,
      showOnlineStatus: onlineVisibility !== 'nobody',
      profilePhotoVisibility: avatarVisibility,
      phoneDiscoverability:
        typeof row.phone_discoverability === 'boolean'
          ? row.phone_discoverability
          : base.privacy.phoneDiscoverability,
    },
    dataSaver: {
      ...base.dataSaver,
      enabled:
        typeof row.data_saver_enabled === 'boolean'
          ? row.data_saver_enabled
          : base.dataSaver.enabled,
      dailyDataLimitMb: dailyLimit,
    },
  };
}

export function buildUserSettingsPatch(
  prev: UserSettings,
  next: UserSettings
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  if (prev.theme !== next.theme) patch.theme = next.theme;
  if (prev.language !== next.language) patch.language_code = next.language;
  if (prev.privacy.readReceipts !== next.privacy.readReceipts) {
    patch.read_receipts_enabled = next.privacy.readReceipts;
  }
  if (prev.privacy.lastSeenVisibility !== next.privacy.lastSeenVisibility) {
    patch.last_seen_visibility = next.privacy.lastSeenVisibility;
  }
  if (prev.privacy.onlineVisibility !== next.privacy.onlineVisibility) {
    patch.online_visibility = next.privacy.onlineVisibility;
  }
  if (prev.privacy.profilePhotoVisibility !== next.privacy.profilePhotoVisibility) {
    patch.avatar_visibility = next.privacy.profilePhotoVisibility;
  }
  if (prev.privacy.phoneDiscoverability !== next.privacy.phoneDiscoverability) {
    patch.phone_discoverability = next.privacy.phoneDiscoverability;
  }
  if (prev.dataSaver.enabled !== next.dataSaver.enabled) {
    patch.data_saver_enabled = next.dataSaver.enabled;
  }
  if (prev.dataSaver.dailyDataLimitMb !== next.dataSaver.dailyDataLimitMb) {
    patch.daily_data_limit_mb = next.dataSaver.dailyDataLimitMb;
  }
  if (prev.dodo.enabled !== next.dodo.enabled) {
    patch.do_not_disturb_enabled = next.dodo.enabled;
    patch.do_not_disturb_start = next.dodo.startTime;
    patch.do_not_disturb_end = next.dodo.endTime;
  }
  if (prev.dodo.startTime !== next.dodo.startTime) {
    patch.do_not_disturb_start = next.dodo.startTime;
  }
  if (prev.dodo.endTime !== next.dodo.endTime) {
    patch.do_not_disturb_end = next.dodo.endTime;
  }

  return patch;
}

export type UserSettingsSyncStatus = 'synced' | 'not_initialized' | 'error';

export interface FetchUserSettingsResult {
  settings: UserSettings;
  syncedFromDb: boolean;
  status: UserSettingsSyncStatus;
  error?: string;
}

export interface SaveUserSettingsResult {
  ok: boolean;
  settings: UserSettings;
  status: UserSettingsSyncStatus;
  error?: string;
}

type SettingsClient = Pick<NonNullable<typeof supabase>, 'from'>;

export const settingsService = {
  async fetchUserSettings(
    userId: string,
    fallback: UserSettings,
    client: SettingsClient | null = supabase
  ): Promise<FetchUserSettingsResult> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        settings: fallback,
        syncedFromDb: false,
        status: 'error',
        error: 'Hors connexion : impossible de charger vos paramètres depuis Supabase.',
      };
    }

    if (!client) {
      return {
        settings: fallback,
        syncedFromDb: false,
        status: 'error',
        error: 'Client Supabase indisponible.',
      };
    }

    let data: Record<string, unknown> | null = null;
    let error: { message: string } | null = null;
    try {
      const res = await client
        .from('user_settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      data = (res.data as Record<string, unknown> | null) ?? null;
      error = res.error;
    } catch (err) {
      return {
        settings: fallback,
        syncedFromDb: false,
        status: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'Erreur réseau lors du chargement des paramètres.',
      };
    }

    if (error) {
      return {
        settings: fallback,
        syncedFromDb: false,
        status: 'error',
        error: error.message,
      };
    }

    if (!data) {
      return {
        settings: fallback,
        syncedFromDb: false,
        status: 'not_initialized',
      };
    }

    return {
      settings: mapDatabaseUserSettings(data as Record<string, unknown>, fallback),
      syncedFromDb: true,
      status: 'synced',
    };
  },

  async saveUserSettingsPatch(
    userId: string,
    patch: Record<string, unknown>,
    currentSettings: UserSettings,
    client: SettingsClient | null = supabase
  ): Promise<SaveUserSettingsResult> {
    if (Object.keys(patch).length === 0) {
      return { ok: true, settings: currentSettings, status: 'synced' };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        ok: false,
        settings: currentSettings,
        status: 'error',
        error: 'Hors connexion : tes paramètres ne peuvent pas être enregistrés sur Supabase.',
      };
    }

    if (!client) {
      return {
        ok: false,
        settings: currentSettings,
        status: 'error',
        error: 'Client Supabase indisponible.',
      };
    }

    let data: Record<string, unknown> | null = null;
    let error: { message: string } | null = null;
    try {
      const res = await client
        .from('user_settings')
        .update(patch)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();
      data = (res.data as Record<string, unknown> | null) ?? null;
      error = res.error;
    } catch (err) {
      return {
        ok: false,
        settings: currentSettings,
        status: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'Erreur réseau lors de la sauvegarde des paramètres.',
      };
    }

    if (error) {
      return {
        ok: false,
        settings: currentSettings,
        status: 'error',
        error: error.message,
      };
    }
    if (!data) {
      return {
        ok: false,
        settings: currentSettings,
        status: 'not_initialized',
        error: 'Paramètres non initialisés côté serveur : sauvegarde impossible.',
      };
    }

    return {
      ok: true,
      status: 'synced',
      settings: mapDatabaseUserSettings(
        data as Record<string, unknown>,
        currentSettings
      ),
    };
  },
};
