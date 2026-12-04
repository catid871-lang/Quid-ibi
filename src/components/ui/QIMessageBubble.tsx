import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  Copy,
  Pause,
  Play,
  Reply,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import type { ChatMessage, MessageAttachment } from '../../types/quidibi';
import { formatCallDuration, formatShortTime } from '../../utils/quidibiLogic';

export interface QIMessageBubbleProps {
  message: ChatMessage;
  isMine: boolean;
  senderName?: string;
  replyTarget?: ChatMessage;
  onReply: (message: ChatMessage) => void;
  onReact: (messageId: string, emoji: string) => void;
  onCopy: (text: string) => void;
  onDelete: (messageId: string) => void;
}

const QUICK_REACTIONS = ['💜', '🔥', '😂', '👏🏾', '🎧', '✨'];

export const AttachmentArtwork: React.FC<{ attachment: MessageAttachment; isMine: boolean }> = ({
  attachment,
  isMine,
}) => {
  const bgMap: Record<MessageAttachment['paletteVariant'], string> = {
    kinshasa: 'bg-[#1B1530]',
    studio: 'bg-[#7C4DFF]',
    sunset: 'bg-[#FF4F9A]',
    neon: 'bg-[#2EE6C5]',
  };
  const textOnBg =
    attachment.paletteVariant === 'sunset' || attachment.paletteVariant === 'neon'
      ? 'text-[#1B1530]'
      : 'text-[#F8F6FF]';

  return (
    <div
      className={`relative rounded-2xl overflow-hidden mb-2 w-full max-w-[240px] aspect-[4/3] ${bgMap[attachment.paletteVariant]} ${textOnBg} p-3 flex flex-col justify-between border ${
        isMine ? 'border-[#F8F6FF]/20' : 'border-[#1B1530]/12'
      }`}
    >
      <svg
        className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
        viewBox="0 0 200 150"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="155" cy="35" r="42" fill="#2EE6C5" fillOpacity="0.45" />
        <circle cx="42" cy="118" r="56" fill="#7C4DFF" fillOpacity="0.5" />
        <path
          d="M0 110 Q 55 75, 110 105 T 200 92 L 200 150 L 0 150 Z"
          fill="#FF4F9A"
          fillOpacity="0.4"
        />
      </svg>

      <div className="relative z-10 flex items-center justify-between text-[11px] font-medium">
        <span>{attachment.type === 'video' ? 'Vidéo' : 'Photo'}</span>
        {attachment.type === 'video' && attachment.durationSec !== undefined && (
          <span className="tabular-nums">{formatCallDuration(attachment.durationSec)}</span>
        )}
      </div>

      {attachment.type === 'video' && (
        <div className="relative z-10 self-center w-10 h-10 rounded-full bg-[#F8F6FF]/90 text-[#1B1530] flex items-center justify-center">
          <Play className="w-4 h-4 fill-current ml-0.5" />
        </div>
      )}

      <p className="relative z-10 text-xs font-display font-semibold truncate">
        {attachment.title}
      </p>
    </div>
  );
};

export const QIMessageBubble: React.FC<QIMessageBubbleProps> = ({
  message,
  isMine,
  senderName,
  replyTarget,
  onReply,
  onReact,
  onCopy,
  onDelete,
}) => {
  const [showActions, setShowActions] = useState(false);
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);

  useEffect(() => {
    if (!isPlayingVoice || !message.voiceNote) return;
    const totalMs = Math.max(2000, message.voiceNote.durationSec * 1000);
    const stepMs = 150;
    const timer = window.setInterval(() => {
      setVoiceProgress((prev) => {
        const next = prev + (stepMs / totalMs) * 100;
        if (next >= 100) {
          setIsPlayingVoice(false);
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [isPlayingVoice, message.voiceNote]);

  return (
    <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} group`}>
      <div className={`relative max-w-[82%] sm:max-w-[72%]`}>
        {/* Sent bubble: strictly solid #7C4DFF + white text. Received: #ECE8F8 + #1B1530 text */}
        <div
          className={`rounded-3xl px-4 py-2.5 transition-transform duration-150 ${
            isMine
              ? 'bg-[#7C4DFF] text-[#F8F6FF] rounded-br-lg'
              : 'bg-[#ECE8F8] text-[#1B1530] rounded-bl-lg'
          }`}
        >
          {!isMine && senderName && (
            <p className="text-[11px] font-display font-semibold text-[#7C4DFF] mb-1">
              {senderName}
            </p>
          )}

          {replyTarget && (
            <div
              className={`mb-2 px-3 py-1.5 rounded-xl text-xs ${
                isMine
                  ? 'bg-[#1B1530]/20 text-[#F8F6FF]/90'
                  : 'bg-[#F8F6FF]/75 text-[#1B1530]/80'
              }`}
            >
              <p className="font-semibold text-[11px] opacity-80">Réponse</p>
              <p className="truncate">{replyTarget.text || 'Message vocal'}</p>
            </div>
          )}

          {message.attachment && (
            <AttachmentArtwork attachment={message.attachment} isMine={isMine} />
          )}

          {message.voiceNote && (
            <div className="flex items-center gap-3 py-1 min-w-[205px]">
              <button
                type="button"
                aria-label={isPlayingVoice ? 'Mettre en pause le message vocal' : 'Lire le message vocal'}
                onClick={() => setIsPlayingVoice((v) => !v)}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
                  isMine
                    ? 'bg-[#F8F6FF] text-[#7C4DFF]'
                    : 'bg-[#7C4DFF] text-[#F8F6FF]'
                }`}
              >
                {isPlayingVoice ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              <div className="flex-1 flex flex-col gap-1">
                <div className="flex items-end gap-0.5 h-6">
                  {message.voiceNote.waveform.map((amp, idx) => {
                    const pct = (idx / message.voiceNote!.waveform.length) * 100;
                    const active = isPlayingVoice && pct <= voiceProgress;
                    return (
                      <span
                        key={idx}
                        style={{ height: `${Math.max(22, amp)}%` }}
                        className={`w-1 rounded-full transition-colors ${
                          active
                            ? 'bg-[#2EE6C5]'
                            : isMine
                            ? 'bg-[#F8F6FF]/70'
                            : 'bg-[#7C4DFF]/55'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-[10px] tabular-nums opacity-80">
                  {formatCallDuration(message.voiceNote.durationSec)}
                </span>
              </div>
            </div>
          )}

          {message.deletedAt ? (
            <p className="text-xs italic opacity-75">Message supprimé</p>
          ) : (
            message.text && (
              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                {message.text}
              </p>
            )
          )}

          <div
            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] tabular-nums ${
              isMine ? 'text-[#F8F6FF]/80' : 'text-[#1B1530]/60'
            }`}
          >
            {message.editedAt && !message.deletedAt && (
              <span className="opacity-75">modifié</span>
            )}
            <span>{formatShortTime(message.createdAt)}</span>
            {isMine && (
              <span
                title={
                  message.status === 'sending'
                    ? 'Envoi en cours'
                    : message.status === 'sent'
                    ? 'Enregistré sur le serveur'
                    : message.status === 'delivered'
                    ? 'Reçu sur l’appareil'
                    : 'Lu par le destinataire'
                }
                aria-label={
                  message.status === 'sending'
                    ? 'Statut : envoi en cours'
                    : message.status === 'sent'
                    ? 'Statut : enregistré sur le serveur'
                    : message.status === 'delivered'
                    ? 'Statut : reçu sur l’appareil'
                    : 'Statut : lu par le destinataire'
                }
              >
                {message.status === 'sending' ? (
                  <Clock className="w-3 h-3" />
                ) : message.status === 'sent' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : message.status === 'delivered' ? (
                  <CheckCheck className="w-3.5 h-3.5" />
                ) : (
                  <CheckCheck className="w-3.5 h-3.5 text-[#2EE6C5]" />
                )}
              </span>
            )}
          </div>
        </div>

        {/* Reactions strip */}
        {message.reactions.length > 0 && (
          <div className={`flex flex-wrap gap-1 mt-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
            {message.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => onReact(message.id, r.emoji)}
                aria-label={`Réagir avec ${r.emoji}`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs cursor-pointer transition-transform active:scale-95 ${
                  r.reactedByMe
                    ? 'bg-[#FF4F9A] text-[#1B1530] font-semibold'
                    : 'bg-[#ECE8F8] dark:bg-[#ECE8F8]/15 text-[#1B1530] dark:text-[#F8F6FF]'
                }`}
              >
                <span>{r.emoji}</span>
                <span className="tabular-nums text-[10px]">{r.count}</span>
              </button>
            ))}
          </div>
        )}

        {/* Quick message action trigger */}
        <div
          className={`flex items-center gap-1 mt-1 ${
            isMine ? 'justify-end' : 'justify-start'
          }`}
        >
          <button
            type="button"
            onClick={() => onReply(message)}
            aria-label="Répondre à ce message"
            className="text-[11px] px-2 py-1 rounded-full text-[#1B1530]/55 dark:text-[#F8F6FF]/60 hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/12 inline-flex items-center gap-1 cursor-pointer"
          >
            <Reply className="w-3 h-3" />
            <span>Répondre</span>
          </button>
          <button
            type="button"
            onClick={() => setShowActions((s) => !s)}
            aria-label="Plus d'actions sur ce message"
            className="text-[11px] px-2 py-1 rounded-full text-[#1B1530]/55 dark:text-[#F8F6FF]/60 hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/12 inline-flex items-center gap-1 cursor-pointer"
          >
            <SmilePlus className="w-3 h-3" />
            <span>Réagir</span>
          </button>
        </div>

        {showActions && (
          <div
            className={`mt-1.5 p-2 rounded-2xl bg-[#F8F6FF] dark:bg-[#1B1530] border border-[#7C4DFF]/25 shadow-[0_10px_28px_rgba(27,21,48,0.18)] flex flex-wrap items-center gap-1.5 z-20`}
          >
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onReact(message.id, emoji);
                  setShowActions(false);
                }}
                className="w-8 h-8 rounded-full hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/15 flex items-center justify-center text-base cursor-pointer"
              >
                {emoji}
              </button>
            ))}
            <div className="w-px h-5 bg-[#1B1530]/10 dark:bg-[#ECE8F8]/15 mx-0.5" />
            {message.text && (
              <button
                type="button"
                aria-label="Copier le message"
                onClick={() => {
                  onCopy(message.text);
                  setShowActions(false);
                }}
                className="p-1.5 rounded-full hover:bg-[#ECE8F8] dark:hover:bg-[#ECE8F8]/15 text-[#1B1530] dark:text-[#F8F6FF] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              aria-label="Supprimer le message"
              onClick={() => {
                onDelete(message.id);
                setShowActions(false);
              }}
              className="p-1.5 rounded-full hover:bg-[#FF4F9A]/15 text-[#FF4F9A] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
