import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellOff,
  Check,
  Inbox,
  Lock,
  MessageCirclePlus,
  MoreVertical,
  Phone,
  Pin,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  Conversation,
  MessageAttachment,
  MessageRequest,
  StatusItem,
  UserProfile,
} from '../types/quidibi';
import {
  filterConversations,
  searchUsersByHandle,
  type ConversationFilter,
} from '../utils/quidibiLogic';
import { QIAvatar } from '../components/ui/QIAvatar';
import { QIBadge } from '../components/ui/QIBadge';
import { QIBottomSheet } from '../components/ui/QIBottomSheet';
import { QIButton } from '../components/ui/QIButton';
import { QIChatInput, type MediaDraftPayload } from '../components/ui/QIChatInput';
import { QIConversationCard } from '../components/ui/QIConversationCard';
import { QIEmptyState } from '../components/ui/QIEmptyState';
import { QIIconButton } from '../components/ui/QIIconButton';
import { QIMessageBubble } from '../components/ui/QIMessageBubble';
import { QIModal } from '../components/ui/QIModal';
import { QITextField } from '../components/ui/QITextField';
import { QIUserCard } from '../components/ui/QIUserCard';
import { QIWordmark } from '../components/ui/QIWordmark';

interface DiscussionsListProps {
  currentUser: UserProfile;
  contacts: UserProfile[];
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  requests: MessageRequest[];
  statuses: StatusItem[];
  selectedConversationId: string | null;
  lockPin: string;
  reduceMotion: boolean;
  isDodoActive: boolean;
  isDataSaver: boolean;
  greetingLabel: string;
  onSelectConversation: (convId: string) => void;
  onStartDirectChat: (user: UserProfile) => void;
  onCreateGroup: (title: string, memberIds: string[]) => void;
  onAcceptRequest: (reqId: string) => void;
  onIgnoreRequest: (reqId: string) => void;
  onBlockRequestUser: (reqId: string) => void;
  onOpenProfile: () => void;
  isAuthenticated?: boolean;
  acceptedContactIds?: string[];
  outgoingRequests?: Array<{ id: string; recipientId: string }>;
  onSearchProfiles?: (query: string) => Promise<UserProfile[]>;
  onSendContactRequest?: (user: UserProfile) => void;
  onCancelContactRequest?: (requestId: string) => void;
}

export const DiscussionsListView: React.FC<DiscussionsListProps> = ({
  currentUser,
  contacts,
  conversations,
  messagesByConversation,
  requests,
  selectedConversationId,
  lockPin,
  reduceMotion,
  onSelectConversation,
  onStartDirectChat,
  onCreateGroup,
  onAcceptRequest,
  onIgnoreRequest,
  onBlockRequestUser,
  isAuthenticated = false,
  acceptedContactIds,
  outgoingRequests = [],
  onSearchProfiles,
  onSendContactRequest,
  onCancelContactRequest,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ConversationFilter>('all');

  // Modals / Bottom Sheets for screens 11, 12, 13, 17 & Vault PIN
  const [showNewSheet, setShowNewSheet] = useState(false);
  const [showHandleSearch, setShowHandleSearch] = useState(false);
  const [handleSearchQuery, setHandleSearchQuery] = useState('');
  const [remoteModalResults, setRemoteModalResults] = useState<UserProfile[]>([]);
  const [remoteInlineResults, setRemoteInlineResults] = useState<UserProfile[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);
  const [showRequestsView, setShowRequestsView] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupSelectedIds, setGroupSelectedIds] = useState<string[]>([]);

  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState('');

  const contactsMap = new Map(contacts.map((c) => [c.id, c]));
  const acceptedSet = new Set(
    acceptedContactIds ?? contacts.filter((c) => !c.isBlocked).map((c) => c.id)
  );
  const outgoingByRecipient = new Map(
    outgoingRequests.map((r) => [r.recipientId, r.id])
  );
  const incomingBySender = new Map(
    requests.map((r) => [r.fromUserId, r.id])
  );

  // Debounced remote profile search inside the @username modal
  useEffect(() => {
    if (!showHandleSearch || !isAuthenticated || !onSearchProfiles) {
      return;
    }
    let active = true;
    setIsSearchingRemote(true);
    const timer = window.setTimeout(() => {
      void onSearchProfiles(handleSearchQuery).then((results) => {
        if (!active) return;
        setRemoteModalResults(results);
        setIsSearchingRemote(false);
      });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [showHandleSearch, handleSearchQuery, isAuthenticated, onSearchProfiles]);

  // Debounced remote profile search inside the main search bar
  useEffect(() => {
    if (!isAuthenticated || !onSearchProfiles || !searchQuery.trim()) {
      setRemoteInlineResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void onSearchProfiles(searchQuery).then((results) => {
        if (!active) return;
        setRemoteInlineResults(results);
      });
    }, 240);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery, isAuthenticated, onSearchProfiles]);

  const visibleConversations =
    filter === 'locked' && !vaultUnlocked
      ? []
      : filterConversations(conversations, contacts, searchQuery, filter);

  const matchedUsers =
    isAuthenticated && onSearchProfiles
      ? remoteModalResults
      : searchUsersByHandle(contacts, handleSearchQuery);

  const handleSelectFilter = (next: ConversationFilter) => {
    if (next === 'locked' && !vaultUnlocked) {
      setPinAttempt('');
      setPinError('');
      setShowPinModal(true);
      return;
    }
    setFilter(next);
  };

  const renderUserSearchAction = (user: UserProfile, closeModalOnChat = false) => {
    const isAccepted = !isAuthenticated || acceptedSet.has(user.id);
    const outgoingId = outgoingByRecipient.get(user.id);
    const incomingId = incomingBySender.get(user.id);

    if (isAccepted) {
      return (
        <QIButton
          variant="primary"
          size="sm"
          onClick={() => {
            if (closeModalOnChat) setShowHandleSearch(false);
            onStartDirectChat(user);
          }}
        >
          Parler
        </QIButton>
      );
    }

    if (incomingId) {
      return (
        <QIButton
          variant="accent"
          size="sm"
          onClick={() => onAcceptRequest(incomingId)}
        >
          Accepter
        </QIButton>
      );
    }

    if (outgoingId) {
      return (
        <QIButton
          variant="secondary"
          size="sm"
          onClick={() => onCancelContactRequest?.(outgoingId)}
        >
          Annuler
        </QIButton>
      );
    }

    return (
      <QIButton
        variant="primary"
        size="sm"
        onClick={() => onSendContactRequest?.(user)}
      >
        Ajouter
      </QIButton>
    );
  };

  const matchedNewHandles =
    searchQuery.trim().length > 0
      ? (isAuthenticated && onSearchProfiles
          ? remoteInlineResults
          : searchUsersByHandle(contacts, searchQuery)
        ).filter(
          (u) =>
            !conversations.some(
              (c) => c.type === 'direct' && c.participantIds.includes(u.id)
            )
        )
      : [];

  return (
    <div className="relative flex flex-col h-full">
      {/* 1. EN-TÊTE sobre : Wordmark QUID IBI multicolore officiel */}
      <header className="px-4 pt-5 pb-3.5">
        <QIWordmark className="h-[26px] w-auto" />
      </header>

      {/* 2. GRANDE BARRE DE RECHERCHE très arrondie */}
      <div className="px-4 pb-3">
        <div className="flex items-center gap-3 px-4 h-11 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/[0.09] focus-within:ring-1 focus-within:ring-[#7C4DFF]">
          <Search className="w-[18px] h-[18px] text-[#1B1530]/55 dark:text-[#F8F6FF]/55 shrink-0" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher..."
            aria-label="Rechercher..."
            className="w-full bg-transparent text-[15px] text-[#1B1530] dark:text-[#F8F6FF] placeholder:text-[#1B1530]/55 dark:placeholder:text-[#F8F6FF]/55 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Effacer la recherche"
              onClick={() => setSearchQuery('')}
              className="p-1 text-[#1B1530]/55 dark:text-[#F8F6FF]/55 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 3. FILTRES HORIZONTAUX (4 capsules arrondies) */}
      <div className="px-4 pb-2.5 flex items-center gap-2 overflow-x-auto">
        {(
          [
            { id: 'all', label: 'Tous' },
            { id: 'unread', label: 'Non lus' },
            { id: 'groups', label: 'Groupes' },
            { id: 'locked', label: 'Verrouillées' },
          ] as { id: ConversationFilter; label: string }[]
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectFilter(tab.id)}
              className={`px-4 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#7C4DFF] text-[#F8F6FF]'
                  : 'bg-[#ECE8F8] text-[#1B1530] dark:bg-[#ECE8F8]/[0.1] dark:text-[#F8F6FF]/85 hover:bg-[#7C4DFF]/15'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 4. DEMANDES DE MESSAGES (ligne compacte) & 5. LISTE DES CONVERSATIONS */}
      <div className="flex-1 overflow-y-auto pb-32">
        {requests.length > 0 && filter === 'all' && !searchQuery && (
          <button
            type="button"
            onClick={() => setShowRequestsView(true)}
            className="w-full flex items-center justify-between gap-3.5 px-4 py-2.5 hover:bg-[#ECE8F8]/45 dark:hover:bg-[#ECE8F8]/[0.04] text-left cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-12 flex items-center justify-center shrink-0 text-[#7C4DFF]">
                <Inbox className="w-5 h-5" />
              </span>
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-medium text-[15px] text-[#1B1530] dark:text-[#F8F6FF] whitespace-nowrap">
                  Demandes de messages
                </span>
                <span className="text-xs text-[#1B1530]/55 dark:text-[#F8F6FF]/55 truncate">
                  Nouveaux @ en attente
                </span>
              </div>
            </div>
            <QIBadge count={requests.length} variant="pink" />
          </button>
        )}

        {visibleConversations.length === 0 && matchedNewHandles.length === 0 ? (
          <QIEmptyState
            icon={<MessageCirclePlus className="w-7 h-7" />}
            title={
              searchQuery
                ? 'Aucun résultat'
                : filter === 'locked'
                ? 'Aucune discussion verrouillée'
                : 'Pas encore de conversation ?'
            }
            description={
              searchQuery
                ? `Aucune discussion ou @username trouvé pour « ${searchQuery} ».`
                : 'Pas encore de conversation ? Trouvons quelqu’un avec qui parler par @username.'
            }
            actionLabel="Trouver un @username"
            onAction={() => setShowHandleSearch(true)}
          />
        ) : (
          <div>
            {visibleConversations.map((conv) => {
              const peerUser =
                conv.type === 'direct' ? contactsMap.get(conv.participantIds[0]) : undefined;
              const convMsgs = messagesByConversation[conv.id] ?? [];
              const lastMsg = convMsgs[convMsgs.length - 1];

              return (
                <QIConversationCard
                  key={conv.id}
                  conversation={conv}
                  peerUser={peerUser}
                  lastMessage={lastMsg}
                  currentUserId={currentUser.id}
                  isSelected={selectedConversationId === conv.id}
                  onClick={() => onSelectConversation(conv.id)}
                />
              );
            })}

            {matchedNewHandles.length > 0 && (
              <div className="px-4 pt-3 pb-2 space-y-1">
                <p className="text-xs font-medium text-[#7C4DFF] dark:text-[#2EE6C5] pb-1">
                  Utilisateurs par @username
                </p>
                {matchedNewHandles.map((user) => (
                  <QIUserCard
                    key={user.id}
                    user={user}
                    rightSlot={renderUserSearchAction(user, false)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 6. BOUTON NOUVELLE CONVERSATION flottant en bas à droite (rose #FF4F9A, icône #1B1530) */}
      <div className="absolute bottom-[96px] right-4 z-30">
        <button
          type="button"
          aria-label="Nouvelle conversation"
          title="Nouvelle conversation"
          onClick={() => setShowNewSheet(true)}
          className="w-14 h-14 rounded-2xl bg-[#FF4F9A] text-[#1B1530] shadow-[0_10px_26px_rgba(255,79,154,0.38)] flex items-center justify-center transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C4DFF] cursor-pointer"
        >
          <MessageCirclePlus className="w-6 h-6" />
        </button>
      </div>

      {/* Screen 11: Nouvelle conversation Bottom Sheet */}
      <QIBottomSheet
        open={showNewSheet}
        onClose={() => setShowNewSheet(false)}
        title="Nouvelle conversation"
        reduceMotion={reduceMotion}
      >
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              setShowNewSheet(false);
              setHandleSearchQuery('');
              setShowHandleSearch(true);
            }}
            className="w-full flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 hover:bg-[#7C4DFF]/12 text-left cursor-pointer"
          >
            <span className="w-10 h-10 rounded-full bg-[#7C4DFF] text-[#F8F6FF] flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </span>
            <div>
              <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF]">
                Trouver quelqu’un par @username
              </p>
              <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60">
                Discuter sans jamais partager de numéro
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowNewSheet(false);
              setGroupTitle('');
              setGroupSelectedIds([]);
              setShowGroupModal(true);
            }}
            className="w-full flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 hover:bg-[#7C4DFF]/12 text-left cursor-pointer"
          >
            <span className="w-10 h-10 rounded-full bg-[#FF4F9A] text-[#1B1530] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </span>
            <div>
              <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF]">
                Créer un nouveau groupe
              </p>
              <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60">
                Rassemble tes amis ou ton équipe par @
              </p>
            </div>
          </button>

          <div className="pt-2">
            <p className="text-xs font-semibold text-[#7C4DFF] px-1 mb-2">
              Contacts suggérés
            </p>
            <div className="space-y-1">
              {contacts
                .filter((c) => !c.isBlocked)
                .slice(0, 4)
                .map((user) => (
                  <QIUserCard
                    key={user.id}
                    user={user}
                    onClick={() => {
                      setShowNewSheet(false);
                      onStartDirectChat(user);
                    }}
                  />
                ))}
            </div>
          </div>
        </div>
      </QIBottomSheet>

      {/* Screen 12: Recherche d'utilisateurs par @username */}
      <QIModal
        open={showHandleSearch}
        onClose={() => setShowHandleSearch(false)}
        title="Rechercher par @username"
        subtitle="Ici, ton identité, c’est ton @. Pas ton numéro."
        reduceMotion={reduceMotion}
      >
        <div className="space-y-4">
          <QITextField
            prefixText="@"
            value={handleSearchQuery}
            onChange={(e) => setHandleSearchQuery(e.target.value)}
            placeholder="nadia.kin, koffi.beats, glody_dev…"
            autoFocus
          />

          <div className="max-h-72 overflow-y-auto space-y-1.5">
            {isSearchingRemote ? (
              <p className="text-xs text-center text-[#1B1530]/60 dark:text-[#F8F6FF]/60 py-6">
                Recherche sur QUID IBI…
              </p>
            ) : matchedUsers.length === 0 ? (
              <p className="text-xs text-center text-[#1B1530]/60 dark:text-[#F8F6FF]/60 py-6">
                Aucun @username correspondant trouvé.
              </p>
            ) : (
              matchedUsers.map((user) => (
                <QIUserCard
                  key={user.id}
                  user={user}
                  rightSlot={renderUserSearchAction(user, true)}
                />
              ))
            )}
          </div>
        </div>
      </QIModal>

      {/* Screen 13: Demandes de messages */}
      <QIBottomSheet
        open={showRequestsView}
        onClose={() => setShowRequestsView(false)}
        title={`Demandes de messages (${requests.length})`}
        reduceMotion={reduceMotion}
      >
        {requests.length === 0 ? (
          <p className="text-sm text-center text-[#1B1530]/65 dark:text-[#F8F6FF]/65 py-6">
            Aucune demande en attente.
          </p>
        ) : (
          <div className="space-y-3">
            {requests.map((req) => {
              const sender = contactsMap.get(req.fromUserId);
              if (!sender) return null;
              return (
                <div
                  key={req.id}
                  className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-3"
                >
                  <QIUserCard user={sender} />
                  <p className="text-sm text-[#1B1530] dark:text-[#F8F6FF] bg-[#F8F6FF]/80 dark:bg-[#1B1530]/60 p-3 rounded-2xl">
                    « {req.previewMessage} »
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <QIButton
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        onAcceptRequest(req.id);
                        if (requests.length <= 1) setShowRequestsView(false);
                      }}
                    >
                      Accepter
                    </QIButton>
                    <QIButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onIgnoreRequest(req.id)}
                    >
                      Ignorer
                    </QIButton>
                    <QIButton
                      variant="ghost"
                      size="sm"
                      onClick={() => onBlockRequestUser(req.id)}
                    >
                      Bloquer
                    </QIButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </QIBottomSheet>

      {/* Screen 17: Création de groupe */}
      <QIModal
        open={showGroupModal}
        onClose={() => setShowGroupModal(false)}
        title="Nouveau groupe"
        subtitle="Sélectionne les membres par leur @username"
        reduceMotion={reduceMotion}
      >
        <div className="space-y-4">
          <QITextField
            label="Nom du groupe"
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder="Ex. Team Kinshasa AI Day"
          />

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#1B1530]/75 dark:text-[#F8F6FF]/80">
              Membres sélectionnés ({groupSelectedIds.length})
            </p>
            <div className="max-h-56 overflow-y-auto space-y-1">
              {contacts
                .filter((c) => !c.isBlocked)
                .map((user) => {
                  const selected = groupSelectedIds.includes(user.id);
                  return (
                    <QIUserCard
                      key={user.id}
                      user={user}
                      selected={selected}
                      onClick={() =>
                        setGroupSelectedIds((prev) =>
                          prev.includes(user.id)
                            ? prev.filter((id) => id !== user.id)
                            : [...prev, user.id]
                        )
                      }
                      rightSlot={
                        selected ? (
                          <span className="w-6 h-6 rounded-full bg-[#7C4DFF] text-[#F8F6FF] flex items-center justify-center">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        ) : null
                      }
                    />
                  );
                })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <QIButton variant="ghost" onClick={() => setShowGroupModal(false)}>
              Annuler
            </QIButton>
            <QIButton
              variant="accent"
              disabled={!groupTitle.trim() || groupSelectedIds.length === 0}
              onClick={() => {
                onCreateGroup(groupTitle.trim(), groupSelectedIds);
                setShowGroupModal(false);
              }}
            >
              Créer le groupe
            </QIButton>
          </div>
        </div>
      </QIModal>

      {/* Vault Unlock PIN Modal */}
      <QIModal
        open={showPinModal}
        onClose={() => setShowPinModal(false)}
        title="Coffre des discussions verrouillées"
        subtitle={`Entre le code PIN (démo : ${lockPin})`}
        reduceMotion={reduceMotion}
      >
        <div className="space-y-4">
          <QITextField
            label="Code PIN à 4 chiffres"
            type="password"
            maxLength={4}
            value={pinAttempt}
            onChange={(e) => {
              setPinAttempt(e.target.value.replace(/\D/g, '').slice(0, 4));
              setPinError('');
            }}
            placeholder="••••"
            error={pinError}
          />
          <QIButton
            variant="primary"
            size="md"
            fullWidth
            onClick={() => {
              if (pinAttempt === lockPin) {
                setVaultUnlocked(true);
                setFilter('locked');
                setShowPinModal(false);
              } else {
                setPinError(`Code incorrect. Indice démo : ${lockPin}`);
              }
            }}
          >
            Déverrouiller
          </QIButton>
        </div>
      </QIModal>
    </div>
  );
};

interface ChatRoomProps {
  conversation: Conversation;
  messages: ChatMessage[];
  currentUser: UserProfile;
  contacts: UserProfile[];
  draft: string;
  reduceMotion: boolean;
  isDataSaver: boolean;
  onDraftChange: (text: string) => void;
  onBack: () => void;
  onSendMessage: (payload: {
    text: string;
    media?: MediaDraftPayload;
    replyToId?: string;
  }) => void | Promise<void>;
  onRetrySendMessage?: (message: ChatMessage) => void;
  isSendingMessage?: boolean;
  onReactMessage: (msgId: string, emoji: string) => void;
  onDeleteMessage: (msgId: string) => void;
  onCopyText: (text: string) => void;
  onStartCall: (peer: UserProfile, mediaType: 'audio' | 'video') => void;
  onTogglePin: (convId: string) => void;
  onToggleMute: (convId: string) => void;
  onToggleLock: (convId: string) => void;
  onClearHistory: (convId: string) => void;
  onDeleteConversation: (convId: string) => void;
  onBlockUser: (userId: string) => void;
  onAddGroupMember: (convId: string, userId: string) => void;
  onRemoveGroupMember: (convId: string, userId: string) => void;
  onLoadMoreMessages?: () => void;
  hasMoreMessages?: boolean;
  isLoadingMore?: boolean;
}

export const ChatRoomView: React.FC<ChatRoomProps> = ({
  conversation,
  messages,
  currentUser,
  contacts,
  draft,
  reduceMotion,
  isDataSaver,
  onDraftChange,
  onBack,
  onSendMessage,
  onRetrySendMessage,
  isSendingMessage = false,
  onReactMessage,
  onDeleteMessage,
  onCopyText,
  onStartCall,
  onTogglePin,
  onToggleMute,
  onToggleLock,
  onClearHistory,
  onDeleteConversation,
  onBlockUser,
  onAddGroupMember,
  onRemoveGroupMember,
  onLoadMoreMessages,
  hasMoreMessages,
  isLoadingMore,
}) => {
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [showActionsSheet, setShowActionsSheet] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const contactsMap = new Map(contacts.map((c) => [c.id, c]));
  const primaryPeer =
    conversation.type === 'direct' ? contactsMap.get(conversation.participantIds[0]) : undefined;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [messages.length, conversation.isTyping, reduceMotion]);

  const msgMap = new Map(messages.map((m) => [m.id, m]));

  // Screen 15: Informations sur un contact / gestion visuelle du groupe
  if (showContactInfo) {
    const groupMembers = conversation.participantIds
      .map((id) => contactsMap.get(id))
      .filter((u): u is UserProfile => Boolean(u));
    const nonMembers = contacts.filter(
      (c) => !c.isBlocked && !conversation.participantIds.includes(c.id)
    );
    const sharedMedia = messages.filter(
      (m) => !m.deletedAt && Boolean(m.attachment || m.voiceNote)
    );

    return (
      <div className="flex flex-col h-full bg-[#F8F6FF] dark:bg-[#1B1530]">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#1B1530]/8 dark:border-[#ECE8F8]/12">
          <QIIconButton
            label="Retour à la conversation"
            variant="surface"
            size="sm"
            onClick={() => setShowContactInfo(false)}
          >
            <ArrowLeft className="w-4 h-4" />
          </QIIconButton>
          <h2 className="font-display font-bold text-base text-[#1B1530] dark:text-[#F8F6FF]">
            {conversation.type === 'group' ? 'Infos du groupe' : 'Infos du contact'}
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 max-w-xl mx-auto w-full">
          <div className="flex flex-col items-center text-center gap-3 p-6 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10">
            <QIAvatar
              initials={conversation.initials}
              styleId={conversation.avatarStyle}
              size="xl"
              isOnline={Boolean(primaryPeer?.isOnline)}
              isGroup={conversation.type === 'group'}
            />
            <div>
              <h3 className="font-display text-xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                {conversation.title}
              </h3>
              {primaryPeer ? (
                <>
                  <p className="text-sm font-semibold text-[#7C4DFF]">@{primaryPeer.username}</p>
                  <p className="text-xs text-[#1B1530]/70 dark:text-[#F8F6FF]/70 mt-1">
                    {primaryPeer.bio}
                  </p>
                  <p className="text-xs text-[#1B1530]/55 dark:text-[#F8F6FF]/55 mt-1">
                    {primaryPeer.city} · {primaryPeer.lastSeenLabel}
                  </p>
                </>
              ) : (
                <p className="text-xs text-[#7C4DFF] font-medium mt-1">
                  Groupe · {conversation.participantIds.length + 1} participants
                </p>
              )}
            </div>

            {primaryPeer && (
              <div className="flex items-center gap-3 pt-2">
                <QIButton
                  variant="primary"
                  size="sm"
                  leftIcon={<Phone className="w-4 h-4" />}
                  onClick={() => onStartCall(primaryPeer, 'audio')}
                >
                  Appeler
                </QIButton>
                <QIButton
                  variant="accent"
                  size="sm"
                  leftIcon={<Video className="w-4 h-4" />}
                  onClick={() => onStartCall(primaryPeer, 'video')}
                >
                  Vidéo
                </QIButton>
              </div>
            )}
          </div>

          {/* Group member management (Screen 17) */}
          {conversation.type === 'group' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display font-semibold text-sm">
                  Membres ({groupMembers.length + 1})
                </h4>
                <QIButton
                  variant="secondary"
                  size="sm"
                  leftIcon={<UserPlus className="w-3.5 h-3.5" />}
                  onClick={() => setShowAddMember((s) => !s)}
                >
                  Ajouter
                </QIButton>
              </div>

              {showAddMember && nonMembers.length > 0 && (
                <div className="p-3 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-1.5">
                  <p className="text-xs font-semibold text-[#7C4DFF]">Ajouter au groupe</p>
                  {nonMembers.map((u) => (
                    <QIUserCard
                      key={u.id}
                      user={u}
                      rightSlot={
                        <QIButton
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            onAddGroupMember(conversation.id, u.id);
                            setShowAddMember(false);
                          }}
                        >
                          Ajouter
                        </QIButton>
                      }
                    />
                  ))}
                </div>
              )}

              <div className="space-y-1">
                <QIUserCard user={currentUser} subtitle="Admin (toi)" />
                {groupMembers.map((m) => (
                  <QIUserCard
                    key={m.id}
                    user={m}
                    rightSlot={
                      <button
                        type="button"
                        onClick={() => onRemoveGroupMember(conversation.id, m.id)}
                        className="text-xs font-medium text-[#FF4F9A] px-2.5 py-1 rounded-full hover:bg-[#FF4F9A]/15 cursor-pointer"
                      >
                        Retirer
                      </button>
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {/* Shared Media */}
          <div className="space-y-2">
            <h4 className="font-display font-semibold text-sm">
              Médias & fichiers partagés ({sharedMedia.length})
            </h4>
            {sharedMedia.length === 0 ? (
              <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60">
                Aucune photo, vidéo, note vocale ou document partagé dans cette discussion.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {sharedMedia.map((m) => {
                  const att = m.attachment;
                  const title =
                    att?.originalFilename ??
                    att?.title ??
                    (m.voiceNote ? 'Message vocal' : 'Pièce jointe');
                  const thumbSrc = att?.type === 'image' ? (att.signedUrl ?? att.localPreviewUrl) : null;
                  return (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 text-xs font-medium flex items-center gap-2 min-w-0"
                    >
                      {thumbSrc && (
                        <img
                          src={thumbSrc}
                          alt={title}
                          className="w-8 h-8 rounded-lg object-cover shrink-0"
                        />
                      )}
                      <span className="truncate">{title}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Actions */}
          <div className="space-y-2">
            <QIButton
              variant="secondary"
              size="md"
              fullWidth
              leftIcon={<Lock className="w-4 h-4" />}
              onClick={() => onToggleLock(conversation.id)}
            >
              {conversation.isLocked
                ? 'Retirer du coffre verrouillé'
                : 'Verrouiller cette discussion'}
            </QIButton>
            {primaryPeer && (
              <QIButton
                variant="ghost"
                size="md"
                fullWidth
                leftIcon={<ShieldAlert className="w-4 h-4 text-[#FF4F9A]" />}
                className="text-[#FF4F9A]"
                onClick={() => {
                  onBlockUser(primaryPeer.id);
                  setShowContactInfo(false);
                }}
              >
                Bloquer @{primaryPeer.username}
              </QIButton>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Screen 14: Conversation individuelle / groupe
  return (
    <div className="flex flex-col h-full bg-[#F8F6FF] dark:bg-[#1B1530]">
      {/* Chat Header */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-[#1B1530]/8 dark:border-[#ECE8F8]/12 bg-[#F8F6FF]/90 dark:bg-[#1B1530]/90 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <QIIconButton
            label="Retour aux discussions"
            variant="surface"
            size="sm"
            className="lg:hidden"
            onClick={onBack}
          >
            <ArrowLeft className="w-4 h-4" />
          </QIIconButton>

          <button
            type="button"
            onClick={() => setShowContactInfo(true)}
            className="flex items-center gap-3 min-w-0 text-left cursor-pointer rounded-2xl py-1 pr-2 hover:bg-[#ECE8F8]/60 dark:hover:bg-[#ECE8F8]/8"
          >
            <QIAvatar
              initials={conversation.initials}
              styleId={conversation.avatarStyle}
              size="sm"
              isOnline={Boolean(primaryPeer?.isOnline)}
              isGroup={conversation.type === 'group'}
            />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-[#1B1530] dark:text-[#F8F6FF] truncate">
                {conversation.title}
              </p>
              <p className="text-[11px] text-[#7C4DFF] font-medium truncate">
                {conversation.isTyping
                  ? 'En train d’écrire…'
                  : primaryPeer
                  ? `@${primaryPeer.username} · ${primaryPeer.lastSeenLabel}`
                  : `${conversation.participantIds.length + 1} membres`}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {primaryPeer && (
            <>
              <QIIconButton
                label="Appel audio"
                variant="surface"
                size="sm"
                onClick={() => onStartCall(primaryPeer, 'audio')}
              >
                <Phone className="w-4 h-4 text-[#7C4DFF]" />
              </QIIconButton>
              <QIIconButton
                label="Appel vidéo"
                variant="surface"
                size="sm"
                onClick={() => onStartCall(primaryPeer, 'video')}
              >
                <Video className="w-4 h-4 text-[#7C4DFF]" />
              </QIIconButton>
            </>
          )}
          <QIIconButton
            label="Menu d'actions de la conversation"
            variant="surface"
            size="sm"
            onClick={() => setShowActionsSheet(true)}
          >
            <MoreVertical className="w-4 h-4" />
          </QIIconButton>
        </div>
      </header>

      {/* Subtle connection & data saver notice */}
      <div className="px-4 py-1.5 text-center text-[11px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 bg-[#ECE8F8]/55 dark:bg-[#ECE8F8]/6">
        Échange sécurisé par @username ·{' '}
        {isDataSaver ? 'Mode Économie de données actif' : 'Connexion prête'}
      </div>

      {/* Messages List */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-3">
        {hasMoreMessages && (
          <div className="flex justify-center pt-1 pb-2">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={onLoadMoreMessages}
              className="text-xs px-3.5 py-1.5 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 text-[#7C4DFF] font-medium hover:bg-[#7C4DFF]/15 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoadingMore ? 'Chargement des anciens messages…' : 'Charger les messages précédents'}
            </button>
          </div>
        )}
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-12">
            <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF]">
              Démarre la discussion avec {conversation.title}
            </p>
            <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 mt-1">
              Tes messages utilisent uniquement ton @{currentUser.username}.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderId === currentUser.id;
            const sender = !isMine ? contactsMap.get(msg.senderId) : undefined;
            const replyObj = msg.replyToId ? msgMap.get(msg.replyToId) : undefined;

            return (
              <QIMessageBubble
                key={msg.id}
                message={msg}
                isMine={isMine}
                senderName={
                  conversation.type === 'group' && sender
                    ? `${sender.displayName} (@${sender.username})`
                    : undefined
                }
                replyTarget={replyObj}
                onReply={(m) => setReplyTarget(m)}
                onReact={onReactMessage}
                onCopy={onCopyText}
                onDelete={onDeleteMessage}
                onRetrySend={onRetrySendMessage}
              />
            );
          })
        )}

        {conversation.isTyping && (
          <div className="flex items-start">
            <div className="px-4 py-3 rounded-3xl rounded-bl-lg bg-[#ECE8F8] text-[#1B1530] inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#7C4DFF] animate-bounce" />
              <span className="w-2 h-2 rounded-full bg-[#FF4F9A] animate-bounce [animation-delay:120ms]" />
              <span className="w-2 h-2 rounded-full bg-[#2EE6C5] animate-bounce [animation-delay:240ms]" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Chat Composer */}
      <QIChatInput
        value={draft}
        onChange={onDraftChange}
        replyTarget={replyTarget}
        isSending={isSendingMessage}
        onCancelReply={() => setReplyTarget(null)}
        onSend={async (payload) => {
          const replyId = replyTarget?.id;
          setReplyTarget(null);
          await onSendMessage({
            ...payload,
            replyToId: replyId,
          });
        }}
      />

      {/* Screen 16: Menu d'actions d'une conversation */}
      <QIBottomSheet
        open={showActionsSheet}
        onClose={() => setShowActionsSheet(false)}
        title="Actions de la conversation"
        reduceMotion={reduceMotion}
      >
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => {
              setShowActionsSheet(false);
              setShowContactInfo(true);
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/10 text-left cursor-pointer"
          >
            <Users className="w-4 h-4 text-[#7C4DFF]" />
            <span className="text-sm font-medium">
              {conversation.type === 'group' ? 'Voir les infos du groupe' : 'Voir le profil du contact'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onTogglePin(conversation.id);
              setShowActionsSheet(false);
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/10 text-left cursor-pointer"
          >
            <Pin className="w-4 h-4 text-[#7C4DFF]" />
            <span className="text-sm font-medium">
              {conversation.isPinned ? 'Désépingler la discussion' : 'Épingler en haut'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleMute(conversation.id);
              setShowActionsSheet(false);
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/10 text-left cursor-pointer"
          >
            <BellOff className="w-4 h-4 text-[#7C4DFF]" />
            <span className="text-sm font-medium">
              {conversation.isMuted ? 'Réactiver les notifications' : 'Mettre en sourdine'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleLock(conversation.id);
              setShowActionsSheet(false);
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/10 text-left cursor-pointer"
          >
            <Lock className="w-4 h-4 text-[#2EE6C5]" />
            <span className="text-sm font-medium">
              {conversation.isLocked ? 'Déverrouiller' : 'Verrouiller par code PIN'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClearHistory(conversation.id);
              setShowActionsSheet(false);
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/10 text-left cursor-pointer"
          >
            <Trash2 className="w-4 h-4 text-[#FF4F9A]" />
            <span className="text-sm font-medium text-[#FF4F9A]">Effacer les messages</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDeleteConversation(conversation.id);
              setShowActionsSheet(false);
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl hover:bg-[#FF4F9A]/12 text-left cursor-pointer"
          >
            <Trash2 className="w-4 h-4 text-[#FF4F9A]" />
            <span className="text-sm font-semibold text-[#FF4F9A]">
              Supprimer la conversation
            </span>
          </button>
        </div>
      </QIBottomSheet>
    </div>
  );
};
