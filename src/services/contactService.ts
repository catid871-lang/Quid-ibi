import { supabase } from '../lib/supabase';
import { isUuid } from '../utils/quidibiLogic';
import { createSignedAvatarUrl, isOwnedAvatarPath } from './profileService';
import type { AvatarStyleId, MessageRequest, UserProfile, VisibilityScope } from '../types/quidibi';

type ContactClient = NonNullable<typeof supabase>;

export interface ContactRequestRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  status: string;
  created_at: string;
  responded_at: string | null;
}

export interface UserBlockRow {
  blocker_id: string;
  blocked_id: string;
  created_at: string;
}

export interface OutgoingContactRequest {
  id: string;
  recipientId: string;
  createdAt: number;
}

export interface RemoteContactState {
  acceptedContacts: UserProfile[];
  blockedUsers: UserProfile[];
  incomingRequests: MessageRequest[];
  outgoingRequests: OutgoingContactRequest[];
  allContacts: UserProfile[];
  error?: string;
}

const VALID_AVATAR_STYLES: AvatarStyleId[] = [
  'orbit',
  'wave',
  'prism',
  'pulse',
  'horizon',
  'grid',
];

const VALID_VISIBILITY: VisibilityScope[] = ['everyone', 'contacts', 'nobody'];

export function sanitizeSearchToken(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^@+/, '')
    .replace(/[,()"'\r\n]/g, '')
    .toLowerCase();

  return cleaned
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_');
}

function mapRespondRequestRpcError(error: {
  message?: string;
  code?: string;
  status?: number;
}): string {
  const raw = (error.message ?? '').trim();
  const lower = raw.toLowerCase();
  if (error.code === 'P0002' || lower.includes('request unavailable') || lower.includes('not found')) {
    return 'Cette demande de contact n’est plus disponible ou a déjà été traitée.';
  }
  if (
    error.status === 401 ||
    error.code === 'PGRST301' ||
    lower.includes('not authenticated') ||
    lower.includes('jwt')
  ) {
    return 'Session expirée ou non authentifiée. Reconnecte-toi puis réessaie.';
  }
  return raw || 'Impossible de répondre à la demande de contact.';
}

export function mapRemoteProfile(
  row: Record<string, unknown>,
  options?: { isBlocked?: boolean; avatarUrl?: string | null }
): UserProfile {
  const username = typeof row.username === 'string' ? row.username : 'utilisateur';
  const displayName =
    typeof row.display_name === 'string' && row.display_name.trim()
      ? row.display_name.trim()
      : username;

  const initials =
    displayName
      .split(/\s+/)
      .map((w) => w[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'QI';

  const avatarStyle =
    typeof row.avatar_style === 'string' &&
    VALID_AVATAR_STYLES.includes(row.avatar_style as AvatarStyleId)
      ? (row.avatar_style as AvatarStyleId)
      : 'orbit';

  const discoverability =
    typeof row.discoverability === 'string' &&
    VALID_VISIBILITY.includes(row.discoverability as VisibilityScope)
      ? (row.discoverability as VisibilityScope)
      : 'everyone';

  return {
    id: String(row.id),
    username,
    displayName,
    bio: typeof row.bio === 'string' ? row.bio : '',
    city: typeof row.city === 'string' ? row.city : '',
    avatarStyle,
    avatarPath: typeof row.avatar_path === 'string' ? row.avatar_path : null,
    avatarUrl: options?.avatarUrl ?? null,
    discoverability,
    initials,
    isOnline: false,
    lastSeenLabel: `@${username}`,
    isBlocked: Boolean(options?.isBlocked),
  };
}

export const contactService = {
  async searchRemoteProfiles(
    query: string,
    currentUserId: string,
    deps?: {
      client?: ContactClient | null;
      signAvatar?: (path?: string | null) => Promise<string | null>;
    }
  ): Promise<{ profiles: UserProfile[]; error?: string }> {
    if (!isUuid(currentUserId)) {
      return { profiles: [], error: 'Identifiant utilisateur invalide.' };
    }
    const client = deps && 'client' in deps ? deps.client : supabase;
    const signAvatar = deps?.signAvatar ?? createSignedAvatarUrl;
    if (!client) {
      return { profiles: [], error: 'Client Supabase indisponible.' };
    }

    const token = sanitizeSearchToken(query);

    try {
      const [{ data: blocksData }, profilesRes] = await Promise.all([
        client
          .from('user_blocks')
          .select('blocker_id, blocked_id')
          .or(`blocker_id.eq.${currentUserId},blocked_id.eq.${currentUserId}`),
        token
          ? client
              .from('profiles')
              .select('id, username, display_name, bio, city, avatar_style, avatar_path, discoverability')
              .neq('id', currentUserId)
              .or(`username.ilike.%${token}%,display_name.ilike.%${token}%`)
              .limit(20)
          : client
              .from('profiles')
              .select('id, username, display_name, bio, city, avatar_style, avatar_path, discoverability')
              .neq('id', currentUserId)
              .limit(15),
      ]);

      if (profilesRes.error) {
        return { profiles: [], error: profilesRes.error.message };
      }

      const blockedSet = new Set<string>();
      for (const b of (blocksData ?? []) as Array<{ blocker_id: string; blocked_id: string }>) {
        if (b.blocker_id === currentUserId) blockedSet.add(b.blocked_id);
        if (b.blocked_id === currentUserId) blockedSet.add(b.blocker_id);
      }

      const visibleRows = (profilesRes.data ?? []).filter(
        (r) => !blockedSet.has(String((r as Record<string, unknown>).id))
      ) as Record<string, unknown>[];

      const profiles = await Promise.all(
        visibleRows.map(async (row) => {
          const avatarPath =
            typeof row.avatar_path === 'string' ? row.avatar_path : null;
          // Bucket `quiibi-avatars` is private: do not call createSignedUrl on other users' folders
          const avatarUrl =
            avatarPath && isOwnedAvatarPath(currentUserId, avatarPath)
              ? await signAvatar(avatarPath).catch(() => null)
              : null;
          return mapRemoteProfile(row, { isBlocked: false, avatarUrl });
        })
      );

      return { profiles };
    } catch (err) {
      return {
        profiles: [],
        error:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la recherche d’utilisateurs.',
      };
    }
  },

  async fetchContactState(
    currentUserId: string,
    deps?: {
      client?: ContactClient | null;
      signAvatar?: (path?: string | null) => Promise<string | null>;
    }
  ): Promise<RemoteContactState> {
    if (!isUuid(currentUserId)) {
      return {
        acceptedContacts: [],
        blockedUsers: [],
        incomingRequests: [],
        outgoingRequests: [],
        allContacts: [],
        error: 'Identifiant utilisateur invalide.',
      };
    }
    const client = deps && 'client' in deps ? deps.client : supabase;
    const signAvatar = deps?.signAvatar ?? createSignedAvatarUrl;
    if (!client) {
      return {
        acceptedContacts: [],
        blockedUsers: [],
        incomingRequests: [],
        outgoingRequests: [],
        allContacts: [],
        error: 'Client Supabase indisponible.',
      };
    }

    try {
      const [reqRes, blockRes] = await Promise.all([
        client
          .from('contact_requests')
          .select('id, sender_id, recipient_id, status, created_at, responded_at')
          .or(`sender_id.eq.${currentUserId},recipient_id.eq.${currentUserId}`),
        client
          .from('user_blocks')
          .select('blocker_id, blocked_id, created_at')
          .or(`blocker_id.eq.${currentUserId},blocked_id.eq.${currentUserId}`),
      ]);

      if (reqRes.error) {
        return {
          acceptedContacts: [],
          blockedUsers: [],
          incomingRequests: [],
          outgoingRequests: [],
          allContacts: [],
          error: reqRes.error.message,
        };
      }

      const requests = (reqRes.data ?? []) as ContactRequestRow[];
      const blocks = (blockRes.data ?? []) as UserBlockRow[];

      const blockedByMeIds = new Set(
        blocks.filter((b) => b.blocker_id === currentUserId).map((b) => b.blocked_id)
      );
      const blockedEitherIds = new Set<string>();
      for (const b of blocks) {
        if (b.blocker_id === currentUserId) blockedEitherIds.add(b.blocked_id);
        if (b.blocked_id === currentUserId) blockedEitherIds.add(b.blocker_id);
      }

      const peerIds = new Set<string>();
      for (const r of requests) {
        const peerId = r.sender_id === currentUserId ? r.recipient_id : r.sender_id;
        if (peerId && peerId !== currentUserId) peerIds.add(peerId);
      }
      for (const bId of blockedByMeIds) {
        peerIds.add(bId);
      }

      const profileMap = new Map<string, UserProfile>();
      if (peerIds.size > 0) {
        const { data: profilesData } = await client
          .from('profiles')
          .select('id, username, display_name, bio, city, avatar_style, avatar_path, discoverability')
          .in('id', Array.from(peerIds));

        if (profilesData) {
          await Promise.all(
            (profilesData as Record<string, unknown>[]).map(async (row) => {
              const id = String(row.id);
              const avatarPath =
                typeof row.avatar_path === 'string' ? row.avatar_path : null;
              // Private `quiibi-avatars` RLS only guarantees signing for the owner's own folder;
              // fall back cleanly to initials + avatarStyle for peer profiles without triggering 400s.
              const avatarUrl =
                avatarPath && isOwnedAvatarPath(currentUserId, avatarPath)
                  ? await signAvatar(avatarPath).catch(() => null)
                  : null;
              profileMap.set(
                id,
                mapRemoteProfile(row, {
                  isBlocked: blockedByMeIds.has(id),
                  avatarUrl,
                })
              );
            })
          );
        }
      }

      const acceptedIds = new Set<string>();
      const incomingRequests: MessageRequest[] = [];
      const outgoingRequests: OutgoingContactRequest[] = [];

      for (const r of requests) {
        const peerId = r.sender_id === currentUserId ? r.recipient_id : r.sender_id;
        if (r.status === 'accepted' && !blockedEitherIds.has(peerId)) {
          acceptedIds.add(peerId);
        } else if (
          r.status === 'pending' &&
          r.recipient_id === currentUserId &&
          !blockedEitherIds.has(r.sender_id)
        ) {
          incomingRequests.push({
            id: r.id,
            fromUserId: r.sender_id,
            previewMessage: 'Souhaite se connecter avec toi par @username',
            receivedAt: Date.parse(r.created_at) || Date.now(),
          });
        } else if (
          r.status === 'pending' &&
          r.sender_id === currentUserId &&
          !blockedEitherIds.has(r.recipient_id)
        ) {
          outgoingRequests.push({
            id: r.id,
            recipientId: r.recipient_id,
            createdAt: Date.parse(r.created_at) || Date.now(),
          });
        }
      }

      const acceptedContacts = Array.from(acceptedIds)
        .map((id) => profileMap.get(id))
        .filter((u): u is UserProfile => Boolean(u));

      const blockedUsers = Array.from(blockedByMeIds)
        .map((id) => profileMap.get(id))
        .filter((u): u is UserProfile => Boolean(u));

      const allContacts = Array.from(profileMap.values());

      return {
        acceptedContacts,
        blockedUsers,
        incomingRequests,
        outgoingRequests,
        allContacts,
      };
    } catch (err) {
      return {
        acceptedContacts: [],
        blockedUsers: [],
        incomingRequests: [],
        outgoingRequests: [],
        allContacts: [],
        error:
          err instanceof Error
            ? err.message
            : 'Erreur lors du chargement des contacts.',
      };
    }
  },

  async sendContactRequest(
    senderId: string,
    recipientId: string,
    deps?: { client?: ContactClient | null }
  ): Promise<{ ok: boolean; requestId?: string; status?: string; error?: string }> {
    if (!senderId || !recipientId || senderId === recipientId) {
      return { ok: false, error: 'Destinataire invalide.' };
    }
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { ok: false, error: 'Client Supabase indisponible.' };

    try {
      // Check if a request already exists in either direction
      const { data: existing } = await client
        .from('contact_requests')
        .select('id, sender_id, recipient_id, status')
        .or(
          `and(sender_id.eq.${senderId},recipient_id.eq.${recipientId}),and(sender_id.eq.${recipientId},recipient_id.eq.${senderId})`
        )
        .maybeSingle();

      if (existing) {
        if (existing.status === 'accepted') {
          return { ok: true, requestId: existing.id, status: 'accepted' };
        }
        if (existing.status === 'pending') {
          return { ok: true, requestId: existing.id, status: 'pending' };
        }
        // Re-open declined/cancelled request if owned by sender
        if (existing.sender_id === senderId) {
          const { data: updated, error: updErr } = await client
            .from('contact_requests')
            .update({ status: 'pending', responded_at: null })
            .eq('id', existing.id)
            .select('id, status')
            .single();
          if (updErr || !updated) {
            return { ok: false, error: updErr?.message ?? 'Échec d’envoi de la demande.' };
          }
          return { ok: true, requestId: updated.id, status: updated.status };
        }
      }

      const { data, error } = await client
        .from('contact_requests')
        .insert({
          sender_id: senderId,
          recipient_id: recipientId,
          status: 'pending',
        })
        .select('id, status')
        .single();

      if (error || !data) {
        return { ok: false, error: error?.message ?? 'Échec d’envoi de la demande.' };
      }
      return { ok: true, requestId: data.id, status: data.status };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur réseau lors de la demande.',
      };
    }
  },

  async acceptContactRequest(
    requestId: string,
    currentUserId: string,
    deps?: { client?: ContactClient | null }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isUuid(requestId) || !isUuid(currentUserId)) {
      return { ok: false, error: 'Identifiant de demande ou d’utilisateur invalide.' };
    }
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { ok: false, error: 'Client Supabase indisponible.' };

    try {
      const { error } = await client.rpc('respond_contact_request', {
        p_request_id: requestId,
        p_accept: true,
      });

      if (error) {
        return {
          ok: false,
          error: mapRespondRequestRpcError(error as { message?: string; code?: string; status?: number }),
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur lors de l’acceptation.',
      };
    }
  },

  async declineContactRequest(
    requestId: string,
    currentUserId: string,
    deps?: { client?: ContactClient | null }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isUuid(requestId) || !isUuid(currentUserId)) {
      return { ok: false, error: 'Identifiant de demande ou d’utilisateur invalide.' };
    }
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { ok: false, error: 'Client Supabase indisponible.' };

    try {
      const { error } = await client.rpc('respond_contact_request', {
        p_request_id: requestId,
        p_accept: false,
      });

      if (error) {
        return {
          ok: false,
          error: mapRespondRequestRpcError(error as { message?: string; code?: string; status?: number }),
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur lors du refus.',
      };
    }
  },

  async cancelContactRequest(
    requestId: string,
    currentUserId: string,
    deps?: { client?: ContactClient | null }
  ): Promise<{ ok: boolean; error?: string }> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { ok: false, error: 'Client Supabase indisponible.' };

    try {
      const { error } = await client
        .from('contact_requests')
        .delete()
        .eq('id', requestId)
        .eq('sender_id', currentUserId)
        .eq('status', 'pending');

      if (error) {
        const { error: updErr } = await client
          .from('contact_requests')
          .update({
            status: 'cancelled',
            responded_at: new Date().toISOString(),
          })
          .eq('id', requestId)
          .eq('sender_id', currentUserId);
        if (updErr) return { ok: false, error: updErr.message };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur lors de l’annulation.',
      };
    }
  },

  async blockUser(
    blockerId: string,
    blockedId: string,
    deps?: { client?: ContactClient | null }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!blockerId || !blockedId || blockerId === blockedId) {
      return { ok: false, error: 'Utilisateur invalide.' };
    }
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { ok: false, error: 'Client Supabase indisponible.' };

    try {
      const { error } = await client.from('user_blocks').upsert(
        {
          blocker_id: blockerId,
          blocked_id: blockedId,
        },
        { onConflict: 'blocker_id,blocked_id' }
      );
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur lors du blocage.',
      };
    }
  },

  async unblockUser(
    blockerId: string,
    blockedId: string,
    deps?: { client?: ContactClient | null }
  ): Promise<{ ok: boolean; error?: string }> {
    const client = deps && 'client' in deps ? deps.client : supabase;
    if (!client) return { ok: false, error: 'Client Supabase indisponible.' };

    try {
      const { error } = await client
        .from('user_blocks')
        .delete()
        .eq('blocker_id', blockerId)
        .eq('blocked_id', blockedId);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur lors du déblocage.',
      };
    }
  },
};
