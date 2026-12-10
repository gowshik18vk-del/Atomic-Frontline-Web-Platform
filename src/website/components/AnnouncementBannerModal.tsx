import React, { useEffect, useState } from 'react';
import { ArrowRight, CalendarClock, Crosshair, Play, Sparkles, X, Zap } from 'lucide-react';
import { WEEKLY_BANNER_CONFIG } from '../bannerConfig';
import { executeBannerCta, getNextSaturdayIstCountdown } from '../bannerUtils';
import type { RoutePath } from '../types';

interface AnnouncementBannerModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (path: RoutePath) => void;
  onPlayBrowser: () => void;
}

const HIGHLIGHT_ICONS = [Crosshair, Zap, Sparkles];

export const AnnouncementBannerModal: React.FC<AnnouncementBannerModalProps> = ({
  open,
  onClose,
  onNavigate,
  onPlayBrowser,
}) => {
  const [countdown, setCountdown] = useState(() => getNextSaturdayIstCountdown());

  useEffect(() => {
    if (!open) return;
    setCountdown(getNextSaturdayIstCountdown());
    const timer = window.setInterval(() => {
      setCountdown(getNextSaturdayIstCountdown());
    }, 30000);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-[#07080A]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="announcement-banner-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-3xl bg-[#14161A] border border-[#D6A34A]/50 shadow-[0_24px_90px_rgba(0,0,0,0.9)] overflow-hidden af-wipe-in">
        {/* Top Amber Accent Bar */}
        <div className="h-1 w-full bg-gradient-to-r from-[#D6A34A] via-[#F0C46E] to-[#D6A34A]" />

        {/* Subtle Tactical Corner Brackets */}
        <span className="pointer-events-none absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-[#D6A34A]/70 z-20" aria-hidden="true" />
        <span className="pointer-events-none absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-[#D6A34A]/70 z-20" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 w-3 h-3 border-b border-l border-[#D6A34A]/70 z-20" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 w-3 h-3 border-b border-r border-[#D6A34A]/70 z-20" aria-hidden="true" />

        {/* Header Status Strip */}
        <div className="relative z-10 flex items-center justify-between gap-4 px-5 sm:px-7 py-3.5 bg-[#101114] border-b border-[#F3F3F3]/10">
          <div className="flex flex-wrap items-center gap-3">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D6A34A] opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D6A34A]" />
            </span>
            <span className="font-tactical text-xs sm:text-sm font-bold tracking-[0.18em] uppercase text-[#D6A34A]">
              {WEEKLY_BANNER_CONFIG.edition} // {WEEKLY_BANNER_CONFIG.badge}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#181A1E] border border-[#F3F3F3]/10 font-tactical text-[11px] font-semibold uppercase tracking-[0.16em] text-[#EBC06D]">
              <CalendarClock className="w-3.5 h-3.5 text-[#D6A34A]" />
              NEXT DROP: {countdown}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close featured update banner"
              className="p-1.5 text-[#A0A3A8] hover:text-[#F3F3F3] hover:bg-[#1E2128] border border-transparent hover:border-[#F3F3F3]/15 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Visual Hero Header */}
        <div className="relative px-5 sm:px-7 pt-7 pb-6 overflow-hidden border-b border-[#F3F3F3]/10">
          <img
            src={WEEKLY_BANNER_CONFIG.backdropImageUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-25"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101114] via-[#101114]/90 to-[#101114]/65" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#14161A] via-transparent to-transparent" />

          <div className="relative z-10 space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#D6A34A]/15 border border-[#D6A34A]/45 font-tactical text-[11px] font-bold tracking-[0.2em] uppercase text-[#EBC06D]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{WEEKLY_BANNER_CONFIG.updatedAtLabel}</span>
            </div>

            <h2
              id="announcement-banner-title"
              className="font-display text-3xl sm:text-5xl font-extrabold uppercase tracking-[0.03em] leading-[0.92] text-[#F3F3F3]"
            >
              {WEEKLY_BANNER_CONFIG.headline}{' '}
              <span className="text-[#D6A34A]">{WEEKLY_BANNER_CONFIG.accentHeadline}</span>
            </h2>

            <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-[#D7D9DD] border-l-2 border-[#D6A34A]/70 pl-4">
              {WEEKLY_BANNER_CONFIG.summary}
            </p>
          </div>
        </div>

        {/* 3-Card Weekend Spotlight Grid */}
        <div className="px-5 sm:px-7 py-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {WEEKLY_BANNER_CONFIG.highlights.map((item, idx) => {
              const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
              return (
                <div
                  key={item.title}
                  className="bg-[#101114] border border-[#F3F3F3]/12 hover:border-[#D6A34A]/55 transition-colors p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[#D6A34A] font-tactical text-[11px] font-bold tracking-[0.16em] uppercase">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5" />
                        <span>{item.tag}</span>
                      </span>
                    </div>
                    <div className="font-display text-xl font-bold uppercase tracking-wide text-[#F3F3F3]">
                      {item.title}
                    </div>
                    <p className="text-xs leading-relaxed text-[#A0A3A8]">{item.detail}</p>
                  </div>
                  <div className="pt-2 border-t border-[#F3F3F3]/10 font-tactical text-xs font-bold uppercase tracking-[0.18em] text-[#EBC06D]">
                    {item.metric}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#F3F3F3]/10">
            <span className="font-tactical text-xs tracking-[0.14em] uppercase text-[#A0A3A8]">
              {WEEKLY_BANNER_CONFIG.footerNote}
            </span>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  executeBannerCta(
                    WEEKLY_BANNER_CONFIG.secondaryCta,
                    onPlayBrowser,
                    onNavigate,
                    onClose,
                  )
                }
                className="af-btn-secondary px-4 py-2.5 text-sm inline-flex items-center gap-2"
              >
                <span>{WEEKLY_BANNER_CONFIG.secondaryCta.label}</span>
                <ArrowRight className="w-4 h-4 text-[#D6A34A]" />
              </button>
              <button
                type="button"
                onClick={() =>
                  executeBannerCta(
                    WEEKLY_BANNER_CONFIG.primaryCta,
                    onPlayBrowser,
                    onNavigate,
                    onClose,
                  )
                }
                className="af-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{WEEKLY_BANNER_CONFIG.primaryCta.label}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
