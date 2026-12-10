import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { GalleryItem } from '../types';
import { useModalA11y } from './useModalA11y';

interface MediaLightboxProps {
  items: GalleryItem[];
  activeIndex: number | null;
  onClose: () => void;
  onChangeIndex: (index: number) => void;
}

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  items,
  activeIndex,
  onClose,
  onChangeIndex,
}) => {
  const item = activeIndex !== null ? items[activeIndex] : null;
  const containerRef = useRef<HTMLDivElement>(null);
  useModalA11y(containerRef, activeIndex !== null, onClose);

  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') onChangeIndex((activeIndex + 1) % items.length);
      if (e.key === 'ArrowLeft') onChangeIndex((activeIndex - 1 + items.length) % items.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, items.length, onChangeIndex, onClose]);

  if (!item || activeIndex === null) return null;

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between p-4 sm:p-8 focus:outline-none"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex items-center justify-between gap-4 border-b border-[#F3F3F3]/10 pb-4">
        <div className="min-w-0">
          <p className="font-tactical text-xs tracking-[0.2em] text-[#D6A34A] uppercase">
            {item.category} {item.isPromo ? '// PROMOTIONAL ASSET' : ''}
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-bold tracking-wider uppercase text-[#F3F3F3] truncate">
            {item.title}
          </h3>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-tactical text-xs tracking-widest text-[#A0A3A8]">
            {activeIndex + 1} / {items.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-2 border border-[#F3F3F3]/20 text-[#F3F3F3] hover:border-[#D6A34A] hover:text-[#D6A34A] transition-colors"
            aria-label="Close media viewer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 flex items-center justify-center my-4 min-h-0">
        {items.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((activeIndex - 1 + items.length) % items.length)}
            className="hidden sm:flex items-center justify-center w-11 h-11 border border-[#F3F3F3]/20 bg-[#101114]/80 text-[#F3F3F3] hover:border-[#D6A34A] hover:text-[#D6A34A] transition-colors mr-4 shrink-0"
            aria-label="Previous media item"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <div className="max-w-6xl w-full max-h-[75vh] flex items-center justify-center bg-[#101114] border border-[#F3F3F3]/10 overflow-hidden">
          {item.type === 'video' ? (
            <video
              key={item.url}
              src={item.url}
              poster={item.thumbnailUrl}
              controls
              autoPlay
              playsInline
              className="w-full max-h-[75vh] object-contain"
            />
          ) : (
            <img
              src={item.url}
              alt={item.title}
              className="w-full max-h-[75vh] object-contain"
            />
          )}
        </div>

        {items.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((activeIndex + 1) % items.length)}
            className="hidden sm:flex items-center justify-center w-11 h-11 border border-[#F3F3F3]/20 bg-[#101114]/80 text-[#F3F3F3] hover:border-[#D6A34A] hover:text-[#D6A34A] transition-colors ml-4 shrink-0"
            aria-label="Next media item"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#F3F3F3]/10 pt-3">
        <p className="text-sm text-[#A0A3A8]">{item.caption || 'Official Atomic Frontline media archive.'}</p>
        {items.length > 1 && (
          <div className="flex sm:hidden items-center gap-3">
            <button
              type="button"
              onClick={() => onChangeIndex((activeIndex - 1 + items.length) % items.length)}
              className="af-btn-secondary flex-1 py-2 text-xs"
            >
              PREVIOUS
            </button>
            <button
              type="button"
              onClick={() => onChangeIndex((activeIndex + 1) % items.length)}
              className="af-btn-secondary flex-1 py-2 text-xs"
            >
              NEXT
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
