import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { QIIconButton } from './QIIconButton';

export interface QIModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  reduceMotion?: boolean;
}

export const QIModal: React.FC<QIModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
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
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1B1530]/60 backdrop-blur-sm"
          />
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="relative z-10 w-full max-w-md rounded-3xl bg-[#F8F6FF] dark:bg-[#1B1530] border border-[#1B1530]/10 dark:border-[#ECE8F8]/15 p-6 shadow-[0_24px_60px_rgba(27,21,48,0.35)]"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65 mt-0.5">
                    {subtitle}
                  </p>
                )}
              </div>
              <QIIconButton label="Fermer la fenêtre" variant="surface" size="sm" onClick={onClose}>
                <X className="w-4 h-4" />
              </QIIconButton>
            </div>
            <div>{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
