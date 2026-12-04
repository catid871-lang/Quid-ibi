import React, { useId } from 'react';

export interface QITextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  prefixText?: string;
  leftIcon?: React.ReactNode;
  rightAction?: React.ReactNode;
  error?: string;
  helperText?: string;
}

export const QITextField: React.FC<QITextFieldProps> = ({
  label,
  prefixText,
  leftIcon,
  rightAction,
  error,
  helperText,
  className = '',
  id,
  ...rest
}) => {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-medium text-[#1B1530]/75 dark:text-[#F8F6FF]/80 px-1"
        >
          {label}
        </label>
      )}
      <div
        className={`flex items-center gap-2 min-h-[46px] px-4 rounded-2xl transition-colors border ${
          error
            ? 'border-[#FF4F9A] bg-[#FF4F9A]/8'
            : 'border-[#1B1530]/10 dark:border-[#ECE8F8]/14 bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 focus-within:border-[#7C4DFF]'
        }`}
      >
        {leftIcon && (
          <span className="text-[#1B1530]/55 dark:text-[#F8F6FF]/60 shrink-0">{leftIcon}</span>
        )}
        {prefixText && (
          <span className="font-display font-semibold text-[#7C4DFF] select-none shrink-0">
            {prefixText}
          </span>
        )}
        <input
          id={inputId}
          className="w-full bg-transparent text-sm text-[#1B1530] dark:text-[#F8F6FF] placeholder:text-[#1B1530]/45 dark:placeholder:text-[#F8F6FF]/45 focus:outline-none py-2.5"
          {...rest}
        />
        {rightAction && <div className="shrink-0">{rightAction}</div>}
      </div>
      {error ? (
        <p className="text-xs text-[#FF4F9A] font-medium px-1">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 px-1">{helperText}</p>
      ) : null}
    </div>
  );
};
