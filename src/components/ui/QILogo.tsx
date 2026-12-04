import React, { useId } from 'react';

export type QILogoVariant = 'color' | 'mono' | 'app-icon';

interface QILogoProps {
  variant?: QILogoVariant;
  size?: number;
  className?: string;
  label?: string;
}

/**
 * Official QUID IBI Logo Symbol:
 * - Thick circular ring with ~38% inner hole (inner r=15.96 / outer r=42 = 38%)
 * - 135deg gradient (#7C4DFF -> #FF4F9A)
 * - Small turquoise (#2EE6C5) overlapping dot at bottom-right
 * - Zero text inside the symbol, transparent background
 */
export const QILogo: React.FC<QILogoProps> = ({
  variant = 'color',
  size = 44,
  className = '',
  label = 'QUID IBI',
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `qi-logo-grad-${uid}`;
  const maskId = `qi-logo-mask-${uid}`;

  if (variant === 'app-icon') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7C4DFF" />
            <stop offset="100%" stopColor="#FF4F9A" />
          </linearGradient>
          <mask id={maskId}>
            <rect width="100" height="100" fill="white" />
            <circle cx="50" cy="50" r="14.5" fill="black" />
          </mask>
        </defs>
        <rect x="4" y="4" width="92" height="92" rx="26" fill={`url(#${gradId})`} />
        <circle cx="50" cy="50" r="32" fill="#F8F6FF" mask={`url(#${maskId})`} />
        <circle
          cx="73"
          cy="73"
          r="9"
          fill="#F8F6FF"
          stroke={`url(#${gradId})`}
          strokeWidth="3"
        />
      </svg>
    );
  }

  const ringFill = variant === 'mono' ? '#7C4DFF' : `url(#${gradId})`;
  const dotFill = variant === 'mono' ? '#7C4DFF' : '#2EE6C5';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7C4DFF" />
          <stop offset="100%" stopColor="#FF4F9A" />
        </linearGradient>
        <mask id={maskId}>
          <rect width="100" height="100" fill="white" />
          {/* Inner hole is 38% of outer diameter: outer r=40, inner r=15.2 */}
          <circle cx="48" cy="48" r="15.2" fill="black" />
          {/* Subtle separation gap around bottom-right turquoise pill */}
          <circle cx="77" cy="77" r="13.5" fill="black" />
        </mask>
      </defs>
      <circle cx="48" cy="48" r="40" fill={ringFill} mask={`url(#${maskId})`} />
      <circle cx="77" cy="77" r="10.5" fill={dotFill} />
    </svg>
  );
};
