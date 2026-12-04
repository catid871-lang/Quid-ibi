import React from 'react';
import { QILogo } from './QILogo';

export interface QILoadingProps {
  label?: string;
  fullScreen?: boolean;
}

export const QILoading: React.FC<QILoadingProps> = ({
  label = 'Chargement…',
  fullScreen = false,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 ${
        fullScreen ? 'min-h-[300px] w-full' : 'py-8'
      }`}
    >
      <div className="relative flex items-center justify-center">
        <div className="w-14 h-14 rounded-full border-2 border-[#7C4DFF]/20 border-t-[#7C4DFF] animate-spin" />
        <div className="absolute">
          <QILogo variant="color" size={28} />
        </div>
      </div>
      <span className="text-xs font-medium text-[#1B1530]/70 dark:text-[#F8F6FF]/75">
        {label}
      </span>
    </div>
  );
};
