import React, { useEffect, useId, useState } from 'react';
import type { AvatarStyleId } from '../../types/quidibi';

export interface QIAvatarProps {
  initials: string;
  styleId?: AvatarStyleId;
  avatarUrl?: string | null;
  alt?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  hasUnseenStatus?: boolean;
  isGroup?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<QIAvatarProps['size']>, { box: string; text: string; dot: string }> = {
  xs: { box: 'w-8 h-8', text: 'text-xs', dot: 'w-2.5 h-2.5' },
  sm: { box: 'w-10 h-10', text: 'text-xs', dot: 'w-2.5 h-2.5' },
  md: { box: 'w-12 h-12', text: 'text-sm', dot: 'w-3 h-3' },
  lg: { box: 'w-16 h-16', text: 'text-lg', dot: 'w-3.5 h-3.5' },
  xl: { box: 'w-24 h-24', text: 'text-2xl', dot: 'w-4 h-4' },
};

function isSafeImageUrl(url?: string | null): url is string {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('http://localhost');
}

export const QIAvatar: React.FC<QIAvatarProps> = ({
  initials,
  styleId = 'orbit',
  avatarUrl = null,
  alt = 'Avatar',
  size = 'md',
  isOnline = false,
  hasUnseenStatus = false,
  isGroup = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const dims = SIZE_MAP[size];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const showPhoto = isSafeImageUrl(avatarUrl) && !imgFailed;

  return (
    <div
      className={`relative inline-flex shrink-0 ${
        hasUnseenStatus
          ? 'p-[2.5px] rounded-full qi-gradient-brand'
          : ''
      } ${className}`}
    >
      <div
        className={`relative ${dims.box} rounded-full overflow-hidden flex items-center justify-center qi-gradient-brand text-[#F8F6FF] font-display font-bold select-none ${
          hasUnseenStatus ? 'ring-2 ring-[#F8F6FF] dark:ring-[#1B1530]' : ''
        }`}
      >
        {showPhoto ? (
          <img
            src={avatarUrl}
            alt={alt}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <>
            <svg
              className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
              viewBox="0 0 100 100"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={`av-${uid}`} x1="0" y1="0" x2="100" y2="100">
                  <stop offset="0%" stopColor="#F8F6FF" stopOpacity="0.8" />
                  <stop offset="100%" stopColor="#2EE6C5" stopOpacity="0.6" />
                </linearGradient>
              </defs>
              {styleId === 'orbit' && (
                <>
                  <circle cx="78" cy="24" r="24" stroke={`url(#av-${uid})`} strokeWidth="5" />
                  <circle cx="22" cy="80" r="14" fill="#F8F6FF" fillOpacity="0.35" />
                </>
              )}
              {styleId === 'wave' && (
                <path
                  d="M-10 64 Q 25 38, 55 62 T 115 56"
                  stroke="#F8F6FF"
                  strokeWidth="7"
                  strokeLinecap="round"
                />
              )}
              {styleId === 'prism' && (
                <polygon points="50,12 88,78 12,78" stroke="#F8F6FF" strokeWidth="5" />
              )}
              {styleId === 'pulse' && (
                <>
                  <circle cx="50" cy="50" r="38" stroke="#F8F6FF" strokeWidth="3.5" />
                  <circle cx="50" cy="50" r="24" stroke="#2EE6C5" strokeWidth="3.5" />
                </>
              )}
              {styleId === 'horizon' && (
                <>
                  <rect x="10" y="64" width="80" height="8" rx="4" fill="#F8F6FF" />
                  <circle cx="70" cy="34" r="14" fill="#2EE6C5" fillOpacity="0.5" />
                </>
              )}
              {styleId === 'grid' && (
                <>
                  <line x1="34" y1="0" x2="34" y2="100" stroke="#F8F6FF" strokeWidth="3" />
                  <line x1="66" y1="0" x2="66" y2="100" stroke="#F8F6FF" strokeWidth="3" />
                  <line x1="0" y1="50" x2="100" y2="50" stroke="#F8F6FF" strokeWidth="3" />
                </>
              )}
            </svg>

            <span className={`relative z-10 tracking-tight ${dims.text}`}>
              {initials.slice(0, 2).toUpperCase()}
            </span>
          </>
        )}

        {isGroup && (
          <span
            className="absolute bottom-0 inset-x-0 h-3 bg-[#1B1530]/40 flex items-center justify-center"
            aria-hidden="true"
          >
            <span className="w-3 h-0.5 rounded-full bg-[#F8F6FF]" />
          </span>
        )}
      </div>

      {isOnline && (
        <span
          aria-label="En ligne"
          className={`absolute bottom-0 right-0 ${dims.dot} rounded-full bg-[#2EE6C5] ring-2 ring-[#F8F6FF] dark:ring-[#1B1530]`}
        />
      )}
    </div>
  );
};
