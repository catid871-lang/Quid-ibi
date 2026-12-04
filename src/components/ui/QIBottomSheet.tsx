import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { QIIconButton } from './QIIconButton';

export interface QIBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  reduceMotion?: boolean;
}

export const QIBottomSheet: React.FC<QIBottomSheetProps> = ({
  open,
  onClose,
  title,
  children,
  reduceMotion = false,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end md:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1B1530]/55 backdrop-blur-sm"
          />
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 64 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 64 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="relative z-10 w-full max-w-lg rounded-t-3xl md:rounded-3xl bg-[#F8F6FF] dark:bg-[#1B1530] border-t md:border border-[#1B1530]/10 dark:border-[#ECE8F8]/15 px-5 pt-3 pb-7 shadow-[0_-16px_48px_rgba(27,21,48,0.3)] max-h-[85vh] overflow-y-auto"
          >
            <div className="w-10 h-1.5 rounded-full bg-[#1B1530]/15 dark:bg-[#ECE8F8]/20 mx-auto mb-3 md:hidden" />
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-lg font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                {title}
              </h2>
              <QIIconButton label="Fermer" variant="surface" size="sm" onClick={onClose}>
                <X className="w-4 h-4" />
              </QIIconButton>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
