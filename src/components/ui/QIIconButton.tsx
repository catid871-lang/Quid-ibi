import React from 'react';

export interface QIIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: 'surface' | 'primary' | 'accent' | 'turquoise' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export const QIIconButton: React.FC<QIIconButtonProps> = ({
  label,
  variant = 'surface',
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const variantClasses: Record<NonNullable<QIIconButtonProps['variant']>, string> = {
    surface:
      'bg-[#ECE8F8] text-[#1B1530] dark:bg-[#ECE8F8]/12 dark:text-[#F8F6FF] hover:bg-[#ECE8F8]/80 dark:hover:bg-[#ECE8F8]/20',
    primary: 'bg-[#7C4DFF] text-[#F8F6FF] shadow-[0_4px_14px_rgba(124,77,255,0.3)]',
    accent: 'bg-[#FF4F9A] text-[#1B1530] shadow-[0_4px_14px_rgba(255,79,154,0.3)]',
    turquoise: 'bg-[#2EE6C5] text-[#1B1530] shadow-[0_4px_14px_rgba(46,230,197,0.3)]',
    ghost:
      'bg-transparent text-[#1B1530] dark:text-[#F8F6FF] hover:bg-[#ECE8F8]/70 dark:hover:bg-[#ECE8F8]/12',
  };

  const sizeClasses: Record<NonNullable<QIIconButtonProps['size']>, string> = {
    sm: 'min-w-[40px] min-h-[40px] w-10 h-10',
    md: 'min-w-[44px] min-h-[44px] w-11 h-11',
    lg: 'min-w-[52px] min-h-[52px] w-13 h-13',
  };

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center rounded-full shrink-0 transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C4DFF] cursor-pointer ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
