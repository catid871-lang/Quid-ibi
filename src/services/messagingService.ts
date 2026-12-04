import { supabase } from '../lib/supabase';
import { isUuid } from '../utils/quidibiLogic';
import type {
  AvatarStyleId,
  ChatMessage,
  Conversation,
  MessageDeliveryStatus,
} from '../types/quidibi';

export type MessagingErrorReason =
  | 'contact_not_accepted'
  | 'blocked'
  | 'invalid_participant'
  | 'unauthenticated'
  | 'network_error'
  | 'unknown';

export interface MessagingServiceResult {
  ok: boolean;
  conversationId?: string;
  conversation?: Conversation;
  error?: string;
  code?: string;
  reason?: MessagingErrorReason;
}

export interface FetchMessagesResult {
  messages: ChatMessage[];
  nextCursor: string | null;
  hasMore: boolean;
  error?: string;
}

export interface MessageReceiptRow {
  message_id: string;
  user_id: string;
  delivered_at: string | null;
  read_at: string | null;
}

export const MESSAGE_SELECT_COLUMNS =
  'id, conversation_id, sender_id, message_type, client_message_id, reply_to_message_id, body, ciphertext, encryption_nonce, encryption_version, created_at, edited_at, deleted_at';

/**
 * Minimum delay (ms) after message insertion before a delivered_at timestamp
 * can be considered an explicit device-level delivery confirmation rather than
 * the automatic server-side receipt inserted by the `after_message_insert` trigger.
 */
export const DEVICE_DELIVERY_MIN_DELTA_MS = 2000;

type MessagingClient = NonNullable<typeof supabase>;

export function generateClientMessageId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  // RFC 4122 v4 fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function mapMessagingRpcError(error: {
  message?: string;
  code?: string;
  status?: number;
}): { message: string; reason: MessagingErrorReason; code?: string } {
  const raw = (error.message ?? '').trim();
  const lower = raw.toLowerCase();
  const code = error.code;

  if (
    error.status === 401 ||
    code === 'PGRST301' ||
    lower.includes('not authenticated') ||
    lower.includes('jwt') ||
    lower.includes('unauthorized')
  ) {
    return {
      message: 'Session expirée ou non authentifiée. Reconnecte-toi puis réessaie.',
      reason: 'unauthenticated',
      code,
    };
  }

  if (
    lower.includes('blocked') ||
    lower.includes('block')
  ) {
    return {
      message: 'Conversation impossible : cet utilisateur est bloqué ou t’a bloqué.',
      reason: 'blocked',
      code,
    };
  }

  if (
    lower.includes('contact request must be accepted') ||
    lower.includes('not accepted') ||
    lower.includes('accepted contact') ||
    lower.includes('not a contact')
  ) {
    return {
      message:
        'Tu dois d’abord être en contact accepté avec cet utilisateur pour démarrer une discussion.',
      reason: 'contact_not_accepted',
      code,
    };
  }

  if (lower.includes('invalid participant')) {
    return {
      message: 'Impossible d’ouvrir une conversation avec ce participant.',
      reason: 'invalid_participant',
      code,
    };
  }

  return {
    message: raw || 'Impossible d’ouvrir la conversation sur Supabase.',
    reason: 'unknown',
    code,
  };
}

/**
 * Computes honest message status from real Supabase rows without inventing statuses:
 * - For the sender:
 *   - 'read': ONLY when a peer receipt has a non-null `read_at`.
 *   - 'delivered': ONLY when a peer receipt has a `delivered_at` strictly later than
 *     server insertion (`> DEVICE_DELIVERY_MIN_DELTA_MS`), proving explicit device confirmation.
 *   - 'sent': Server persisted the message (including the automatic `delivered_at` created
 *     at insertion time by the `after_message_insert` trigger, which proves server storage,
 *     NOT that the recipient's phone received the message).
 * - For the recipient:
 *   - 'read': when the recipient's own receipt has `read_at`.
 *   - 'delivered': once fetched/received on this client device.
 */
export function deriveMessageStatus(
  msg: { sender_id: string; created_at?: string | number | null },
  receipts: MessageReceiptRow[],
  currentUserId: string
): MessageDeliveryStatus {
  const isSender = msg.sender_id === currentUserId;

  if (isSender) {
    const peerReceipts = receipts.filter((r) => r.user_id !== currentUserId);
    if (peerReceipts.some((r) => Boolean(r.read_at))) {
      return 'read';
    }

    const msgCreatedMs = parseTimestampMs(msg.created_at);
    if (msgCreatedMs !== null) {
      const hasExplicitDeviceDelivery = peerReceipts.some((r) => {
        const deliveredMs = parseTimestampMs(r.delivered_at);
        return deliveredMs !== null && deliveredMs - msgCreatedMs > DEVICE_DELIVERY_MIN_DELTA_MS;
      });
      if (hasExplicitDeviceDelivery) {
        return 'delivered';
      }
    }

    return 'sent';
  }

  const myReceipt = receipts.find((r) => r.user_id === currentUserId);
  if (myReceipt?.read_at) {
    return 'read';
  }
  return 'delivered';
}

export function mapDatabaseMessage(
  row: Record<string, unknown>,
  receipts: MessageReceiptRow[],
  currentUserId: string
): ChatMessage {
  const createdAt = parseTimestampMs(row.created_at) ?? Date.now();
  const editedAt = parseTimestampMs(row.edited_at) ?? undefined;
  const deletedAt = parseTimestampMs(row.deleted_at) ?? undefined;
  const status = deriveMessageStatus(
    {
      sender_id: String(row.sender_id),
      created_at: typeof row.created_at === 'string' ? row.created_at : createdAt,
    },
    receipts,
    currentUserId
  );

  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    senderId: String(row.sender_id),
    text: deletedAt ? '' : String(row.body ?? row.ciphertext ?? ''),
    createdAt,
    status,
    clientMessageId:
      typeof row.client_message_id === 'string' ? row.client_message_id : undefined,
    messageType: typeof row.message_type === 'string' ? row.message_type : 'text',
    replyToId:
      typeof row.reply_to_message_id === 'string' ? row.reply_to_message_id : undefined,
    editedAt,
    deletedAt,
    reactions: [],
  };
}

/**
 * Deduplicates incoming Realtime or confirmed RPC/INSERT messages against optimistic entries
 * by matching either `id` or `clientMessageId`.
 */
export function mergeIncomingMessage(
  existingList: ChatMessage[],
  incoming: ChatMessage
): ChatMessage[] {
  const matchIdx = existingList.findIndex(
    (m) =>
      m.id === incoming.id ||
      (Boolean(incoming.clientMessageId) &&
        Boolean(m.clientMessageId) &&
        m.clientMessageId === incoming.clientMessageId)
  );

  if (matchIdx === -1) {
    return [...existingList, incoming];
  }

  const current = existingList[matchIdx];
  // Preserve higher known delivery status if incoming is a fresh INSERT event while read_at already arrived
  const rank: Record<MessageDeliveryStatus, number> = {
    sending: 0,
    sent: 1,
    delivered: 2,
    read: 3,
  };
  const mergedStatus =
    rank[current.status] > rank[incoming.status] && incoming.id === current.id
      ? current.status
      : incoming.status;

  const next = [...existingList];
  next[matchIdx] = {
    ...current,
    ...incoming,
    status: mergedStatus,
  };
  return next;
}

const VALID_AVATAR_STYLES: AvatarStyleId[] = [
  'orbit',
  'wave',
  'prism',
  'pulse',
  'horizon',
  'grid',
];

function normalizeAvatarStyle(raw: unknown): AvatarStyleId {
  return typeof raw === 'string' && VALID_AVATAR_STYLES.includes(raw as AvatarStyleId)
    ? (raw as AvatarStyleId)
    : 'prism';
}

function formatMessagePreview(row: Record<string, unknown>): string {
  if (row.deleted_at) return 'Message supprimé';
  const msgType = typeof row.message_type === 'string' ? row.message_type : 'text';
  const body = typeof row.body === 'string' ? row.body.trim() : '';
  if (body) return body;
  if (typeof row.ciphertext === 'string' && row.ciphertext.trim()) {
    return 'Message chiffré';
  }
  if (msgType === 'voice') return 'Message vocal';
  if (msgType === 'image') return 'Photo';
  if (msgType === 'video') return 'Vidéo';
  return '';
}

async function loadConversationById(
  conversationId: string,
  currentUserId: string,
  client: MessagingClient
): Promise<Conversation | null> {
  const { data: convRow, error: convErr } = await client
    .from('conversations')
    .select('id, created_at, updated_at, created_by, title, last_message_at')
    .eq('id', conversationId)
    .maybeSingle();

  if (convErr || !convRow) {
    return null;
  }

  const { data: members } = await client
    .from('conversation_members')
    .select('conversation_id, user_id')
    .eq('conversation_id', conversationId);

  const peerIds = (members ?? [])
    .map((m) => String(m.user_id))
    .filter((uid) => uid !== currentUserId);

  let peerProfile:
    | {
        id: string;
        username?: string;
        display_name?: string;
        avatar_style?: string;
      }
    | undefined;

  if (peerIds.length > 0) {
    const { data: profilesData } = await client
      .from('profiles')
      .select('id, username, display_name, avatar_style')
      .eq('id', peerIds[0])
      .maybeSingle();
    if (profilesData) {
      peerProfile = profilesData as typeof peerProfile;
    }
  }

  const isGroup = Boolean(convRow.title) || (members?.length ?? 0) > 2;
  const displayName = isGroup
    ? String(convRow.title || 'Groupe')
    : peerProfile?.display_name ||
      (peerProfile?.username ? `@${peerProfile.username}` : 'Discussion');

  const initials =
    displayName
      .split(/\s+/)
      .map((w: string) => w[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'QI';

  return {
    id: String(convRow.id),
    type: isGroup ? 'group' : 'direct',
    title: displayName,
    participantIds: peerIds,
    avatarStyle: normalizeAvatarStyle(peerProfile?.avatar_style),
    initials,
    unreadCount: 0,
    isPinned: false,
    isMuted: false,
    isLocked: false,
    lastMessageText: '',
    lastMessageAt:
      parseTimestampMs(convRow.last_message_at) ??
      parseTimestampMs(convRow.created_at) ??
      Date.now(),
    lastMessageSenderId: String(convRow.created_by ?? currentUserId),
  };
}

export const messagingService = {
  /**
   * Starts or retrieves a 1:1 direct conversation atomically via the existing Supabase RPC:
   * `public.start_direct_conversation(p_other_user uuid)`.
   * Never inserts directly into `conversations` or `conversation_members`.
   */
  async getOrCreateDirectConversation(
    currentUserId: string,
    peerUserId: string,
    deps?: { client?: MessagingClient | null }
  ): Promise<MessagingServiceResult> {
    if (!currentUserId || !peerUserId || currentUserId === peerUserId) {
      return {
        ok: false,
        error: 'Impossible d’ouvrir une conversation avec soi-même.',
        reason: 'invalid_participant',
      };
    }

    if (!isUuid(currentUserId) || !isUuid(peerUserId)) {
      return {
        ok: false,
        error: 'Identifiant de participant invalide.',
        reason: 'invalid_participant',
      };
    }

    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) {
      return { ok: false, error: 'Client Supabase indisponible.', reason: 'network_error' };
    }

    try {
      const { data: rpcData, error: rpcErr } = await client.rpc('start_direct_conversation', {
        p_other_user: peerUserId,
      });

      if (rpcErr) {
        const mapped = mapMessagingRpcError(rpcErr as { message?: string; code?: string; status?: number });
        return {
          ok: false,
          error: mapped.message,
          code: mapped.code,
          reason: mapped.reason,
        };
      }

      const conversationId =
        typeof rpcData === 'string'
          ? rpcData
          : rpcData && typeof rpcData === 'object' && 'id' in rpcData
          ? String((rpcData as { id: unknown }).id)
          : '';

      if (!conversationId) {
        return {
          ok: false,
          error: 'Identifiant de conversation invalide retourné par le serveur.',
          reason: 'unknown',
        };
      }

      const conversation = await loadConversationById(conversationId, currentUserId, client);

      return {
        ok: true,
        conversationId,
        conversation: conversation ?? undefined,
      };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Erreur réseau lors de l’ouverture de la conversation.',
        reason: 'network_error',
      };
    }
  },

  /**
   * Fetches paginated messages for a conversation using real `public.messages` columns
   * and joins `public.message_receipts` to compute honest delivery/read status.
   */
  async fetchMessages(
    conversationId: string,
    currentUserId: string,
    beforeCursor?: string | null,
    limit = 30,
    deps?: { client?: MessagingClient | null }
  ): Promise<FetchMessagesResult> {
    if (!isUuid(conversationId) || !isUuid(currentUserId)) {
      return {
        messages: [],
        nextCursor: null,
        hasMore: false,
        error: 'Identifiant de conversation invalide.',
      };
    }

    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) {
      return {
        messages: [],
        nextCursor: null,
        hasMore: false,
        error: 'Client Supabase indisponible.',
      };
    }

    try {
      let query = client
        .from('messages')
        .select(MESSAGE_SELECT_COLUMNS)
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (beforeCursor) {
        query = query.lt('created_at', beforeCursor);
      }

      const { data: rawRows, error } = await query;

      if (error) {
        return { messages: [], nextCursor: null, hasMore: false, error: error.message };
      }

      if (!rawRows || rawRows.length === 0) {
        return { messages: [], nextCursor: null, hasMore: false };
      }

      // Reverse to ascending chronological order (oldest -> newest)
      const rows = [...rawRows].reverse() as Record<string, unknown>[];
      const messageIds = rows.map((r) => String(r.id));

      const { data: receiptRows } = await client
        .from('message_receipts')
        .select('message_id, user_id, delivered_at, read_at')
        .in('message_id', messageIds);

      const receiptsByMsgId = new Map<string, MessageReceiptRow[]>();
      if (receiptRows) {
        for (const rc of receiptRows as MessageReceiptRow[]) {
          const list = receiptsByMsgId.get(rc.message_id) ?? [];
          list.push(rc);
          receiptsByMsgId.set(rc.message_id, list);
        }
      }

      const messages = rows.map((row) =>
        mapDatabaseMessage(row, receiptsByMsgId.get(String(row.id)) ?? [], currentUserId)
      );

      const earliestRow = rawRows[rawRows.length - 1] as Record<string, unknown> | undefined;
      const nextCursor =
        rawRows.length === limit && earliestRow && typeof earliestRow.created_at === 'string'
          ? earliestRow.created_at
          : null;
      const hasMore = rawRows.length === limit;

      return { messages, nextCursor, hasMore };
    } catch (err) {
      return {
        messages: [],
        nextCursor: null,
        hasMore: false,
        error:
          err instanceof Error ? err.message : 'Erreur lors du chargement des messages.',
      };
    }
  },

  /**
   * Inserts a message into `public.messages` with idempotency via `client_message_id`.
   * Does NOT update `public.conversations` directly because the DB trigger
   * `messages_after_insert_lifecycle` updates `last_message_at` and `updated_at`
   * and `authenticated` has no UPDATE privilege on `conversations`.
   */
  async sendMessage(
    params: {
      conversationId: string;
      senderId: string;
      text: string;
      clientMessageId?: string;
      replyToMessageId?: string;
      messageType?: string;
      ciphertext?: string;
      encryptionNonce?: string;
      encryptionVersion?: number;
    },
    deps?: { client?: MessagingClient | null }
  ): Promise<{ message?: ChatMessage; error?: string; code?: string }> {
    const text = params.text.trim();
    const ciphertext = params.ciphertext?.trim() ?? '';
    const encryptionNonce = params.encryptionNonce?.trim() ?? '';

    if (!text && !ciphertext) {
      return { error: 'Message vide.' };
    }

    if (!isUuid(params.conversationId) || !isUuid(params.senderId)) {
      return { error: 'Identifiant de conversation ou d’expéditeur invalide.' };
    }

    if (params.replyToMessageId && !isUuid(params.replyToMessageId)) {
      return { error: 'Le message cité n’est pas encore enregistré sur le serveur.' };
    }

    // Schema constraint `messages_encryption_shape_check`:
    // - encryption_version = 0 (schema DEFAULT, NOT NULL) for plaintext `body` with null ciphertext/nonce
    // - encryption_version >= 1 strictly requires non-null `ciphertext` + `encryption_nonce`
    // Never send `null` for `encryption_version`, and never mark plaintext as encrypted.
    let resolvedEncryptionVersion = 0;
    if (ciphertext) {
      if (
        !encryptionNonce ||
        typeof params.encryptionVersion !== 'number' ||
        !Number.isInteger(params.encryptionVersion) ||
        params.encryptionVersion < 1
      ) {
        return {
          error:
            'Paramètres de chiffrement incomplets (encryption_nonce et encryption_version >= 1 requis).',
        };
      }
      resolvedEncryptionVersion = params.encryptionVersion;
    } else if (params.encryptionVersion !== undefined && params.encryptionVersion !== 0) {
      return {
        error: 'Un message non chiffré ne peut pas déclarer encryption_version >= 1.',
      };
    }

    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { error: 'Client Supabase indisponible.' };

    const clientMessageId =
      params.clientMessageId && isUuid(params.clientMessageId)
        ? params.clientMessageId
        : generateClientMessageId();

    try {
      const insertPayload: Record<string, unknown> = {
        conversation_id: params.conversationId,
        sender_id: params.senderId,
        message_type: params.messageType ?? 'text',
        client_message_id: clientMessageId,
        reply_to_message_id: params.replyToMessageId ?? null,
        body: text || null,
        ciphertext: ciphertext || null,
        encryption_nonce: encryptionNonce || null,
        encryption_version: resolvedEncryptionVersion,
      };

      const { data, error } = await client
        .from('messages')
        .insert(insertPayload)
        .select(MESSAGE_SELECT_COLUMNS)
        .single();

      // Idempotency recovery if duplicate client_message_id (23505)
      if (error?.code === '23505') {
        const { data: existingRow, error: fetchErr } = await client
          .from('messages')
          .select(MESSAGE_SELECT_COLUMNS)
          .eq('conversation_id', params.conversationId)
          .eq('client_message_id', clientMessageId)
          .maybeSingle();

        if (!fetchErr && existingRow) {
          return {
            message: mapDatabaseMessage(
              existingRow as Record<string, unknown>,
              [],
              params.senderId
            ),
          };
        }
      }

      if (error || !data) {
        return {
          error: error?.message ?? 'Échec d’envoi du message.',
          code: error?.code,
        };
      }

      return {
        message: mapDatabaseMessage(data as Record<string, unknown>, [], params.senderId),
      };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Erreur lors de l’envoi du message.',
      };
    }
  },

  /**
   * Marks a message as read by setting `read_at` on the recipient's `message_receipts` row.
   * Preserves existing `delivered_at` created by `after_message_insert`.
   */
  async markMessageRead(
    messageId: string,
    userId: string,
    deps?: { client?: MessagingClient | null }
  ): Promise<{ ok: boolean; error?: string }> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { ok: false, error: 'Client Supabase indisponible.' };

    try {
      const nowIso = new Date().toISOString();
      const { data: updatedRows, error: updateErr } = await client
        .from('message_receipts')
        .update({ read_at: nowIso })
        .eq('message_id', messageId)
        .eq('user_id', userId)
        .is('read_at', null)
        .select('message_id');

      if (updateErr) {
        return { ok: false, error: updateErr.message };
      }

      if (updatedRows && updatedRows.length > 0) {
        return { ok: true };
      }

      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur lors de l’accusé de lecture.',
      };
    }
  },

  /**
   * Records explicit device-level delivery timestamp if the receipt row is still missing
   * or updates conversation read cursor.
   */
  async markConversationRead(
    conversationId: string,
    userId: string,
    deps?: { client?: MessagingClient | null }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isUuid(conversationId) || !isUuid(userId)) {
      return { ok: false, error: 'Identifiant de conversation invalide.' };
    }
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { ok: false, error: 'Client Supabase indisponible.' };

    try {
      const { error } = await client
        .from('conversation_members')
        .update({ last_read_at: new Date().toISOString() })
        .eq('conversation_id', conversationId)
        .eq('user_id', userId);

      if (error) {
        return { ok: false, error: error.message };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur lors de la mise à jour de lecture.',
      };
    }
  },

  /**
   * Subscribes to Realtime events for a specific conversation:
   * - INSERT and UPDATE on `public.messages` filtered by `conversation_id`
   * - INSERT and UPDATE on `public.message_receipts`
   */
  subscribeToConversation(
    conversationId: string,
    currentUserId: string,
    callbacks: {
      onMessage: (msg: ChatMessage) => void;
      onMessageUpdate?: (msg: ChatMessage) => void;
      onReceipt?: (receipt: MessageReceiptRow) => void;
    }
  ): () => void {
    if (!supabase || !isUuid(conversationId) || !isUuid(currentUserId)) return () => {};

    const channelName = `conv_realtime_${conversationId}_${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const msg = mapDatabaseMessage(row, [], currentUserId);
          callbacks.onMessage(msg);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          if (callbacks.onMessageUpdate) {
            const row = payload.new as Record<string, unknown>;
            const msg = mapDatabaseMessage(row, [], currentUserId);
            callbacks.onMessageUpdate(msg);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'message_receipts',
        },
        (payload) => {
          if (callbacks.onReceipt && payload.new) {
            const rc = payload.new as MessageReceiptRow;
            callbacks.onReceipt(rc);
          }
        }
      )
      .subscribe();

    return () => {
      if (supabase) {
        void supabase.removeChannel(channel);
      }
    };
  },

  /**
   * Loads all conversations for the authenticated user from Supabase, including peer profiles
   * and latest message preview.
   */
  async fetchUserConversations(
    currentUserId: string,
    deps?: { client?: MessagingClient | null }
  ): Promise<{ conversations: Conversation[]; error?: string }> {
    if (!isUuid(currentUserId)) {
      return { conversations: [], error: 'Identifiant utilisateur invalide.' };
    }
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { conversations: [], error: 'Client Supabase indisponible.' };

    try {
      const { data: memberships, error: memErr } = await client
        .from('conversation_members')
        .select('conversation_id, last_read_at')
        .eq('user_id', currentUserId);

      if (memErr) {
        return { conversations: [], error: memErr.message };
      }

      if (!memberships || memberships.length === 0) {
        return { conversations: [] };
      }

      const convIds = memberships.map((m) => String(m.conversation_id));
      const lastReadMap = new Map<string, number>(
        memberships.map((m) => [
          String(m.conversation_id),
          parseTimestampMs(m.last_read_at) ?? 0,
        ])
      );

      const { data: convRows, error: convErr } = await client
        .from('conversations')
        .select('id, created_at, updated_at, created_by, title, last_message_at')
        .in('id', convIds)
        .order('last_message_at', { ascending: false });

      if (convErr) {
        return { conversations: [], error: convErr.message };
      }

      const { data: allMembers, error: allMemErr } = await client
        .from('conversation_members')
        .select('conversation_id, user_id')
        .in('conversation_id', convIds);

      if (allMemErr) {
        return { conversations: [], error: allMemErr.message };
      }

      const peerUserIds = Array.from(
        new Set(
          (allMembers ?? [])
            .map((m) => String(m.user_id))
            .filter((uid) => uid !== currentUserId)
        )
      );

      let peerProfilesMap = new Map<
        string,
        {
          username?: string;
          display_name?: string;
          avatar_path?: string | null;
          avatar_style?: string;
        }
      >();
      if (peerUserIds.length > 0) {
        const { data: profilesData } = await client
          .from('profiles')
          .select('id, username, display_name, avatar_path, avatar_style')
          .in('id', peerUserIds);

        if (profilesData) {
          peerProfilesMap = new Map(
            profilesData.map((p) => [String(p.id), p as typeof peerProfilesMap extends Map<string, infer V> ? V : never])
          );
        }
      }

      // Fetch recent messages to populate lastMessageText & unreadCount
      const { data: recentMsgs } = await client
        .from('messages')
        .select('id, conversation_id, sender_id, message_type, body, ciphertext, created_at, deleted_at')
        .in('conversation_id', convIds)
        .order('created_at', { ascending: false })
        .limit(Math.max(30, convIds.length * 5));

      const latestMsgByConv = new Map<string, Record<string, unknown>>();
      const unreadCountByConv = new Map<string, number>();

      if (recentMsgs) {
        for (const msg of recentMsgs as Record<string, unknown>[]) {
          const cid = String(msg.conversation_id);
          if (!latestMsgByConv.has(cid)) {
            latestMsgByConv.set(cid, msg);
          }
          const msgMs = parseTimestampMs(msg.created_at) ?? 0;
          const myLastRead = lastReadMap.get(cid) ?? 0;
          if (String(msg.sender_id) !== currentUserId && msgMs > myLastRead && !msg.deleted_at) {
            unreadCountByConv.set(cid, (unreadCountByConv.get(cid) ?? 0) + 1);
          }
        }
      }

      const conversations: Conversation[] = (convRows ?? []).map((c) => {
        const cid = String(c.id);
        const convMembers = (allMembers ?? []).filter((m) => String(m.conversation_id) === cid);
        const peerMembers = convMembers.filter((m) => String(m.user_id) !== currentUserId);
        const primaryPeerId = peerMembers[0]?.user_id ? String(peerMembers[0].user_id) : undefined;
        const peerProfile = primaryPeerId ? peerProfilesMap.get(primaryPeerId) : undefined;

        const isGroup = Boolean(c.title) || convMembers.length > 2;
        const displayName = isGroup
          ? String(c.title || 'Groupe')
          : peerProfile?.display_name ||
            (peerProfile?.username ? `@${peerProfile.username}` : 'Discussion');

        const initials =
          displayName
            .split(/\s+/)
            .map((w: string) => w[0] ?? '')
            .join('')
            .slice(0, 2)
            .toUpperCase() || 'QI';

        const lastMsg = latestMsgByConv.get(cid);
        const lastMessageAt =
          (lastMsg ? parseTimestampMs(lastMsg.created_at) : null) ??
          parseTimestampMs(c.last_message_at) ??
          parseTimestampMs(c.created_at) ??
          Date.now();

        return {
          id: cid,
          type: isGroup ? 'group' : 'direct',
          title: displayName,
          participantIds: peerMembers.map((m) => String(m.user_id)),
          avatarStyle: normalizeAvatarStyle(peerProfile?.avatar_style),
          initials,
          unreadCount: unreadCountByConv.get(cid) ?? 0,
          isPinned: false,
          isMuted: false,
          isLocked: false,
          lastMessageText: lastMsg ? formatMessagePreview(lastMsg) : '',
          lastMessageAt,
          lastMessageSenderId: String(lastMsg?.sender_id ?? c.created_by ?? currentUserId),
        };
      });

      return { conversations };
    } catch (err) {
      return {
        conversations: [],
        error:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la récupération des conversations.',
      };
    }
  },
};
