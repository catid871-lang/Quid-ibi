import React, { useEffect, useState } from 'react';
import { Film, Image, Mic, Paperclip, Send, Square, X } from 'lucide-react';
import type { ChatMessage, MessageAttachment } from '../../types/quidibi';
import { formatCallDuration } from '../../utils/quidibiLogic';
import { QIIconButton } from './QIIconButton';

export interface QIChatInputProps {
  value: string;
  onChange: (text: string) => void;
  onSend: (payload: {
    text: string;
    attachment?: MessageAttachment;
    voiceDurationSec?: number;
  }) => void;
  replyTarget?: ChatMessage | null;
  onCancelReply?: () => void;
}

const SAMPLE_MEDIA: MessageAttachment[] = [
  {
    id: 'att_kin',
    type: 'image',
    title: 'Vue sur Gombe · Kinshasa',
    paletteVariant: 'kinshasa',
  },
  {
    id: 'att_studio',
    type: 'image',
    title: 'Design System QUID IBI',
    paletteVariant: 'studio',
  },
  {
    id: 'att_vid',
    type: 'video',
    title: 'Teaser AI DAY 4 Déc',
    paletteVariant: 'sunset',
    durationSec: 18,
  },
];

export const QIChatInput: React.FC<QIChatInputProps> = ({
  value,
  onChange,
  onSend,
  replyTarget,
  onCancelReply,
}) => {
  const [showMediaTray, setShowMediaTray] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<MessageAttachment | undefined>();
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const canSend = value.trim().length > 0 || Boolean(pendingAttachment);

  const handleSend = () => {
    if (!canSend) return;
    onSend({ text: value.trim(), attachment: pendingAttachment });
    setPendingAttachment(undefined);
    setShowMediaTray(false);
  };

  const handleStopAndSendVoice = () => {
    const dur = Math.max(2, recordSec);
    setIsRecording(false);
    setRecordSec(0);
    onSend({ text: '', voiceDurationSec: dur });
  };

  return (
    <div className="px-3 sm:px-4 pt-2 pb-3 bg-[#F8F6FF]/95 dark:bg-[#1B1530]/95 backdrop-blur-md border-t border-[#1B1530]/8 dark:border-[#ECE8F8]/12">
      {/* Reply preview bar */}
      {replyTarget && (
        <div className="flex items-center justify-between gap-2 mb-2 px-3.5 py-2 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 border border-[#7C4DFF]/25">
          <div className="min-w-0">
            <p className="text-[11px] font-display font-semibold text-[#7C4DFF]">
              Réponse au message
            </p>
            <p className="text-xs text-[#1B1530]/75 dark:text-[#F8F6FF]/75 truncate">
              {replyTarget.text || 'Message vocal'}
            </p>
          </div>
          {onCancelReply && (
            <button
              type="button"
              onClick={onCancelReply}
              aria-label="Annuler la réponse"
              className="p-1.5 rounded-full hover:bg-[#1B1530]/10 dark:hover:bg-[#F8F6FF]/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Pending attachment preview */}
      {pendingAttachment && (
        <div className="flex items-center justify-between gap-3 mb-2 px-3.5 py-2 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/12">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#7C4DFF] text-[#F8F6FF] flex items-center justify-center shrink-0">
              {pendingAttachment.type === 'video' ? (
                <Film className="w-4 h-4" />
              ) : (
                <Image className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#1B1530] dark:text-[#F8F6FF] truncate">
                {pendingAttachment.title}
              </p>
              <p className="text-[11px] text-[#7C4DFF]">Pièce jointe prête</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPendingAttachment(undefined)}
            aria-label="Retirer la pièce jointe"
            className="p-1.5 rounded-full hover:bg-[#1B1530]/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Media picker tray */}
      {showMediaTray && (
        <div className="grid grid-cols-3 gap-2 mb-2.5 p-2 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10">
          {SAMPLE_MEDIA.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setPendingAttachment(item);
                setShowMediaTray(false);
              }}
              className="flex flex-col items-start gap-1 p-2.5 rounded-xl bg-[#F8F6FF] dark:bg-[#1B1530] hover:border-[#7C4DFF] border border-transparent text-left cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7C4DFF]">
                {item.type === 'video' ? (
                  <Film className="w-3.5 h-3.5" />
                ) : (
                  <Image className="w-3.5 h-3.5" />
                )}
                {item.type === 'video' ? 'Vidéo' : 'Photo'}
              </span>
              <span className="text-[11px] text-[#1B1530] dark:text-[#F8F6FF] line-clamp-1">
                {item.title}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Rounded composer row */}
      <div className="flex items-center gap-2">
        <QIIconButton
          label="Joindre une photo ou vidéo"
          variant={showMediaTray ? 'primary' : 'surface'}
          size="md"
          onClick={() => setShowMediaTray((s) => !s)}
        >
          <Paperclip className="w-4 h-4" />
        </QIIconButton>

        {isRecording ? (
          <div className="flex-1 flex items-center justify-between gap-3 min-h-[44px] px-4 rounded-full bg-[#FF4F9A]/15 border border-[#FF4F9A]">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF4F9A] animate-pulse" />
              <span className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF] tabular-nums">
                Enregistrement {formatCallDuration(recordSec)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsRecording(false);
                setRecordSec(0);
              }}
              className="text-xs font-medium text-[#FF4F9A] cursor-pointer"
            >
              Annuler
            </button>
          </div>
        ) : (
          <div className="flex-1 flex items-center min-h-[44px] px-4 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 border border-[#1B1530]/8 dark:border-[#ECE8F8]/14 focus-within:border-[#7C4DFF]">
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Écrire un message…"
              aria-label="Écrire un message"
              className="w-full bg-transparent text-sm text-[#1B1530] dark:text-[#F8F6FF] placeholder:text-[#1B1530]/45 dark:placeholder:text-[#F8F6FF]/45 focus:outline-none py-2"
            />
          </div>
        )}

        {isRecording ? (
          <QIIconButton
            label="Envoyer le message vocal"
            variant="accent"
            size="md"
            onClick={handleStopAndSendVoice}
          >
            <Square className="w-4 h-4 fill-current" />
          </QIIconButton>
        ) : canSend ? (
          <QIIconButton
            label="Envoyer le message"
            variant="accent"
            size="md"
            onClick={handleSend}
          >
            <Send className="w-4 h-4" />
          </QIIconButton>
        ) : (
          <QIIconButton
            label="Enregistrer un message vocal"
            variant="primary"
            size="md"
            onClick={() => setIsRecording(true)}
          >
            <Mic className="w-4 h-4" />
          </QIIconButton>
        )}
      </div>
    </div>
  );
};
