import React from 'react';
import type { UserProfile } from '../../types/quidibi';
import { QIAvatar } from './QIAvatar';

export interface QIUserCardProps {
  user: UserProfile;
  rightSlot?: React.ReactNode;
  onClick?: () => void;
  subtitle?: string;
  selected?: boolean;
}

export const QIUserCard: React.FC<QIUserCardProps> = ({
  user,
  rightSlot,
  onClick,
  subtitle,
  selected = false,
}) => {
  const content = (
    <div
      className={`flex items-center gap-3.5 w-full p-3 rounded-2xl transition-colors ${
        selected
          ? 'bg-[#7C4DFF]/12 border border-[#7C4DFF]/40'
          : 'hover:bg-[#ECE8F8]/75 dark:hover:bg-[#ECE8F8]/8 border border-transparent'
      }`}
    >
      <QIAvatar
        initials={user.initials}
        styleId={user.avatarStyle}
        avatarUrl={user.avatarUrl}
        alt={user.displayName}
        size="md"
        isOnline={user.isOnline}
      />
      <div className="flex-1 min-w-0 text-left">
        <div className="flex items-center gap-1.5">
          <span className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF] truncate">
            {user.displayName}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-[#7C4DFF] font-medium truncate">
          <span>@{user.username}</span>
          {(subtitle || user.city) && (
            <>
              <span aria-hidden="true" className="text-[#1B1530]/35 dark:text-[#F8F6FF]/35">
                ·
              </span>
              <span className="text-[#1B1530]/60 dark:text-[#F8F6FF]/60 font-normal truncate">
                {subtitle ?? user.city}
              </span>
            </>
          )}
        </div>
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C4DFF] cursor-pointer"
      >
        {content}
      </button>
    );
  }

  return content;
};
