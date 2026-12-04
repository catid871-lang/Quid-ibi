import React from 'react';

export interface QIButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'accent' | 'secondary' | 'ghost' | 'turquoise';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const QIButton: React.FC<QIButtonProps> = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  leftIcon,
  rightIcon,
  className = '',
  children,
  disabled,
  ...rest
}) => {
  const variantClasses: Record<NonNullable<QIButtonProps['variant']>, string> = {
    primary:
      'bg-[#7C4DFF] text-[#F8F6FF] shadow-[0_6px_18px_rgba(124,77,255,0.28)] hover:opacity-95',
    accent:
      'bg-[#FF4F9A] text-[#1B1530] font-semibold shadow-[0_6px_18px_rgba(255,79,154,0.28)] hover:opacity-95',
    turquoise:
      'bg-[#2EE6C5] text-[#1B1530] font-semibold shadow-[0_6px_18px_rgba(46,230,197,0.26)] hover:opacity-95',
    secondary:
      'bg-[#ECE8F8] text-[#1B1530] dark:bg-[#ECE8F8]/12 dark:text-[#F8F6FF] border border-[#1B1530]/10 dark:border-[#ECE8F8]/15 hover:bg-[#ECE8F8]/80 dark:hover:bg-[#ECE8F8]/18',
    ghost:
      'bg-transparent text-[#1B1530] dark:text-[#F8F6FF] hover:bg-[#ECE8F8]/70 dark:hover:bg-[#ECE8F8]/10',
  };

  const sizeClasses: Record<NonNullable<QIButtonProps['size']>, string> = {
    sm: 'min-h-[40px] px-4 py-2 text-xs rounded-full',
    md: 'min-h-[44px] px-5 py-2.5 text-sm rounded-full',
    lg: 'min-h-[50px] px-6 py-3 text-base rounded-full',
  };

  return (
    <button
      type="button"
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C4DFF] disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${variantClasses[variant]} ${sizeClasses[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {leftIcon && <span className="shrink-0">{leftIcon}</span>}
      <span>{children}</span>
      {rightIcon && <span className="shrink-0">{rightIcon}</span>}
    </button>
  );
};
