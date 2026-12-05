import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterConversations,
  formatCallDuration,
  generateDeterministicQrMatrix,
  isQuietHoursActive,
  isStatusActive,
  isUuid,
  rollbackFailedOptimisticMessage,
  searchUsersByHandle,
  validatePassword,
  validateUsername,
} from './quidibiLogic';
import {
  formatStorageErrorMessage,
  isOwnedAvatarPath,
  MAX_AVATAR_BYTES,
  uploadAndSaveAvatar,
  validateAvatarFile,
} from '../services/profileService';
import {
  buildUserSettingsPatch,
  mapDatabaseUserSettings,
  settingsService,
} from '../services/settingsService';
import {
  authService,
  fetchMyProfile,
  mapDatabaseProfile,
} from '../services/authService';
import { createInitialSeedStore } from '../services/mockRepository';
import {
  deriveMessageStatus,
  DEVICE_DELIVERY_MIN_DELTA_MS,
  generateClientMessageId,
  mapDatabaseMessage,
  mapMessagingRpcError,
  mergeIncomingMessage,
  MESSAGE_ATTACHMENT_SELECT_COLUMNS,
  MESSAGE_SELECT_COLUMNS,
  messagingService,
} from '../services/messagingService';
import {
  buildChatMediaStoragePath,
  computeWaveformPeaks,
  formatFileSize,
  sanitizeStorageFileName,
  selectSupportedVoiceRecorderMimeType,
  stripMimeParameters,
  validateChatAttachmentFile,
} from './mediaValidation';
import { CHAT_MEDIA_BUCKET, formatChatMediaStorageError } from '../services/mediaService';
import { contactService, mapRemoteProfile, sanitizeSearchToken } from '../services/contactService';
import type { Session, User } from '@supabase/supabase-js';
import type { ChatMessage, Conversation, UserProfile } from '../types/quidibi';

test('validateUsername enforces @username rules aligned with quiibi-auth', () => {
  assert.deepEqual(validateUsername('@Cayo_Kin'), {
    valid: true,
    normalized: 'cayo_kin',
  });
  assert.equal(validateUsername('ab').valid, false);
  assert.equal(validateUsername('cayo.kin').valid, false);
  assert.equal(validateUsername('cayo!kin').valid, false);
  assert.equal(validateUsername('a'.repeat(25)).valid, false);
  assert.equal(validateUsername('admin').valid, false);
});

test('validatePassword enforces 10-128 character range', () => {
  assert.equal(validatePassword('123456789').valid, false);
  assert.equal(validatePassword('MotDePasse2026!').valid, true);
  assert.equal(validatePassword('a'.repeat(129)).valid, false);
});

test('formatCallDuration formats mm:ss accurately', () => {
  assert.equal(formatCallDuration(0), '00:00');
  assert.equal(formatCallDuration(9), '00:09');
  assert.equal(formatCallDuration(125), '02:05');
});

test('filterConversations separates locked chats and sorts pinned first', () => {
  const contacts: UserProfile[] = [
    {
      id: 'u1',
      username: 'nadia.kin',
      displayName: 'Nadia',
      bio: '',
      city: 'Kinshasa',
      avatarStyle: 'orbit',
      initials: 'NK',
      isOnline: true,
      lastSeenLabel: 'En ligne',
    },
  ];
  const convs: Conversation[] = [
    {
      id: 'c1',
      type: 'direct',
      title: 'Nadia',
      participantIds: ['u1'],
      avatarStyle: 'orbit',
      initials: 'NK',
      unreadCount: 0,
      isPinned: false,
      isMuted: false,
      isLocked: false,
      lastMessageText: 'Salut !',
      lastMessageAt: 2000,
      lastMessageSenderId: 'u1',
    },
    {
      id: 'c2',
      type: 'group',
      title: 'AI Day Team',
      participantIds: ['u1'],
      avatarStyle: 'prism',
      initials: 'AI',
      unreadCount: 2,
      isPinned: true,
      isMuted: false,
      isLocked: false,
      lastMessageText: 'Ready pour le 4 décembre',
      lastMessageAt: 1000,
      lastMessageSenderId: 'u1',
    },
    {
      id: 'c3',
      type: 'direct',
      title: 'Secret',
      participantIds: ['u1'],
      avatarStyle: 'wave',
      initials: 'SC',
      unreadCount: 1,
      isPinned: false,
      isMuted: false,
      isLocked: true,
      lastMessageText: 'Verrouillé',
      lastMessageAt: 3000,
      lastMessageSenderId: 'u1',
    },
  ];

  const all = filterConversations(convs, contacts, '', 'all');
  assert.deepEqual(
    all.map((c) => c.id),
    ['c2', 'c1']
  );

  const locked = filterConversations(convs, contacts, '', 'locked');
  assert.deepEqual(
    locked.map((c) => c.id),
    ['c3']
  );

  const byHandle = filterConversations(convs, contacts, '@nadia', 'all');
  assert.equal(byHandle.length, 2);
});

test('searchUsersByHandle matches @username and excludes blocked users', () => {
  const users: UserProfile[] = [
    {
      id: 'u1',
      username: 'glody_dev',
      displayName: 'Glody M.',
      bio: '',
      city: 'Kinshasa',
      avatarStyle: 'pulse',
      initials: 'GM',
      isOnline: true,
      lastSeenLabel: 'En ligne',
    },
    {
      id: 'u2',
      username: 'blocked_user',
      displayName: 'Blocked',
      bio: '',
      city: 'Goma',
      avatarStyle: 'grid',
      initials: 'BU',
      isOnline: false,
      lastSeenLabel: 'Hier',
      isBlocked: true,
    },
  ];

  assert.equal(searchUsersByHandle(users, '@glody').length, 1);
  assert.equal(searchUsersByHandle(users, 'blocked').length, 0);
});

test('isStatusActive checks 24h expiry and isQuietHoursActive handles overnight & boundary Mode Dodo', () => {
  const now = 1_700_000_000_000;
  assert.equal(isStatusActive({ expiresAt: now + 1000 }, now), true);
  assert.equal(isStatusActive({ expiresAt: now - 1000 }, now), false);

  const dodo = { enabled: true, startTime: '22:00', endTime: '07:00', allowFavorites: true };
  assert.equal(isQuietHoursActive(dodo, new Date('2026-12-02T22:00:00')), true);
  assert.equal(isQuietHoursActive(dodo, new Date('2026-12-02T23:59:00')), true);
  assert.equal(isQuietHoursActive(dodo, new Date('2026-12-02T00:00:00')), true);
  assert.equal(isQuietHoursActive(dodo, new Date('2026-12-02T05:00:00')), true);
  assert.equal(isQuietHoursActive(dodo, new Date('2026-12-02T07:00:00')), false);
  assert.equal(isQuietHoursActive(dodo, new Date('2026-12-02T14:00:00')), false);

  const daytime = { enabled: true, startTime: '13:00', endTime: '15:00', allowFavorites: true };
  assert.equal(isQuietHoursActive(daytime, new Date('2026-12-02T14:00:00')), true);
  assert.equal(isQuietHoursActive(daytime, new Date('2026-12-02T15:00:00')), false);
});

test('generateDeterministicQrMatrix builds a 21x21 matrix deterministically', () => {
  const m1 = generateDeterministicQrMatrix('quidibi:@cayo.kin');
  const m2 = generateDeterministicQrMatrix('quidibi:@cayo.kin');
  assert.equal(m1.length, 21);
  assert.equal(m1[0].length, 21);
  assert.deepEqual(m1, m2);
  assert.equal(m1[0][0], true);
  assert.equal(m1[3][3], true);
});

test('validateAvatarFile and isOwnedAvatarPath enforce mime, 5MB limit, and folder ownership', () => {
  assert.deepEqual(validateAvatarFile({ type: 'image/png', size: 1024 }), {
    valid: true,
    extension: 'png',
    mimeType: 'image/png',
  });
  assert.deepEqual(validateAvatarFile({ type: 'image/jpeg', size: MAX_AVATAR_BYTES }), {
    valid: true,
    extension: 'jpg',
    mimeType: 'image/jpeg',
  });
  assert.deepEqual(validateAvatarFile({ type: 'image/jpg', size: 512 }), {
    valid: true,
    extension: 'jpg',
    mimeType: 'image/jpeg',
  });
  assert.deepEqual(validateAvatarFile({ type: '', size: 512, name: 'photo.WEBP' }), {
    valid: true,
    extension: 'webp',
    mimeType: 'image/webp',
  });
  assert.equal(validateAvatarFile({ type: 'image/webp', size: 512 }).extension, 'webp');
  assert.equal(validateAvatarFile({ type: 'image/gif', size: 512 }).valid, false);
  assert.equal(validateAvatarFile({ type: 'image/png', size: 0 }).valid, false);
  assert.equal(
    validateAvatarFile({ type: 'image/png', size: MAX_AVATAR_BYTES + 1 }).valid,
    false
  );

  assert.equal(isOwnedAvatarPath('user-1', 'user-1/avatar_123.png'), true);
  assert.equal(isOwnedAvatarPath('user-1', 'user-2/avatar_123.png'), false);
  assert.equal(isOwnedAvatarPath('user-1', 'user-1/../user-2/avatar.png'), false);
  assert.equal(isOwnedAvatarPath('user-1', null), false);
});

test('mapDatabaseUserSettings and buildUserSettingsPatch map all user_settings columns accurately', () => {
  const base = createInitialSeedStore().settings;
  const mapped = mapDatabaseUserSettings(
    {
      theme: 'dark',
      language_code: 'ln',
      read_receipts_enabled: false,
      last_seen_visibility: 'nobody',
      online_visibility: 'nobody',
      avatar_visibility: 'contacts',
      phone_discoverability: true,
      data_saver_enabled: true,
      daily_data_limit_mb: 150,
      do_not_disturb_enabled: true,
      do_not_disturb_start: '23:30:00',
      do_not_disturb_end: '06:15:00',
    },
    base
  );

  assert.equal(mapped.theme, 'dark');
  assert.equal(mapped.language, 'ln');
  assert.equal(mapped.privacy.readReceipts, false);
  assert.equal(mapped.privacy.lastSeenVisibility, 'nobody');
  assert.equal(mapped.privacy.onlineVisibility, 'nobody');
  assert.equal(mapped.privacy.showOnlineStatus, false);
  assert.equal(mapped.privacy.profilePhotoVisibility, 'contacts');
  assert.equal(mapped.privacy.phoneDiscoverability, true);
  assert.equal(mapped.dataSaver.enabled, true);
  assert.equal(mapped.dataSaver.dailyDataLimitMb, 150);
  assert.equal(mapped.dodo.enabled, true);
  assert.equal(mapped.dodo.startTime, '23:30');
  assert.equal(mapped.dodo.endTime, '06:15');

  const patch = buildUserSettingsPatch(base, mapped);
  assert.deepEqual(patch, {
    theme: 'dark',
    language_code: 'ln',
    read_receipts_enabled: false,
    last_seen_visibility: 'nobody',
    online_visibility: 'nobody',
    avatar_visibility: 'contacts',
    phone_discoverability: true,
    data_saver_enabled: true,
    daily_data_limit_mb: 150,
    do_not_disturb_enabled: true,
    do_not_disturb_start: '23:30',
    do_not_disturb_end: '06:15',
  });
});

function createFakeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-123',
    app_metadata: {},
    user_metadata: {
      username: 'cayo_test',
      display_name: 'Cayo Initial',
    },
    aud: 'authenticated',
    created_at: '2026-12-03T00:00:00.000Z',
    ...overrides,
  };
}

test('registerWithUsername exposes sync failure without creating a second account and supports retryProfileSync', async () => {
  const user = createFakeUser();
  const fakeSession = {
    access_token: 'tok-access',
    refresh_token: 'tok-refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user,
  } as Session;

  let registerCalls = 0;
  let syncCalls = 0;

  const result = await authService.registerWithUsername(
    {
      username: 'cayo_test',
      password: 'Password2026!',
      displayName: 'Cayo Lubumbashi',
      bio: 'Bio réseau test',
      city: 'Lubumbashi',
      avatarStyle: 'prism',
    },
    {
      invokeAuth: async () => {
        registerCalls += 1;
        return { session: fakeSession, user };
      },
      establishSession: async () => fakeSession,
      syncProfile: async () => {
        syncCalls += 1;
        return {
          profileRow: null,
          syncedToDb: false,
          error: 'TypeError: Failed to fetch',
        };
      },
      fetchProfile: async (u, hints) => ({
        profile: mapDatabaseProfile(null, u, hints),
        syncedFromDb: false,
        status: 'error',
        error: 'TypeError: Failed to fetch',
      }),
    }
  );

  assert.equal(registerCalls, 1);
  assert.equal(syncCalls, 1);
  assert.equal(result.session.user.id, 'user-123');
  assert.equal(result.profileSynced, false);
  assert.equal(result.profileFetchStatus, 'error');
  assert.equal(result.profileSyncError, 'TypeError: Failed to fetch');
  assert.deepEqual(result.pendingProfileUpdates, {
    displayName: 'Cayo Lubumbashi',
    bio: 'Bio réseau test',
    city: 'Lubumbashi',
    avatarStyle: 'prism',
  });
  assert.equal(result.profile.city, 'Lubumbashi');
  assert.equal(result.profile.avatarStyle, 'prism');

  // Retrying profile sync reuses the existing account (registerCalls remains 1)
  const retry = await authService.retryProfileSync(
    result.session.user,
    result.pendingProfileUpdates!,
    result.profile,
    {
      syncProfile: async (_userId, updates) => {
        syncCalls += 1;
        return {
          syncedToDb: true,
          profileRow: {
            id: 'user-123',
            username: 'cayo_test',
            display_name: updates.displayName,
            bio: updates.bio,
            city: updates.city,
            avatar_style: updates.avatarStyle,
            discoverability: 'everyone',
          },
        };
      },
      fetchProfile: async (u, hints) => ({
        profile: mapDatabaseProfile(
          {
            id: 'user-123',
            username: 'cayo_test',
            display_name: 'Cayo Lubumbashi',
            bio: 'Bio réseau test',
            city: 'Lubumbashi',
            avatar_style: 'prism',
            discoverability: 'everyone',
          },
          u,
          hints
        ),
        syncedFromDb: true,
        status: 'synced',
      }),
    }
  );

  assert.equal(registerCalls, 1);
  assert.equal(syncCalls, 2);
  assert.equal(retry.syncedToDb, true);
  assert.equal(retry.status, 'synced');
  assert.equal(retry.profile.displayName, 'Cayo Lubumbashi');
  assert.equal(retry.profile.city, 'Lubumbashi');
});

test('fetchUserSettings distinguishes not_initialized from error and never calls upsert/insert', async () => {
  const base = createInitialSeedStore().settings;
  let writeAttempted = false;

  const missingRowClient = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
      upsert: () => {
        writeAttempted = true;
        throw new Error('upsert must not be called');
      },
      insert: () => {
        writeAttempted = true;
        throw new Error('insert must not be called');
      },
    }),
  };

  const missingRes = await settingsService.fetchUserSettings(
    'user-no-row',
    base,
    missingRowClient as unknown as Parameters<typeof settingsService.fetchUserSettings>[2]
  );

  assert.equal(writeAttempted, false);
  assert.equal(missingRes.syncedFromDb, false);
  assert.equal(missingRes.status, 'not_initialized');
  assert.equal(missingRes.error, undefined);
  assert.deepEqual(missingRes.settings, base);

  const errorClient = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: { message: 'network timeout' },
          }),
        }),
      }),
    }),
  };

  const errorRes = await settingsService.fetchUserSettings(
    'user-err',
    base,
    errorClient as unknown as Parameters<typeof settingsService.fetchUserSettings>[2]
  );

  assert.equal(errorRes.syncedFromDb, false);
  assert.equal(errorRes.status, 'error');
  assert.equal(errorRes.error, 'network timeout');
});

test('fetchMyProfile distinguishes missing profile from network error and preserves valid local profile', async () => {
  const user = createFakeUser();
  const validLocalProfile: UserProfile = {
    id: 'user-123',
    username: 'cayo_test',
    displayName: 'Cayo Validé',
    bio: 'Bio déjà synchronisée',
    city: 'Goma',
    avatarStyle: 'pulse',
    avatarPath: 'user-123/avatar_1.png',
    avatarUrl: 'https://signed.example/avatar.png',
    discoverability: 'contacts',
    initials: 'CV',
    isOnline: true,
    lastSeenLabel: 'En ligne',
  };

  const networkErrorClient = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: { message: 'Failed to fetch' },
          }),
        }),
      }),
    }),
  };

  const errRes = await fetchMyProfile(user, validLocalProfile, {
    client: networkErrorClient as unknown as Parameters<typeof fetchMyProfile>[2] extends infer D
      ? D extends { client?: infer C }
        ? C
        : never
      : never,
  });

  assert.equal(errRes.status, 'error');
  assert.equal(errRes.syncedFromDb, false);
  assert.equal(errRes.error, 'Failed to fetch');
  // Must preserve valid profile data rather than resetting to defaults ('Kinshasa', 'orbit', etc.)
  assert.equal(errRes.profile.displayName, 'Cayo Validé');
  assert.equal(errRes.profile.bio, 'Bio déjà synchronisée');
  assert.equal(errRes.profile.city, 'Goma');
  assert.equal(errRes.profile.avatarStyle, 'pulse');
  assert.equal(errRes.profile.avatarPath, 'user-123/avatar_1.png');
  assert.equal(errRes.profile.avatarUrl, 'https://signed.example/avatar.png');
  assert.equal(errRes.profile.discoverability, 'contacts');

  const missingRowClient = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    }),
  };

  const missingRes = await fetchMyProfile(user, undefined, {
    client: missingRowClient as unknown as NonNullable<Parameters<typeof fetchMyProfile>[2]>['client'],
  });

  assert.equal(missingRes.status, 'missing');
  assert.equal(missingRes.syncedFromDb, false);
  assert.equal(missingRes.error, undefined);

  const syncedClient = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: 'user-123',
              username: 'cayo_test',
              display_name: 'Cayo DB',
              bio: 'Bio DB',
              city: 'Bukavu',
              avatar_style: 'horizon',
              avatar_path: 'user-123/avatar_db.png',
              discoverability: 'nobody',
            },
            error: null,
          }),
        }),
      }),
    }),
  };

  const syncedRes = await fetchMyProfile(user, validLocalProfile, {
    client: syncedClient as unknown as NonNullable<Parameters<typeof fetchMyProfile>[2]>['client'],
    signAvatar: async (p) => `https://signed.example/${p}`,
  });

  assert.equal(syncedRes.status, 'synced');
  assert.equal(syncedRes.syncedFromDb, true);
  assert.equal(syncedRes.profile.displayName, 'Cayo DB');
  assert.equal(syncedRes.profile.city, 'Bukavu');
  assert.equal(syncedRes.profile.avatarStyle, 'horizon');
  assert.equal(syncedRes.profile.avatarUrl, 'https://signed.example/user-123/avatar_db.png');
});

test('formatStorageErrorMessage never hides real HTTP status behind Failed to fetch', () => {
  assert.match(
    formatStorageErrorMessage({ statusCode: '403', message: 'new row violates row-level security policy' }),
    /403/
  );
  assert.match(
    formatStorageErrorMessage({ status: 401, message: 'JWT expired' }),
    /401/
  );
  assert.match(
    formatStorageErrorMessage({ statusCode: '413', message: 'Payload too large' }),
    /413/
  );
  assert.match(
    formatStorageErrorMessage({ message: 'Failed to fetch', originalError: new TypeError('Failed to fetch') }),
    /Connexion au serveur Storage impossible/
  );
});

test('uploadAndSaveAvatar verifies session, uploads ArrayBuffer, rolls back on DB failure, and preserves previous avatar on failure', async () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
  const fakeFile = new File([bytes], 'avatar.png', { type: 'image/png' });

  // 1. User mismatch blocked before any Storage call
  let storageCalled = false;
  const mismatchClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jwt',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: 'other-user' },
          },
        },
        error: null,
      }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
    },
    storage: {
      from: () => {
        storageCalled = true;
        return {};
      },
    },
  };
  const mismatchRes = await uploadAndSaveAvatar(
    { userId: 'user-123', file: fakeFile, previousAvatarPath: 'user-123/old.png' },
    { client: mismatchClient as unknown as NonNullable<Parameters<typeof uploadAndSaveAvatar>[1]>['client'] }
  );
  assert.equal(mismatchRes.ok, false);
  assert.equal(storageCalled, false);

  // 2. Network error during upload keeps previous avatar untouched (never calls remove)
  const removedPaths: string[] = [];
  let uploadedPayloadIsArrayBuffer = false;
  const networkFailClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jwt',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: 'user-123' },
          },
        },
        error: null,
      }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
    },
    storage: {
      from: () => ({
        upload: async (_path: string, body: unknown) => {
          uploadedPayloadIsArrayBuffer = body instanceof ArrayBuffer;
          return { data: null, error: { message: 'Failed to fetch' } };
        },
        remove: async (paths: string[]) => {
          removedPaths.push(...paths);
          return { data: [], error: null };
        },
      }),
    },
  };
  const failRes = await uploadAndSaveAvatar(
    { userId: 'user-123', file: fakeFile, previousAvatarPath: 'user-123/old.png' },
    { client: networkFailClient as unknown as NonNullable<Parameters<typeof uploadAndSaveAvatar>[1]>['client'] }
  );
  assert.equal(failRes.ok, false);
  assert.equal(uploadedPayloadIsArrayBuffer, true);
  assert.deepEqual(removedPaths, []);

  // 3. DB update failure rolls back NEW upload and does NOT delete previousAvatarPath
  let uploadedPath = '';
  const dbRemovedPaths: string[] = [];
  const dbFailClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jwt',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: 'user-123' },
          },
        },
        error: null,
      }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
    },
    storage: {
      from: () => ({
        upload: async (path: string) => {
          uploadedPath = path;
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          dbRemovedPaths.push(...paths);
          return { data: [], error: null };
        },
      }),
    },
    from: () => ({
      update: () => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => ({ data: null, error: { message: 'permission denied' } }),
          }),
        }),
      }),
    }),
  };
  const dbFailRes = await uploadAndSaveAvatar(
    { userId: 'user-123', file: fakeFile, previousAvatarPath: 'user-123/old.png' },
    { client: dbFailClient as unknown as NonNullable<Parameters<typeof uploadAndSaveAvatar>[1]>['client'] }
  );
  assert.equal(dbFailRes.ok, false);
  assert.deepEqual(dbRemovedPaths, [uploadedPath]);
  assert.equal(dbRemovedPaths.includes('user-123/old.png'), false);

  // 4. Success: uploads ArrayBuffer, updates profiles, removes old avatar, returns signed URL
  const deletedOnSuccess: string[] = [];
  const successClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jwt',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: 'user-123' },
          },
        },
        error: null,
      }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
    },
    storage: {
      from: () => ({
        upload: async (path: string, body: unknown, opts: { contentType?: string }) => {
          assert.equal(body instanceof ArrayBuffer, true);
          assert.equal(opts.contentType, 'image/png');
          assert.equal(path.startsWith('user-123/avatar_'), true);
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          deletedOnSuccess.push(...paths);
          return { data: [], error: null };
        },
      }),
    },
    from: () => ({
      update: (patch: { avatar_path: string }) => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => ({ data: { id: 'user-123', avatar_path: patch.avatar_path }, error: null }),
          }),
        }),
      }),
    }),
  };
  const okRes = await uploadAndSaveAvatar(
    {
      userId: 'user-123',
      file: fakeFile,
      prebufferedBytes: bytes,
      previousAvatarPath: 'user-123/old.png',
    },
    {
      client: successClient as unknown as NonNullable<Parameters<typeof uploadAndSaveAvatar>[1]>['client'],
      signAvatar: async (p) => `https://signed.example/${p}`,
    }
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.avatarPath?.startsWith('user-123/avatar_'), true);
  assert.equal(okRes.avatarUrl, `https://signed.example/${okRes.avatarPath}`);
  assert.deepEqual(deletedOnSuccess, ['user-123/old.png']);
});

test('deriveMessageStatus separates server storage (trigger delivered_at), explicit device delivery, and read_at', () => {
  const currentUserId = 'user-current';
  const peerUserId = 'user-peer';
  const createdAt = '2026-12-03T18:00:00.000Z';

  // 1. Sender perspective: no peer receipts -> sent
  const msgFromMe = { sender_id: currentUserId, created_at: createdAt };
  assert.equal(deriveMessageStatus(msgFromMe, [], currentUserId), 'sent');

  // 2. Sender perspective: automatic `after_message_insert` trigger receipt (within <= 2000ms of created_at)
  // MUST stay 'sent' (Enregistré sur le serveur) and NOT falsely claim recipient device delivery
  const triggerReceipt = [
    {
      message_id: 'm1',
      user_id: peerUserId,
      delivered_at: '2026-12-03T18:00:00.500Z',
      read_at: null,
    },
  ];
  assert.equal(deriveMessageStatus(msgFromMe, triggerReceipt, currentUserId), 'sent');

  // 3. Sender perspective: missing created_at with only delivered_at also stays 'sent'
  assert.equal(
    deriveMessageStatus({ sender_id: currentUserId }, triggerReceipt, currentUserId),
    'sent'
  );

  // 4. Sender perspective: explicit device delivery strictly later than DEVICE_DELIVERY_MIN_DELTA_MS -> delivered
  const explicitDeviceDelivery = [
    {
      message_id: 'm1',
      user_id: peerUserId,
      delivered_at: new Date(Date.parse(createdAt) + DEVICE_DELIVERY_MIN_DELTA_MS + 500).toISOString(),
      read_at: null,
    },
  ];
  assert.equal(deriveMessageStatus(msgFromMe, explicitDeviceDelivery, currentUserId), 'delivered');

  // 5. Sender perspective: peer receipt with read_at -> read
  const readReceipt = [
    {
      message_id: 'm1',
      user_id: peerUserId,
      delivered_at: '2026-12-03T18:00:00.100Z',
      read_at: '2026-12-03T18:05:00.000Z',
    },
  ];
  assert.equal(deriveMessageStatus(msgFromMe, readReceipt, currentUserId), 'read');

  // 6. Recipient perspective: my receipt has read_at -> read; without read_at -> delivered
  const msgFromPeer = { sender_id: peerUserId, created_at: createdAt };
  assert.equal(
    deriveMessageStatus(
      msgFromPeer,
      [{ message_id: 'm1', user_id: currentUserId, delivered_at: createdAt, read_at: '2026-12-03T18:02:00.000Z' }],
      currentUserId
    ),
    'read'
  );
  assert.equal(
    deriveMessageStatus(
      msgFromPeer,
      [{ message_id: 'm1', user_id: currentUserId, delivered_at: createdAt, read_at: null }],
      currentUserId
    ),
    'delivered'
  );
});

test('messagingService validates inputs and maps RPC errors cleanly', async () => {
  const selfRes = await messagingService.getOrCreateDirectConversation('same-id', 'same-id');
  assert.equal(selfRes.ok, false);
  assert.equal(selfRes.reason, 'invalid_participant');

  const emptyRes = await messagingService.sendMessage({
    conversationId: 'conv-1',
    senderId: 'user-1',
    text: '   ',
  });
  assert.equal(emptyRes.message, undefined);
  assert.equal(emptyRes.error, 'Message vide.');

  assert.equal(
    mapMessagingRpcError({ code: 'P0001', message: 'contact request must be accepted' }).reason,
    'contact_not_accepted'
  );
  assert.equal(
    mapMessagingRpcError({ code: 'P0001', message: 'user is blocked' }).reason,
    'blocked'
  );
  assert.equal(
    mapMessagingRpcError({ code: 'P0001', message: 'invalid participant' }).reason,
    'invalid_participant'
  );
  assert.equal(
    mapMessagingRpcError({ status: 401, message: 'JWT expired' }).reason,
    'unauthenticated'
  );
});

test('getOrCreateDirectConversation uses start_direct_conversation RPC and never inserts into conversations or conversation_members', async () => {
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const forbiddenMutations: string[] = [];
  const convUuid = '11111111-1111-4111-8111-111111111111';
  const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  const mockClient = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return { data: convUuid, error: null };
    },
    from: (table: string) => ({
      insert: () => {
        forbiddenMutations.push(`insert:${table}`);
        throw new Error(`Forbidden direct insert into ${table}`);
      },
      update: () => {
        forbiddenMutations.push(`update:${table}`);
        throw new Error(`Forbidden direct update on ${table}`);
      },
      select: () => {
        if (table === 'conversations') {
          return {
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: convUuid,
                  created_at: '2026-12-04T08:00:00.000Z',
                  updated_at: '2026-12-04T08:00:00.000Z',
                  created_by: userA,
                  title: null,
                  last_message_at: '2026-12-04T08:00:00.000Z',
                },
                error: null,
              }),
            }),
          };
        }
        if (table === 'conversation_members') {
          return {
            eq: async () => ({
              data: [
                { conversation_id: convUuid, user_id: userA },
                { conversation_id: convUuid, user_id: userB },
              ],
              error: null,
            }),
          };
        }
        if (table === 'profiles') {
          return {
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: userB,
                  username: 'ndeko_e2e',
                  display_name: 'Ndeko Test',
                  avatar_style: 'wave',
                },
                error: null,
              }),
            }),
          };
        }
        throw new Error(`Unexpected select on ${table}`);
      },
    }),
  };

  const res = await messagingService.getOrCreateDirectConversation(userA, userB, {
    client: mockClient as unknown as NonNullable<
      Parameters<typeof messagingService.getOrCreateDirectConversation>[2]
    >['client'],
  });

  assert.equal(res.ok, true);
  assert.equal(res.conversationId, convUuid);
  assert.deepEqual(rpcCalls, [
    { fn: 'start_direct_conversation', args: { p_other_user: userB } },
  ]);
  assert.deepEqual(forbiddenMutations, []);
  assert.equal(res.conversation?.type, 'direct');
  assert.equal(res.conversation?.title, 'Ndeko Test');
  assert.deepEqual(res.conversation?.participantIds, [userB]);

  // Refusal on unaccepted contact propagates contact_not_accepted reason
  const refusalClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'P0001', message: 'contact request must be accepted' },
    }),
  };
  const refused = await messagingService.getOrCreateDirectConversation(userA, userB, {
    client: refusalClient as unknown as NonNullable<
      Parameters<typeof messagingService.getOrCreateDirectConversation>[2]
    >['client'],
  });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'contact_not_accepted');
});

test('sendMessage uses UUID client_message_id, never updates conversations directly, and handles 23505 idempotency', async () => {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const generated = generateClientMessageId();
  assert.match(generated, uuidRegex);

  let updatedConversations = false;
  let capturedPayload: Record<string, unknown> | null = null;
  const convId = '11111111-1111-4111-8111-111111111111';
  const senderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const msgId = '22222222-2222-4222-8222-222222222222';
  const replyId = '33333333-3333-4333-8333-333333333333';

  const insertClient = {
    from: (table: string) => {
      if (table === 'conversations') {
        return {
          update: () => {
            updatedConversations = true;
            throw new Error('Frontend must NEVER update public.conversations directly');
          },
        };
      }
      return {
        insert: (payload: Record<string, unknown>) => {
          capturedPayload = payload;
          return {
            select: (cols: string) => {
              assert.equal(cols, MESSAGE_SELECT_COLUMNS);
              return {
                single: async () => ({
                  data: {
                    id: msgId,
                    conversation_id: payload.conversation_id,
                    sender_id: payload.sender_id,
                    message_type: payload.message_type,
                    client_message_id: payload.client_message_id,
                    reply_to_message_id: payload.reply_to_message_id,
                    body: payload.body,
                    ciphertext: null,
                    encryption_nonce: null,
                    encryption_version: null,
                    created_at: '2026-12-04T09:00:00.000Z',
                    edited_at: null,
                    deleted_at: null,
                  },
                  error: null,
                }),
              };
            },
          };
        },
      };
    },
  };

  const sent = await messagingService.sendMessage(
    {
      conversationId: convId,
      senderId,
      text: 'Mbote Kinshasa!',
      replyToMessageId: replyId,
    },
    {
      client: insertClient as unknown as NonNullable<
        Parameters<typeof messagingService.sendMessage>[1]
      >['client'],
    }
  );

  assert.equal(updatedConversations, false);
  const sentPayload = capturedPayload as Record<string, unknown> | null;
  assert.ok(sentPayload);
  assert.equal(sentPayload.message_type, 'text');
  assert.equal(sentPayload.reply_to_message_id, replyId);
  assert.equal(sentPayload.encryption_version, 0);
  assert.equal(sentPayload.ciphertext, null);
  assert.equal(sentPayload.encryption_nonce, null);
  assert.match(String(sentPayload.client_message_id), uuidRegex);
  assert.equal(sent.message?.id, msgId);
  assert.equal(sent.message?.status, 'sent');
  assert.equal(sent.message?.text, 'Mbote Kinshasa!');

  // Duplicate 23505 recovery returns existing server row idempotently
  const fixedClientMsgId = '44444444-4444-4444-8444-444444444444';
  const duplicateClient = {
    from: () => ({
      insert: () => ({
        select: () => ({
          single: async () => ({
            data: null,
            error: { code: '23505', message: 'duplicate key value violates unique constraint' },
          }),
        }),
      }),
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: msgId,
                conversation_id: convId,
                sender_id: senderId,
                message_type: 'text',
                client_message_id: fixedClientMsgId,
                reply_to_message_id: null,
                body: 'Idempotent msg',
                ciphertext: null,
                encryption_nonce: null,
                encryption_version: null,
                created_at: '2026-12-04T09:00:00.000Z',
                edited_at: null,
                deleted_at: null,
              },
              error: null,
            }),
          }),
        }),
      }),
    }),
  };

  const recovered = await messagingService.sendMessage(
    {
      conversationId: convId,
      senderId,
      text: 'Idempotent msg',
      clientMessageId: fixedClientMsgId,
    },
    {
      client: duplicateClient as unknown as NonNullable<
        Parameters<typeof messagingService.sendMessage>[1]
      >['client'],
    }
  );
  assert.equal(recovered.error, undefined);
  assert.equal(recovered.message?.id, msgId);
  assert.equal(recovered.message?.clientMessageId, fixedClientMsgId);
});

test('mergeIncomingMessage deduplicates optimistic, RPC, and Realtime messages and preserves highest status', () => {
  const clientMsgId = '55555555-5555-4555-8555-555555555555';
  const optimistic = {
    id: 'optimistic-1',
    conversationId: 'c1',
    senderId: 'uA',
    text: 'Bonjour',
    createdAt: 1000,
    status: 'sending' as const,
    clientMessageId: clientMsgId,
    reactions: [],
  };

  // Realtime INSERT arrives with real server UUID and matching clientMessageId
  const fromRealtime = {
    id: 'server-uuid-1',
    conversationId: 'c1',
    senderId: 'uA',
    text: 'Bonjour',
    createdAt: 1001,
    status: 'sent' as const,
    clientMessageId: clientMsgId,
    reactions: [],
  };

  const step1 = mergeIncomingMessage([optimistic], fromRealtime);
  assert.equal(step1.length, 1);
  assert.equal(step1[0].id, 'server-uuid-1');
  assert.equal(step1[0].status, 'sent');

  // If receipt upgraded it to 'read', a duplicate INSERT with 'sent' must NOT downgrade it
  const readList = [{ ...step1[0], status: 'read' as const }];
  const step2 = mergeIncomingMessage(readList, fromRealtime);
  assert.equal(step2.length, 1);
  assert.equal(step2[0].status, 'read');
});

test('fetchMessages paginates chronologically and markMessageRead updates only read_at', async () => {
  const convId = '11111111-1111-4111-8111-111111111111';
  const me = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const peer = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  const fetchClient = {
    from: (table: string) => {
      if (table === 'messages') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  // Returned newest-first from Supabase
                  data: [
                    {
                      id: 'm2',
                      conversation_id: convId,
                      sender_id: peer,
                      message_type: 'text',
                      client_message_id: null,
                      reply_to_message_id: null,
                      body: 'Supprimé côté serveur',
                      ciphertext: null,
                      encryption_nonce: null,
                      encryption_version: null,
                      created_at: '2026-12-04T10:01:00.000Z',
                      edited_at: null,
                      deleted_at: '2026-12-04T10:02:00.000Z',
                    },
                    {
                      id: 'm1',
                      conversation_id: convId,
                      sender_id: me,
                      message_type: 'text',
                      client_message_id: null,
                      reply_to_message_id: null,
                      body: 'Premier message édité',
                      ciphertext: null,
                      encryption_nonce: null,
                      encryption_version: null,
                      created_at: '2026-12-04T10:00:00.000Z',
                      edited_at: '2026-12-04T10:00:30.000Z',
                      deleted_at: null,
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          in: async () => ({
            data: [
              {
                message_id: 'm1',
                user_id: peer,
                delivered_at: '2026-12-04T10:00:00.200Z',
                read_at: null,
              },
            ],
            error: null,
          }),
        }),
      };
    },
  };

  const page = await messagingService.fetchMessages(convId, me, null, 2, {
    client: fetchClient as unknown as NonNullable<
      Parameters<typeof messagingService.fetchMessages>[4]
    >['client'],
  });

  assert.equal(page.error, undefined);
  assert.equal(page.hasMore, true);
  assert.equal(page.nextCursor, '2026-12-04T10:00:00.000Z');
  assert.deepEqual(
    page.messages.map((m) => m.id),
    ['m1', 'm2']
  );
  // m1 only has trigger delivered_at (+200ms), so status remains 'sent'
  assert.equal(page.messages[0].status, 'sent');
  assert.ok(page.messages[0].editedAt);
  // m2 has deleted_at -> body cleared
  assert.equal(page.messages[1].text, '');
  assert.ok(page.messages[1].deletedAt);

  // markMessageRead updates only read_at with is('read_at', null)
  let updatedPatch: Record<string, unknown> | null = null;
  const readClient = {
    from: () => ({
      update: (patch: Record<string, unknown>) => {
        updatedPatch = patch;
        return {
          eq: () => ({
            eq: () => ({
              is: (col: string, val: unknown) => {
                assert.equal(col, 'read_at');
                assert.equal(val, null);
                return {
                  select: async () => ({ data: [{ message_id: 'm2' }], error: null }),
                };
              },
            }),
          }),
        };
      },
    }),
  };

  const readRes = await messagingService.markMessageRead('m2', me, {
    client: readClient as unknown as NonNullable<
      Parameters<typeof messagingService.markMessageRead>[2]
    >['client'],
  });
  assert.equal(readRes.ok, true);
  assert.ok(updatedPatch);
  assert.deepEqual(Object.keys(updatedPatch), ['read_at']);
});

test('contactService searches remote profiles, filters blocked users, and loads contact state', async () => {
  const me = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const peerAccepted = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const peerPending = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const peerBlocked = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  const mapped = mapRemoteProfile({
    id: peerAccepted,
    username: 'nadia_kin',
    display_name: 'Nadia Kin',
    bio: 'Kinshasa',
    city: 'Kinshasa',
    avatar_style: 'orbit',
    avatar_path: null,
    discoverability: 'everyone',
  });
  assert.equal(mapped.username, 'nadia_kin');
  assert.equal(mapped.initials, 'NK');

  const searchClient = {
    from: (table: string) => {
      if (table === 'user_blocks') {
        return {
          select: () => ({
            or: async () => ({
              data: [{ blocker_id: me, blocked_id: peerBlocked }],
              error: null,
            }),
          }),
        };
      }
      return {
        select: () => ({
          neq: () => ({
            or: () => ({
              limit: async () => ({
                data: [
                  {
                    id: peerAccepted,
                    username: 'nadia_kin',
                    display_name: 'Nadia Kin',
                    bio: '',
                    city: 'Kinshasa',
                    avatar_style: 'orbit',
                    avatar_path: null,
                    discoverability: 'everyone',
                  },
                  {
                    id: peerBlocked,
                    username: 'nadia_blocked',
                    display_name: 'Nadia Blocked',
                    bio: '',
                    city: 'Kinshasa',
                    avatar_style: 'grid',
                    avatar_path: null,
                    discoverability: 'everyone',
                  },
                ],
                error: null,
              }),
            }),
          }),
        }),
      };
    },
  };

  const searchRes = await contactService.searchRemoteProfiles('@nadia', me, {
    client: searchClient as unknown as NonNullable<
      Parameters<typeof contactService.searchRemoteProfiles>[2]
    >['client'],
    signAvatar: async () => null,
  });
  assert.equal(searchRes.error, undefined);
  assert.deepEqual(
    searchRes.profiles.map((p) => p.id),
    [peerAccepted]
  );

  const stateClient = {
    from: (table: string) => {
      if (table === 'contact_requests') {
        return {
          select: () => ({
            or: async () => ({
              data: [
                {
                  id: 'req-acc',
                  sender_id: me,
                  recipient_id: peerAccepted,
                  status: 'accepted',
                  created_at: '2026-12-03T10:00:00.000Z',
                  responded_at: '2026-12-03T10:01:00.000Z',
                },
                {
                  id: 'req-in',
                  sender_id: peerPending,
                  recipient_id: me,
                  status: 'pending',
                  created_at: '2026-12-04T09:00:00.000Z',
                  responded_at: null,
                },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'user_blocks') {
        return {
          select: () => ({
            or: async () => ({
              data: [
                {
                  blocker_id: me,
                  blocked_id: peerBlocked,
                  created_at: '2026-12-04T08:00:00.000Z',
                },
              ],
              error: null,
            }),
          }),
        };
      }
      return {
        select: () => ({
          in: async () => ({
            data: [
              { id: peerAccepted, username: 'nadia_kin', display_name: 'Nadia Kin', avatar_style: 'orbit', discoverability: 'everyone' },
              { id: peerPending, username: 'pending_user', display_name: 'Pending User', avatar_style: 'pulse', discoverability: 'everyone' },
              { id: peerBlocked, username: 'blocked_user', display_name: 'Blocked User', avatar_style: 'grid', discoverability: 'everyone' },
            ],
            error: null,
          }),
        }),
      };
    },
  };

  const state = await contactService.fetchContactState(me, {
    client: stateClient as unknown as NonNullable<
      Parameters<typeof contactService.fetchContactState>[1]
    >['client'],
    signAvatar: async () => null,
  });
  assert.equal(state.error, undefined);
  assert.deepEqual(state.acceptedContacts.map((c) => c.id), [peerAccepted]);
  assert.deepEqual(state.blockedUsers.map((c) => c.id), [peerBlocked]);
  assert.deepEqual(state.incomingRequests.map((r) => r.fromUserId), [peerPending]);
  assert.equal(state.outgoingRequests.length, 0);
});

test('sendMessage enforces honest encryption_version schema rules and never sends null', async () => {
  const convId = '11111111-1111-4111-8111-111111111111';
  const senderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let insertCalled = false;
  let capturedEncryptedPayload: Record<string, unknown> | null = null;

  const client = {
    from: () => ({
      insert: (payload: Record<string, unknown>) => {
        insertCalled = true;
        capturedEncryptedPayload = payload;
        return {
          select: () => ({
            single: async () => ({
              data: {
                id: '22222222-2222-4222-8222-222222222222',
                conversation_id: convId,
                sender_id: senderId,
                message_type: 'text',
                client_message_id: payload.client_message_id,
                reply_to_message_id: null,
                body: payload.body,
                ciphertext: payload.ciphertext,
                encryption_nonce: payload.encryption_nonce,
                encryption_version: payload.encryption_version,
                created_at: '2026-12-04T12:00:00.000Z',
                edited_at: null,
                deleted_at: null,
              },
              error: null,
            }),
          }),
        };
      },
    }),
  };

  // Reject unencrypted plaintext falsely claiming encryptionVersion >= 1
  const fakeEncrypted = await messagingService.sendMessage(
    { conversationId: convId, senderId, text: 'Plaintext', encryptionVersion: 1 },
    { client: client as unknown as NonNullable<Parameters<typeof messagingService.sendMessage>[1]>['client'] }
  );
  assert.ok(fakeEncrypted.error);
  assert.equal(insertCalled, false);

  // Reject ciphertext without nonce/version
  const incompleteCipher = await messagingService.sendMessage(
    { conversationId: convId, senderId, text: '', ciphertext: 'abc123' },
    { client: client as unknown as NonNullable<Parameters<typeof messagingService.sendMessage>[1]>['client'] }
  );
  assert.ok(incompleteCipher.error);
  assert.equal(insertCalled, false);

  // Accept complete encrypted payload with encryptionVersion >= 1
  const validCipher = await messagingService.sendMessage(
    {
      conversationId: convId,
      senderId,
      text: '',
      ciphertext: 'ciphertext-b64',
      encryptionNonce: 'nonce-b64',
      encryptionVersion: 1,
    },
    { client: client as unknown as NonNullable<Parameters<typeof messagingService.sendMessage>[1]>['client'] }
  );
  assert.equal(validCipher.error, undefined);
  assert.equal(insertCalled, true);
  assert.equal(capturedEncryptedPayload?.['encryption_version'], 1);
  assert.equal(capturedEncryptedPayload?.['ciphertext'], 'ciphertext-b64');
  assert.equal(capturedEncryptedPayload?.['encryption_nonce'], 'nonce-b64');
});

test('messagingService rejects non-UUID mock conversation IDs such as conv_nadia without calling Supabase', async () => {
  const validUserId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let dbCalled = false;
  const trapClient = {
    from: () => {
      dbCalled = true;
      throw new Error('Supabase must not be called for non-UUID mock IDs');
    },
    rpc: async () => {
      dbCalled = true;
      throw new Error('Supabase RPC must not be called for non-UUID mock IDs');
    },
  };

  assert.equal(isUuid('conv_nadia'), false);
  assert.equal(isUuid(validUserId), true);

  const fetchRes = await messagingService.fetchMessages('conv_nadia', validUserId, null, 30, {
    client: trapClient as unknown as NonNullable<Parameters<typeof messagingService.fetchMessages>[4]>['client'],
  });
  assert.ok(fetchRes.error);

  const sendRes = await messagingService.sendMessage(
    { conversationId: 'conv_nadia', senderId: validUserId, text: 'Hello' },
    { client: trapClient as unknown as NonNullable<Parameters<typeof messagingService.sendMessage>[1]>['client'] }
  );
  assert.ok(sendRes.error);

  const readRes = await messagingService.markConversationRead('conv_nadia', validUserId, {
    client: trapClient as unknown as NonNullable<Parameters<typeof messagingService.markConversationRead>[2]>['client'],
  });
  assert.equal(readRes.ok, false);

  const rpcRes = await messagingService.getOrCreateDirectConversation('u_me', validUserId, {
    client: trapClient as unknown as NonNullable<Parameters<typeof messagingService.getOrCreateDirectConversation>[2]>['client'],
  });
  assert.equal(rpcRes.ok, false);
  assert.equal(dbCalled, false);
});

test('acceptContactRequest and declineContactRequest call respond_contact_request RPC and never update contact_requests directly', async () => {
  const reqId = '11111111-1111-4111-8111-111111111111';
  const me = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

  const rpcClient = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return { data: null, error: null };
    },
    from: () => ({
      update: () => {
        throw new Error('Direct UPDATE on contact_requests is forbidden');
      },
    }),
  };

  const acc = await contactService.acceptContactRequest(reqId, me, {
    client: rpcClient as unknown as NonNullable<Parameters<typeof contactService.acceptContactRequest>[2]>['client'],
  });
  assert.equal(acc.ok, true);

  const dec = await contactService.declineContactRequest(reqId, me, {
    client: rpcClient as unknown as NonNullable<Parameters<typeof contactService.declineContactRequest>[2]>['client'],
  });
  assert.equal(dec.ok, true);

  assert.deepEqual(rpcCalls, [
    { fn: 'respond_contact_request', args: { p_request_id: reqId, p_accept: true } },
    { fn: 'respond_contact_request', args: { p_request_id: reqId, p_accept: false } },
  ]);

  const unavailableClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'P0002', message: 'request unavailable' },
    }),
  };
  const errRes = await contactService.acceptContactRequest(reqId, me, {
    client: unavailableClient as unknown as NonNullable<Parameters<typeof contactService.acceptContactRequest>[2]>['client'],
  });
  assert.equal(errRes.ok, false);
  assert.match(errRes.error ?? '', /plus disponible/i);
});

test('sanitizeSearchToken preserves and escapes underscores and searchRemoteProfiles skips private peer avatar signing', async () => {
  assert.equal(sanitizeSearchToken('@ndeko_e2e_83474'), 'ndeko\\_e2e\\_83474');
  assert.equal(sanitizeSearchToken('@Cayo_UI_E2E_9025'), 'cayo\\_ui\\_e2e\\_9025');
  assert.equal(sanitizeSearchToken('a%b,(c)'), 'a\\%bc');

  const me = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const peerB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  let capturedOrFilter = '';
  let signCalls = 0;

  const client = {
    from: (table: string) => {
      if (table === 'user_blocks') {
        return {
          select: () => ({
            or: async () => ({ data: [], error: null }),
          }),
        };
      }
      return {
        select: () => ({
          neq: () => ({
            or: (expr: string) => {
              capturedOrFilter = expr;
              return {
                limit: async () => ({
                  data: [
                    {
                      id: peerB,
                      username: 'ndeko_e2e_83474',
                      display_name: 'Ndeko E2E',
                      bio: '',
                      city: 'Kinshasa',
                      avatar_style: 'wave',
                      avatar_path: `${peerB}/avatar_123.png`,
                      discoverability: 'everyone',
                    },
                  ],
                  error: null,
                }),
              };
            },
          }),
        }),
      };
    },
  };

  const res = await contactService.searchRemoteProfiles('@ndeko_e2e_83474', me, {
    client: client as unknown as NonNullable<Parameters<typeof contactService.searchRemoteProfiles>[2]>['client'],
    signAvatar: async () => {
      signCalls += 1;
      return 'https://should-not-be-called';
    },
  });

  assert.equal(res.error, undefined);
  assert.equal(
    capturedOrFilter,
    'username.ilike.%ndeko\\_e2e\\_83474%,display_name.ilike.%ndeko\\_e2e\\_83474%'
  );
  assert.equal(signCalls, 0);
  assert.equal(res.profiles.length, 1);
  assert.equal(res.profiles[0].username, 'ndeko_e2e_83474');
  assert.equal(res.profiles[0].avatarUrl, null);
});

test('rollbackFailedOptimisticMessage removes ghost message and restores previous conversation preview', () => {
  const convId = '11111111-1111-4111-8111-111111111111';
  const me = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const peer = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  const savedMsg: ChatMessage = {
    id: 'msg-saved-1',
    conversationId: convId,
    senderId: peer,
    text: 'Message enregistré',
    createdAt: 1000,
    status: 'read',
    reactions: [],
  };
  const failedOptimistic: ChatMessage = {
    id: 'temp_fail',
    conversationId: convId,
    senderId: me,
    text: 'Message fantôme',
    createdAt: 2000,
    status: 'sending',
    reactions: [],
  };

  const convWithOptimistic: Conversation = {
    id: convId,
    type: 'direct',
    title: 'Ndeko',
    participantIds: [peer],
    avatarStyle: 'wave',
    initials: 'ND',
    unreadCount: 0,
    isPinned: false,
    isMuted: false,
    isLocked: false,
    lastMessageText: 'Message fantôme',
    lastMessageAt: 2000,
    lastMessageSenderId: me,
  };

  const rolled = rollbackFailedOptimisticMessage({
    conversations: [convWithOptimistic],
    messagesByConv: { [convId]: [savedMsg, failedOptimistic] },
    convId,
    tempId: 'temp_fail',
    optimisticPreviewText: 'Message fantôme',
    optimisticTimestamp: 2000,
    fallbackPreview: {
      lastMessageText: 'Message enregistré',
      lastMessageAt: 1000,
      lastMessageSenderId: peer,
    },
  });

  assert.deepEqual(
    rolled.messagesByConv[convId].map((m) => m.id),
    ['msg-saved-1']
  );
  assert.equal(rolled.conversations[0].lastMessageText, 'Message enregistré');
  assert.equal(rolled.conversations[0].lastMessageAt, 1000);
  assert.equal(rolled.conversations[0].lastMessageSenderId, peer);

  // Empty conversation case restores empty fallback preview
  const rolledEmpty = rollbackFailedOptimisticMessage({
    conversations: [convWithOptimistic],
    messagesByConv: { [convId]: [failedOptimistic] },
    convId,
    tempId: 'temp_fail',
    optimisticPreviewText: 'Message fantôme',
    optimisticTimestamp: 2000,
    fallbackPreview: {
      lastMessageText: '',
      lastMessageAt: 500,
      lastMessageSenderId: peer,
    },
  });
  assert.equal(rolledEmpty.messagesByConv[convId].length, 0);
  assert.equal(rolledEmpty.conversations[0].lastMessageText, '');
  assert.equal(rolledEmpty.conversations[0].lastMessageAt, 500);
});

test('mediaValidation helpers strip MIME params, sanitize filenames, format sizes, and probe codecs', () => {
  assert.equal(stripMimeParameters('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(stripMimeParameters('VIDEO/MP4; codecs="avc1"'), 'video/mp4');
  assert.equal(
    sanitizeStorageFileName('Rapport Financier (2026) éà!.PDF', 'pdf'),
    'Rapport_Financier_2026_ea.pdf'
  );
  assert.equal(
    buildChatMediaStoragePath({
      conversationId: 'conv-1',
      senderId: 'user-1',
      clientMessageId: 'msg-1',
      fileName: '../../tricky name.docx',
      fallbackExtension: 'docx',
    }),
    'conv-1/user-1/msg-1_tricky_name.docx'
  );
  assert.equal(formatFileSize(512), '512 o');
  assert.equal(formatFileSize(2048), '2 Ko');
  assert.equal(formatFileSize(1_572_864), '1,5 Mo');

  const picked = selectSupportedVoiceRecorderMimeType(
    (mime) => mime === 'audio/mp4;codecs=mp4a.40.2' || mime === 'audio/mp4'
  );
  assert.deepEqual(picked, {
    recorderMimeType: 'audio/mp4;codecs=mp4a.40.2',
    storageMimeType: 'audio/mp4',
    extension: 'm4a',
  });
  assert.equal(selectSupportedVoiceRecorderMimeType(() => false), null);

  const peaks = computeWaveformPeaks([10, 95, 5, 60], 2);
  assert.deepEqual(peaks, [95, 60]);
});

test('validateChatAttachmentFile enforces allowlist, magic bytes, and blocks dangerous executables', async () => {
  // 1. Valid PNG header
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]).buffer;
  const validPng = await validateChatAttachmentFile(
    new Blob([pngBytes], { type: 'image/png' }),
    { name: 'photo.png' }
  );
  assert.equal(validPng.valid, true);
  assert.equal(validPng.kind, 'image');
  assert.equal(validPng.messageType, 'image');

  // 2. Valid PDF header
  const pdfBytes = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n').buffer;
  const validPdf = await validateChatAttachmentFile(
    new Blob([pdfBytes], { type: 'application/pdf' }),
    { name: 'contrat.pdf' }
  );
  assert.equal(validPdf.valid, true);
  assert.equal(validPdf.kind, 'pdf');
  assert.equal(validPdf.messageType, 'file');

  // 3. Valid DOCX / ZIP container (PK\x03\x04)
  const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]).buffer;
  const validDocx = await validateChatAttachmentFile(
    new Blob([zipBytes], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    { name: 'notes.docx' }
  );
  assert.equal(validDocx.valid, true);
  assert.equal(validDocx.kind, 'document');
  assert.equal(validDocx.messageType, 'file');

  // 4. Valid UTF-8 TXT
  const txtBytes = new TextEncoder().encode('Compte rendu Kinshasa').buffer;
  const validTxt = await validateChatAttachmentFile(
    new Blob([txtBytes], { type: 'text/plain' }),
    { name: 'notes.txt' }
  );
  assert.equal(validTxt.valid, true);
  assert.equal(validTxt.kind, 'document');

  // 5. Voice WebM recording with codecs parameter
  const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]).buffer;
  const validVoice = await validateChatAttachmentFile(
    new Blob([webmBytes], { type: 'audio/webm;codecs=opus' }),
    { name: 'vocal_test.webm', forceVoice: true }
  );
  assert.equal(validVoice.valid, true);
  assert.equal(validVoice.kind, 'voice');
  assert.equal(validVoice.mimeType, 'audio/webm');
  assert.equal(validVoice.messageType, 'voice');

  // 6. Block dangerous extensions (.apk, .exe, .html, .svg, .sh, .js)
  for (const name of ['app.apk', 'setup.exe', 'page.html', 'vec.svg', 'run.sh', 'script.js']) {
    const res = await validateChatAttachmentFile(new Blob([pngBytes]), { name });
    assert.equal(res.valid, false, `Expected ${name} to be rejected`);
  }

  // 7. Block spoofed executable magic bytes renamed as .png, .pdf, or .txt
  const mzBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]).buffer;
  const spoofedMz = await validateChatAttachmentFile(
    new Blob([mzBytes], { type: 'image/png' }),
    { name: 'fake.png' }
  );
  assert.equal(spoofedMz.valid, false);
  assert.match(spoofedMz.error ?? '', /MZ/i);

  const elfBytes = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02]).buffer;
  const spoofedElf = await validateChatAttachmentFile(
    new Blob([elfBytes], { type: 'application/pdf' }),
    { name: 'fake.pdf' }
  );
  assert.equal(spoofedElf.valid, false);
  assert.match(spoofedElf.error ?? '', /ELF/i);

  const shebangBytes = new TextEncoder().encode('#!/bin/sh\nrm -rf /\n').buffer;
  const spoofedShebang = await validateChatAttachmentFile(
    new Blob([shebangBytes], { type: 'text/plain' }),
    { name: 'innocent.txt' }
  );
  assert.equal(spoofedShebang.valid, false);
  assert.match(spoofedShebang.error ?? '', /Script/i);

  const htmlSpoofBytes = new TextEncoder().encode('<script>alert(1)</script>').buffer;
  const spoofedHtml = await validateChatAttachmentFile(
    new Blob([htmlSpoofBytes], { type: 'text/plain' }),
    { name: 'payload.txt' }
  );
  assert.equal(spoofedHtml.valid, false);
  assert.match(spoofedHtml.error ?? '', /HTML|SVG/i);
});

test('sendMediaMessage executes strict upload -> message -> attachment order and cleans orphan storage on failure', async () => {
  const convId = '11111111-1111-4111-8111-111111111111';
  const senderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const clientMsgId = '66666666-6666-4666-8666-666666666666';
  const msgId = '77777777-7777-4777-8777-777777777777';
  const pdfBytes = new TextEncoder().encode('%PDF-1.7\n%ok\n').buffer;
  const pdfFile = new Blob([pdfBytes], { type: 'application/pdf' });

  // Case 1: Strict sequence succeeds & never calls getPublicUrl
  const ops: string[] = [];
  let insertedAttachmentPayload: Record<string, unknown> | null = null;
  let usedPublicUrl = false;

  const successClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jwt',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: senderId },
          },
        },
        error: null,
      }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
    },
    storage: {
      from: (bucket: string) => {
        assert.equal(bucket, CHAT_MEDIA_BUCKET);
        return {
          upload: async (path: string, body: unknown, opts: { contentType?: string }) => {
            ops.push('1:storage_upload');
            assert.equal(body instanceof ArrayBuffer, true);
            assert.equal(opts.contentType, 'application/pdf');
            return { data: { path }, error: null };
          },
          createSignedUrl: async (path: string) => ({
            data: { signedUrl: `https://signed.example/${path}` },
            error: null,
          }),
          getPublicUrl: () => {
            usedPublicUrl = true;
            throw new Error('getPublicUrl must NEVER be used for private chat media');
          },
          remove: async () => ({ data: [], error: null }),
        };
      },
    },
    from: (table: string) => {
      if (table === 'messages') {
        return {
          insert: (payload: Record<string, unknown>) => {
            ops.push('2:messages_insert');
            assert.equal(payload.message_type, 'file');
            assert.equal(payload.client_message_id, clientMsgId);
            assert.equal(payload.encryption_version, 0);
            assert.equal(payload.body, null);
            return {
              select: () => ({
                single: async () => ({
                  data: {
                    id: msgId,
                    conversation_id: convId,
                    sender_id: senderId,
                    message_type: 'file',
                    client_message_id: clientMsgId,
                    reply_to_message_id: null,
                    body: null,
                    ciphertext: null,
                    encryption_nonce: null,
                    encryption_version: 0,
                    created_at: '2026-12-05T08:00:00.000Z',
                    edited_at: null,
                    deleted_at: null,
                  },
                  error: null,
                }),
              }),
            };
          },
        };
      }
      if (table === 'message_attachments') {
        return {
          insert: (payload: Record<string, unknown>) => {
            ops.push('3:message_attachments_insert');
            insertedAttachmentPayload = payload;
            return {
              select: (cols: string) => {
                assert.equal(cols, MESSAGE_ATTACHMENT_SELECT_COLUMNS);
                return {
                  single: async () => ({
                    data: {
                      id: '88888888-8888-4888-8888-888888888888',
                      ...payload,
                      created_at: '2026-12-05T08:00:00.100Z',
                    },
                    error: null,
                  }),
                };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const okRes = await messagingService.sendMediaMessage(
    {
      conversationId: convId,
      senderId,
      file: pdfFile,
      originalFilename: 'Contrat_QuidIbi.pdf',
      clientMessageId: clientMsgId,
      prebufferedBytes: pdfBytes,
    },
    {
      client: successClient as unknown as NonNullable<
        Parameters<typeof messagingService.sendMediaMessage>[1]
      >['client'],
    }
  );

  assert.equal(okRes.error, undefined);
  assert.equal(usedPublicUrl, false);
  assert.deepEqual(ops, [
    '1:storage_upload',
    '2:messages_insert',
    '3:message_attachments_insert',
  ]);
  assert.equal(insertedAttachmentPayload?.['message_id'], msgId);
  assert.equal(insertedAttachmentPayload?.['original_filename'], 'Contrat_QuidIbi.pdf');
  assert.equal(insertedAttachmentPayload?.['mime_type'], 'application/pdf');
  assert.equal(okRes.message?.attachment?.type, 'pdf');
  assert.match(okRes.message?.attachment?.signedUrl ?? '', /^https:\/\/signed\.example\//);

  // Case 2: If step 3 (message_attachments insert) fails, orphan Storage file is removed
  const cleanedUpPaths: string[] = [];
  const step3FailClient = {
    from: (table: string) => {
      if (table === 'messages') {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: {
                  id: msgId,
                  conversation_id: convId,
                  sender_id: senderId,
                  message_type: 'image',
                  client_message_id: clientMsgId,
                  reply_to_message_id: null,
                  body: null,
                  ciphertext: null,
                  encryption_nonce: null,
                  encryption_version: 0,
                  created_at: '2026-12-05T08:00:00.000Z',
                  edited_at: null,
                  deleted_at: null,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        insert: () => ({
          select: () => ({
            single: async () => ({
              data: null,
              error: { code: '42501', message: 'rls violation on message_attachments' },
            }),
          }),
        }),
      };
    },
  };

  const failRes = await messagingService.sendMediaMessage(
    {
      conversationId: convId,
      senderId,
      file: pdfFile,
      originalFilename: 'Contrat.pdf',
      clientMessageId: clientMsgId,
    },
    {
      client: step3FailClient as unknown as NonNullable<
        Parameters<typeof messagingService.sendMediaMessage>[1]
      >['client'],
      uploadMedia: async () => ({
        ok: true,
        storagePath: `${convId}/${senderId}/${clientMsgId}_Contrat.pdf`,
        mimeType: 'application/pdf',
        originalFilename: 'Contrat.pdf',
        byteSize: pdfBytes.byteLength,
        extension: 'pdf',
        kind: 'pdf',
        messageType: 'file',
        signedUrl: 'https://signed.example/tmp',
      }),
      removeMedia: async (path: string) => {
        cleanedUpPaths.push(path);
        return { ok: true };
      },
    }
  );

  assert.equal(failRes.message, undefined);
  assert.match(failRes.error ?? '', /rls violation/i);
  assert.deepEqual(cleanedUpPaths, [`${convId}/${senderId}/${clientMsgId}_Contrat.pdf`]);
  assert.match(
    formatChatMediaStorageError({ statusCode: '413', message: 'Payload too large' }),
    /413/
  );
});

test('fetchMessages hydrates message_attachments with signed private URLs and mergeIncomingMessage preserves signedUrl', async () => {
  const convId = '11111111-1111-4111-8111-111111111111';
  const me = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const peer = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const voicePath = `${convId}/${peer}/cmsg1_vocal.webm`;

  const fetchClient = {
    from: (table: string) => {
      if (table === 'messages') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data: [
                    {
                      id: 'msg-voice-1',
                      conversation_id: convId,
                      sender_id: peer,
                      message_type: 'voice',
                      client_message_id: 'cmsg-1',
                      reply_to_message_id: null,
                      body: null,
                      ciphertext: null,
                      encryption_nonce: null,
                      encryption_version: 0,
                      created_at: '2026-12-05T09:00:00.000Z',
                      edited_at: null,
                      deleted_at: null,
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'message_receipts') {
        return {
          select: () => ({
            in: async () => ({ data: [], error: null }),
          }),
        };
      }
      if (table === 'message_attachments') {
        return {
          select: (cols: string) => {
            assert.equal(cols, MESSAGE_ATTACHMENT_SELECT_COLUMNS);
            return {
              in: async () => ({
                data: [
                  {
                    id: 'att-voice-1',
                    message_id: 'msg-voice-1',
                    storage_path: voicePath,
                    mime_type: 'audio/webm',
                    original_filename: 'vocal.webm',
                    byte_size: 18400,
                    duration_ms: 4200,
                    width: null,
                    height: null,
                    created_at: '2026-12-05T09:00:00.100Z',
                  },
                ],
                error: null,
              }),
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const res = await messagingService.fetchMessages(convId, me, null, 20, {
    client: fetchClient as unknown as NonNullable<
      Parameters<typeof messagingService.fetchMessages>[4]
    >['client'],
    signUrls: async (paths) =>
      new Map(paths.map((p) => [p, `https://signed.example/${p}?token=ok`])),
  });

  assert.equal(res.messages.length, 1);
  const voiceMsg = res.messages[0];
  assert.equal(voiceMsg.messageType, 'voice');
  assert.equal(voiceMsg.voiceNote?.durationSec, 4);
  assert.equal(voiceMsg.voiceNote?.byteSize, 18400);
  assert.equal(voiceMsg.voiceNote?.signedUrl, `https://signed.example/${voicePath}?token=ok`);

  // Realtime INSERT arrives initially without attachments, then UPDATE with hydrated attachments
  const realtimeInitial = mapDatabaseMessage(
    {
      id: 'msg-voice-1',
      conversation_id: convId,
      sender_id: peer,
      message_type: 'voice',
      client_message_id: 'cmsg-1',
      body: null,
      created_at: '2026-12-05T09:00:00.000Z',
    },
    [],
    me
  );
  const merged = mergeIncomingMessage([voiceMsg], realtimeInitial);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].voiceNote?.signedUrl, `https://signed.example/${voicePath}?token=ok`);
});
