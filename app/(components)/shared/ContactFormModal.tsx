"use client";

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import LeadInterestForm from '@/app/(components)/shared/LeadInterestForm';

interface ContactFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  source?: string;
  sbaQuestion?: string;
}

export default function ContactFormModal({ isOpen, onClose, source, sbaQuestion }: ContactFormModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!isOpen || !node) return;
    const previous = document.body.style.overflow;
    node.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      node.close();
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <dialog
          ref={dialog}
          aria-label="Funding interest form"
          onCancel={onClose}
          className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-center justify-center bg-transparent p-2 backdrop:bg-black/60 backdrop:backdrop-blur-sm open:flex sm:p-3"
          onClick={handleBackdropClick}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.2 }}
            className="relative max-h-[calc(100dvh-1rem)] w-full max-w-6xl overflow-hidden rounded-2xl bg-white shadow-2xl sm:max-h-[calc(100dvh-1.5rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              onClick={onClose}
              className="absolute top-4 right-4 z-10 p-2 rounded-full bg-gray-100 hover:bg-gray-200 transition-colors group"
              aria-label="Close modal"
            >
              <X className="w-5 h-5 text-gray-600 group-hover:text-gray-900" />
            </button>

            <div className="custom-scrollbar max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-h-[calc(100dvh-1.5rem)]">
              <LeadInterestForm variant="modal" source={source} sbaQuestion={sbaQuestion} />
            </div>
          </motion.div>
        </dialog>
      )}
    </AnimatePresence>
  );
}
