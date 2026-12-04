import React, { useId } from 'react';

interface QIWordmarkProps {
  className?: string;
}

/**
 * Wordmark officiel multicolore "QUID IBI"
 * - Vectoriel pur avec dégradés internes individuels par lettre
 * - Intègre exclusivement les 3 couleurs identitaires (#7C4DFF, #FF4F9A, #2EE6C5)
 */
export const QIWordmark: React.FC<QIWordmarkProps> = ({ className = 'h-7 w-auto' }) => {
  const uid = useId().replace(/:/g, '');
  const gQ = `qi-wm-q-${uid}`;
  const gU = `qi-wm-u-${uid}`;
  const gI1 = `qi-wm-i1-${uid}`;
  const gD = `qi-wm-d-${uid}`;
  const gI2 = `qi-wm-i2-${uid}`;
  const gB = `qi-wm-b-${uid}`;
  const gI3 = `qi-wm-i3-${uid}`;

  return (
    <svg
      viewBox="0 0 194 42"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="heading"
      aria-level={1}
      aria-label="QUID IBI"
    >
      <defs>
        {/* Q : Violet -> Rose -> Turquoise */}
        <linearGradient id={gQ} x1="0" y1="4" x2="31" y2="39" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C4DFF" />
          <stop offset="52%" stopColor="#FF4F9A" />
          <stop offset="100%" stopColor="#2EE6C5" />
        </linearGradient>

        {/* U : Turquoise -> Violet -> Rose */}
        <linearGradient id={gU} x1="38" y1="4" x2="64" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2EE6C5" />
          <stop offset="48%" stopColor="#7C4DFF" />
          <stop offset="100%" stopColor="#FF4F9A" />
        </linearGradient>

        {/* I (QUID) : Rose -> Violet -> Turquoise */}
        <linearGradient id={gI1} x1="73" y1="4" x2="80" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF4F9A" />
          <stop offset="56%" stopColor="#7C4DFF" />
          <stop offset="100%" stopColor="#2EE6C5" />
        </linearGradient>

        {/* D : Violet -> Turquoise -> Rose */}
        <linearGradient id={gD} x1="89" y1="38" x2="116" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C4DFF" />
          <stop offset="50%" stopColor="#2EE6C5" />
          <stop offset="100%" stopColor="#FF4F9A" />
        </linearGradient>

        {/* I (IBI 1) : Turquoise -> Violet -> Rose */}
        <linearGradient id={gI2} x1="134" y1="4" x2="141" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2EE6C5" />
          <stop offset="54%" stopColor="#7C4DFF" />
          <stop offset="100%" stopColor="#FF4F9A" />
        </linearGradient>

        {/* B : Rose -> Violet -> Turquoise */}
        <linearGradient id={gB} x1="150" y1="4" x2="176" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF4F9A" />
          <stop offset="48%" stopColor="#7C4DFF" />
          <stop offset="100%" stopColor="#2EE6C5" />
        </linearGradient>

        {/* I (IBI 2) : Violet -> Rose -> Turquoise */}
        <linearGradient id={gI3} x1="184" y1="38" x2="191" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C4DFF" />
          <stop offset="54%" stopColor="#FF4F9A" />
          <stop offset="100%" stopColor="#2EE6C5" />
        </linearGradient>
      </defs>

      {/* Q */}
      <g fill={`url(#${gQ})`}>
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M15 4C24.5 4 30 10.5 30 21C30 31.5 24.5 38 15 38C5.5 38 0 31.5 0 21C0 10.5 5.5 4 15 4ZM15 10.5C9.8 10.5 6.8 14.5 6.8 21C6.8 27.5 9.8 31.5 15 31.5C20.2 31.5 23.2 27.5 23.2 21C23.2 14.5 20.2 10.5 15 10.5Z"
        />
        <path d="M18.2 28.8L23.1 24.4L31.4 33.8C32.5 35.1 32.3 37.1 31 38.2C29.7 39.3 27.7 39.1 26.6 37.8L18.2 28.8Z" />
      </g>

      {/* U */}
      <path
        fill={`url(#${gU})`}
        d="M38 4H45V25C45 29.2 47.4 31.6 51 31.6C54.6 31.6 57 29.2 57 25V4H64V25.5C64 33.4 58.6 38 51 38C43.4 38 38 33.4 38 25.5V4Z"
      />

      {/* I */}
      <rect x="73" y="4" width="7.2" height="34" rx="1.6" fill={`url(#${gI1})`} />

      {/* D */}
      <path
        fill={`url(#${gD})`}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M89 4H100.5C110.2 4 116 10.6 116 21C116 31.4 110.2 38 100.5 38H89V4ZM96 10.6V31.4H100.5C106 31.4 109 27.6 109 21C109 14.4 106 10.6 100.5 10.6H96Z"
      />

      {/* I */}
      <rect x="134" y="4" width="7.2" height="34" rx="1.6" fill={`url(#${gI2})`} />

      {/* B */}
      <path
        fill={`url(#${gB})`}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M150 4H163.5C170.5 4 174.5 7.6 174.5 13C174.5 16.5 172.4 19 169.4 20.1C173.2 21.3 176 24.4 176 28.6C176 34.4 171.2 38 164 38H150V4ZM157 10V17.5H163C166 17.5 167.7 16 167.7 13.7C167.7 11.4 166 10 163 10H157ZM157 23.2V32H163.8C167.2 32 169 30.3 169 27.6C169 24.9 167.2 23.2 163.8 23.2H157Z"
      />

      {/* I */}
      <rect x="184" y="4" width="7.2" height="34" rx="1.6" fill={`url(#${gI3})`} />
    </svg>
  );
};
