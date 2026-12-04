import React from 'react';

export interface QIBadgeProps {
  count?: number;
  label?: string;
  variant?: 'pink' | 'violet' | 'turquoise';
  className?: string;
}

export const QIBadge: React.FC<QIBadgeProps> = ({
  count,
  label,
  variant = 'pink',
  className = '',
}) => {
  if (count !== undefined && count <= 0 && !label) return null;

  const variantClasses: Record<NonNullable<QIBadgeProps['variant']>, string> = {
    pink: 'bg-[#FF4F9A] text-[#1B1530]',
    violet: 'bg-[#7C4DFF] text-[#F8F6FF]',
    turquoise: 'bg-[#2EE6C5] text-[#1B1530]',
  };

  const content = label ?? (count && count > 99 ? '99+' : String(count));

  return (
    <span
      className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums leading-none shrink-0 ${variantClasses[variant]} ${className}`}
    >
      {content}
    </span>
  );
};
