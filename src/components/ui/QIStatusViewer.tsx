import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Pause, Play, Send, X } from 'lucide-react';
import type { StatusItem, UserProfile } from '../../types/quidibi';
import { formatShortTime } from '../../utils/quidibiLogic';
import { QIAvatar } from './QIAvatar';
import { QIIconButton } from './QIIconButton';

export interface QIStatusViewerProps {
  statuses: StatusItem[];
  initialIndex: number;
  contactsMap: Map<string, UserProfile>;
  currentUser: UserProfile;
  onClose: () => void;
  onViewed: (statusId: string) => void;
  onOpenViewers: (status: StatusItem) => void;
  onQuickReply: (authorId: string, text: string) => void;
}

export const QIStatusViewer: React.FC<QIStatusViewerProps> = ({
  statuses,
  initialIndex,
  contactsMap,
  currentUser,
  onClose,
  onViewed,
  onOpenViewers,
  onQuickReply,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [reply, setReply] = useState('');

  const current = statuses[index];
  const author =
    current?.authorId === currentUser.id
      ? currentUser
      : contactsMap.get(current?.authorId ?? '');

  useEffect(() => {
    if (!current) return;
    onViewed(current.id);
    setProgress(0);
  }, [current?.id]);

  useEffect(() => {
    if (!current || isPaused) return;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          if (index < statuses.length - 1) {
            setIndex((i) => i + 1);
            return 0;
          }
          onClose();
          return 100;
        }
        return prev + 2;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [current, index, statuses.length, isPaused, onClose]);

  if (!current || !author) return null;

  const bgClasses: Record<StatusItem['backgroundToken'], string> = {
    violet: 'bg-[#7C4DFF] text-[#F8F6FF]',
    pink: 'bg-[#FF4F9A] text-[#1B1530]',
    turquoise: 'bg-[#2EE6C5] text-[#1B1530]',
    night: 'bg-[#1B1530] text-[#F8F6FF]',
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#1B1530] flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Statut de ${author.displayName}`}
    >
      <div
        className={`relative w-full h-full md:max-w-[440px] md:h-[90vh] md:rounded-3xl overflow-hidden flex flex-col justify-between ${
          bgClasses[current.backgroundToken]
        }`}
      >
        {/* Top segmented progress & author */}
        <div className="relative z-20 p-4 pt-5 bg-[#1B1530]/25 backdrop-blur-sm text-[#F8F6FF]">
          <div className="flex gap-1.5 mb-3">
            {statuses.map((st, idx) => (
              <div
                key={st.id}
                className="flex-1 h-1 rounded-full bg-[#F8F6FF]/30 overflow-hidden"
              >
                <div
                  className="h-full bg-[#2EE6C5] transition-all duration-100"
                  style={{
                    width:
                      idx < index ? '100%' : idx === index ? `${progress}%` : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <QIAvatar initials={author.initials} styleId={author.avatarStyle} size="sm" />
              <div className="min-w-0">
                <p className="font-display font-semibold text-sm truncate">
                  {author.displayName}
                </p>
                <p className="text-[11px] opacity-80">
                  @{author.username} · {formatShortTime(current.createdAt)} · 24h
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <QIIconButton
                label={isPaused ? 'Reprendre' : 'Mettre en pause'}
                variant="ghost"
                size="sm"
                className="text-[#F8F6FF] hover:bg-[#F8F6FF]/15"
                onClick={() => setIsPaused((p) => !p)}
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </QIIconButton>
              <QIIconButton
                label="Fermer le statut"
                variant="ghost"
                size="sm"
                className="text-[#F8F6FF] hover:bg-[#F8F6FF]/15"
                onClick={onClose}
              >
                <X className="w-4 h-4" />
              </QIIconButton>
            </div>
          </div>
        </div>

        {/* Center story content */}
        <div className="relative flex-1 flex flex-col items-center justify-center px-7 text-center">
          {current.kind !== 'text' && (
            <div className="w-full max-w-[280px] aspect-[4/3] rounded-3xl bg-[#1B1530]/25 border border-[#F8F6FF]/20 mb-5 flex flex-col items-center justify-center p-5 relative overflow-hidden">
              <svg
                className="absolute inset-0 w-full h-full opacity-40"
                viewBox="0 0 200 150"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="150" cy="40" r="46" fill="#2EE6C5" />
                <circle cx="48" cy="110" r="52" fill="#FF4F9A" />
              </svg>
              <span className="relative z-10 text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full bg-[#1B1530]/55 text-[#F8F6FF]">
                {current.kind === 'video' ? 'Statut Vidéo' : 'Statut Photo'}
              </span>
            </div>
          )}

          <p className="font-display text-2xl font-bold leading-snug max-w-xs">
            {current.text}
          </p>
          {current.caption && (
            <p className="text-sm opacity-85 mt-3 max-w-xs">{current.caption}</p>
          )}

          {/* Left / Right navigation tap areas */}
          <div className="absolute inset-y-0 left-0 flex items-center pl-2">
            <button
              type="button"
              aria-label="Statut précédent"
              onClick={() => {
                if (index > 0) {
                  setIndex((i) => i - 1);
                  setProgress(0);
                }
              }}
              className="w-10 h-10 rounded-full bg-[#1B1530]/25 text-[#F8F6FF] flex items-center justify-center cursor-pointer hover:bg-[#1B1530]/45"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </div>
          <div className="absolute inset-y-0 right-0 flex items-center pr-2">
            <button
              type="button"
              aria-label="Statut suivant"
              onClick={() => {
                if (index < statuses.length - 1) {
                  setIndex((i) => i + 1);
                  setProgress(0);
                } else {
                  onClose();
                }
              }}
              className="w-10 h-10 rounded-full bg-[#1B1530]/25 text-[#F8F6FF] flex items-center justify-center cursor-pointer hover:bg-[#1B1530]/45"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Bottom bar: Viewers list (for my status) OR Quick Reply */}
        <div className="relative z-20 p-4 bg-[#1B1530]/35 backdrop-blur-sm">
          {author.id === currentUser.id ? (
            <button
              type="button"
              onClick={() => {
                setIsPaused(true);
                onOpenViewers(current);
              }}
              className="w-full min-h-[44px] rounded-full bg-[#F8F6FF]/15 text-[#F8F6FF] flex items-center justify-center gap-2 text-sm font-medium cursor-pointer hover:bg-[#F8F6FF]/25"
            >
              <Eye className="w-4 h-4 text-[#2EE6C5]" />
              <span className="tabular-nums">
                Vu par {current.viewers.length} personne
                {current.viewers.length > 1 ? 's' : ''}
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={reply}
                onFocus={() => setIsPaused(true)}
                onBlur={() => setIsPaused(false)}
                onChange={(e) => setReply(e.target.value)}
                placeholder={`Répondre à @${author.username}…`}
                className="flex-1 min-h-[44px] px-4 rounded-full bg-[#F8F6FF]/18 text-[#F8F6FF] placeholder:text-[#F8F6FF]/70 text-sm focus:outline-none"
              />
              <QIIconButton
                label="Envoyer une réponse au statut"
                variant="accent"
                size="md"
                onClick={() => {
                  if (!reply.trim()) return;
                  onQuickReply(author.id, reply.trim());
                  setReply('');
                  onClose();
                }}
              >
                <Send className="w-4 h-4" />
              </QIIconButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
