import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Globe,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { StatusItem, StatusViewVisibility, UserProfile } from '../../types/quidibi';
import { formatShortTime, formatStatusRemainingTime } from '../../utils/quidibiLogic';
import {
  getStatusViewStatsForViewer,
  resolveStatusMediaViewState,
} from '../../services/statusService';
import { QIAvatar } from './QIAvatar';

export interface QIStatusViewerProps {
  statuses: StatusItem[];
  initialIndex: number;
  contactsMap: Map<string, UserProfile>;
  currentUser: UserProfile;
  onClose: () => void;
  onViewed: (statusId: string) => void;
  onOpenViewers: (status: StatusItem) => void;
  onQuickReply: (authorId: string, text: string) => void;
  onRetryMedia?: (status: StatusItem) => Promise<void> | void;
  onToggleViewsVisibility?: (
    status: StatusItem,
    nextVisibility: StatusViewVisibility
  ) => Promise<void> | void;
  isUpdatingViewsVisibility?: boolean;
  reduceMotion?: boolean;
}

export function shouldUseCoverForStatusMedia(
  mediaWidth: number,
  mediaHeight: number,
  viewportRatio = 9 / 16
): boolean {
  if (!mediaWidth || !mediaHeight || mediaWidth <= 0 || mediaHeight <= 0) {
    return true;
  }
  const mediaRatio = mediaWidth / mediaHeight;
  // Portrait, square, or mildly horizontal ratios fill edge-to-edge cleanly without brutal cropping.
  // Strongly landscape media (> 1.15 on mobile portrait) uses object-contain over blurred ambient fill.
  if (viewportRatio <= 0.85) {
    return mediaRatio <= 1.15;
  }
  const diffRatio = Math.abs(mediaRatio - viewportRatio) / Math.max(mediaRatio, viewportRatio);
  return diffRatio <= 0.55;
}

function formatMediaClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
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
  onRetryMedia,
  onToggleViewsVisibility,
  isUpdatingViewsVisibility = false,
  reduceMotion = false,
}) => {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(initialIndex, Math.max(0, statuses.length - 1)))
  );
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);
  const [reply, setReply] = useState('');
  const [domLoadError, setDomLoadError] = useState(false);
  const [isElementLoading, setIsElementLoading] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const [forceContainOverride, setForceContainOverride] = useState<boolean | null>(null);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdPausedRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const current = statuses[index];
  const author =
    current?.authorId === currentUser.id
      ? currentUser
      : contactsMap.get(current?.authorId ?? '');

  const mediaState = current
    ? resolveStatusMediaViewState({
        kind: current.kind,
        mediaUrl: current.mediaUrl,
        storagePath: current.storagePath,
        mediaError: current.mediaError,
        isMediaLoading: current.isMediaLoading,
        isRetrying,
        domLoadError,
      })
    : { phase: 'not_applicable' as const, canRetry: false };

  const goNext = useCallback(() => {
    if (index < statuses.length - 1) {
      setIndex((i) => i + 1);
      setProgress(0);
    } else {
      onClose();
    }
  }, [index, statuses.length, onClose]);

  const goPrev = useCallback(() => {
    if (index > 0) {
      setIndex((i) => i - 1);
      setProgress(0);
    } else {
      setProgress(0);
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
      }
    }
  }, [index]);

  // Clamp index if statuses array shrinks
  useEffect(() => {
    if (statuses.length > 0 && index >= statuses.length) {
      setIndex(statuses.length - 1);
    }
  }, [statuses.length, index]);

  // Mark viewed & reset per-status state on transition
  useEffect(() => {
    if (!current) return;
    onViewed(current.id);
    setProgress(0);
    setDomLoadError(false);
    setIsRetrying(false);
    setNaturalDims(null);
    setForceContainOverride(null);
    setVideoTime(0);
    setVideoDuration(0);
    setAutoplayMutedNotice(false);
    setIsElementLoading(current.kind !== 'text' && Boolean(current.mediaUrl));
  }, [current?.id]);

  // Reset media load indicators if a refreshed signed URL arrives
  useEffect(() => {
    if (!current) return;
    setDomLoadError(false);
    setNaturalDims(null);
    setIsElementLoading(current.kind !== 'text' && Boolean(current.mediaUrl));
  }, [current?.mediaUrl]);

  // Synchronize HTMLVideoElement play/pause & mute state cleanly
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !current || current.kind !== 'video' || mediaState.phase !== 'ready') {
      return;
    }

    video.muted = isMuted;

    if (isPaused) {
      video.pause();
      return;
    }

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Mobile / WebView autoplay policies often block unmuted autoplay; fall back cleanly to muted playback
        if (!video.muted) {
          video.muted = true;
          setIsMuted(true);
          setAutoplayMutedNotice(true);
          void video.play().catch(() => {});
        }
      });
    }
  }, [current?.id, current?.kind, current?.mediaUrl, mediaState.phase, isPaused, isMuted]);

  // Progress timer for text and photo statuses
  useEffect(() => {
    if (!current || isPaused) return;
    if (
      mediaState.phase === 'loading' ||
      mediaState.phase === 'missing_url' ||
      mediaState.phase === 'load_error'
    ) {
      return;
    }
    if (current.kind !== 'text' && isElementLoading) {
      return;
    }
    if (current.kind === 'video' && mediaState.phase === 'ready') {
      return;
    }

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
  }, [
    current,
    index,
    statuses.length,
    isPaused,
    mediaState.phase,
    isElementLoading,
    onClose,
  ]);

  // Keyboard navigation & Escape close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') onClose();
        return;
      }
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, goNext, goPrev]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  if (!current) return null;

  const handleRetryClick = async () => {
    if (!onRetryMedia || !current.storagePath || isRetrying) return;
    setDomLoadError(false);
    setIsRetrying(true);
    try {
      await onRetryMedia(current);
    } finally {
      setIsRetrying(false);
    }
  };

  const displayName =
    author?.displayName ||
    (current.authorId === currentUser.id
      ? currentUser.displayName
      : `Contact (${current.authorId.slice(0, 8)})`);
  const username =
    author?.username ||
    (current.authorId === currentUser.id ? currentUser.username : 'contact');
  const initials = author?.initials || displayName.slice(0, 2).toUpperCase() || 'QI';
  const avatarStyle = author?.avatarStyle || 'orbit';

  const textBgClasses: Record<StatusItem['backgroundToken'], string> = {
    violet: 'bg-gradient-to-br from-[#7C4DFF] via-[#6636F2] to-[#1B1530] text-[#F8F6FF]',
    pink: 'bg-gradient-to-br from-[#FF4F9A] via-[#FF67A8] to-[#ECE8F8] text-[#1B1530]',
    turquoise: 'bg-gradient-to-br from-[#2EE6C5] via-[#27D1B3] to-[#ECE8F8] text-[#1B1530]',
    night: 'bg-gradient-to-br from-[#1B1530] via-[#2A204C] to-[#7C4DFF]/60 text-[#F8F6FF]',
  };

  const mediaBackdropClasses: Record<StatusItem['backgroundToken'], string> = {
    violet: 'bg-gradient-to-b from-[#1B1530] via-[#7C4DFF]/35 to-[#1B1530]',
    pink: 'bg-gradient-to-b from-[#1B1530] via-[#FF4F9A]/30 to-[#1B1530]',
    turquoise: 'bg-gradient-to-b from-[#1B1530] via-[#2EE6C5]/25 to-[#1B1530]',
    night: 'bg-[#1B1530]',
  };

  const viewportRatio = stageRef.current
    ? stageRef.current.clientWidth / Math.max(1, stageRef.current.clientHeight)
    : 9 / 16;
  const autoCover = naturalDims
    ? shouldUseCoverForStatusMedia(naturalDims.w, naturalDims.h, viewportRatio)
    : true;
  const isWideMedia = naturalDims ? !autoCover : false;
  const useCover =
    forceContainOverride !== null ? !forceContainOverride : autoCover;

  const viewStats = getStatusViewStatsForViewer(current, currentUser.id);

  // Touch & pointer gesture handling for TikTok / Stories feel
  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button, input, textarea, a')) {
      return;
    }
    pointerStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    holdPausedRef.current = false;
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      holdPausedRef.current = true;
      setIsPaused(true);
    }, 200);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    clearHoldTimer();
    if (holdPausedRef.current) {
      holdPausedRef.current = false;
      setIsPaused(false);
      pointerStartRef.current = null;
      return;
    }

    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start) return;
    if ((e.target as HTMLElement)?.closest('button, input, textarea, a')) {
      return;
    }

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // Swipe down closes the fullscreen viewer
    if (dy > 85 && dy > absX * 1.3) {
      onClose();
      return;
    }

    // Horizontal swipe switches stories
    if (absX > 55 && absX > absY * 1.2) {
      if (dx < 0) goNext();
      else goPrev();
      return;
    }

    // Quick tap zones (left 28% prev, right 28% next, center toggle pause)
    if (absX < 14 && absY < 14 && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (relX < 0.28) {
        goPrev();
      } else if (relX > 0.72) {
        goNext();
      } else {
        setIsPaused((p) => !p);
      }
    }
  };

  const handleStagePointerCancel = () => {
    clearHoldTimer();
    if (holdPausedRef.current) {
      holdPausedRef.current = false;
      setIsPaused(false);
    }
    pointerStartRef.current = null;
  };

  const remainingLabel = formatStatusRemainingTime(current.expiresAt);
  const captionText = current.text?.trim() || current.caption?.trim() || '';

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#1B1530] flex items-center justify-center select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Statut de ${displayName}`}
    >
      {/* Fullscreen Stage (100% phone viewport on mobile; clean 9:16 portrait stage on desktop) */}
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerCancel}
        className={`relative w-full h-[100dvh] md:max-w-[460px] md:h-[94dvh] md:max-h-[920px] md:rounded-2xl md:border md:border-[#ECE8F8]/14 md:shadow-2xl overflow-hidden touch-pan-y ${
          current.kind === 'text'
            ? textBgClasses[current.backgroundToken]
            : mediaBackdropClasses[current.backgroundToken]
        }`}
      >
        {/* FULL-BLEED BACKGROUND & MEDIA SURFACE */}
        <div className="absolute inset-0 w-full h-full flex items-center justify-center overflow-hidden">
          {current.kind === 'photo' && (
            <>
              {mediaState.phase === 'loading' ? (
                <div className="p-8 flex flex-col items-center gap-3 text-[#F8F6FF]/85">
                  <div className="w-8 h-8 rounded-full border-2 border-[#2EE6C5] border-t-transparent animate-spin" />
                  <span className="text-xs font-medium">Chargement de la photo…</span>
                </div>
              ) : mediaState.phase === 'ready' && current.mediaUrl ? (
                <>
                  {/* Ambient blurred edge-to-edge backdrop so non-portrait ratios never leave bare black voids */}
                  <img
                    src={current.mediaUrl}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-55 brightness-75 pointer-events-none"
                  />
                  <img
                    key={`${current.id}:${current.mediaUrl}`}
                    src={current.mediaUrl}
                    alt={captionText || `Photo de ${displayName}`}
                    referrerPolicy="no-referrer"
                    onLoad={(e) => {
                      setIsElementLoading(false);
                      const img = e.currentTarget;
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
                      }
                    }}
                    onError={() => {
                      setIsElementLoading(false);
                      setDomLoadError(true);
                    }}
                    className={`relative z-10 w-full h-full object-center ${
                      useCover ? 'object-cover' : 'object-contain'
                    } ${reduceMotion ? '' : 'transition-opacity duration-200'}`}
                  />
                  {isElementLoading && (
                    <div className="absolute inset-0 z-10 bg-[#1B1530]/45 flex flex-col items-center justify-center gap-2.5 text-[#F8F6FF]/90">
                      <div className="w-8 h-8 rounded-full border-2 border-[#2EE6C5] border-t-transparent animate-spin" />
                      <span className="text-xs font-medium">Chargement de la photo…</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="relative z-10 p-6 flex flex-col items-center gap-3 text-[#F8F6FF] text-center max-w-xs">
                  <AlertCircle className="w-8 h-8 text-[#FF4F9A]" />
                  <span className="text-sm font-semibold">
                    {mediaState.phase === 'missing_url'
                      ? 'Photo indisponible'
                      : 'Erreur d’affichage de la photo'}
                  </span>
                  <span className="text-xs text-[#F8F6FF]/80 leading-relaxed">
                    {mediaState.errorMessage}
                  </span>
                  {mediaState.canRetry && onRetryMedia && (
                    <button
                      type="button"
                      onClick={() => void handleRetryClick()}
                      className="mt-1 inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full bg-[#2EE6C5] text-[#1B1530] text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Réessayer</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {current.kind === 'video' && (
            <>
              {mediaState.phase === 'loading' ? (
                <div className="p-8 flex flex-col items-center gap-3 text-[#F8F6FF]/85">
                  <div className="w-8 h-8 rounded-full border-2 border-[#2EE6C5] border-t-transparent animate-spin" />
                  <span className="text-xs font-medium">Chargement de la vidéo…</span>
                </div>
              ) : mediaState.phase === 'ready' && current.mediaUrl ? (
                <>
                  <video
                    ref={videoRef}
                    key={`${current.id}:${current.mediaUrl}`}
                    src={current.mediaUrl}
                    autoPlay
                    playsInline
                    muted={isMuted}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                        setNaturalDims({ w: vid.videoWidth, h: vid.videoHeight });
                      }
                      if (vid.duration && Number.isFinite(vid.duration)) {
                        setVideoDuration(vid.duration);
                      }
                    }}
                    onLoadedData={() => setIsElementLoading(false)}
                    onCanPlay={() => setIsElementLoading(false)}
                    onError={() => {
                      setIsElementLoading(false);
                      setDomLoadError(true);
                    }}
                    onTimeUpdate={(e) => {
                      const el = e.currentTarget;
                      setVideoTime(el.currentTime || 0);
                      if (el.duration && Number.isFinite(el.duration) && el.duration > 0) {
                        setVideoDuration(el.duration);
                        setProgress(
                          Math.min(100, Math.round((el.currentTime / el.duration) * 100))
                        );
                      }
                    }}
                    onEnded={goNext}
                    className={`relative z-10 w-full h-full object-center ${
                      useCover ? 'object-cover' : 'object-contain'
                    }`}
                  />
                  {isElementLoading && (
                    <div className="absolute inset-0 z-10 bg-[#1B1530]/45 pointer-events-none flex flex-col items-center justify-center gap-2.5 text-[#F8F6FF]/90">
                      <div className="w-8 h-8 rounded-full border-2 border-[#2EE6C5] border-t-transparent animate-spin" />
                      <span className="text-xs font-medium">Chargement de la vidéo…</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="relative z-10 p-6 flex flex-col items-center gap-3 text-[#F8F6FF] text-center max-w-xs">
                  <AlertCircle className="w-8 h-8 text-[#FF4F9A]" />
                  <span className="text-sm font-semibold">
                    {mediaState.phase === 'missing_url'
                      ? 'Vidéo indisponible'
                      : 'Erreur de lecture de la vidéo'}
                  </span>
                  <span className="text-xs text-[#F8F6FF]/80 leading-relaxed">
                    {mediaState.errorMessage}
                  </span>
                  {mediaState.canRetry && onRetryMedia && (
                    <button
                      type="button"
                      onClick={() => void handleRetryClick()}
                      className="mt-1 inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full bg-[#2EE6C5] text-[#1B1530] text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Réessayer</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {current.kind === 'text' && (
            <div className="relative z-10 w-full h-full flex items-center justify-center px-7 pt-28 pb-36 overflow-y-auto">
              <p
                className={`font-display font-bold text-center break-words text-balance max-w-md leading-snug ${
                  captionText.length > 140
                    ? 'text-xl sm:text-2xl'
                    : captionText.length > 70
                    ? 'text-2xl sm:text-3xl'
                    : 'text-3xl sm:text-4xl'
                }`}
              >
                {captionText}
              </p>
            </div>
          )}
        </div>

        {/* Center pause indicator (subtle feedback when paused on photo/video) */}
        {isPaused && current.kind !== 'text' && mediaState.phase === 'ready' && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="w-14 h-14 rounded-full bg-[#1B1530]/60 backdrop-blur-md flex items-center justify-center text-[#F8F6FF] border border-[#F8F6FF]/15">
              <Pause className="w-6 h-6" />
            </div>
          </div>
        )}

        {/* TOP OVERLAY: Segmented Progress + Publisher Identity + Controls */}
        <header className="pointer-events-none absolute top-0 inset-x-0 z-30 pt-[max(0.75rem,env(safe-area-inset-top))] px-3.5 pb-10 bg-gradient-to-b from-[#1B1530]/85 via-[#1B1530]/45 to-transparent text-[#F8F6FF]">
          {/* Segmented progress bar */}
          <div className="pointer-events-auto flex gap-1.5 mb-3">
            {statuses.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                aria-label={`Aller au statut ${idx + 1} sur ${statuses.length}`}
                onClick={() => {
                  setIndex(idx);
                  setProgress(0);
                }}
                className="flex-1 py-1.5 -my-1.5 cursor-pointer group focus:outline-none"
              >
                <div className="h-[3px] w-full rounded-full bg-[#F8F6FF]/30 overflow-hidden">
                  <div
                    className="h-full bg-[#2EE6C5] transition-all duration-100"
                    style={{
                      width:
                        idx < index ? '100%' : idx === index ? `${progress}%` : '0%',
                    }}
                  />
                </div>
              </button>
            ))}
          </div>

          {/* Publisher identity & action buttons */}
          <div className="pointer-events-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <QIAvatar
                initials={initials}
                styleId={avatarStyle}
                avatarUrl={author?.avatarUrl}
                alt={displayName}
                size="sm"
                className="ring-2 ring-[#F8F6FF]/25 rounded-full"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="font-display font-semibold text-sm text-[#F8F6FF] truncate drop-shadow-sm">
                    {displayName}
                  </p>
                  <span className="text-[11px] text-[#F8F6FF]/75 truncate shrink-0">
                    @{username}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-[#F8F6FF]/80 truncate tabular-nums">
                  <span>{formatShortTime(current.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{remainingLabel}</span>
                  {current.kind === 'video' && videoDuration > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatMediaClock(videoTime)} / {formatMediaClock(videoDuration)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isWideMedia && current.kind !== 'text' && mediaState.phase === 'ready' && (
                <button
                  type="button"
                  aria-label={useCover ? 'Adapter au cadre' : 'Remplir l’écran'}
                  title={useCover ? 'Adapter au cadre' : 'Remplir l’écran'}
                  onClick={() => setForceContainOverride(useCover)}
                  className="min-w-[40px] min-h-[40px] rounded-full bg-[#1B1530]/45 hover:bg-[#1B1530]/70 text-[#F8F6FF] flex items-center justify-center cursor-pointer transition-colors"
                >
                  {useCover ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              )}

              {current.kind === 'video' && mediaState.phase === 'ready' && (
                <button
                  type="button"
                  aria-label={isMuted ? 'Activer le son' : 'Couper le son'}
                  title={isMuted ? 'Activer le son' : 'Couper le son'}
                  onClick={() => {
                    setAutoplayMutedNotice(false);
                    setIsMuted((m) => !m);
                  }}
                  className="min-w-[40px] min-h-[40px] rounded-full bg-[#1B1530]/45 hover:bg-[#1B1530]/70 text-[#F8F6FF] flex items-center justify-center cursor-pointer transition-colors"
                >
                  {isMuted ? (
                    <VolumeX className="w-4 h-4 text-[#FF4F9A]" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#2EE6C5]" />
                  )}
                </button>
              )}

              <button
                type="button"
                aria-label={isPaused ? 'Reprendre' : 'Mettre en pause'}
                title={isPaused ? 'Reprendre' : 'Mettre en pause'}
                onClick={() => setIsPaused((p) => !p)}
                className="min-w-[40px] min-h-[40px] rounded-full bg-[#1B1530]/45 hover:bg-[#1B1530]/70 text-[#F8F6FF] flex items-center justify-center cursor-pointer transition-colors"
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>

              <button
                type="button"
                aria-label="Fermer le statut"
                title="Fermer"
                onClick={onClose}
                className="min-w-[40px] min-h-[40px] rounded-full bg-[#1B1530]/45 hover:bg-[#1B1530]/70 text-[#F8F6FF] flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {autoplayMutedNotice && isMuted && current.kind === 'video' && (
            <button
              type="button"
              onClick={() => {
                setAutoplayMutedNotice(false);
                setIsMuted(false);
              }}
              className="pointer-events-auto mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2EE6C5] hover:underline cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Son coupé automatiquement · Appuyer pour activer</span>
            </button>
          )}
        </header>

        {/* Desktop side navigation buttons (hidden on mobile where touch tap zones rule) */}
        <button
          type="button"
          aria-label="Statut précédent"
          onClick={goPrev}
          className="hidden md:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#1B1530]/45 hover:bg-[#1B1530]/75 text-[#F8F6FF] items-center justify-center cursor-pointer transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          aria-label="Statut suivant"
          onClick={goNext}
          className="hidden md:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#1B1530]/45 hover:bg-[#1B1530]/75 text-[#F8F6FF] items-center justify-center cursor-pointer transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* BOTTOM OVERLAY: Caption (photo/video) + View Stats Privacy + Quick Reply */}
        <footer className="pointer-events-none absolute bottom-0 inset-x-0 z-30 pb-[max(1rem,env(safe-area-inset-bottom))] px-4 pt-14 bg-gradient-to-t from-[#1B1530]/92 via-[#1B1530]/58 to-transparent text-[#F8F6FF]">
          <div className="pointer-events-auto space-y-3">
            {/* Photo / Video Caption integrated in readable scrim */}
            {current.kind !== 'text' && captionText && (
              <p className="text-center text-sm sm:text-base font-medium leading-relaxed text-[#F8F6FF] drop-shadow-sm max-h-24 overflow-y-auto px-2 break-words">
                {captionText}
              </p>
            )}

            {/* Owner View Stats & Visibility Setting OR Visitor View */}
            {viewStats.isOwner ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsPaused(true);
                    onOpenViewers(current);
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-[#F8F6FF]/16 hover:bg-[#F8F6FF]/24 backdrop-blur-md text-[#F8F6FF] flex items-center justify-center gap-2 text-xs sm:text-sm font-medium cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Eye className="w-4 h-4 text-[#2EE6C5] shrink-0" />
                  <span className="tabular-nums font-semibold">
                    Vu par {viewStats.viewCount ?? 0} personne
                    {(viewStats.viewCount ?? 0) > 1 ? 's' : ''}
                  </span>
                </button>

                {onToggleViewsVisibility && (
                  <button
                    type="button"
                    disabled={isUpdatingViewsVisibility}
                    onClick={() => {
                      const nextVisibility: StatusViewVisibility =
                        viewStats.viewsVisibility === 'public' ? 'private' : 'public';
                      void onToggleViewsVisibility(current, nextVisibility);
                    }}
                    aria-label={
                      viewStats.viewsVisibility === 'public'
                        ? 'Vues publiques activées — passer en vues privées'
                        : 'Vues privées activées — passer en vues publiques'
                    }
                    className={`min-h-[44px] px-3.5 rounded-full backdrop-blur-md flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors shrink-0 whitespace-nowrap disabled:opacity-60 ${
                      viewStats.viewsVisibility === 'public'
                        ? 'bg-[#2EE6C5]/22 text-[#2EE6C5] border border-[#2EE6C5]/45'
                        : 'bg-[#F8F6FF]/14 text-[#F8F6FF]/90 border border-[#F8F6FF]/20 hover:bg-[#F8F6FF]/22'
                    }`}
                  >
                    {isUpdatingViewsVisibility ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : viewStats.viewsVisibility === 'public' ? (
                      <Globe className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {viewStats.viewsVisibility === 'public'
                        ? 'Vues publiques'
                        : 'Vues privées'}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {/* Non-owner sees ONLY total count when owner enabled public views; NO visitor list & NO clickable button */}
                {viewStats.canSeeCount && viewStats.viewCount !== null && (
                  <div
                    className="flex items-center justify-center gap-1.5 text-xs text-[#F8F6FF]/85 tabular-nums"
                    data-testid="public-status-view-count"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#2EE6C5]" />
                    <span>
                      {viewStats.viewCount} vue{viewStats.viewCount > 1 ? 's' : ''}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={reply}
                    onFocus={() => setIsPaused(true)}
                    onBlur={() => setIsPaused(false)}
                    onChange={(e) => setReply(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && reply.trim()) {
                        onQuickReply(current.authorId, reply.trim());
                        setReply('');
                        onClose();
                      }
                    }}
                    placeholder={`Répondre à @${username}…`}
                    className="flex-1 min-h-[44px] px-4 rounded-full bg-[#F8F6FF]/16 backdrop-blur-md border border-[#F8F6FF]/18 text-[#F8F6FF] placeholder:text-[#F8F6FF]/70 text-sm focus:outline-none focus:border-[#2EE6C5]"
                  />
                  <button
                    type="button"
                    aria-label="Envoyer une réponse au statut"
                    onClick={() => {
                      if (!reply.trim()) return;
                      onQuickReply(current.authorId, reply.trim());
                      setReply('');
                      onClose();
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-full qi-gradient-brand text-[#F8F6FF] flex items-center justify-center cursor-pointer hover:opacity-90 transition-opacity shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};
