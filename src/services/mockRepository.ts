import type { QuidIbiStore } from '../types/quidibi';

const STORAGE_KEY = 'quidibi_demo_store_v1';

export function createInitialSeedStore(): QuidIbiStore {
  const now = Date.now();
  const min = 60_000;
  const hour = 3_600_000;

  return {
    isAuthenticated: false,
    currentUser: {
      id: 'me',
      username: 'cayo.kin',
      displayName: 'Cayo',
      bio: 'Créatrice de QUID IBI · Cayo Nexus Corp',
      city: 'Kinshasa',
      avatarStyle: 'orbit',
      initials: 'CK',
      isOnline: true,
      lastSeenLabel: 'En ligne',
    },
    contacts: [
      {
        id: 'u_nadia',
        username: 'nadia.kin',
        displayName: 'Nadia Kalombo',
        bio: 'Design & Afro-futurisme à Gombe.',
        city: 'Kinshasa',
        avatarStyle: 'wave',
        initials: 'NK',
        isOnline: true,
        lastSeenLabel: 'En ligne',
      },
      {
        id: 'u_koffi',
        username: 'koffi.beats',
        displayName: 'Koffi Mukendi',
        bio: 'Producteur rumba & trap · Studio Ngaliema',
        city: 'Kinshasa',
        avatarStyle: 'pulse',
        initials: 'KM',
        isOnline: true,
        lastSeenLabel: 'En ligne',
      },
      {
        id: 'u_glody',
        username: 'glody_dev',
        displayName: 'Glody Mbala',
        bio: 'Ingénieur mobile Android & IA',
        city: 'Lubumbashi',
        avatarStyle: 'prism',
        initials: 'GM',
        isOnline: false,
        lastSeenLabel: 'Vu il y a 18 min',
      },
      {
        id: 'u_mira',
        username: 'mira.art',
        displayName: 'Mirabelle Nzuzi',
        bio: 'Photographe & directrice artistique',
        city: 'Brazzaville',
        avatarStyle: 'horizon',
        initials: 'MN',
        isOnline: true,
        lastSeenLabel: 'En ligne',
      },
      {
        id: 'u_chadrack',
        username: 'chadrack_k',
        displayName: 'Chadrack Kasongo',
        bio: 'Entreprise & Tech · AI Day 2026',
        city: 'Goma',
        avatarStyle: 'grid',
        initials: 'CK',
        isOnline: false,
        lastSeenLabel: 'Vu aujourd’hui à 10:15',
      },
      {
        id: 'u_joelle',
        username: 'joelle.vibes',
        displayName: 'Joëlle Banza',
        bio: 'Créatrice de contenu · Mode & Culture',
        city: 'Kinshasa',
        avatarStyle: 'wave',
        initials: 'JB',
        isOnline: false,
        lastSeenLabel: 'Vu hier',
      },
      {
        id: 'u_yannick',
        username: 'yannick_bx',
        displayName: 'Yannick Ilunga',
        bio: 'Nouveau sur QUID IBI',
        city: 'Matadi',
        avatarStyle: 'orbit',
        initials: 'YI',
        isOnline: true,
        lastSeenLabel: 'En ligne',
      },
    ],
    conversations: [
      {
        id: 'conv_nadia',
        type: 'direct',
        title: 'Nadia Kalombo',
        participantIds: ['u_nadia'],
        avatarStyle: 'wave',
        initials: 'NK',
        unreadCount: 2,
        isPinned: true,
        isMuted: false,
        isLocked: false,
        lastMessageText: 'Les slides pour l’AI DAY sont prêtes ! Tu valides le violet ?',
        lastMessageAt: now - 4 * min,
        lastMessageSenderId: 'u_nadia',
      },
      {
        id: 'conv_group_aiday',
        type: 'group',
        title: 'Cayo Nexus · AI DAY',
        participantIds: ['u_nadia', 'u_glody', 'u_chadrack'],
        adminIds: ['me', 'u_glody'],
        avatarStyle: 'prism',
        initials: 'CN',
        unreadCount: 4,
        isPinned: true,
        isMuted: false,
        isLocked: false,
        lastMessageText: 'Glody : La démo tourne à 60 fps même sur Android modeste.',
        lastMessageAt: now - 22 * min,
        lastMessageSenderId: 'u_glody',
      },
      {
        id: 'conv_koffi',
        type: 'direct',
        title: 'Koffi Mukendi',
        participantIds: ['u_koffi'],
        avatarStyle: 'pulse',
        initials: 'KM',
        unreadCount: 0,
        isPinned: false,
        isMuted: false,
        isLocked: false,
        lastMessageText: 'Message vocal · 0:14',
        lastMessageAt: now - 2 * hour,
        lastMessageSenderId: 'u_koffi',
      },
      {
        id: 'conv_mira',
        type: 'direct',
        title: 'Mirabelle Nzuzi',
        participantIds: ['u_mira'],
        avatarStyle: 'horizon',
        initials: 'MN',
        unreadCount: 0,
        isPinned: false,
        isMuted: true,
        isLocked: false,
        lastMessageText: 'On se capte ce soir sans partager nos numéros 👌🏾',
        lastMessageAt: now - 5 * hour,
        lastMessageSenderId: 'me',
      },
      {
        id: 'conv_locked_project',
        type: 'direct',
        title: 'Chadrack Kasongo',
        participantIds: ['u_chadrack'],
        avatarStyle: 'grid',
        initials: 'CK',
        unreadCount: 1,
        isPinned: false,
        isMuted: false,
        isLocked: true,
        lastMessageText: 'Brief confidentiel AI DAY — 4 décembre.',
        lastMessageAt: now - 8 * hour,
        lastMessageSenderId: 'u_chadrack',
      },
    ],
    messages: {
      conv_nadia: [
        {
          id: 'm_n1',
          conversationId: 'conv_nadia',
          senderId: 'u_nadia',
          text: 'Mbote Cayo ! Tu es déjà au bureau à Gombe ?',
          createdAt: now - 35 * min,
          status: 'read',
          reactions: [{ emoji: '💜', count: 1, reactedByMe: true }],
        },
        {
          id: 'm_n2',
          conversationId: 'conv_nadia',
          senderId: 'me',
          text: 'Oui ! Je finalise la navigation flottante de QUID IBI pour le 4 décembre.',
          createdAt: now - 28 * min,
          status: 'read',
          reactions: [],
        },
        {
          id: 'm_n3',
          conversationId: 'conv_nadia',
          senderId: 'u_nadia',
          text: 'Génial, le rendu est super fluide.',
          createdAt: now - 10 * min,
          status: 'read',
          replyToId: 'm_n2',
          reactions: [{ emoji: '🔥', count: 1, reactedByMe: false }],
        },
        {
          id: 'm_n4',
          conversationId: 'conv_nadia',
          senderId: 'u_nadia',
          text: 'Les slides pour l’AI DAY sont prêtes ! Tu valides le violet ?',
          createdAt: now - 4 * min,
          status: 'delivered',
          reactions: [],
        },
      ],
      conv_group_aiday: [
        {
          id: 'm_g1',
          conversationId: 'conv_group_aiday',
          senderId: 'u_chadrack',
          text: 'Équipe, on teste le parcours complet d’inscription par @username aujourd’hui.',
          createdAt: now - 60 * min,
          status: 'read',
          reactions: [{ emoji: '🚀', count: 3, reactedByMe: true }],
        },
        {
          id: 'm_g2',
          conversationId: 'conv_group_aiday',
          senderId: 'me',
          text: 'Exact ! Ici, ton identité, c’est ton @. Pas ton numéro.',
          createdAt: now - 45 * min,
          status: 'read',
          reactions: [],
        },
        {
          id: 'm_g3',
          conversationId: 'conv_group_aiday',
          senderId: 'u_glody',
          text: 'La démo tourne à 60 fps même sur Android modeste.',
          createdAt: now - 22 * min,
          status: 'delivered',
          reactions: [{ emoji: '👏🏾', count: 2, reactedByMe: false }],
        },
      ],
      conv_koffi: [
        {
          id: 'm_k1',
          conversationId: 'conv_koffi',
          senderId: 'me',
          text: 'Tu m’envoies l’extrait sonore pour l’intro ?',
          createdAt: now - 140 * min,
          status: 'read',
          reactions: [],
        },
        {
          id: 'm_k2',
          conversationId: 'conv_koffi',
          senderId: 'u_koffi',
          text: 'Écoute ce son !',
          createdAt: now - 120 * min,
          status: 'read',
          voiceNote: {
            durationSec: 14,
            waveform: [22, 48, 72, 35, 86, 64, 92, 54, 40, 78, 60, 88, 50, 30, 68, 42],
          },
          reactions: [{ emoji: '🎧', count: 1, reactedByMe: true }],
        },
      ],
      conv_mira: [
        {
          id: 'm_m1',
          conversationId: 'conv_mira',
          senderId: 'u_mira',
          text: 'Regarde le visuel pour l’affiche de Kinshasa.',
          createdAt: now - 6 * hour,
          status: 'read',
          attachment: {
            id: 'att_1',
            type: 'image',
            title: 'Affiche Kinshasa · Sunset',
            paletteVariant: 'kinshasa',
          },
          reactions: [],
        },
        {
          id: 'm_m2',
          conversationId: 'conv_mira',
          senderId: 'me',
          text: 'On se capte ce soir sans partager nos numéros 👌🏾',
          createdAt: now - 5 * hour,
          status: 'read',
          reactions: [],
        },
      ],
      conv_locked_project: [
        {
          id: 'm_l1',
          conversationId: 'conv_locked_project',
          senderId: 'u_chadrack',
          text: 'Brief confidentiel AI DAY — 4 décembre.',
          createdAt: now - 8 * hour,
          status: 'delivered',
          reactions: [],
        },
      ],
    },
    requests: [
      {
        id: 'req_1',
        fromUserId: 'u_joelle',
        previewMessage: 'Salut Cayo ! J’ai vu QUID IBI sur ton profil, on collabore ?',
        receivedAt: now - 48 * min,
      },
      {
        id: 'req_2',
        fromUserId: 'u_yannick',
        previewMessage: 'Bonjour ! Est-ce que les statuts 24h fonctionnent en économie de données ?',
        receivedAt: now - 3 * hour,
      },
    ],
    calls: [
      {
        id: 'call_1',
        peerId: 'u_nadia',
        direction: 'incoming',
        mediaType: 'video',
        startedAt: now - 50 * min,
        durationSec: 492,
      },
      {
        id: 'call_2',
        peerId: 'u_koffi',
        direction: 'missed',
        mediaType: 'audio',
        startedAt: now - 3 * hour,
        durationSec: 0,
      },
      {
        id: 'call_3',
        peerId: 'u_glody',
        direction: 'outgoing',
        mediaType: 'audio',
        startedAt: now - 9 * hour,
        durationSec: 218,
      },
      {
        id: 'call_4',
        peerId: 'u_mira',
        direction: 'incoming',
        mediaType: 'video',
        startedAt: now - 26 * hour,
        durationSec: 845,
      },
    ],
    statuses: [],
    drafts: {},
    settings: {
      theme: 'system',
      reduceMotion: false,
      language: 'fr',
      lockPin: '2026',
      dodo: {
        enabled: false,
        startTime: '22:30',
        endTime: '06:30',
        allowFavorites: true,
      },
      privacy: {
        showOnlineStatus: true,
        readReceipts: true,
        profilePhotoVisibility: 'everyone',
        lastSeenVisibility: 'contacts',
        onlineVisibility: 'contacts',
        phoneDiscoverability: false,
        statusVisibility: 'contacts',
        statusAudience: 'contacts',
        statusExcludedUserIds: [],
        statusAllowedUserIds: [],
        statusViewsVisibility: 'private',
        discoverableByHandle: true,
        messageRequestsEnabled: true,
      },
      notifications: {
        sounds: true,
        vibration: true,
        messagePreviews: true,
        groupAlerts: true,
        callRingtone: true,
      },
      dataSaver: {
        enabled: false,
        dailyDataLimitMb: null,
        compressMedia: true,
        autoDownloadWifiOnly: true,
        lowDataCalls: false,
      },
    },
  };
}

/**
 * Local storage persistence adapter — structured cleanly so Supabase
 * repositories can drop in seamlessly during Phase 2.
 */
export const localDemoRepository = {
  load(): QuidIbiStore {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialSeedStore();
      const parsed = JSON.parse(raw) as Partial<QuidIbiStore>;
      const seed = createInitialSeedStore();
      return {
        ...seed,
        ...parsed,
        settings: {
          ...seed.settings,
          ...(parsed.settings ?? {}),
          dodo: { ...seed.settings.dodo, ...(parsed.settings?.dodo ?? {}) },
          privacy: { ...seed.settings.privacy, ...(parsed.settings?.privacy ?? {}) },
          notifications: {
            ...seed.settings.notifications,
            ...(parsed.settings?.notifications ?? {}),
          },
          dataSaver: { ...seed.settings.dataSaver, ...(parsed.settings?.dataSaver ?? {}) },
        },
      };
    } catch {
      return createInitialSeedStore();
    }
  },
  save(store: QuidIbiStore): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore quota errors in constrained environments
    }
  },
  reset(): QuidIbiStore {
    const fresh = createInitialSeedStore();
    this.save(fresh);
    return fresh;
  },
};
