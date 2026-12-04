import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Info, AlertCircle } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'success' | 'info' | 'warning';
}

export interface QIToastProps {
  toast: ToastItem | null;
  reduceMotion?: boolean;
}

export const QIToast: React.FC<QIToastProps> = ({ toast, reduceMotion = false }) => {
  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] pointer-events-none px-4 w-full max-w-sm flex justify-center"
      aria-live="polite"
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#1B1530] text-[#F8F6FF] dark:bg-[#F8F6FF] dark:text-[#1B1530] shadow-[0_12px_30px_rgba(27,21,48,0.28)] border border-[#7C4DFF]/30 text-xs font-medium"
          >
            {toast.tone === 'warning' ? (
              <AlertCircle className="w-4 h-4 text-[#FF4F9A] shrink-0" />
            ) : toast.tone === 'info' ? (
              <Info className="w-4 h-4 text-[#7C4DFF] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#2EE6C5] shrink-0" />
            )}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
