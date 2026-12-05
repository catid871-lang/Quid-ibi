import React from 'react';
import {
  BellOff,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Film,
  Image,
  Lock,
  Mic,
  Pin,
} from 'lucide-react';
import type { ChatMessage, Conversation, UserProfile } from '../../types/quidibi';
import { formatShortTime } from '../../utils/quidibiLogic';
import { QIAvatar } from './QIAvatar';
import { QIBadge } from './QIBadge';

export interface QIConversationCardProps {
  conversation: Conversation;
  peerUser?: UserProfile;
  lastMessage?: ChatMessage;
  currentUserId?: string;
  hasUnseenStatus?: boolean;
  isSelected?: boolean;
  onClick: () => void;
  onMoreClick?: (e: React.MouseEvent) => void;
}

export const QIConversationCard: React.FC<QIConversationCardProps> = ({
  conversation,
  peerUser,
  lastMessage,
  currentUserId = 'me',
  isSelected = false,
  onClick,
}) => {
  const isSentByMe =
    (lastMessage?.senderId ?? conversation.lastMessageSenderId) === currentUserId;
  const mediaKind = lastMessage?.voiceNote
    ? 'voice'
    : lastMessage?.attachment?.type === 'image'
    ? 'image'
    : lastMessage?.attachment?.type === 'video'
    ? 'video'
    : lastMessage?.attachment
    ? 'file'
    : null;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3.5 px-4 py-3 text-left transition-colors duration-150 active:bg-[#ECE8F8]/60 dark:active:bg-[#ECE8F8]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C4DFF] cursor-pointer ${
        isSelected
          ? 'lg:bg-[#7C4DFF]/[0.08] lg:dark:bg-[#7C4DFF]/[0.15]'
          : 'hover:bg-[#ECE8F8]/45 dark:hover:bg-[#ECE8F8]/[0.04]'
      }`}
    >
      <QIAvatar
        initials={conversation.initials}
        styleId={conversation.avatarStyle}
        size="md"
        isOnline={conversation.type === 'direct' && Boolean(peerUser?.isOnline)}
        isGroup={conversation.type === 'group'}
      />

      <div className="flex-1 min-w-0">
        {/* Top row: Contact name + Time */}
        <div className="flex items-center justify-between gap-2 mb-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-medium text-[16px] leading-snug text-[#1B1530] dark:text-[#F8F6FF] truncate">
              {conversation.title}
            </span>
            {conversation.isPinned && (
              <Pin className="w-3 h-3 text-[#7C4DFF] shrink-0" aria-label="Épinglée" />
            )}
            {conversation.isLocked && (
              <Lock className="w-3 h-3 text-[#2EE6C5] shrink-0" aria-label="Verrouillée" />
            )}
          </div>
          <span
            className={`text-xs tabular-nums shrink-0 ${
              conversation.unreadCount > 0
                ? 'text-[#FF4F9A] font-medium'
                : 'text-[#1B1530]/55 dark:text-[#F8F6FF]/55'
            }`}
          >
            {formatShortTime(conversation.lastMessageAt)}
          </span>
        </div>

        {/* Bottom row: Delivery ticks + Media icon + Last message preview + Unread badge */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {conversation.isTyping ? (
              <span className="text-[13.5px] font-medium text-[#2EE6C5]">
                En train d’écrire…
              </span>
            ) : (
              <>
                {isSentByMe && lastMessage && (
                  <span className="shrink-0 flex items-center" aria-hidden="true">
                    {lastMessage.status === 'sending' ? (
                      <Clock className="w-3.5 h-3.5 text-[#1B1530]/45 dark:text-[#F8F6FF]/45" />
                    ) : lastMessage.status === 'sent' ? (
                      <Check className="w-3.5 h-3.5 text-[#1B1530]/50 dark:text-[#F8F6FF]/50" />
                    ) : lastMessage.status === 'delivered' ? (
                      <CheckCheck className="w-4 h-4 text-[#1B1530]/50 dark:text-[#F8F6FF]/50" />
                    ) : (
                      <CheckCheck className="w-4 h-4 text-[#2EE6C5]" />
                    )}
                  </span>
                )}

                {mediaKind === 'voice' && (
                  <Mic className="w-3.5 h-3.5 text-[#7C4DFF] dark:text-[#2EE6C5] shrink-0" />
                )}
                {mediaKind === 'image' && (
                  <Image className="w-3.5 h-3.5 text-[#1B1530]/55 dark:text-[#F8F6FF]/60 shrink-0" />
                )}
                {mediaKind === 'video' && (
                  <Film className="w-3.5 h-3.5 text-[#1B1530]/55 dark:text-[#F8F6FF]/60 shrink-0" />
                )}
                {mediaKind === 'file' && (
                  <FileText className="w-3.5 h-3.5 text-[#1B1530]/55 dark:text-[#F8F6FF]/60 shrink-0" />
                )}

                <p className="text-[13.5px] text-[#1B1530]/65 dark:text-[#F8F6FF]/65 truncate">
                  {conversation.lastMessageText}
                </p>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {conversation.isMuted && (
              <BellOff
                className="w-3.5 h-3.5 text-[#1B1530]/40 dark:text-[#F8F6FF]/40"
                aria-label="En sourdine"
              />
            )}
            <QIBadge count={conversation.unreadCount} variant="pink" />
          </div>
        </div>
      </div>
    </button>
  );
};
