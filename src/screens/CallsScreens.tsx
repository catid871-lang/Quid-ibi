import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  MessageCircle,
  Phone,
  PhoneMissed,
  Video,
} from 'lucide-react';
import type { CallRecord, UserProfile } from '../types/quidibi';
import { formatCallDuration, formatShortTime } from '../utils/quidibiLogic';
import { QIAvatar } from '../components/ui/QIAvatar';
import { QIButton } from '../components/ui/QIButton';
import { QICallControls } from '../components/ui/QICallControls';
import { QIEmptyState } from '../components/ui/QIEmptyState';
import { QIIconButton } from '../components/ui/QIIconButton';

interface CallsScreensProps {
  calls: CallRecord[];
  contactsMap: Map<string, UserProfile>;
  selectedCallId: string | null;
  onSelectCall: (id: string | null) => void;
  onStartCall: (peer: UserProfile, mediaType: 'audio' | 'video') => void;
  onOpenChatWithPeer: (peer: UserProfile) => void;
}

export const CallsListView: React.FC<CallsScreensProps> = ({
  calls,
  contactsMap,
  selectedCallId,
  onSelectCall,
  onStartCall,
}) => {
  const [filter, setFilter] = useState<'all' | 'missed'>('all');

  const filtered = calls.filter((c) => (filter === 'missed' ? c.direction === 'missed' : true));

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
              Appels
            </h1>
            <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60">
              Audio & vidéo par @username
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/10">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                filter === 'all'
                  ? 'bg-[#7C4DFF] text-[#F8F6FF]'
                  : 'text-[#1B1530]/75 dark:text-[#F8F6FF]/75'
              }`}
            >
              Tous
            </button>
            <button
              type="button"
              onClick={() => setFilter('missed')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                filter === 'missed'
                  ? 'bg-[#FF4F9A] text-[#1B1530] font-semibold'
                  : 'text-[#1B1530]/75 dark:text-[#F8F6FF]/75'
              }`}
            >
              Manqués
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-28 space-y-1">
        {filtered.length === 0 ? (
          <QIEmptyState
            icon={<Phone className="w-7 h-7" />}
            title="Aucun appel manqué"
            description="Tu es à jour sur tous tes appels audio et vidéo QUID IBI."
          />
        ) : (
          filtered.map((call) => {
            const peer = contactsMap.get(call.peerId);
            if (!peer) return null;
            const isMissed = call.direction === 'missed';
            const isSelected = selectedCallId === call.id;

            return (
              <div
                key={call.id}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-colors ${
                  isSelected
                    ? 'bg-[#7C4DFF]/12 dark:bg-[#7C4DFF]/20'
                    : 'hover:bg-[#ECE8F8]/70 dark:hover:bg-[#ECE8F8]/8'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectCall(call.id)}
                  className="flex-1 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <QIAvatar
                    initials={peer.initials}
                    styleId={peer.avatarStyle}
                    size="md"
                    isOnline={peer.isOnline}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`font-display font-semibold text-sm truncate ${
                        isMissed
                          ? 'text-[#FF4F9A]'
                          : 'text-[#1B1530] dark:text-[#F8F6FF]'
                      }`}
                    >
                      {peer.displayName}
                    </p>
                    <div className="flex items-center gap-1.5 text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65">
                      {call.direction === 'incoming' ? (
                        <ArrowDownLeft className="w-3.5 h-3.5 text-[#2EE6C5]" />
                      ) : call.direction === 'outgoing' ? (
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#7C4DFF]" />
                      ) : (
                        <PhoneMissed className="w-3.5 h-3.5 text-[#FF4F9A]" />
                      )}
                      <span>@{peer.username}</span>
                      <span>·</span>
                      <span className="tabular-nums">{formatShortTime(call.startedAt)}</span>
                    </div>
                  </div>
                </button>

                <QIIconButton
                  label={`Rappeler ${peer.displayName} en ${call.mediaType}`}
                  variant="surface"
                  size="sm"
                  onClick={() => onStartCall(peer, call.mediaType)}
                >
                  {call.mediaType === 'video' ? (
                    <Video className="w-4 h-4 text-[#7C4DFF]" />
                  ) : (
                    <Phone className="w-4 h-4 text-[#7C4DFF]" />
                  )}
                </QIIconButton>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export const CallDetailView: React.FC<{
  call: CallRecord;
  peer: UserProfile;
  allCallsWithPeer: CallRecord[];
  onBack: () => void;
  onStartCall: (peer: UserProfile, mediaType: 'audio' | 'video') => void;
  onOpenChat: (peer: UserProfile) => void;
}> = ({ call, peer, allCallsWithPeer, onBack, onStartCall, onOpenChat }) => {
  return (
    <div className="flex flex-col h-full bg-[#F8F6FF] dark:bg-[#1B1530]">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-[#1B1530]/8 dark:border-[#ECE8F8]/12">
        <QIIconButton label="Retour aux appels" variant="surface" size="sm" onClick={onBack}>
          <ArrowLeft className="w-4 h-4" />
        </QIIconButton>
        <h2 className="font-display font-bold text-base text-[#1B1530] dark:text-[#F8F6FF]">
          Détail de l’appel
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-lg mx-auto w-full">
        <div className="flex flex-col items-center text-center gap-3 p-6 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10">
          <QIAvatar initials={peer.initials} styleId={peer.avatarStyle} size="xl" isOnline={peer.isOnline} />
          <div>
            <h3 className="font-display text-xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
              {peer.displayName}
            </h3>
            <p className="text-sm font-medium text-[#7C4DFF]">@{peer.username}</p>
          </div>
          <div className="flex items-center gap-3 pt-2">
            <QIButton
              variant="primary"
              size="md"
              leftIcon={<Phone className="w-4 h-4" />}
              onClick={() => onStartCall(peer, 'audio')}
            >
              Appel audio
            </QIButton>
            <QIButton
              variant="accent"
              size="md"
              leftIcon={<Video className="w-4 h-4" />}
              onClick={() => onStartCall(peer, 'video')}
            >
              Vidéo
            </QIButton>
          </div>
          <QIButton
            variant="ghost"
            size="sm"
            leftIcon={<MessageCircle className="w-4 h-4" />}
            onClick={() => onOpenChat(peer)}
          >
            Ouvrir la discussion
          </QIButton>
        </div>

        <div className="space-y-3">
          <h4 className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF]">
            Historique récent ({allCallsWithPeer.length})
          </h4>
          <div className="space-y-2">
            {allCallsWithPeer.map((item) => (
              <div
                key={item.id}
                className={`flex items-center justify-between px-4 py-3 rounded-2xl ${
                  item.id === call.id
                    ? 'bg-[#7C4DFF]/12 border border-[#7C4DFF]/30'
                    : 'bg-[#ECE8F8]/60 dark:bg-[#ECE8F8]/8'
                }`}
              >
                <div className="flex items-center gap-2.5 text-sm">
                  {item.mediaType === 'video' ? (
                    <Video className="w-4 h-4 text-[#7C4DFF]" />
                  ) : (
                    <Phone className="w-4 h-4 text-[#7C4DFF]" />
                  )}
                  <span className="font-medium text-[#1B1530] dark:text-[#F8F6FF]">
                    {item.direction === 'missed'
                      ? 'Appel manqué'
                      : item.direction === 'incoming'
                      ? 'Appel entrant'
                      : 'Appel sortant'}
                  </span>
                </div>
                <div className="text-right text-xs tabular-nums text-[#1B1530]/65 dark:text-[#F8F6FF]/65">
                  <p>{formatShortTime(item.startedAt)}</p>
                  <p>{item.durationSec > 0 ? formatCallDuration(item.durationSec) : '—'}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ActiveCallOverlay: React.FC<{
  peer: UserProfile;
  mediaType: 'audio' | 'video';
  currentUser: UserProfile;
  onHangup: (durationSec: number) => void;
}> = ({ peer, mediaType, currentUser, onHangup }) => {
  const [seconds, setSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(mediaType === 'video');
  const [isCameraOn, setIsCameraOn] = useState(mediaType === 'video');
  const [frontCamera, setFrontCamera] = useState(true);

  useEffect(() => {
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div
      className="fixed inset-0 z-[85] bg-[#1B1530] text-[#F8F6FF] flex flex-col justify-between p-6 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Appel ${mediaType} avec ${peer.displayName}`}
    >
      {/* Video simulation background */}
      {mediaType === 'video' && isCameraOn && (
        <div className="absolute inset-0 pointer-events-none">
          <svg className="w-full h-full opacity-40" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice">
            <defs>
              <linearGradient id="vid-bg" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#7C4DFF" />
                <stop offset="100%" stopColor="#FF4F9A" />
              </linearGradient>
            </defs>
            <rect width="400" height="800" fill="url(#vid-bg)" />
            <circle cx="310" cy="180" r="140" fill="#2EE6C5" fillOpacity="0.25" />
            <circle cx="80" cy="640" r="180" fill="#1B1530" fillOpacity="0.45" />
          </svg>
        </div>
      )}

      {/* Top status */}
      <div className="relative z-10 flex items-center justify-between">
        <div>
          <span className="text-xs font-medium text-[#2EE6C5]">
            Simulation d’appel {mediaType === 'video' ? 'vidéo' : 'audio'} (démo)
          </span>
          <p className="text-sm font-semibold tabular-nums mt-0.5">
            {seconds < 2 ? 'Connexion…' : formatCallDuration(seconds)}
          </p>
        </div>

        {mediaType === 'video' && (
          <div className="w-20 h-28 rounded-2xl bg-[#ECE8F8]/15 border border-[#F8F6FF]/25 backdrop-blur-md flex flex-col items-center justify-center gap-1.5">
            <QIAvatar
              initials={currentUser.initials}
              styleId={currentUser.avatarStyle}
              avatarUrl={currentUser.avatarUrl}
              alt={currentUser.displayName}
              size="sm"
            />
            <span className="text-[10px] opacity-80">
              {frontCamera ? 'Caméra avant' : 'Caméra arrière'}
            </span>
          </div>
        )}
      </div>

      {/* Center Peer Avatar */}
      <div className="relative z-10 flex flex-col items-center text-center gap-4 my-auto">
        <div className="relative flex items-center justify-center">
          <span className="absolute -inset-6 rounded-full border border-[#7C4DFF]/45 animate-ping" />
          <span className="absolute -inset-3 rounded-full border border-[#2EE6C5]/45" />
          <QIAvatar initials={peer.initials} styleId={peer.avatarStyle} size="xl" />
        </div>
        <div>
          <h2 className="font-display text-2xl font-bold">{peer.displayName}</h2>
          <p className="text-sm text-[#2EE6C5] font-medium">@{peer.username}</p>
        </div>
      </div>

      {/* Bottom Call Controls */}
      <div className="relative z-10 flex justify-center pb-4">
        <QICallControls
          mediaType={mediaType}
          isMuted={isMuted}
          isSpeakerOn={isSpeakerOn}
          isCameraOn={isCameraOn}
          onToggleMute={() => setIsMuted((m) => !m)}
          onToggleSpeaker={() => setIsSpeakerOn((s) => !s)}
          onToggleCamera={() => setIsCameraOn((c) => !c)}
          onSwitchCamera={() => setFrontCamera((f) => !f)}
          onHangup={() => onHangup(seconds)}
        />
      </div>
    </div>
  );
};
