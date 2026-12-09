import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Maximize2,
  Pause,
  Play,
  Reply,
  RotateCcw,
  SmilePlus,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage, MessageAttachment } from '../../types/quidibi';
import { formatCallDuration, formatShortTime } from '../../utils/quidibiLogic';
import { formatFileSize } from '../../utils/mediaValidation';

export interface QIMessageBubbleProps {
  message: ChatMessage;
  isMine: boolean;
  senderName?: string;
  replyTarget?: ChatMessage;
  onReply: (message: ChatMessage) => void;
  onReact: (messageId: string, emoji: string) => void;
  onCopy: (text: string) => void;
  onDelete: (messageId: string) => void;
  onRetrySend?: (message: ChatMessage) => void;
}

const QUICK_REACTIONS = ['💜', '🔥', '😂', '👏🏾', '🎧', '✨'];

export const AttachmentArtwork: React.FC<{ attachment: MessageAttachment; isMine: boolean }> = ({
  attachment,
  isMine,
}) => {
  const variant = attachment.paletteVariant ?? 'studio';
  const bgMap: Record<'kinshasa' | 'studio' | 'sunset' | 'neon', string> = {
    kinshasa: 'bg-[#1B1530]',
    studio: 'bg-[#7C4DFF]',
    sunset: 'bg-[#FF4F9A]',
    neon: 'bg-[#2EE6C5]',
  };
  const textOnBg =
    variant === 'sunset' || variant === 'neon' ? 'text-[#1B1530]' : 'text-[#F8F6FF]';

  return (
    <div
      className={`relative rounded-2xl overflow-hidden mb-2 w-full max-w-[240px] aspect-[4/3] ${bgMap[variant]} ${textOnBg} p-3 flex flex-col justify-between border ${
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
  onRetrySend,
}) => {
  const [showActions, setShowActions] = useState(false);
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const [voiceCurrentSec, setVoiceCurrentSec] = useState(0);
  const [voiceTotalSec, setVoiceTotalSec] = useState(
    message.voiceNote?.durationSec ?? 0
  );
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [mediaLoadError, setMediaLoadError] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const voiceSrc =
    message.voiceNote?.signedUrl ?? message.voiceNote?.localPreviewUrl ?? null;
  const isDemoVoiceOnly = Boolean(
    message.voiceNote && !voiceSrc && !message.voiceNote.storagePath
  );

  useEffect(() => {
    setVoiceError(null);
    setIsPlayingVoice(false);
    setVoiceCurrentSec(0);
  }, [voiceSrc]);

  useEffect(() => {
    const nextSec = message.voiceNote?.durationSec ?? 0;
    if (nextSec > 0) {
      setVoiceTotalSec((prev) => {
        const domDur = audioRef.current?.duration;
        if (domDur && Number.isFinite(domDur) && domDur > 0) {
          return prev;
        }
        return nextSec;
      });
    }
  }, [message.voiceNote?.durationSec]);

  // Fallback playback progression ONLY for offline local demo seed items with no audio binary
  useEffect(() => {
    if (!isDemoVoiceOnly || !isPlayingVoice || !message.voiceNote) return;
    const total = Math.max(2, message.voiceNote.durationSec);
    const timer = window.setInterval(() => {
      setVoiceCurrentSec((prev) => {
        const next = prev + 0.2;
        if (next >= total) {
          setIsPlayingVoice(false);
          return 0;
        }
        return next;
      });
    }, 200);
    return () => window.clearInterval(timer);
  }, [isDemoVoiceOnly, isPlayingVoice, message.voiceNote]);

  const toggleVoicePlay = () => {
    setVoiceError(null);
    if (isDemoVoiceOnly) {
      setIsPlayingVoice((v) => !v);
      return;
    }
    const audio = audioRef.current;
    if (!audio || !voiceSrc) {
      setVoiceError('Fichier audio en attente de chargement…');
      return;
    }
    if (isPlayingVoice) {
      audio.pause();
      setIsPlayingVoice(false);
    } else {
      if (audio.error || audio.readyState === 0) {
        audio.load();
      }
      if (
        audio.ended ||
        (Number.isFinite(audio.duration) &&
          audio.duration > 0 &&
          audio.currentTime >= audio.duration - 0.1)
      ) {
        audio.currentTime = 0;
      }
      void audio.play().then(
        () => {
          setVoiceError(null);
          setIsPlayingVoice(true);
        },
        () => {
          setIsPlayingVoice(false);
          setVoiceError('Format audio non lisible sur cet appareil.');
        }
      );
    }
  };

  const handleSeekVoice = (pct: number) => {
    const duration =
      voiceTotalSec > 0
        ? voiceTotalSec
        : message.voiceNote?.durationSec ?? 1;
    const targetSec = Math.max(0, Math.min(duration, (pct / 100) * duration));
    if (audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
      audioRef.current.currentTime = (pct / 100) * audioRef.current.duration;
    }
    setVoiceCurrentSec(targetSec);
  };

  const voiceProgressPct =
    voiceTotalSec > 0 ? Math.min(100, (voiceCurrentSec / voiceTotalSec) * 100) : 0;

  const renderRealAttachment = (att: MessageAttachment) => {
    const src = att.signedUrl ?? att.localPreviewUrl ?? null;

    if (att.type === 'image') {
      if (!src && att.paletteVariant) {
        return <AttachmentArtwork attachment={att} isMine={isMine} />;
      }
      if (!src || mediaLoadError) {
        return (
          <div className="rounded-2xl mb-2 p-3 bg-[#1B1530]/15 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {mediaLoadError
                ? 'Impossible d’afficher l’image.'
                : 'Chargement sécurisé de la photo…'}
            </span>
          </div>
        );
      }
      return (
        <div className="relative rounded-2xl overflow-hidden mb-2 max-w-[260px] bg-[#1B1530]/15 group/img">
          <button
            type="button"
            onClick={() => setLightboxUrl(src)}
            aria-label={`Agrandir ${att.originalFilename ?? att.title}`}
            className="block w-full text-left cursor-pointer"
          >
            <img
              src={src}
              alt={att.originalFilename ?? att.title}
              loading="lazy"
              onError={() => setMediaLoadError(true)}
              className="w-full max-h-[280px] object-cover rounded-2xl"
            />
            <span className="absolute top-2 right-2 w-7 h-7 rounded-full bg-[#1B1530]/65 text-[#F8F6FF] flex items-center justify-center opacity-85">
              <Maximize2 className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      );
    }

    if (att.type === 'video') {
      if (!src && att.paletteVariant) {
        return <AttachmentArtwork attachment={att} isMine={isMine} />;
      }
      if (!src || mediaLoadError) {
        return (
          <div className="rounded-2xl mb-2 p-3 bg-[#1B1530]/15 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {mediaLoadError
                ? 'Vidéo non lisible directement ici.'
                : 'Chargement sécurisé de la vidéo…'}
            </span>
          </div>
        );
      }
      return (
        <div className="rounded-2xl overflow-hidden mb-2 max-w-[280px] bg-[#1B1530]">
          <video
            src={src}
            controls
            playsInline
            preload="metadata"
            onError={() => setMediaLoadError(true)}
            className="w-full max-h-[260px] rounded-2xl"
          />
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-[#F8F6FF]/85">
            <span className="truncate">{att.originalFilename ?? att.title}</span>
            {att.byteSize !== undefined && (
              <span className="tabular-nums shrink-0 opacity-75">
                {formatFileSize(att.byteSize)}
              </span>
            )}
          </div>
        </div>
      );
    }

    // PDF, Office documents, TXT, ZIP, generic allowed files
    const extLabel = (att.extension || 'FICHIER').toUpperCase();
    const isPdf = att.type === 'pdf' || extLabel === 'PDF';
    const isSheet = extLabel === 'XLS' || extLabel === 'XLSX' || extLabel === 'CSV';
    const isZip = extLabel === 'ZIP';

    return (
      <div
        className={`rounded-2xl p-3 mb-2 min-w-[220px] max-w-[280px] flex items-center gap-3 ${
          isMine
            ? 'bg-[#1B1530]/20 text-[#F8F6FF]'
            : 'bg-[#F8F6FF] text-[#1B1530] border border-[#1B1530]/10'
        }`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-display font-bold text-[10px] ${
            isPdf
              ? 'bg-[#FF4F9A] text-[#1B1530]'
              : isMine
              ? 'bg-[#F8F6FF] text-[#7C4DFF]'
              : 'bg-[#7C4DFF] text-[#F8F6FF]'
          }`}
        >
          {isSheet ? (
            <FileSpreadsheet className="w-5 h-5" />
          ) : isZip ? (
            <FileArchive className="w-5 h-5" />
          ) : (
            <FileText className="w-5 h-5" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold truncate">
            {att.originalFilename ?? att.title}
          </p>
          <p className="text-[11px] opacity-75 tabular-nums">
            {extLabel}
            {att.byteSize !== undefined ? ` · ${formatFileSize(att.byteSize)}` : ''}
          </p>
        </div>

        {src ? (
          <a
            href={src}
            download={att.originalFilename ?? att.title}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ouvrir ou télécharger ${att.originalFilename ?? att.title}`}
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
              isMine
                ? 'bg-[#F8F6FF]/20 hover:bg-[#F8F6FF]/30 text-[#F8F6FF]'
                : 'bg-[#ECE8F8] hover:bg-[#7C4DFF]/15 text-[#7C4DFF]'
            }`}
          >
            {isPdf ? <ExternalLink className="w-4 h-4" /> : <Download className="w-4 h-4" />}
          </a>
        ) : (
          <span className="text-[10px] opacity-70 shrink-0">Lien…</span>
        )}
      </div>
    );
  };

  return (
    <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} group`}>
      <div className="relative max-w-[84%] sm:max-w-[72%]">
        {/* Sent bubble: solid #7C4DFF + light text. Received: #ECE8F8 + #1B1530 text */}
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
              <p className="truncate">
                {replyTarget.text ||
                  (replyTarget.voiceNote
                    ? 'Message vocal'
                    : replyTarget.attachment?.title ?? 'Pièce jointe')}
              </p>
            </div>
          )}

          {!message.deletedAt && message.attachment && renderRealAttachment(message.attachment)}

          {!message.deletedAt && message.voiceNote && (
            <div className="py-1 min-w-[215px]">
              {voiceSrc && (
                <audio
                  key={voiceSrc}
                  ref={audioRef}
                  src={voiceSrc}
                  preload="metadata"
                  onLoadedMetadata={(ev) => {
                    setVoiceError(null);
                    const dur = ev.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) {
                      setVoiceTotalSec(Math.max(1, Math.round(dur)));
                    }
                  }}
                  onCanPlay={() => setVoiceError(null)}
                  onTimeUpdate={(ev) => {
                    const cur = ev.currentTarget.currentTime;
                    if (Number.isFinite(cur)) {
                      setVoiceCurrentSec(cur);
                    }
                    const dur = ev.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) {
                      setVoiceTotalSec((prev) =>
                        prev > 0 ? prev : Math.max(1, Math.round(dur))
                      );
                    }
                  }}
                  onEnded={() => {
                    setIsPlayingVoice(false);
                    setVoiceCurrentSec(0);
                  }}
                  onError={() => {
                    setIsPlayingVoice(false);
                    setVoiceError('Impossible de lire ce message vocal.');
                  }}
                />
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label={
                    isPlayingVoice
                      ? 'Mettre en pause le message vocal'
                      : 'Lire le message vocal'
                  }
                  onClick={toggleVoicePlay}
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

                <div className="flex-1 flex flex-col gap-1 min-w-0">
                  <div className="flex items-end gap-0.5 h-6">
                    {message.voiceNote.waveform.map((amp, idx) => {
                      const pct =
                        ((idx + 1) / message.voiceNote!.waveform.length) * 100;
                      const active = pct <= voiceProgressPct;
                      return (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`Aller à ${Math.round(pct)}% du message vocal`}
                          onClick={() => handleSeekVoice(pct)}
                          style={{ height: `${Math.max(22, amp)}%` }}
                          className={`w-1 rounded-full transition-colors cursor-pointer ${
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
                  <div className="flex items-center justify-between text-[10px] tabular-nums opacity-85">
                    <span>
                      {isPlayingVoice || voiceCurrentSec > 0
                        ? formatCallDuration(Math.floor(voiceCurrentSec))
                        : formatCallDuration(
                            voiceTotalSec || message.voiceNote.durationSec
                          )}
                    </span>
                    {message.voiceNote.byteSize !== undefined && (
                      <span>{formatFileSize(message.voiceNote.byteSize)}</span>
                    )}
                  </div>
                </div>
              </div>

              {voiceError && (
                <p className="text-[10px] mt-1 opacity-90">{voiceError}</p>
              )}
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

          {/* Real upload progress / retry UI */}
          {message.transferState === 'uploading' && (
            <div className="mt-2 space-y-1">
              <div className="h-1.5 w-full rounded-full bg-[#F8F6FF]/25 overflow-hidden">
                <div
                  className="h-full bg-[#2EE6C5] transition-all duration-200"
                  style={{ width: `${Math.max(12, message.uploadProgress ?? 20)}%` }}
                />
              </div>
              <p className="text-[10px] opacity-85 tabular-nums">
                Envoi en cours · {message.uploadProgress ?? 20}%
              </p>
            </div>
          )}

          {message.transferState === 'failed' && (
            <div className="mt-2 p-2 rounded-xl bg-[#1B1530]/35 text-[#F8F6FF] text-[11px] space-y-1.5">
              <p className="leading-snug">
                {message.uploadError ?? 'Échec de l’envoi.'}
              </p>
              <div className="flex items-center gap-2">
                {onRetrySend && (
                  <button
                    type="button"
                    onClick={() => onRetrySend(message)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FF4F9A] text-[#1B1530] font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Réessayer
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDelete(message.id)}
                  className="px-2 py-1 rounded-full bg-[#F8F6FF]/15 hover:bg-[#F8F6FF]/25 cursor-pointer"
                >
                  Retirer
                </button>
              </div>
            </div>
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
                  message.transferState === 'failed'
                    ? 'Échec de l’envoi'
                    : message.status === 'sending'
                    ? 'Envoi en cours'
                    : message.status === 'sent'
                    ? 'Enregistré sur le serveur'
                    : message.status === 'delivered'
                    ? 'Reçu sur l’appareil'
                    : 'Lu par le destinataire'
                }
                aria-label={
                  message.transferState === 'failed'
                    ? 'Statut : échec d’envoi'
                    : message.status === 'sending'
                    ? 'Statut : envoi en cours'
                    : message.status === 'sent'
                    ? 'Statut : enregistré sur le serveur'
                    : message.status === 'delivered'
                    ? 'Statut : reçu sur l’appareil'
                    : 'Statut : lu par le destinataire'
                }
              >
                {message.transferState === 'failed' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-[#FF4F9A]" />
                ) : message.status === 'sending' ? (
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
          <div className="mt-1.5 p-2 rounded-2xl bg-[#F8F6FF] dark:bg-[#1B1530] border border-[#7C4DFF]/25 shadow-[0_10px_28px_rgba(27,21,48,0.18)] flex flex-wrap items-center gap-1.5 z-20">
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

      {/* Image Fullscreen Lightbox */}
      {lightboxUrl && message.attachment && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={message.attachment.originalFilename ?? message.attachment.title}
          className="fixed inset-0 z-[90] bg-[#1B1530]/90 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl flex items-center justify-between gap-3 mb-3 text-[#F8F6FF]">
            <p className="text-sm font-display font-semibold truncate">
              {message.attachment.originalFilename ?? message.attachment.title}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={lightboxUrl}
                download={message.attachment.originalFilename ?? message.attachment.title}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#7C4DFF] text-[#F8F6FF] text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Télécharger
              </a>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                aria-label="Fermer l'aperçu de l'image"
                className="w-9 h-9 rounded-full bg-[#F8F6FF]/15 text-[#F8F6FF] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <img
            src={lightboxUrl}
            alt={message.attachment.originalFilename ?? message.attachment.title}
            className="max-h-[82vh] max-w-full rounded-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
