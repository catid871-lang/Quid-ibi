import React from 'react';
import { QIButton } from './QIButton';

export interface QIEmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export const QIEmptyState: React.FC<QIEmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  className = '',
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center px-6 py-12 max-w-sm mx-auto ${className}`}
    >
      <div className="w-16 h-16 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 text-[#7C4DFF] flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="font-display text-lg font-semibold text-[#1B1530] dark:text-[#F8F6FF] mb-1.5">
        {title}
      </h3>
      <p className="text-sm text-[#1B1530]/65 dark:text-[#F8F6FF]/65 leading-relaxed mb-6">
        {description}
      </p>
      {actionLabel && onAction && (
        <QIButton variant="primary" size="md" onClick={onAction}>
          {actionLabel}
        </QIButton>
      )}
    </div>
  );
};
