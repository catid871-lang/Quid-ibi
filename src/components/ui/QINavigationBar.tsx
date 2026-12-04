import React from 'react';
import { motion } from 'motion/react';
import { CircleDot, MessageCircle, Phone, Settings } from 'lucide-react';
import type { MainTab } from '../../types/quidibi';

export interface QINavigationBarProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  badges?: Partial<Record<MainTab, number>>;
  reduceMotion?: boolean;
  labels?: Record<MainTab, string>;
}

const DEFAULT_LABELS: Record<MainTab, string> = {
  discussions: 'Discussions',
  appels: 'Appels',
  statuts: 'Statuts',
  parametres: 'Paramètres',
};

const TAB_ORDER: { id: MainTab; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'discussions', Icon: MessageCircle },
  { id: 'appels', Icon: Phone },
  { id: 'statuts', Icon: CircleDot },
  { id: 'parametres', Icon: Settings },
];

/**
 * Glassy Navigation Tabs V5 — Signature Floating Capsule Navigation
 * - Exactly 4 tabs in fixed order: Discussions, Appels, Statuts, Paramètres
 * - Translucent glassmorphic capsule with backdrop blur & violet-tinted border/shadow
 * - Floating circular orb overlaps the top edge and glides smoothly with spring physics
 * - Active icon lifts smoothly into the floating orb with electric violet treatment & glow
 */
export const QINavigationBar: React.FC<QINavigationBarProps> = ({
  activeTab,
  onSelectTab,
  badges = {},
  reduceMotion = false,
  labels = DEFAULT_LABELS,
}) => {
  const activeIndex = Math.max(
    0,
    TAB_ORDER.findIndex((t) => t.id === activeTab)
  );

  const springTransition = reduceMotion
    ? { duration: 0.12 }
    : { type: 'spring' as const, stiffness: 390, damping: 28, mass: 0.82 };

  return (
    <nav
      aria-label="Navigation principale"
      className="relative w-full max-w-[400px] mx-auto px-3 pb-2 pt-5 select-none"
    >
      {/* Floating Glassmorphic Capsule */}
      <div
        className="relative grid grid-cols-4 items-center h-[66px] rounded-full border border-[#7C4DFF]/25 dark:border-[#7C4DFF]/40 bg-[#F8F6FF]/84 dark:bg-[#1B1530]/88 backdrop-blur-xl shadow-[0_14px_34px_rgba(27,21,48,0.16)] dark:shadow-[0_16px_38px_rgba(27,21,48,0.72)]"
      >
        {/* Gliding Floating Active Circle overlapping top border */}
        <motion.div
          aria-hidden="true"
          className="absolute -top-[22px] left-0 w-1/4 flex justify-center pointer-events-none z-10"
          animate={{ x: `${activeIndex * 100}%` }}
          transition={springTransition}
        >
          <motion.div
            animate={reduceMotion ? { scale: 1 } : { scale: [0.94, 1.04, 1] }}
            transition={{ duration: 0.34 }}
            className="w-12 h-12 rounded-full bg-[#F8F6FF] dark:bg-[#1B1530] border-2 border-[#7C4DFF] shadow-[0_8px_24px_rgba(124,77,255,0.48)] flex items-center justify-center"
          >
            <div className="w-full h-full rounded-full bg-[#7C4DFF]/14 dark:bg-[#7C4DFF]/22 flex items-center justify-center" />
          </motion.div>
        </motion.div>

        {TAB_ORDER.map(({ id, Icon }) => {
          const isActive = id === activeTab;
          const badgeCount = badges[id] ?? 0;

          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={labels[id]}
              onClick={() => onSelectTab(id)}
              className="relative z-20 flex flex-col items-center justify-center h-full min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C4DFF] rounded-full"
            >
              <motion.span
                className="relative flex items-center justify-center"
                animate={{
                  y: isActive ? (reduceMotion ? -14 : -22) : 0,
                  scale: isActive ? 1.12 : 1,
                }}
                transition={springTransition}
              >
                <Icon
                  className={`w-[21px] h-[21px] transition-colors duration-200 ${
                    isActive
                      ? 'text-[#7C4DFF] dark:text-[#F8F6FF] drop-shadow-[0_0_10px_rgba(124,77,255,0.65)]'
                      : 'text-[#1B1530] dark:text-[#F8F6FF]'
                  }`}
                />
                {badgeCount > 0 && (
                  <span
                    className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#FF4F9A] text-[#1B1530] text-[10px] font-bold tabular-nums flex items-center justify-center leading-none shadow-sm"
                  >
                    {badgeCount > 9 ? '9+' : badgeCount}
                  </span>
                )}
              </motion.span>

              <motion.span
                animate={{
                  opacity: isActive ? 1 : 0.82,
                  y: isActive ? -1 : 2,
                }}
                transition={springTransition}
                className={`text-[10px] font-medium tracking-tight leading-none whitespace-nowrap mt-0.5 ${
                  isActive
                    ? 'text-[#7C4DFF] dark:text-[#2EE6C5] font-semibold'
                    : 'text-[#1B1530] dark:text-[#F8F6FF]'
                }`}
              >
                {labels[id]}
              </motion.span>

              {isActive && (
                <motion.span
                  layoutId="qi-nav-turquoise-detail"
                  transition={springTransition}
                  className="w-3.5 h-[3px] rounded-full bg-[#2EE6C5] mt-1"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
