import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CircleDot,
  MessageCircle,
  Phone,
  RefreshCw,
  Settings as SettingsIcon,
} from 'lucide-react';
import type {
  AppLanguage,
  CallRecord,
  ChatMessage,
  Conversation,
  MainTab,
  MessageAttachment,
  QuidIbiStore,
  StatusItem,
  StatusViewVisibility,
  UserProfile,
  UserSettings,
} from './types/quidibi';
import { supabase } from './lib/supabase';
import { createInitialSeedStore, localDemoRepository } from './services/mockRepository';
import {
  authService,
  fetchMyProfile,
  updateMyProfile,
  type InitialProfileUpdates,
  type ProfileFetchStatus,
} from './services/authService';
import { removeMyAvatar, uploadAndSaveAvatar } from './services/profileService';
import {
  buildUserSettingsPatch,
  settingsService,
  type UserSettingsSyncStatus,
} from './services/settingsService';
import {
  deriveMessageStatus,
  generateClientMessageId,
  mergeIncomingMessage,
  messagingService,
} from './services/messagingService';
import {
  contactService,
  type OutgoingContactRequest,
} from './services/contactService';
import {
  formatChatMessagePreview,
  isQuietHoursActive,
  isUuid,
  rollbackFailedOptimisticMessage,
  type ConversationPreviewSnapshot,
} from './utils/quidibiLogic';
import { QILoading } from './components/ui/QILoading';
import { QILogo } from './components/ui/QILogo';
import { QINavigationBar } from './components/ui/QINavigationBar';
import { QIStatusViewer } from './components/ui/QIStatusViewer';
import { QIToast, type ToastItem } from './components/ui/QIToast';
import { AuthFlowScreens } from './screens/AuthFlowScreens';
import { type MediaDraftPayload } from './components/ui/QIChatInput';
import { ChatRoomView, DiscussionsListView } from './screens/DiscussionsScreens';
import { ActiveCallOverlay, CallDetailView, CallsListView } from './screens/CallsScreens';
import { StatusesListView } from './screens/StatusesScreens';
import { QIStatusPrivacyModal } from './components/ui/QIStatusPrivacyModal';
import { statusService } from './services/statusService';
import {
  SettingsDetailView,
  SettingsListView,
  type SettingsSubpage,
} from './screens/SettingsScreens';

const TAB_LABELS_BY_LANG: Record<AppLanguage, Record<MainTab, string>> = {
  fr: {
    discussions: 'Discussions',
    appels: 'Appels',
    statuts: 'Statuts',
    parametres: 'Paramètres',
  },
  ln: {
    discussions: 'Masolo',
    appels: 'Mabenga',
    statuts: 'Makambo',
    parametres: 'Boponi',
  },
  sw: {
    discussions: 'Mazungumzo',
    appels: 'Simu',
    statuts: 'Hali',
    parametres: 'Mipangilio',
  },
  en: {
    discussions: 'Chats',
    appels: 'Calls',
    statuts: 'Statuses',
    parametres: 'Settings',
  },
};

const GREETING_BY_LANG: Record<AppLanguage, string> = {
  fr: 'Qui est là ? C’est toi',
  ln: 'Nani azali ? Ezali yo',
  sw: 'Nani yupo? Ni wewe',
  en: 'Who’s there? It’s you',
};

export default function App() {
  const [store, setStore] = useState<QuidIbiStore>(() => {
    const loaded = localDemoRepository.load();
    const hasAutostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has('autostart');
    // Auth state comes from Supabase session, supporting ?autostart=1 for automated preview verification
    return { ...loaded, isAuthenticated: hasAutostart ? true : false };
  });
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  const [activeTab, setActiveTab] = useState<MainTab>('discussions');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<{
    peer: UserProfile;
    mediaType: 'audio' | 'video';
  } | null>(null);

  const [viewerSession, setViewerSession] = useState<{
    statuses: StatusItem[];
    initialIndex: number;
  } | null>(null);
  const [viewersTarget, setViewersTarget] = useState<StatusItem | null>(null);
  const [showStatusPrivacyModal, setShowStatusPrivacyModal] = useState(false);
  const [isPublishingStatus, setIsPublishingStatus] = useState(false);
  const [isUpdatingViewsVisibility, setIsUpdatingViewsVisibility] = useState(false);

  const [settingsSubpage, setSettingsSubpage] = useState<SettingsSubpage>('main');
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [pendingProfileSync, setPendingProfileSync] = useState<{
    userId: string;
    updates: InitialProfileUpdates;
    error: string;
  } | null>(null);
  const [profileSyncState, setProfileSyncState] = useState<{
    status: ProfileFetchStatus;
    error?: string;
  }>({ status: 'synced' });
  const [settingsSyncState, setSettingsSyncState] = useState<{
    status: UserSettingsSyncStatus;
    error?: string;
  }>({ status: 'synced' });
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  // Pagination & messaging state for Supabase conversations
  const [conversationCursors, setConversationCursors] = useState<Record<string, string | null>>({});
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [isLoadingMoreMessages, setIsLoadingMoreMessages] = useState(false);
  const [acceptedContactIds, setAcceptedContactIds] = useState<string[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<OutgoingContactRequest[]>([]);
  const [isSendingByConv, setIsSendingByConv] = useState<Record<string, boolean>>({});

  const settingsRef = useRef<UserSettings>(store.settings);
  settingsRef.current = store.settings;
  const currentUserRef = useRef<UserProfile>(store.currentUser);
  currentUserRef.current = store.currentUser;
  const statusesRef = useRef<StatusItem[]>(store.statuses);
  statusesRef.current = store.statuses;
  const isAuthTransitionRef = useRef<boolean>(false);
  const pendingProfileSyncRef = useRef(pendingProfileSync);
  pendingProfileSyncRef.current = pendingProfileSync;
  const failedMediaRetryRef = useRef<
    Map<
      string,
      {
        convId: string;
        text: string;
        media: MediaDraftPayload;
        replyToId?: string;
        localPreviewUrl?: string;
      }
    >
  >(new Map());

  const refreshRemoteContactsAndConversations = async (userId: string) => {
    const [contactState, convsRes, statusesRes] = await Promise.all([
      contactService.fetchContactState(userId),
      messagingService.fetchUserConversations(userId),
      statusService.fetchActiveStatuses(userId),
    ]);

    setAcceptedContactIds(contactState.acceptedContacts.map((c) => c.id));
    setOutgoingRequests(contactState.outgoingRequests);

    const remoteConversations = convsRes.conversations ?? [];
    setStore((prev) => ({
      ...prev,
      contacts: contactState.allContacts,
      requests: contactState.incomingRequests,
      conversations: remoteConversations,
      statuses: statusesRes.statuses ?? prev.statuses,
    }));

    setSelectedConversationId((curr) => {
      if (curr && remoteConversations.some((c) => c.id === curr)) {
        return curr;
      }
      return remoteConversations[0]?.id ?? null;
    });
  };

  // Restore real Supabase Auth session & listen for refresh / sign-out events
  useEffect(() => {
    let active = true;

    const applySettingsFetchResult = (settingsRes: {
      settings: UserSettings;
      status: UserSettingsSyncStatus;
      error?: string;
    }) => {
      setSettingsSyncState({
        status: settingsRes.status,
        error: settingsRes.error,
      });
      if (settingsRes.status !== 'error') {
        settingsRef.current = settingsRes.settings;
      }
      return settingsRes.status === 'error' ? settingsRef.current : settingsRes.settings;
    };

    const hydrateAuthenticatedUser = async (
      userId: string,
      profile: UserProfile,
      profileStatus: ProfileFetchStatus,
      profileError?: string
    ) => {
      const settingsRes = await settingsService.fetchUserSettings(userId, settingsRef.current);
      if (!active) return;
      const resolvedSettings = applySettingsFetchResult(settingsRes);
      setProfileSyncState({ status: profileStatus, error: profileError });
      setSelectedConversationId(null);
      setStore((prev) => ({
        ...prev,
        isAuthenticated: true,
        currentUser:
          profileStatus === 'error' && prev.currentUser.id === userId
            ? prev.currentUser
            : profile,
        settings: resolvedSettings,
        contacts: [],
        requests: [],
        conversations: [],
        messages: {},
        drafts: {},
      }));

      void refreshRemoteContactsAndConversations(userId);
    };

    void (async () => {
      try {
        const localHints =
          currentUserRef.current.id && isUuid(currentUserRef.current.id)
            ? currentUserRef.current
            : undefined;
        const restored = await authService.restoreSession(localHints);
        if (!active) return;
        if (restored) {
          await hydrateAuthenticatedUser(
            restored.session.user.id,
            restored.profile,
            restored.profileFetchStatus,
            restored.profileSyncError
          );
        } else if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('autostart')) {
          setStore((prev) => ({ ...prev, isAuthenticated: true }));
        }
      } finally {
        if (active) setIsAuthChecking(false);
      }
    })();

    const unsubscribe = authService.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        const defaultSeed = createInitialSeedStore();
        settingsRef.current = defaultSeed.settings;
        setPendingProfileSync(null);
        setProfileSyncState({ status: 'synced' });
        setSettingsSyncState({ status: 'synced' });
        setSelectedConversationId(null);
        setAcceptedContactIds([]);
        setOutgoingRequests([]);
        setConversationCursors({});
        setHasMoreByConv({});
        setStore({
          ...defaultSeed,
          isAuthenticated: false,
        });
        return;
      }
      if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') {
        if (event === 'SIGNED_IN' && isAuthTransitionRef.current) {
          return;
        }
        const localHints =
          currentUserRef.current.id === session.user.id
            ? {
                ...currentUserRef.current,
                ...(pendingProfileSyncRef.current?.userId === session.user.id
                  ? pendingProfileSyncRef.current.updates
                  : {}),
              }
            : undefined;

        void Promise.all([
          fetchMyProfile(session.user, localHints),
          settingsService.fetchUserSettings(session.user.id, settingsRef.current),
        ]).then(([profileRes, settingsRes]) => {
          if (!active) return;
          const resolvedSettings = applySettingsFetchResult(settingsRes);
          setProfileSyncState({
            status: profileRes.status,
            error: profileRes.error,
          });
          setSelectedConversationId((curr) => (curr && isUuid(curr) ? curr : null));
          setStore((prev) => {
            const isSameAuthUser =
              prev.isAuthenticated && prev.currentUser.id === session.user.id;
            return {
              ...prev,
              isAuthenticated: true,
              currentUser:
                profileRes.status === 'synced'
                  ? profileRes.profile
                  : prev.currentUser.id === session.user.id
                  ? prev.currentUser
                  : profileRes.profile,
              settings: resolvedSettings,
              ...(isSameAuthUser
                ? {}
                : {
                    contacts: [],
                    requests: [],
                    conversations: [],
                    messages: {},
                    drafts: {},
                  }),
            };
          });
          void refreshRemoteContactsAndConversations(session.user.id);
        });
      }
    });

    const handleOnline = () => {
      if (!supabase) return;
      void supabase.auth.getUser().then(async ({ data }) => {
        if (!active || !data.user) return;
        if (pendingProfileSyncRef.current?.userId === data.user.id) {
          const retryRes = await authService.retryProfileSync(
            data.user,
            pendingProfileSyncRef.current.updates,
            currentUserRef.current
          );
          if (!active) return;
          if (retryRes.syncedToDb) {
            setPendingProfileSync(null);
            setProfileSyncState({ status: 'synced' });
            const settingsRes = await settingsService.fetchUserSettings(
              data.user.id,
              settingsRef.current
            );
            if (!active) return;
            const resolvedSettings = applySettingsFetchResult(settingsRes);
            setStore((prev) => ({
              ...prev,
              currentUser: retryRes.profile,
              settings: resolvedSettings,
            }));
          } else {
            setProfileSyncState({ status: retryRes.status, error: retryRes.error });
          }
          return;
        }

        const localHints =
          currentUserRef.current.id === data.user.id ? currentUserRef.current : undefined;
        const [profileRes, settingsRes] = await Promise.all([
          fetchMyProfile(data.user, localHints),
          settingsService.fetchUserSettings(data.user.id, settingsRef.current),
        ]);
        if (!active) return;
        const resolvedSettings = applySettingsFetchResult(settingsRes);
        setProfileSyncState({
          status: profileRes.status,
          error: profileRes.error,
        });
        setStore((prev) => ({
          ...prev,
          currentUser:
            profileRes.status === 'synced'
              ? profileRes.profile
              : prev.currentUser.id === data.user.id
              ? prev.currentUser
              : profileRes.profile,
          settings: resolvedSettings,
        }));
      });
    };
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Persist local demo conversations cleanly (never auth status; Supabase remains source of truth for profiles & user_settings)
  useEffect(() => {
    localDemoRepository.save({ ...store, isAuthenticated: false });
  }, [store]);

  // Sync Tailwind dark class on <html>, supporting 'light' | 'dark' | 'system'
  useEffect(() => {
    const root = document.documentElement;
    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const isDark =
        store.settings.theme === 'dark' ||
        (store.settings.theme === 'system' && Boolean(media?.matches));
      root.classList.toggle('dark', isDark);
    };

    applyTheme();
    if (store.settings.theme !== 'system' || !media) return;

    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [store.settings.theme]);

  // Real-time synchronization for Supabase statuses & views
  useEffect(() => {
    const currentUserId = store.currentUser.id;
    if (!store.isAuthenticated || !isUuid(currentUserId)) return;

    void statusService.fetchActiveStatuses(currentUserId).then((res) => {
      if (res.statuses) {
        setStore((prev) => ({
          ...prev,
          statuses: res.statuses,
        }));
      }
    });

    const unsubscribe = statusService.subscribeToStatuses(currentUserId, {
      onStatusInserted: (newStatus) => {
        setStore((prev) => {
          if (prev.statuses.some((s) => s.id === newStatus.id)) return prev;
          return {
            ...prev,
            statuses: [newStatus, ...prev.statuses],
          };
        });
      },
      onStatusUpdated: ({ statusId, viewsVisibility }) => {
        setStore((prev) => ({
          ...prev,
          statuses: prev.statuses.map((st) =>
            st.id === statusId
              ? {
                  ...st,
                  viewsVisibility,
                  viewCount: viewsVisibility === 'public' ? st.viewCount : st.authorId === currentUserId ? st.viewers.length : undefined,
                }
              : st
          ),
        }));
        if (viewsVisibility === 'public') {
          void statusService.fetchPublicStatusViewCount(statusId).then((count) => {
            if (count === null) return;
            setStore((prev) => ({
              ...prev,
              statuses: prev.statuses.map((st) =>
                st.id === statusId && st.authorId !== currentUserId
                  ? { ...st, viewCount: count }
                  : st
              ),
            }));
          });
        }
      },
      onStatusDeleted: (statusId) => {
        setStore((prev) => ({
          ...prev,
          statuses: prev.statuses.filter((s) => s.id !== statusId),
        }));
      },
      onViewRecorded: ({ statusId, viewerId, viewedAt }) => {
        setStore((prev) => ({
          ...prev,
          statuses: prev.statuses.map((st) => {
            if (st.id !== statusId) return st;
            if (st.authorId === currentUserId) {
              if (st.viewers.some((v) => v.userId === viewerId)) return st;
              const nextViewers = [...st.viewers, { userId: viewerId, viewedAt }];
              return {
                ...st,
                viewers: nextViewers,
                viewCount: nextViewers.length,
                viewedByMe: true,
              };
            }
            // Non-owners NEVER store third-party nominative viewer IDs
            return {
              ...st,
              viewedByMe: st.viewedByMe || viewerId === currentUserId,
              viewers: [],
            };
          }),
        }));

        const targetStatus = statusesRef.current.find((s) => s.id === statusId);
        if (
          targetStatus &&
          targetStatus.authorId !== currentUserId &&
          targetStatus.viewsVisibility === 'public'
        ) {
          void statusService.fetchPublicStatusViewCount(statusId).then((count) => {
            if (count === null) return;
            setStore((prev) => ({
              ...prev,
              statuses: prev.statuses.map((st) =>
                st.id === statusId &&
                st.authorId !== currentUserId &&
                st.viewsVisibility === 'public'
                  ? { ...st, viewCount: count }
                  : st
              ),
            }));
          });
        }
      },
    });

    return () => {
      unsubscribe();
    };
  }, [store.isAuthenticated, store.currentUser.id]);

  const showToast = (message: string, tone: ToastItem['tone'] = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 2600);
  };

  const contactsMap = useMemo(
    () => new Map(store.contacts.map((c) => [c.id, c])),
    [store.contacts]
  );

  // Compute badges for the 4 bottom navigation tabs
  const navBadges = useMemo(() => {
    const unreadChats = store.conversations
      .filter((c) => !c.isLocked)
      .reduce((acc, c) => acc + c.unreadCount, 0);
    const missedCalls = store.calls.filter((c) => c.direction === 'missed').length;
    const unseenStatuses = store.statuses.filter(
      (s) => s.authorId !== store.currentUser.id && !s.viewedByMe
    ).length;

    return {
      discussions: unreadChats,
      appels: missedCalls,
      statuts: unseenStatuses,
      parametres: 0,
    };
  }, [store.conversations, store.calls, store.statuses, store.currentUser.id]);

  const selectTab = (tab: MainTab) => {
    setActiveTab(tab);
    setMobileDetailOpen(false);
    if (tab !== 'parametres') {
      setSettingsSubpage('main');
    }
  };

  // --- Handlers ---
  const handleSelectConversation = (convId: string) => {
    if (!convId || (store.isAuthenticated && !isUuid(convId))) {
      return;
    }
    setSelectedConversationId(convId);
    setMobileDetailOpen(true);
    setStore((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === convId ? { ...c, unreadCount: 0 } : c
      ),
    }));
  };

  // --- Realtime subscription & initial messages fetch for active conversation ---
  useEffect(() => {
    if (
      !store.isAuthenticated ||
      !isUuid(selectedConversationId) ||
      !isUuid(store.currentUser.id)
    ) {
      return;
    }

    let active = true;
    const convId = selectedConversationId;
    const currentUserId = store.currentUser.id;

    // 1. Fetch latest messages from Supabase
    void messagingService.fetchMessages(convId, currentUserId).then((res) => {
      if (!active) return;
      if (res.error) {
        showToast(res.error, 'warning');
        return;
      }

      setStore((prev) => {
        const prevMsgs = prev.messages[convId] ?? [];
        const serverClientIds = new Set(
          res.messages.map((m) => m.clientMessageId).filter((v): v is string => Boolean(v))
        );
        const retainedFailed = prevMsgs.filter(
          (m) =>
            m.transferState === 'failed' &&
            (!m.clientMessageId || !serverClientIds.has(m.clientMessageId))
        );
        return {
          ...prev,
          messages: {
            ...prev.messages,
            [convId]: [...res.messages, ...retainedFailed],
          },
        };
      });
      setConversationCursors((prev) => ({
        ...prev,
        [convId]: res.nextCursor,
      }));
      setHasMoreByConv((prev) => ({
        ...prev,
        [convId]: res.hasMore,
      }));

      // Mark unread peer messages as read in DB (`read_at`) when chat is open
      const unreadPeerMsgs = res.messages.filter(
        (m) => m.senderId !== currentUserId && m.status !== 'read'
      );
      if (settingsRef.current.privacy.readReceipts) {
        for (const m of unreadPeerMsgs) {
          void messagingService.markMessageRead(m.id, currentUserId);
        }
      }
      if (unreadPeerMsgs.length > 0) {
        void messagingService.markConversationRead(convId, currentUserId);
      }
    });

    // 2. Realtime subscription to new/updated messages and receipts
    const unsubscribe = messagingService.subscribeToConversation(
      convId,
      currentUserId,
      {
        onMessage: (newMsg) => {
          if (!active) return;
          setStore((prev) => {
            const currentList = prev.messages[convId] ?? [];
            const nextList = mergeIncomingMessage(currentList, newMsg);
            return {
              ...prev,
              messages: {
                ...prev.messages,
                [convId]: nextList,
              },
              conversations: prev.conversations.map((c) =>
                c.id === convId
                  ? {
                      ...c,
                      lastMessageText: formatChatMessagePreview(newMsg),
                      lastMessageAt: newMsg.createdAt,
                      lastMessageSenderId: newMsg.senderId,
                    }
                  : c
              ),
            };
          });

          // Automatically mark incoming peer messages as read (`read_at`) while chat is open
          if (newMsg.senderId !== currentUserId) {
            if (settingsRef.current.privacy.readReceipts) {
              void messagingService.markMessageRead(newMsg.id, currentUserId);
            }
            void messagingService.markConversationRead(convId, currentUserId);
          }
        },
        onMessageUpdate: (updatedMsg) => {
          if (!active) return;
          setStore((prev) => {
            const currentList = prev.messages[convId] ?? [];
            const nextList = mergeIncomingMessage(currentList, updatedMsg);
            return {
              ...prev,
              messages: {
                ...prev.messages,
                [convId]: nextList,
              },
              conversations: prev.conversations.map((c) => {
                if (c.id !== convId) return c;
                const last = nextList[nextList.length - 1];
                if (last && last.id === updatedMsg.id) {
                  return {
                    ...c,
                    lastMessageText: formatChatMessagePreview(last),
                  };
                }
                return c;
              }),
            };
          });
        },
        onReceipt: (receipt) => {
          if (!active) return;
          const rank: Record<ChatMessage['status'], number> = {
            sending: 0,
            sent: 1,
            delivered: 2,
            read: 3,
          };
          setStore((prev) => {
            const currentList = prev.messages[convId] ?? [];
            let changed = false;
            const updated = currentList.map((m) => {
              if (m.id !== receipt.message_id) return m;
              const nextStatus = deriveMessageStatus(
                { sender_id: m.senderId, created_at: m.createdAt },
                [receipt],
                currentUserId
              );
              if (rank[nextStatus] > rank[m.status]) {
                changed = true;
                return { ...m, status: nextStatus };
              }
              return m;
            });
            if (!changed) return prev;
            return {
              ...prev,
              messages: {
                ...prev.messages,
                [convId]: updated,
              },
            };
          });
        },
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [selectedConversationId, store.isAuthenticated, store.currentUser.id]);

  const handleStartDirectChat = async (user: UserProfile) => {
    if (!store.isAuthenticated || !store.currentUser.id || store.currentUser.id === 'u_me' || store.currentUser.id === 'me') {
      const existing = store.conversations.find(
        (c) => c.type === 'direct' && c.participantIds.includes(user.id)
      );
      if (existing) {
        handleSelectConversation(existing.id);
        return;
      }

      const newConvId = `conv_${user.id}_${Date.now()}`;
      const newConv: Conversation = {
        id: newConvId,
        type: 'direct',
        title: user.displayName,
        participantIds: [user.id],
        avatarStyle: user.avatarStyle,
        initials: user.initials,
        unreadCount: 0,
        isPinned: false,
        isMuted: false,
        isLocked: false,
        lastMessageText: `Nouvelle discussion avec @${user.username}`,
        lastMessageAt: Date.now(),
        lastMessageSenderId: store.currentUser.id,
      };

      setStore((prev) => ({
        ...prev,
        conversations: [newConv, ...prev.conversations],
        messages: { ...prev.messages, [newConvId]: [] },
      }));
      setSelectedConversationId(newConvId);
      setMobileDetailOpen(true);
      return;
    }

    // Real Supabase conversation lookup / creation via `start_direct_conversation` RPC
    const res = await messagingService.getOrCreateDirectConversation(
      store.currentUser.id,
      user.id
    );

    if (res.ok && res.conversationId) {
      const convId = res.conversationId;
      const existing = store.conversations.find((c) => c.id === convId);
      if (!existing) {
        const newConv: Conversation = res.conversation ?? {
          id: convId,
          type: 'direct',
          title: user.displayName,
          participantIds: [user.id],
          avatarStyle: user.avatarStyle,
          initials: user.initials,
          unreadCount: 0,
          isPinned: false,
          isMuted: false,
          isLocked: false,
          lastMessageText: '',
          lastMessageAt: Date.now(),
          lastMessageSenderId: store.currentUser.id,
        };
        setStore((prev) => ({
          ...prev,
          conversations: [newConv, ...prev.conversations],
          messages: { ...prev.messages, [convId]: prev.messages[convId] ?? [] },
        }));
      }
      handleSelectConversation(convId);
    } else {
      const errorMsg = res.error ?? 'Impossible d’ouvrir la conversation sur Supabase.';
      showToast(errorMsg, 'warning');
    }
  };

  const handleCreateGroup = (title: string, memberIds: string[]) => {
    const convId = `conv_grp_${Date.now()}`;
    const initials = title
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    const newGroup: Conversation = {
      id: convId,
      type: 'group',
      title,
      participantIds: memberIds,
      adminIds: [store.currentUser.id],
      avatarStyle: 'prism',
      initials: initials || 'GR',
      unreadCount: 0,
      isPinned: false,
      isMuted: false,
      isLocked: false,
      lastMessageText: 'Groupe créé sur QUID IBI',
      lastMessageAt: Date.now(),
      lastMessageSenderId: store.currentUser.id,
    };

    setStore((prev) => ({
      ...prev,
      conversations: [newGroup, ...prev.conversations],
      messages: { ...prev.messages, [convId]: [] },
    }));
    setSelectedConversationId(convId);
    setMobileDetailOpen(true);
    showToast(`Groupe « ${title} » créé !`);
  };

  const handleSendMessage = async (
    convId: string,
    payload: {
      text: string;
      media?: MediaDraftPayload;
      replyToId?: string;
      retryClientMessageId?: string;
    }
  ) => {
    const media = payload.media;
    const now = Date.now();
    const clientMessageId = payload.retryClientMessageId ?? generateClientMessageId();
    const tempId = `temp_${clientMessageId}`;
    const messageType = media
      ? media.kind === 'voice'
        ? 'audio'
        : media.kind === 'image'
        ? 'image'
        : media.kind === 'video'
        ? 'video'
        : 'file'
      : 'text';

    const canRemoteSend =
      store.isAuthenticated && isUuid(store.currentUser.id) && isUuid(convId);

    const existingRetry = payload.retryClientMessageId
      ? failedMediaRetryRef.current.get(payload.retryClientMessageId)
      : undefined;

    const localPreviewUrl =
      existingRetry?.localPreviewUrl ??
      (media &&
      (media.kind === 'image' || media.kind === 'video' || media.kind === 'voice') &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(media.file)
        : undefined);

    const optimisticAttachment: MessageAttachment | undefined =
      media && media.kind !== 'voice'
        ? {
            id: `att_${clientMessageId}`,
            type: media.kind,
            title: media.originalFilename,
            originalFilename: media.originalFilename,
            extension: media.extension,
            mimeType: media.mimeType,
            byteSize: media.byteSize,
            durationMs: media.durationMs,
            durationSec:
              media.durationMs !== undefined
                ? Math.max(1, Math.round(media.durationMs / 1000))
                : undefined,
            width: media.width,
            height: media.height,
            localPreviewUrl: localPreviewUrl ?? null,
          }
        : undefined;

    const optimisticVoiceNote =
      media && media.kind === 'voice'
        ? {
            durationSec:
              media.durationMs !== undefined
                ? Math.max(1, Math.round(media.durationMs / 1000))
                : 1,
            durationMs: media.durationMs,
            waveform:
              media.waveform && media.waveform.length > 0
                ? media.waveform
                : [30, 62, 48, 84, 55, 90, 42, 74, 50, 66, 38, 80, 44, 58],
            mimeType: media.mimeType,
            byteSize: media.byteSize,
            localPreviewUrl: localPreviewUrl ?? null,
          }
        : undefined;

    const newMsg: ChatMessage = {
      id: tempId,
      conversationId: convId,
      senderId: store.currentUser.id,
      text: payload.text,
      createdAt: now,
      status: 'sending',
      clientMessageId,
      messageType,
      replyToId: payload.replyToId,
      attachment: optimisticAttachment,
      voiceNote: optimisticVoiceNote,
      transferState: canRemoteSend && media ? 'uploading' : 'ready',
      uploadProgress: canRemoteSend && media ? 10 : undefined,
      reactions: [],
    };

    const previewText = formatChatMessagePreview(newMsg);

    const targetConv = store.conversations.find((c) => c.id === convId);
    const previousPreview: ConversationPreviewSnapshot | null = targetConv
      ? {
          lastMessageText: targetConv.lastMessageText,
          lastMessageAt: targetConv.lastMessageAt,
          lastMessageSenderId: targetConv.lastMessageSenderId,
        }
      : null;

    // Optimistic append or retry state reset
    setStore((prev) => {
      const currList = prev.messages[convId] ?? [];
      const existingIdx = currList.findIndex(
        (m) => m.id === tempId || m.clientMessageId === clientMessageId
      );
      const nextList =
        existingIdx >= 0
          ? currList.map((m, idx) =>
              idx === existingIdx
                ? {
                    ...m,
                    status: 'sending' as const,
                    transferState: (canRemoteSend && media ? 'uploading' : 'ready') as ChatMessage['transferState'],
                    uploadProgress: canRemoteSend && media ? 10 : undefined,
                    uploadError: undefined,
                  }
                : m
            )
          : [...currList, newMsg];

      return {
        ...prev,
        drafts: payload.retryClientMessageId
          ? prev.drafts
          : { ...prev.drafts, [convId]: '' },
        messages: {
          ...prev.messages,
          [convId]: nextList,
        },
        conversations: prev.conversations.map((c) =>
          c.id === convId
            ? {
                ...c,
                lastMessageText: previewText,
                lastMessageAt: now,
                lastMessageSenderId: prev.currentUser.id,
              }
            : c
        ),
      };
    });

    if (canRemoteSend) {
      setIsSendingByConv((prev) => ({ ...prev, [convId]: true }));
      try {
        if (media) {
          const res = await messagingService.sendMediaMessage({
            conversationId: convId,
            senderId: store.currentUser.id,
            file: media.file,
            originalFilename: media.originalFilename,
            text: payload.text,
            clientMessageId,
            replyToMessageId: payload.replyToId,
            forceVoice: media.kind === 'voice',
            prebufferedBytes: media.prebufferedBytes,
            durationMs: media.durationMs,
            width: media.width,
            height: media.height,
            waveform: media.waveform,
            onProgress: (percent) => {
              setStore((prev) => ({
                ...prev,
                messages: {
                  ...prev.messages,
                  [convId]: (prev.messages[convId] ?? []).map((m) =>
                    m.id === tempId || m.clientMessageId === clientMessageId
                      ? { ...m, uploadProgress: percent }
                      : m
                  ),
                },
              }));
            },
          });

          if (res.message) {
            failedMediaRetryRef.current.delete(clientMessageId);
            const confirmedMsg = res.message;
            setStore((prev) => ({
              ...prev,
              messages: {
                ...prev.messages,
                [convId]: mergeIncomingMessage(prev.messages[convId] ?? [], confirmedMsg),
              },
              conversations: prev.conversations.map((c) =>
                c.id === convId
                  ? {
                      ...c,
                      lastMessageText: formatChatMessagePreview(confirmedMsg),
                      lastMessageAt: confirmedMsg.createdAt,
                      lastMessageSenderId: confirmedMsg.senderId,
                    }
                  : c
              ),
            }));
          } else {
            failedMediaRetryRef.current.set(clientMessageId, {
              convId,
              text: payload.text,
              media,
              replyToId: payload.replyToId,
              localPreviewUrl,
            });
            const errMsg = res.error ?? 'Échec d’envoi de la pièce jointe.';
            setStore((prev) => ({
              ...prev,
              messages: {
                ...prev.messages,
                [convId]: (prev.messages[convId] ?? []).map((m) =>
                  m.id === tempId || m.clientMessageId === clientMessageId
                    ? {
                        ...m,
                        transferState: 'failed',
                        uploadProgress: undefined,
                        uploadError: errMsg,
                      }
                    : m
                ),
              },
            }));
            showToast(errMsg, 'warning');
          }
          return;
        }

        const res = await messagingService.sendMessage({
          conversationId: convId,
          senderId: store.currentUser.id,
          text: payload.text,
          clientMessageId,
          replyToMessageId: payload.replyToId,
          messageType,
        });

        if (res.message) {
          const confirmedMsg = res.message;
          setStore((prev) => ({
            ...prev,
            messages: {
              ...prev.messages,
              [convId]: mergeIncomingMessage(prev.messages[convId] ?? [], confirmedMsg),
            },
            conversations: prev.conversations.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    lastMessageText: formatChatMessagePreview(confirmedMsg),
                    lastMessageAt: confirmedMsg.createdAt,
                    lastMessageSenderId: confirmedMsg.senderId,
                  }
                : c
            ),
          }));
        } else {
          setStore((prev) => {
            const rolledBack = rollbackFailedOptimisticMessage({
              conversations: prev.conversations,
              messagesByConv: prev.messages,
              convId,
              tempId,
              optimisticPreviewText: previewText,
              optimisticTimestamp: now,
              fallbackPreview: previousPreview,
            });
            return {
              ...prev,
              conversations: rolledBack.conversations,
              messages: rolledBack.messagesByConv,
            };
          });
          showToast(res.error ?? 'Échec d’envoi du message sur Supabase.', 'warning');
        }
      } finally {
        setIsSendingByConv((prev) => ({ ...prev, [convId]: false }));
      }
    } else {
      // Local demo mode or non-UUID prototype conversation
      setStore((prev) => ({
        ...prev,
        messages: {
          ...prev.messages,
          [convId]: (prev.messages[convId] ?? []).map((m) =>
            m.id === tempId ? { ...m, status: 'sent', transferState: 'ready' } : m
          ),
        },
      }));
    }
  };

  const handleRetrySendMessage = (message: ChatMessage) => {
    if (!message.clientMessageId) return;
    const retryPayload = failedMediaRetryRef.current.get(message.clientMessageId);
    if (!retryPayload) {
      showToast('Enregistrement local indisponible. Réessaie un nouvel envoi.', 'warning');
      return;
    }
    if (isSendingByConv[retryPayload.convId]) return;
    void handleSendMessage(retryPayload.convId, {
      text: retryPayload.text,
      media: retryPayload.media,
      replyToId: retryPayload.replyToId,
      retryClientMessageId: message.clientMessageId,
    });
  };

  const handleLoadMoreMessages = async () => {
    if (!isUuid(selectedConversationId) || !store.isAuthenticated || !isUuid(store.currentUser.id)) {
      return;
    }
    const cursor = conversationCursors[selectedConversationId];
    if (!cursor) return;

    setIsLoadingMoreMessages(true);
    try {
      const res = await messagingService.fetchMessages(
        selectedConversationId,
        store.currentUser.id,
        cursor,
        30
      );
      if (res.messages && res.messages.length > 0) {
        setStore((prev) => {
          const existing = prev.messages[selectedConversationId] ?? [];
          const existingIds = new Set(existing.map((m) => m.id));
          const newPrepended = res.messages.filter((m) => !existingIds.has(m.id));
          return {
            ...prev,
            messages: {
              ...prev.messages,
              [selectedConversationId]: [...newPrepended, ...existing],
            },
          };
        });
      }
      setConversationCursors((prev) => ({
        ...prev,
        [selectedConversationId]: res.nextCursor,
      }));
      setHasMoreByConv((prev) => ({
        ...prev,
        [selectedConversationId]: res.hasMore,
      }));
    } finally {
      setIsLoadingMoreMessages(false);
    }
  };

  const handleReactMessage = (convId: string, msgId: string, emoji: string) => {
    setStore((prev) => ({
      ...prev,
      messages: {
        ...prev.messages,
        [convId]: (prev.messages[convId] ?? []).map((m) => {
          if (m.id !== msgId) return m;
          const existing = m.reactions.find((r) => r.emoji === emoji);
          if (!existing) {
            return {
              ...m,
              reactions: [...m.reactions, { emoji, count: 1, reactedByMe: true }],
            };
          }
          if (existing.reactedByMe) {
            return {
              ...m,
              reactions: m.reactions
                .map((r) =>
                  r.emoji === emoji
                    ? { ...r, count: r.count - 1, reactedByMe: false }
                    : r
                )
                .filter((r) => r.count > 0),
            };
          }
          return {
            ...m,
            reactions: m.reactions.map((r) =>
              r.emoji === emoji
                ? { ...r, count: r.count + 1, reactedByMe: true }
                : r
            ),
          };
        }),
      },
    }));
  };

  const handleAcceptRequest = async (reqId: string) => {
    const req = store.requests.find((r) => r.id === reqId);
    if (!req) return;
    const sender = contactsMap.get(req.fromUserId);

    if (store.isAuthenticated && store.currentUser.id) {
      const acceptRes = await contactService.acceptContactRequest(reqId, store.currentUser.id);
      if (!acceptRes.ok) {
        showToast(acceptRes.error ?? 'Impossible d’accepter cette demande.', 'warning');
        return;
      }
      await refreshRemoteContactsAndConversations(store.currentUser.id);

      const convRes = await messagingService.getOrCreateDirectConversation(
        store.currentUser.id,
        req.fromUserId
      );
      if (convRes.ok && convRes.conversationId) {
        await refreshRemoteContactsAndConversations(store.currentUser.id);
        setSelectedConversationId(convRes.conversationId);
        setMobileDetailOpen(true);
      } else {
        showToast(
          convRes.error ?? 'Demande acceptée, mais impossible d’ouvrir la conversation.',
          'warning'
        );
        return;
      }
      showToast(
        sender
          ? `Demande de @${sender.username} acceptée.`
          : 'Demande de contact acceptée.'
      );
      return;
    }

    if (!sender) return;

    const convId = `conv_${sender.id}_${Date.now()}`;
    const newConv: Conversation = {
      id: convId,
      type: 'direct',
      title: sender.displayName,
      participantIds: [sender.id],
      avatarStyle: sender.avatarStyle,
      initials: sender.initials,
      unreadCount: 0,
      isPinned: false,
      isMuted: false,
      isLocked: false,
      lastMessageText: req.previewMessage,
      lastMessageAt: req.receivedAt,
      lastMessageSenderId: sender.id,
    };

    const initialMsg: ChatMessage = {
      id: `msg_req_${Date.now()}`,
      conversationId: convId,
      senderId: sender.id,
      text: req.previewMessage,
      createdAt: req.receivedAt,
      status: 'read',
      reactions: [],
    };

    setStore((prev) => ({
      ...prev,
      requests: prev.requests.filter((r) => r.id !== reqId),
      conversations: [newConv, ...prev.conversations],
      messages: { ...prev.messages, [convId]: [initialMsg] },
    }));
    setSelectedConversationId(convId);
    setMobileDetailOpen(true);
    showToast(`Demande de @${sender.username} acceptée.`);
  };

  const handleSendContactRequest = async (user: UserProfile) => {
    if (!store.isAuthenticated || !store.currentUser.id) return;
    const res = await contactService.sendContactRequest(store.currentUser.id, user.id);
    if (!res.ok) {
      showToast(res.error ?? 'Impossible d’envoyer la demande de contact.', 'warning');
      return;
    }
    await refreshRemoteContactsAndConversations(store.currentUser.id);
    if (res.status === 'accepted') {
      showToast(`@${user.username} est déjà dans tes contacts.`);
    } else {
      showToast(`Demande envoyée à @${user.username}.`);
    }
  };

  const handleCancelContactRequest = async (requestId: string) => {
    if (!store.isAuthenticated || !store.currentUser.id) return;
    const res = await contactService.cancelContactRequest(requestId, store.currentUser.id);
    if (!res.ok) {
      showToast(res.error ?? 'Impossible d’annuler la demande.', 'warning');
      return;
    }
    await refreshRemoteContactsAndConversations(store.currentUser.id);
    showToast('Demande annulée.', 'info');
  };

  const handleEndCall = (durationSec: number) => {
    if (!activeCall) return;
    const record: CallRecord = {
      id: `call_${Date.now()}`,
      peerId: activeCall.peer.id,
      direction: 'outgoing',
      mediaType: activeCall.mediaType,
      startedAt: Date.now(),
      durationSec,
    };
    setStore((prev) => ({
      ...prev,
      calls: [record, ...prev.calls],
    }));
    setActiveCall(null);
    showToast(`Appel terminé (${durationSec}s) · Enregistré dans l’historique.`);
  };

  const handleLogout = async () => {
    await authService.logout();
    const defaultSeed = createInitialSeedStore();
    settingsRef.current = defaultSeed.settings;
    setPendingProfileSync(null);
    setProfileSyncState({ status: 'synced' });
    setSettingsSyncState({ status: 'synced' });
    setSelectedConversationId(null);
    setAcceptedContactIds([]);
    setOutgoingRequests([]);
    setConversationCursors({});
    setHasMoreByConv({});
    setStore({
      ...defaultSeed,
      isAuthenticated: false,
    });
    setActiveTab('discussions');
    setSettingsSubpage('main');
    setMobileDetailOpen(false);
    showToast('Déconnexion effectuée.', 'info');
  };

  const reloadAuthenticatedProfile = async (
    fallbackPatch?: Partial<UserProfile>
  ): Promise<void> => {
    if (supabase) {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        const localHints =
          currentUserRef.current.id === data.user.id
            ? { ...currentUserRef.current, ...fallbackPatch }
            : fallbackPatch;
        const profileRes = await fetchMyProfile(data.user, localHints);
        setProfileSyncState({
          status: profileRes.status,
          error: profileRes.error,
        });
        if (profileRes.status === 'synced') {
          setStore((prev) => ({
            ...prev,
            currentUser: profileRes.profile,
          }));
        } else {
          setStore((prev) => ({
            ...prev,
            currentUser:
              prev.currentUser.id === data.user.id
                ? { ...prev.currentUser, ...fallbackPatch }
                : profileRes.profile,
          }));
        }
        return;
      }
    }
    if (fallbackPatch) {
      setStore((prev) => ({
        ...prev,
        currentUser: { ...prev.currentUser, ...fallbackPatch },
      }));
    }
  };

  const handleRetryProfileSync = async () => {
    if (!supabase || isRetryingSync) return;
    setIsRetryingSync(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const user =
        userData.user ??
        (await supabase.auth.getSession()).data.session?.user ??
        null;

      if (!user) {
        showToast('Session expirée, reconnecte-toi.', 'warning');
        return;
      }

      if (pendingProfileSync && pendingProfileSync.userId === user.id) {
        const retryRes = await authService.retryProfileSync(
          user,
          pendingProfileSync.updates,
          currentUserRef.current
        );
        if (retryRes.syncedToDb) {
          setPendingProfileSync(null);
          setProfileSyncState({ status: 'synced' });
          const settingsRes = await settingsService.fetchUserSettings(
            user.id,
            settingsRef.current
          );
          setSettingsSyncState({
            status: settingsRes.status,
            error: settingsRes.error,
          });
          if (settingsRes.status !== 'error') {
            settingsRef.current = settingsRes.settings;
          }
          setStore((prev) => ({
            ...prev,
            currentUser: retryRes.profile,
            settings:
              settingsRes.status === 'error' ? prev.settings : settingsRes.settings,
          }));
          showToast('Profil synchronisé avec Supabase !');
        } else {
          const errMsg =
            retryRes.error ?? 'Échec de synchronisation du profil. Réessaie.';
          setPendingProfileSync((prev) =>
            prev ? { ...prev, error: errMsg } : prev
          );
          setProfileSyncState({ status: retryRes.status, error: errMsg });
          showToast(errMsg, 'warning');
        }
        return;
      }

      const localHints =
        currentUserRef.current.id === user.id ? currentUserRef.current : undefined;
      const [profileRes, settingsRes] = await Promise.all([
        fetchMyProfile(user, localHints),
        settingsService.fetchUserSettings(user.id, settingsRef.current),
      ]);

      setProfileSyncState({
        status: profileRes.status,
        error: profileRes.error,
      });
      setSettingsSyncState({
        status: settingsRes.status,
        error: settingsRes.error,
      });
      if (settingsRes.status !== 'error') {
        settingsRef.current = settingsRes.settings;
      }

      setStore((prev) => ({
        ...prev,
        currentUser:
          profileRes.status === 'synced'
            ? profileRes.profile
            : prev.currentUser.id === user.id
            ? prev.currentUser
            : profileRes.profile,
        settings:
          settingsRes.status === 'error' ? prev.settings : settingsRes.settings,
      }));

      if (profileRes.status === 'synced' && settingsRes.status === 'synced') {
        showToast('Profil et paramètres synchronisés.');
      } else if (profileRes.status === 'error' || settingsRes.status === 'error') {
        showToast(
          profileRes.error ??
            settingsRes.error ??
            'Synchronisation encore impossible.',
          'warning'
        );
      }
    } finally {
      setIsRetryingSync(false);
    }
  };

  const handleUpdateSettings = async (
    updater: (prev: UserSettings) => UserSettings
  ): Promise<{ ok: boolean; error?: string }> => {
    const prevSettings = settingsRef.current;
    const nextSettings = updater(prevSettings);
    const patch = buildUserSettingsPatch(prevSettings, nextSettings);

    if (Object.keys(patch).length === 0) {
      settingsRef.current = nextSettings;
      setStore((prev) => ({ ...prev, settings: nextSettings }));
      return { ok: true };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineMsg =
        'Hors connexion : tes paramètres ne peuvent pas être enregistrés sur Supabase.';
      showToast(offlineMsg, 'warning');
      return { ok: false, error: offlineMsg };
    }

    settingsRef.current = nextSettings;
    setStore((prev) => ({ ...prev, settings: nextSettings }));

    const res = await settingsService.saveUserSettingsPatch(
      store.currentUser.id,
      patch,
      prevSettings
    );

    if (!res.ok) {
      settingsRef.current = prevSettings;
      setStore((prev) => ({ ...prev, settings: prevSettings }));
      setSettingsSyncState({
        status: res.status,
        error: res.error,
      });
      showToast(res.error ?? 'Échec de sauvegarde des paramètres.', 'warning');
      return { ok: false, error: res.error };
    }

    settingsRef.current = res.settings;
    setSettingsSyncState({ status: 'synced' });
    setStore((prev) => ({ ...prev, settings: res.settings }));
    return { ok: true };
  };

  // --- Initial Supabase session check ---
  if (isAuthChecking) {
    return (
      <div className="min-h-screen w-full bg-[#F8F6FF] dark:bg-[#1B1530] flex items-center justify-center">
        <QILoading label="Vérification de session QUID IBI…" fullScreen />
      </div>
    );
  }

  // --- Auth Flow before entering Main App ---
  if (!store.isAuthenticated) {
    return (
      <div className={store.settings.reduceMotion ? 'qi-motion-safe' : ''}>
        <AuthFlowScreens
          existingProfile={store.currentUser}
          reduceMotion={store.settings.reduceMotion}
          onRegister={async (params) => {
            isAuthTransitionRef.current = true;
            try {
              const res = await authService.registerWithUsername(params);
              const settingsRes = await settingsService.fetchUserSettings(
                res.session.user.id,
                settingsRef.current
              );
              if (settingsRes.status !== 'error') {
                settingsRef.current = settingsRes.settings;
              }
              setSettingsSyncState({
                status: settingsRes.status,
                error: settingsRes.error,
              });
              setProfileSyncState({
                status: res.profileFetchStatus,
                error: res.profileSyncError,
              });

              if (!res.profileSynced) {
                setPendingProfileSync({
                  userId: res.session.user.id,
                  updates: res.pendingProfileUpdates ?? {
                    displayName: params.displayName.trim(),
                    bio: params.bio.trim(),
                    city: params.city.trim() || 'Kinshasa',
                    avatarStyle: params.avatarStyle,
                  },
                  error:
                    res.profileSyncError ??
                    'Compte créé, mais le profil reste à synchroniser.',
                });
              } else {
                setPendingProfileSync(null);
              }

              setSelectedConversationId(null);
              setStore((prev) => ({
                ...prev,
                isAuthenticated: true,
                currentUser: res.profile,
                settings:
                  settingsRes.status === 'error' ? prev.settings : settingsRes.settings,
                contacts: [],
                requests: [],
                conversations: [],
                messages: {},
                drafts: {},
              }));
              void refreshRemoteContactsAndConversations(res.session.user.id);

              if (res.profileSynced) {
                showToast(`Bienvenue @${res.profile.username} sur QUID IBI !`);
              } else {
                showToast(
                  'Compte créé, mais le profil n’a pas pu être synchronisé. Réessaie.',
                  'warning'
                );
              }
            } finally {
              isAuthTransitionRef.current = false;
            }
          }}
          onLogin={async (params) => {
            isAuthTransitionRef.current = true;
            try {
              const res = await authService.loginWithUsername(params);
              const settingsRes = await settingsService.fetchUserSettings(
                res.session.user.id,
                settingsRef.current
              );
              if (settingsRes.status !== 'error') {
                settingsRef.current = settingsRes.settings;
              }
              setPendingProfileSync(null);
              setSettingsSyncState({
                status: settingsRes.status,
                error: settingsRes.error,
              });
              setProfileSyncState({
                status: res.profileFetchStatus,
                error: res.profileSyncError,
              });
              setSelectedConversationId(null);
              setStore((prev) => ({
                ...prev,
                isAuthenticated: true,
                currentUser: res.profile,
                settings:
                  settingsRes.status === 'error' ? prev.settings : settingsRes.settings,
                contacts: [],
                requests: [],
                conversations: [],
                messages: {},
                drafts: {},
              }));
              void refreshRemoteContactsAndConversations(res.session.user.id);
              if (res.profileFetchStatus === 'error') {
                showToast(
                  'Connecté, mais erreur réseau lors du chargement du profil.',
                  'warning'
                );
              } else {
                showToast(`Bon retour @${res.profile.username} !`);
              }
            } finally {
              isAuthTransitionRef.current = false;
            }
          }}
        />
        <QIToast toast={toast} reduceMotion={store.settings.reduceMotion} />
      </div>
    );
  }

  const activeConversation =
    store.conversations.find((c) => c.id === selectedConversationId) ?? null;
  const activeCallRecord =
    store.calls.find((c) => c.id === selectedCallId) ?? null;

  const isDodoActive = isQuietHoursActive(store.settings.dodo);
  const tabLabels = TAB_LABELS_BY_LANG[store.settings.language];
  const greetingLabel = GREETING_BY_LANG[store.settings.language];

  // Hide bottom floating Glassy Navigation Tabs V5 on mobile only when inside a pushed detail subscreen (e.g. active chat room)
  const hideMobileNavBar =
    mobileDetailOpen &&
    ((activeTab === 'discussions' && activeConversation !== null) ||
      (activeTab === 'appels' && activeCallRecord !== null) ||
      (activeTab === 'parametres' && settingsSubpage !== 'main'));

  return (
    <div
      className={`h-screen w-full bg-[#F8F6FF] dark:bg-[#1B1530] text-[#1B1530] dark:text-[#F8F6FF] overflow-hidden ${
        store.settings.reduceMotion ? 'qi-motion-safe' : ''
      }`}
    >
      <div className="max-w-[1440px] mx-auto h-full flex">
        {/* LEFT PANE (Full screen on mobile when detail closed; 410px sidebar on desktop) */}
        <aside
          className={`${
            hideMobileNavBar ? 'hidden lg:flex' : 'flex'
          } flex-col w-full lg:w-[410px] xl:w-[430px] shrink-0 h-full relative lg:border-r border-[#1B1530]/8 dark:border-[#ECE8F8]/12 bg-[#F8F6FF] dark:bg-[#1B1530]`}
        >
          {(pendingProfileSync ||
            profileSyncState.status !== 'synced' ||
            settingsSyncState.status !== 'synced') && (
            <div
              data-testid="sync-recovery-banner"
              className="mx-3 mt-3 px-3.5 py-2.5 rounded-2xl bg-[#ECE8F8] dark:bg-[#2A2247] border border-[#7C4DFF]/25 flex items-center justify-between gap-2.5 text-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-[#FF4F9A] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  {pendingProfileSync ? (
                    <>
                      <p
                        data-testid="sync-status-label"
                        className="font-semibold text-[#1B1530] dark:text-[#F8F6FF]"
                      >
                        Compte créé · profil non synchronisé
                      </p>
                      <p className="text-[11px] text-[#1B1530]/70 dark:text-[#F8F6FF]/70 truncate">
                        {pendingProfileSync.error}
                      </p>
                    </>
                  ) : profileSyncState.status === 'error' ? (
                    <>
                      <p
                        data-testid="sync-status-label"
                        className="font-semibold text-[#1B1530] dark:text-[#F8F6FF]"
                      >
                        Profil hors ligne · données locales conservées
                      </p>
                      <p className="text-[11px] text-[#1B1530]/70 dark:text-[#F8F6FF]/70 truncate">
                        {profileSyncState.error ?? 'Erreur réseau Supabase'}
                      </p>
                    </>
                  ) : profileSyncState.status === 'missing' ? (
                    <>
                      <p
                        data-testid="sync-status-label"
                        className="font-semibold text-[#1B1530] dark:text-[#F8F6FF]"
                      >
                        Profil absent sur le serveur
                      </p>
                      <p className="text-[11px] text-[#1B1530]/70 dark:text-[#F8F6FF]/70 truncate">
                        Aucune ligne trouvée dans public.profiles
                      </p>
                    </>
                  ) : settingsSyncState.status === 'not_initialized' ? (
                    <>
                      <p
                        data-testid="sync-status-label"
                        className="font-semibold text-[#1B1530] dark:text-[#F8F6FF]"
                      >
                        Paramètres non initialisés
                      </p>
                      <p className="text-[11px] text-[#1B1530]/70 dark:text-[#F8F6FF]/70 truncate">
                        Configuration serveur absente · valeurs par défaut affichées
                      </p>
                    </>
                  ) : (
                    <>
                      <p
                        data-testid="sync-status-label"
                        className="font-semibold text-[#1B1530] dark:text-[#F8F6FF]"
                      >
                        Erreur de chargement des paramètres
                      </p>
                      <p className="text-[11px] text-[#1B1530]/70 dark:text-[#F8F6FF]/70 truncate">
                        {settingsSyncState.error ?? 'Connexion Supabase interrompue'}
                      </p>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                data-testid="retry-sync-button"
                disabled={isRetryingSync}
                onClick={() => void handleRetryProfileSync()}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#7C4DFF] text-[#F8F6FF] font-medium hover:bg-[#6A3DE8] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRetryingSync ? 'animate-spin' : ''}`} />
                {pendingProfileSync ? 'Réessayer la synchro' : 'Réessayer'}
              </button>
            </div>
          )}
          <main className="flex-1 min-h-0 flex flex-col">
            {activeTab === 'discussions' && (
              <DiscussionsListView
                currentUser={store.currentUser}
                contacts={store.contacts}
                conversations={store.conversations}
                messagesByConversation={store.messages}
                requests={store.requests}
                statuses={store.statuses}
                selectedConversationId={selectedConversationId}
                lockPin={store.settings.lockPin}
                reduceMotion={store.settings.reduceMotion}
                isDodoActive={isDodoActive}
                isDataSaver={store.settings.dataSaver.enabled}
                greetingLabel={greetingLabel}
                onSelectConversation={handleSelectConversation}
                onStartDirectChat={handleStartDirectChat}
                onCreateGroup={handleCreateGroup}
                onAcceptRequest={(reqId) => void handleAcceptRequest(reqId)}
                onIgnoreRequest={(reqId) => {
                  if (store.isAuthenticated && store.currentUser.id) {
                    void contactService
                      .declineContactRequest(reqId, store.currentUser.id)
                      .then((res) => {
                        if (!res.ok) {
                          showToast(res.error ?? 'Impossible de refuser la demande.', 'warning');
                          return;
                        }
                        void refreshRemoteContactsAndConversations(store.currentUser.id);
                        showToast('Demande ignorée.', 'info');
                      });
                    return;
                  }
                  setStore((prev) => ({
                    ...prev,
                    requests: prev.requests.filter((r) => r.id !== reqId),
                  }));
                  showToast('Demande ignorée.', 'info');
                }}
                onBlockRequestUser={(reqId) => {
                  const req = store.requests.find((r) => r.id === reqId);
                  if (store.isAuthenticated && store.currentUser.id && req) {
                    void contactService
                      .blockUser(store.currentUser.id, req.fromUserId)
                      .then((res) => {
                        if (!res.ok) {
                          showToast(res.error ?? 'Impossible de bloquer cet utilisateur.', 'warning');
                          return;
                        }
                        void refreshRemoteContactsAndConversations(store.currentUser.id);
                        showToast('Utilisateur bloqué.', 'warning');
                      });
                    return;
                  }
                  setStore((prev) => ({
                    ...prev,
                    requests: prev.requests.filter((r) => r.id !== reqId),
                    contacts: prev.contacts.map((c) =>
                      c.id === req?.fromUserId ? { ...c, isBlocked: true } : c
                    ),
                  }));
                  showToast('Utilisateur bloqué.', 'warning');
                }}
                onOpenProfile={() => {
                  setActiveTab('parametres');
                  setSettingsSubpage('profile');
                  setMobileDetailOpen(true);
                }}
                isAuthenticated={store.isAuthenticated}
                acceptedContactIds={acceptedContactIds}
                outgoingRequests={outgoingRequests}
                onSearchProfiles={async (q) => {
                  const res = await contactService.searchRemoteProfiles(q, store.currentUser.id);
                  return res.profiles;
                }}
                onSendContactRequest={(user) => void handleSendContactRequest(user)}
                onCancelContactRequest={(reqId) => void handleCancelContactRequest(reqId)}
              />
            )}

            {activeTab === 'appels' && (
              <CallsListView
                calls={store.calls}
                contactsMap={contactsMap}
                selectedCallId={selectedCallId}
                onSelectCall={(id) => {
                  setSelectedCallId(id);
                  setMobileDetailOpen(Boolean(id));
                }}
                onStartCall={(peer, mediaType) => setActiveCall({ peer, mediaType })}
                onOpenChatWithPeer={handleStartDirectChat}
              />
            )}

            {activeTab === 'statuts' && (
              <StatusesListView
                statuses={store.statuses}
                currentUser={store.currentUser}
                contactsMap={contactsMap}
                contacts={store.contacts}
                privacySettings={{
                  statusAudience: store.settings.privacy.statusAudience || 'contacts',
                  statusExcludedUserIds: store.settings.privacy.statusExcludedUserIds || [],
                  statusAllowedUserIds: store.settings.privacy.statusAllowedUserIds || [],
                  statusViewsVisibility: store.settings.privacy.statusViewsVisibility ?? 'private',
                }}
                reduceMotion={store.settings.reduceMotion}
                onOpenViewer={(initialIndex, filteredStatuses) =>
                  setViewerSession({ statuses: filteredStatuses, initialIndex })
                }
                onCreateStatus={async (payload) => {
                  setIsPublishingStatus(true);
                  try {
                    const res = await statusService.publishStatus({
                      authorId: store.currentUser.id,
                      kind: payload.kind,
                      text: payload.text,
                      backgroundToken: payload.backgroundToken,
                      audience: payload.audience,
                      allowedUserIds: payload.allowedUserIds,
                      excludedUserIds: payload.excludedUserIds,
                      viewsVisibility:
                        payload.viewsVisibility ??
                        store.settings.privacy.statusViewsVisibility ??
                        'private',
                      file: payload.file,
                      prebufferedBytes: payload.prebufferedBytes,
                      originalFilename: payload.originalFilename ?? payload.file?.name,
                    });
                    if (res.ok && res.status) {
                      const created = res.status;
                      setStore((prev) => ({
                        ...prev,
                        statuses: [created, ...prev.statuses.filter((s) => s.id !== created.id)],
                      }));
                      if (res.warning) {
                        showToast(res.warning, 'warning');
                      } else {
                        showToast('Statut publié pour 24 heures !');
                      }
                      return { ok: true };
                    }
                    const errMsg = res.error || 'Échec d’enregistrement du statut.';
                    showToast(errMsg, 'warning');
                    return { ok: false, error: errMsg };
                  } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : 'Échec de publication.';
                    showToast(msg, 'warning');
                    return { ok: false, error: msg };
                  } finally {
                    setIsPublishingStatus(false);
                  }
                }}
                viewersTarget={
                  viewersTarget
                    ? store.statuses.find((s) => s.id === viewersTarget.id) ?? viewersTarget
                    : null
                }
                onCloseViewers={() => setViewersTarget(null)}
                onOpenPrivacyModal={() => setShowStatusPrivacyModal(true)}
                onToggleStatusViewsVisibility={async (st, nextVisibility) => {
                  if (st.authorId !== store.currentUser.id || isUpdatingViewsVisibility) return;
                  setIsUpdatingViewsVisibility(true);
                  try {
                    const res = await statusService.updateStatusViewsVisibility(
                      st.id,
                      store.currentUser.id,
                      nextVisibility
                    );
                    if (res.ok && res.viewsVisibility) {
                      setStore((prev) => ({
                        ...prev,
                        statuses: prev.statuses.map((item) =>
                          item.id === st.id
                            ? { ...item, viewsVisibility: res.viewsVisibility }
                            : item
                        ),
                      }));
                      showToast(
                        res.viewsVisibility === 'public'
                          ? 'Nombre total de vues rendu public (liste toujours privée).'
                          : 'Statistiques de vues repassées en mode privé.'
                      );
                    } else {
                      showToast(
                        res.error || 'Impossible de modifier la visibilité des vues.',
                        'warning'
                      );
                    }
                  } finally {
                    setIsUpdatingViewsVisibility(false);
                  }
                }}
                isUpdatingViewsVisibility={isUpdatingViewsVisibility}
                isPublishing={isPublishingStatus}
              />
            )}

            {activeTab === 'parametres' && (
              <SettingsListView
                currentUser={store.currentUser}
                settings={store.settings}
                activeSubpage={settingsSubpage}
                onNavigate={(page) => {
                  setSettingsSubpage(page);
                  setMobileDetailOpen(page !== 'main');
                }}
                onLogout={handleLogout}
              />
            )}
          </main>

          {/* Signature Floating Glassy Navigation Tabs V5 */}
          <div className="pointer-events-none fixed lg:absolute bottom-0 inset-x-0 z-40 pb-2">
            <div className="pointer-events-auto">
              <QINavigationBar
                activeTab={activeTab}
                onSelectTab={selectTab}
                badges={navBadges}
                reduceMotion={store.settings.reduceMotion}
                labels={tabLabels}
              />
            </div>
          </div>
        </aside>

        {/* RIGHT PANE (Full screen on mobile when detail open; always visible on lg+ desktop) */}
        <section
          className={`${
            hideMobileNavBar ? 'flex' : 'hidden lg:flex'
          } flex-1 min-w-0 h-full flex-col bg-[#F8F6FF] dark:bg-[#1B1530]`}
        >
          {activeTab === 'discussions' && activeConversation ? (
            <ChatRoomView
              conversation={activeConversation}
              messages={store.messages[activeConversation.id] ?? []}
              currentUser={store.currentUser}
              contacts={store.contacts}
              draft={store.drafts[activeConversation.id] ?? ''}
              reduceMotion={store.settings.reduceMotion}
              isDataSaver={store.settings.dataSaver.enabled}
              onDraftChange={(txt) =>
                setStore((prev) => ({
                  ...prev,
                  drafts: { ...prev.drafts, [activeConversation.id]: txt },
                }))
              }
              onBack={() => setMobileDetailOpen(false)}
              onSendMessage={(payload) => handleSendMessage(activeConversation.id, payload)}
              onRetrySendMessage={handleRetrySendMessage}
              isSendingMessage={Boolean(isSendingByConv[activeConversation.id])}
              onReactMessage={(msgId, emoji) =>
                handleReactMessage(activeConversation.id, msgId, emoji)
              }
              onDeleteMessage={(msgId) => {
                const target = (store.messages[activeConversation.id] ?? []).find(
                  (m) => m.id === msgId
                );
                if (target?.clientMessageId) {
                  failedMediaRetryRef.current.delete(target.clientMessageId);
                }
                setStore((prev) => ({
                  ...prev,
                  messages: {
                    ...prev.messages,
                    [activeConversation.id]: (
                      prev.messages[activeConversation.id] ?? []
                    ).filter((m) => m.id !== msgId),
                  },
                }));
                showToast('Message supprimé.', 'info');
              }}
              onCopyText={(txt) => {
                navigator.clipboard?.writeText(txt).catch(() => {});
                showToast('Texte copié.');
              }}
              onStartCall={(peer, mediaType) => setActiveCall({ peer, mediaType })}
              onTogglePin={(cid) => {
                setStore((prev) => ({
                  ...prev,
                  conversations: prev.conversations.map((c) =>
                    c.id === cid ? { ...c, isPinned: !c.isPinned } : c
                  ),
                }));
                showToast('Épinglage mis à jour.');
              }}
              onToggleMute={(cid) => {
                setStore((prev) => ({
                  ...prev,
                  conversations: prev.conversations.map((c) =>
                    c.id === cid ? { ...c, isMuted: !c.isMuted } : c
                  ),
                }));
                showToast('Préférence de sourdine mise à jour.');
              }}
              onToggleLock={(cid) => {
                setStore((prev) => ({
                  ...prev,
                  conversations: prev.conversations.map((c) =>
                    c.id === cid ? { ...c, isLocked: !c.isLocked } : c
                  ),
                }));
                showToast('Statut de verrouillage mis à jour.');
              }}
              onClearHistory={(cid) => {
                setStore((prev) => ({
                  ...prev,
                  messages: { ...prev.messages, [cid]: [] },
                  conversations: prev.conversations.map((c) =>
                    c.id === cid ? { ...c, lastMessageText: 'Historique effacé' } : c
                  ),
                }));
                showToast('Messages effacés.', 'info');
              }}
              onDeleteConversation={(cid) => {
                setStore((prev) => ({
                  ...prev,
                  conversations: prev.conversations.filter((c) => c.id !== cid),
                }));
                setSelectedConversationId(null);
                setMobileDetailOpen(false);
                showToast('Conversation supprimée.', 'info');
              }}
              onBlockUser={(uid) => {
                if (store.isAuthenticated && store.currentUser.id) {
                  void contactService.blockUser(store.currentUser.id, uid).then((res) => {
                    if (!res.ok) {
                      showToast(res.error ?? 'Impossible de bloquer cet utilisateur.', 'warning');
                      return;
                    }
                    void refreshRemoteContactsAndConversations(store.currentUser.id);
                    showToast('Contact bloqué.', 'warning');
                  });
                  return;
                }
                setStore((prev) => ({
                  ...prev,
                  contacts: prev.contacts.map((c) =>
                    c.id === uid ? { ...c, isBlocked: true } : c
                  ),
                }));
                showToast('Contact bloqué.', 'warning');
              }}
              onAddGroupMember={(cid, uid) => {
                setStore((prev) => ({
                  ...prev,
                  conversations: prev.conversations.map((c) =>
                    c.id === cid && !c.participantIds.includes(uid)
                      ? { ...c, participantIds: [...c.participantIds, uid] }
                      : c
                  ),
                }));
                showToast('Membre ajouté au groupe.');
              }}
              onRemoveGroupMember={(cid, uid) => {
                setStore((prev) => ({
                  ...prev,
                  conversations: prev.conversations.map((c) =>
                    c.id === cid
                      ? {
                          ...c,
                          participantIds: c.participantIds.filter((id) => id !== uid),
                        }
                      : c
                  ),
                }));
                showToast('Membre retiré du groupe.', 'info');
              }}
              onLoadMoreMessages={handleLoadMoreMessages}
              hasMoreMessages={Boolean(hasMoreByConv[activeConversation.id])}
              isLoadingMore={isLoadingMoreMessages}
            />
          ) : activeTab === 'appels' &&
            activeCallRecord &&
            contactsMap.get(activeCallRecord.peerId) ? (
            <CallDetailView
              call={activeCallRecord}
              peer={contactsMap.get(activeCallRecord.peerId)!}
              allCallsWithPeer={store.calls.filter(
                (c) => c.peerId === activeCallRecord.peerId
              )}
              onBack={() => setMobileDetailOpen(false)}
              onStartCall={(peer, mediaType) => setActiveCall({ peer, mediaType })}
              onOpenChat={(peer) => {
                setActiveTab('discussions');
                handleStartDirectChat(peer);
              }}
            />
          ) : activeTab === 'parametres' && settingsSubpage !== 'main' ? (
            <SettingsDetailView
              subpage={settingsSubpage}
              onNavigate={(page) => {
                setSettingsSubpage(page);
                setMobileDetailOpen(page !== 'main');
              }}
              currentUser={store.currentUser}
              contacts={store.contacts}
              lockedConversations={store.conversations.filter((c) => c.isLocked)}
              settings={store.settings}
              onUpdateProfile={async (updates) => {
                const res = await updateMyProfile(store.currentUser.id, updates);
                if (!res.syncedToDb) {
                  return {
                    ok: false,
                    error: res.error ?? 'Impossible de synchroniser le profil.',
                  };
                }
                await reloadAuthenticatedProfile(updates);
                return { ok: true };
              }}
              onUploadAvatar={async (file, prebufferedBytes) => {
                const res = await uploadAndSaveAvatar({
                  userId: store.currentUser.id,
                  file,
                  prebufferedBytes,
                  previousAvatarPath: store.currentUser.avatarPath,
                });
                if (!res.ok) {
                  return {
                    ok: false,
                    error: res.error ?? 'Échec de l’envoi de la photo.',
                  };
                }
                await reloadAuthenticatedProfile({
                  avatarPath: res.avatarPath ?? null,
                  avatarUrl: res.avatarUrl ?? null,
                });
                return { ok: true };
              }}
              onRemoveAvatar={async () => {
                const res = await removeMyAvatar({
                  userId: store.currentUser.id,
                  previousAvatarPath: store.currentUser.avatarPath,
                });
                if (!res.ok) {
                  return {
                    ok: false,
                    error: res.error ?? 'Impossible de supprimer la photo.',
                  };
                }
                await reloadAuthenticatedProfile({
                  avatarPath: null,
                  avatarUrl: null,
                });
                return { ok: true };
              }}
              onUpdateSettings={handleUpdateSettings}
              onUnblockContact={(uid) => {
                if (store.isAuthenticated && store.currentUser.id) {
                  void contactService.unblockUser(store.currentUser.id, uid).then((res) => {
                    if (!res.ok) {
                      showToast(res.error ?? 'Impossible de débloquer ce contact.', 'warning');
                      return;
                    }
                    void refreshRemoteContactsAndConversations(store.currentUser.id);
                    showToast('Contact débloqué.');
                  });
                  return;
                }
                setStore((prev) => ({
                  ...prev,
                  contacts: prev.contacts.map((c) =>
                    c.id === uid ? { ...c, isBlocked: false } : c
                  ),
                }));
                showToast('Contact débloqué.');
              }}
              onToggleLockConversation={(cid) => {
                setStore((prev) => ({
                  ...prev,
                  conversations: prev.conversations.map((c) =>
                    c.id === cid ? { ...c, isLocked: !c.isLocked } : c
                  ),
                }));
                showToast('Discussion retirée du coffre.');
              }}
              onLogout={handleLogout}
              onResetDemo={() => {
                if (store.isAuthenticated && isUuid(store.currentUser.id)) {
                  void refreshRemoteContactsAndConversations(store.currentUser.id);
                  setSettingsSubpage('main');
                  showToast('Conversations synchronisées depuis Supabase.', 'info');
                  return;
                }
                const fresh = localDemoRepository.reset();
                setStore((prev) => ({
                  ...fresh,
                  isAuthenticated: prev.isAuthenticated,
                  currentUser: prev.currentUser,
                }));
                setSelectedConversationId(null);
                setSettingsSubpage('main');
                showToast('Données de démonstration réinitialisées.');
              }}
              onShowToast={showToast}
              onOpenStatusPrivacyModal={() => setShowStatusPrivacyModal(true)}
            />
          ) : (
            /* Desktop Workspace Welcome State when no item is open in Right Pane */
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
              <div className="w-20 h-20 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 flex items-center justify-center mb-5">
                <QILogo variant="color" size={52} />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                QUID IBI · @{store.currentUser.username}
              </h2>
              <p className="text-sm text-[#1B1530]/65 dark:text-[#F8F6FF]/65 max-w-md mt-2 leading-relaxed">
                « Qui est là ? C’est toi. On se parle, sans donner son numéro. »
              </p>

              <div className="grid grid-cols-2 gap-3 mt-8 max-w-md w-full text-left">
                <button
                  type="button"
                  onClick={() => {
                    selectTab('discussions');
                    const firstConv = store.conversations[0];
                    if (firstConv) {
                      handleSelectConversation(firstConv.id);
                    }
                  }}
                  className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 hover:bg-[#7C4DFF]/12 transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-5 h-5 text-[#7C4DFF] mb-2" />
                  <p className="font-display font-semibold text-sm">Discussions</p>
                  <p className="text-xs opacity-65">Ouvrir un échange par @</p>
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('appels')}
                  className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 hover:bg-[#7C4DFF]/12 transition-colors cursor-pointer"
                >
                  <Phone className="w-5 h-5 text-[#FF4F9A] mb-2" />
                  <p className="font-display font-semibold text-sm">Appels</p>
                  <p className="text-xs opacity-65">Audio & vidéo fluides</p>
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('statuts')}
                  className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 hover:bg-[#7C4DFF]/12 transition-colors cursor-pointer"
                >
                  <CircleDot className="w-5 h-5 text-[#2EE6C5] mb-2" />
                  <p className="font-display font-semibold text-sm">Statuts 24h</p>
                  <p className="text-xs opacity-65">Partages éphémères</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    selectTab('parametres');
                    setSettingsSubpage('qr_code');
                  }}
                  className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 hover:bg-[#7C4DFF]/12 transition-colors cursor-pointer"
                >
                  <SettingsIcon className="w-5 h-5 text-[#7C4DFF] mb-2" />
                  <p className="font-display font-semibold text-sm">Mon QR Code</p>
                  <p className="text-xs opacity-65">Partager @{store.currentUser.username}</p>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Fullscreen Status Viewer (Screen 23) */}
      {viewerSession && (
        <QIStatusViewer
          statuses={viewerSession.statuses.map(
            (s) => store.statuses.find((latest) => latest.id === s.id) ?? s
          )}
          initialIndex={viewerSession.initialIndex}
          contactsMap={contactsMap}
          currentUser={store.currentUser}
          reduceMotion={store.settings.reduceMotion}
          isUpdatingViewsVisibility={isUpdatingViewsVisibility}
          onClose={() => setViewerSession(null)}
          onViewed={(statusId) => {
            setStore((prev) => ({
              ...prev,
              statuses: prev.statuses.map((s) => {
                if (s.id !== statusId) return s;
                if (s.authorId === store.currentUser.id) {
                  return { ...s, viewedByMe: true };
                }
                return {
                  ...s,
                  viewedByMe: true,
                  viewers: [],
                };
              }),
            }));
            void statusService.recordStatusView(statusId, store.currentUser.id).then((res) => {
              if (!res.ok) return;
              const target = statusesRef.current.find((s) => s.id === statusId);
              if (
                target &&
                target.authorId !== store.currentUser.id &&
                target.viewsVisibility === 'public'
              ) {
                void statusService.fetchPublicStatusViewCount(statusId).then((count) => {
                  if (count === null) return;
                  setStore((prev) => ({
                    ...prev,
                    statuses: prev.statuses.map((st) =>
                      st.id === statusId &&
                      st.authorId !== store.currentUser.id &&
                      st.viewsVisibility === 'public'
                        ? { ...st, viewCount: count }
                        : st
                    ),
                  }));
                });
              }
            });
          }}
          onOpenViewers={(st) => {
            if (st.authorId !== store.currentUser.id) return;
            setViewersTarget(st);
          }}
          onToggleViewsVisibility={async (st, nextVisibility) => {
            if (st.authorId !== store.currentUser.id || isUpdatingViewsVisibility) return;
            setIsUpdatingViewsVisibility(true);
            try {
              const res = await statusService.updateStatusViewsVisibility(
                st.id,
                store.currentUser.id,
                nextVisibility
              );
              if (res.ok && res.viewsVisibility) {
                setStore((prev) => ({
                  ...prev,
                  statuses: prev.statuses.map((item) =>
                    item.id === st.id
                      ? { ...item, viewsVisibility: res.viewsVisibility }
                      : item
                  ),
                }));
                showToast(
                  res.viewsVisibility === 'public'
                    ? 'Nombre total de vues rendu public.'
                    : 'Vues repassées en mode privé.'
                );
              } else {
                showToast(
                  res.error || 'Impossible de modifier la visibilité des vues.',
                  'warning'
                );
              }
            } finally {
              setIsUpdatingViewsVisibility(false);
            }
          }}
          onRetryMedia={async (st) => {
            if (!st.storagePath) return;
            const refreshed = await statusService.refreshStatusMediaUrl(st.storagePath);
            setStore((prev) => ({
              ...prev,
              statuses: prev.statuses.map((item) =>
                item.id === st.id
                  ? {
                      ...item,
                      mediaUrl: refreshed.signedUrl ?? undefined,
                      mediaError: refreshed.signedUrl
                        ? undefined
                        : refreshed.error || 'Impossible de charger le média.',
                      isMediaLoading: false,
                    }
                  : item
              ),
            }));
          }}
          onQuickReply={(authorId, txt) => {
            const peer = contactsMap.get(authorId);
            if (!peer) return;
            const existing = store.conversations.find(
              (c) => c.type === 'direct' && c.participantIds.includes(peer.id)
            );
            if (existing) {
              setActiveTab('discussions');
              setSelectedConversationId(existing.id);
              setMobileDetailOpen(true);
              handleSendMessage(existing.id, { text: `Sur ton statut : ${txt}` });
            } else {
              handleStartDirectChat(peer);
            }
            showToast(`Réponse envoyée à @${peer.username}`);
          }}
        />
      )}

      {/* Fullscreen Audio / Video Call Overlay (Screens 20 & 21) */}
      {activeCall && (
        <ActiveCallOverlay
          peer={activeCall.peer}
          mediaType={activeCall.mediaType}
          currentUser={store.currentUser}
          onHangup={handleEndCall}
        />
      )}

      {/* Status Privacy Modal */}
      <QIStatusPrivacyModal
        open={showStatusPrivacyModal}
        onClose={() => setShowStatusPrivacyModal(false)}
        contacts={store.contacts}
        currentAudience={store.settings.privacy.statusAudience || 'contacts'}
        currentExcludedIds={store.settings.privacy.statusExcludedUserIds || []}
        currentAllowedIds={store.settings.privacy.statusAllowedUserIds || []}
        currentViewsVisibility={store.settings.privacy.statusViewsVisibility ?? 'private'}
        onSave={(audience, excludedIds, allowedIds, viewsVisibility) => {
          setStore((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              privacy: {
                ...prev.settings.privacy,
                statusAudience: audience,
                statusVisibility: audience,
                statusExcludedUserIds: excludedIds,
                statusAllowedUserIds: allowedIds,
                statusViewsVisibility: viewsVisibility,
              },
            },
          }));
          showToast('Préférences de confidentialité des statuts enregistrées.');
        }}
        reduceMotion={store.settings.reduceMotion}
      />

      <QIToast toast={toast} reduceMotion={store.settings.reduceMotion} />
    </div>
  );
}
