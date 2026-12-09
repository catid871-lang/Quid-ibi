import type {
  ChatMessage,
  Conversation,
  DodoModeSettings,
  StatusItem,
  UserProfile,
} from '../types/quidibi';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export interface ConversationPreviewSnapshot {
  lastMessageText: string;
  lastMessageAt: number;
  lastMessageSenderId: string;
}

export function formatChatMessagePreview(msg: ChatMessage): string {
  if (msg.deletedAt) return 'Message supprimé';
  if (msg.voiceNote) {
    return `Message vocal · ${formatCallDuration(msg.voiceNote.durationSec)}`;
  }
  if (msg.attachment && !msg.text) {
    if (msg.attachment.type === 'image') return `📷 ${msg.attachment.title}`;
    if (msg.attachment.type === 'video') return `🎬 ${msg.attachment.title}`;
    if (msg.attachment.type === 'pdf') return `📄 ${msg.attachment.title}`;
    return `📎 ${msg.attachment.title}`;
  }
  return msg.text;
}

export function rollbackFailedOptimisticMessage(params: {
  conversations: Conversation[];
  messagesByConv: Record<string, ChatMessage[]>;
  convId: string;
  tempId: string;
  optimisticPreviewText: string;
  optimisticTimestamp: number;
  fallbackPreview: ConversationPreviewSnapshot | null;
}): {
  conversations: Conversation[];
  messagesByConv: Record<string, ChatMessage[]>;
} {
  const {
    conversations,
    messagesByConv,
    convId,
    tempId,
    optimisticPreviewText,
    optimisticTimestamp,
    fallbackPreview,
  } = params;

  const remainingMessages = (messagesByConv[convId] ?? []).filter((m) => m.id !== tempId);
  const lastRemaining = remainingMessages[remainingMessages.length - 1];

  const nextConversations = conversations.map((c) => {
    if (c.id !== convId) return c;

    // Only revert preview if no newer confirmed/Realtime message superseded our optimistic preview
    const isShowingFailedOptimistic =
      c.lastMessageText === optimisticPreviewText && c.lastMessageAt === optimisticTimestamp;
    if (!isShowingFailedOptimistic) {
      return c;
    }

    if (lastRemaining) {
      return {
        ...c,
        lastMessageText: formatChatMessagePreview(lastRemaining),
        lastMessageAt: lastRemaining.createdAt,
        lastMessageSenderId: lastRemaining.senderId,
      };
    }

    if (fallbackPreview) {
      return {
        ...c,
        lastMessageText: fallbackPreview.lastMessageText,
        lastMessageAt: fallbackPreview.lastMessageAt,
        lastMessageSenderId: fallbackPreview.lastMessageSenderId,
      };
    }

    return {
      ...c,
      lastMessageText: '',
    };
  });

  return {
    conversations: nextConversations,
    messagesByConv: {
      ...messagesByConv,
      [convId]: remainingMessages,
    },
  };
}

export interface UsernameValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

const RESERVED_HANDLES = new Set(['admin', 'support', 'quidibi', 'cayo', 'system']);

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsername(raw: string): UsernameValidationResult {
  const normalized = normalizeUsername(raw);

  if (normalized.length < 3) {
    return {
      valid: false,
      normalized,
      error: 'Minimum 3 caractères après @.',
    };
  }
  if (normalized.length > 24) {
    return {
      valid: false,
      normalized,
      error: 'Maximum 24 caractères.',
    };
  }
  if (!/^[a-z0-9_]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Utilise uniquement minuscules, chiffres ou underscore (_).',
    };
  }
  if (RESERVED_HANDLES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Ce @username est réservé.',
    };
  }

  return { valid: true, normalized };
}

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
}

export function validatePassword(raw: string): PasswordValidationResult {
  if (raw.length < 10) {
    return {
      valid: false,
      error: 'Le mot de passe doit contenir au moins 10 caractères.',
    };
  }
  if (raw.length > 128) {
    return {
      valid: false,
      error: 'Le mot de passe ne doit pas dépasser 128 caractères.',
    };
  }
  return { valid: true };
}

export function formatShortTime(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp);
  const diffMs = Math.max(0, now - timestamp);
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffDays === 0) {
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  }
  if (diffDays === 1) {
    return 'Hier';
  }
  if (diffDays < 7) {
    const days = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
    return days[date.getDay()];
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

export function formatCallDuration(durationSec: number): string {
  if (durationSec <= 0) return '00:00';
  const mins = Math.floor(durationSec / 60);
  const secs = durationSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export type ConversationFilter = 'all' | 'unread' | 'groups' | 'locked';

export function filterConversations(
  conversations: Conversation[],
  contacts: UserProfile[],
  query: string,
  filter: ConversationFilter
): Conversation[] {
  const q = normalizeUsername(query);
  const contactMap = new Map(contacts.map((c) => [c.id, c]));

  return [...conversations]
    .filter((conv) => {
      if (filter === 'unread' && conv.unreadCount === 0) return false;
      if (filter === 'groups' && conv.type !== 'group') return false;
      if (filter === 'locked' && !conv.isLocked) return false;
      if (!filter || filter === 'all') {
        if (conv.isLocked) return false; // locked chats live in locked filter/vault
      }

      if (!q) return true;
      const titleMatch = conv.title.toLowerCase().includes(q);
      const msgMatch = conv.lastMessageText.toLowerCase().includes(q);
      const participantMatch = conv.participantIds.some((pid) => {
        const user = contactMap.get(pid);
        return user ? user.username.toLowerCase().includes(q) : false;
      });
      return titleMatch || msgMatch || participantMatch;
    })
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.lastMessageAt - a.lastMessageAt;
    });
}

export function searchUsersByHandle(
  users: UserProfile[],
  query: string,
  excludeIds: string[] = []
): UserProfile[] {
  const q = normalizeUsername(query);
  const excluded = new Set(excludeIds);
  return users.filter((u) => {
    if (excluded.has(u.id) || u.isBlocked) return false;
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q) ||
      u.city.toLowerCase().includes(q)
    );
  });
}

export function isStatusActive(status: Pick<StatusItem, 'expiresAt'>, now = Date.now()): boolean {
  return status.expiresAt > now;
}

export function formatStatusRemainingTime(expiresAt: number, now = Date.now()): string {
  const diffMs = expiresAt - now;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return 'Expiré';
  }
  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes < 2) {
    return '1 min restante';
  }
  if (totalMinutes < 60) {
    return `${totalMinutes} min restantes`;
  }
  const hours = Math.floor(totalMinutes / 60);
  return `${hours}h restante${hours > 1 ? 's' : ''}`;
}

export function isQuietHoursActive(dodo: DodoModeSettings, date = new Date()): boolean {
  if (!dodo.enabled) return false;
  const [sh, sm] = dodo.startTime.split(':').map(Number);
  const [eh, em] = dodo.endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return false;

  const currentMins = date.getHours() * 60 + date.getMinutes();
  const startMins = sh * 60 + sm;
  const endMins = eh * 60 + em;

  if (startMins <= endMins) {
    return currentMins >= startMins && currentMins < endMins;
  }
  return currentMins >= startMins || currentMins < endMins;
}

/**
 * Generates a deterministic 21x21 QR-style visual matrix for a user's @username
 * with authentic 7x7 finder patterns at top-left, top-right, and bottom-left.
 */
export function generateDeterministicQrMatrix(payload: string): boolean[][] {
  const size = 21;
  const matrix: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );

  const placeFinder = (rowOffset: number, colOffset: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[rowOffset + r][colOffset + c] = isBorder || isCore;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  const inFinderZone = (r: number, c: number) => {
    const topLeft = r < 8 && c < 8;
    const topRight = r < 8 && c >= size - 8;
    const bottomLeft = r >= size - 8 && c < 8;
    return topLeft || topRight || bottomLeft;
  };

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (inFinderZone(r, c)) continue;
      if (r === 6 || c === 6) {
        matrix[r][c] = (r + c) % 2 === 0;
        continue;
      }
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      matrix[r][c] = (hash >>> 0) % 11 < 6;
    }
  }

  return matrix;
}
