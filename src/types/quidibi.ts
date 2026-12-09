export type ThemeMode = 'light' | 'dark' | 'system';
export type MainTab = 'discussions' | 'appels' | 'statuts' | 'parametres';
export type AppLanguage = 'fr' | 'ln' | 'sw' | 'en';
export type VisibilityScope = 'everyone' | 'contacts' | 'nobody';

export type AvatarStyleId =
  | 'orbit'
  | 'wave'
  | 'prism'
  | 'pulse'
  | 'horizon'
  | 'grid';

export interface UserProfile {
  id: string;
  username: string; // without leading @
  displayName: string;
  bio: string;
  city: string;
  avatarStyle: AvatarStyleId;
  avatarPath?: string | null;
  avatarUrl?: string | null;
  discoverability?: VisibilityScope;
  initials: string;
  isOnline: boolean;
  lastSeenLabel: string;
  isBlocked?: boolean;
}

export interface MessageAttachment {
  id: string;
  messageId?: string;
  type: 'image' | 'video' | 'voice' | 'pdf' | 'document' | 'file';
  title: string;
  paletteVariant?: 'kinshasa' | 'studio' | 'sunset' | 'neon';
  durationSec?: number;
  durationMs?: number;
  storagePath?: string;
  mimeType?: string;
  originalFilename?: string;
  extension?: string;
  byteSize?: number;
  width?: number;
  height?: number;
  signedUrl?: string | null;
  localPreviewUrl?: string | null;
  urlError?: string;
}

export interface MessageReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export type MessageDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read';
export type MessageTransferState = 'uploading' | 'failed' | 'ready';

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  createdAt: number;
  status: MessageDeliveryStatus;
  clientMessageId?: string;
  messageType?: string;
  replyToId?: string;
  editedAt?: number;
  deletedAt?: number;
  reactions: MessageReaction[];
  voiceNote?: {
    durationSec: number;
    durationMs?: number;
    waveform: number[];
    storagePath?: string;
    mimeType?: string;
    byteSize?: number;
    signedUrl?: string | null;
    localPreviewUrl?: string | null;
  };
  attachment?: MessageAttachment;
  attachments?: MessageAttachment[];
  transferState?: MessageTransferState;
  uploadProgress?: number;
  uploadError?: string;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  participantIds: string[];
  adminIds?: string[];
  avatarStyle: AvatarStyleId;
  initials: string;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  isLocked: boolean;
  lastMessageText: string;
  lastMessageAt: number;
  lastMessageSenderId: string;
  isTyping?: boolean;
}

export interface MessageRequest {
  id: string;
  fromUserId: string;
  previewMessage: string;
  receivedAt: number;
}

export interface CallRecord {
  id: string;
  peerId: string;
  direction: 'incoming' | 'outgoing' | 'missed';
  mediaType: 'audio' | 'video';
  startedAt: number;
  durationSec: number;
}

export interface StatusViewerEntry {
  userId: string;
  viewedAt: number;
}

export type StatusViewVisibility = 'private' | 'public';

export type StatusAudience = 'everyone' | 'contacts' | 'contacts_except' | 'custom';

export interface StatusItem {
  id: string;
  authorId: string;
  kind: 'text' | 'photo' | 'video';
  text: string;
  caption?: string;
  backgroundToken: 'violet' | 'pink' | 'turquoise' | 'night';
  mediaVariant?: 'kinshasa' | 'studio' | 'sunset' | 'neon';
  storagePath?: string;
  mediaUrl?: string;
  mediaError?: string;
  isMediaLoading?: boolean;
  createdAt: number;
  expiresAt: number;
  audience?: StatusAudience;
  excludedUserIds?: string[];
  allowedUserIds?: string[];
  viewsVisibility?: StatusViewVisibility;
  viewCount?: number;
  viewers: StatusViewerEntry[];
  viewedByMe: boolean;
}

export interface DodoModeSettings {
  enabled: boolean;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  allowFavorites: boolean;
}

export interface PrivacySettings {
  showOnlineStatus: boolean;
  readReceipts: boolean;
  profilePhotoVisibility: VisibilityScope;
  lastSeenVisibility: VisibilityScope;
  onlineVisibility: VisibilityScope;
  phoneDiscoverability: boolean;
  statusVisibility: StatusAudience | 'selected';
  statusAudience: StatusAudience;
  statusExcludedUserIds: string[];
  statusAllowedUserIds: string[];
  statusViewsVisibility?: StatusViewVisibility;
  discoverableByHandle: boolean;
  messageRequestsEnabled: boolean;
}

export interface NotificationSettings {
  sounds: boolean;
  vibration: boolean;
  messagePreviews: boolean;
  groupAlerts: boolean;
  callRingtone: boolean;
}

export interface DataSaverSettings {
  enabled: boolean;
  dailyDataLimitMb: number | null;
  compressMedia: boolean;
  autoDownloadWifiOnly: boolean;
  lowDataCalls: boolean;
}

export interface UserSettings {
  theme: ThemeMode;
  reduceMotion: boolean;
  language: AppLanguage;
  lockPin: string; // 4-digit demo PIN for locked conversations
  dodo: DodoModeSettings;
  privacy: PrivacySettings;
  notifications: NotificationSettings;
  dataSaver: DataSaverSettings;
}

export interface QuidIbiStore {
  currentUser: UserProfile;
  isAuthenticated: boolean;
  contacts: UserProfile[];
  conversations: Conversation[];
  messages: Record<string, ChatMessage[]>;
  requests: MessageRequest[];
  calls: CallRecord[];
  statuses: StatusItem[];
  drafts: Record<string, string>;
  settings: UserSettings;
}
