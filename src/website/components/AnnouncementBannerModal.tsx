import React, { useEffect } from 'react';
import { CalendarClock, Megaphone, PauseCircle, Rocket, X, ArrowRight } from 'lucide-react';

interface AnnouncementBannerModalProps {
  open: boolean;
  onClose: () => void;
  onViewUpdates?: () => void;
}

export const AnnouncementBannerModal: React.FC<AnnouncementBannerModalProps> = ({
  open,
  onClose,
  onViewUpdates,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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
      <div className="relative w-full max-w-2xl bg-[#14161A] border border-[#D6A34A]/45 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden af-wipe-in">
        {/* Top Amber Accent Bar */}
        <div className="h-1 w-full bg-gradient-to-r from-[#D6A34A] via-[#F0C46E] to-[#D6A34A]" />

        {/* Subtle Tactical Corner Brackets */}
        <span className="pointer-events-none absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-[#D6A34A]/70" aria-hidden="true" />
        <span className="pointer-events-none absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-[#D6A34A]/70" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 w-3 h-3 border-b border-l border-[#D6A34A]/70" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 w-3 h-3 border-b border-r border-[#D6A34A]/70" aria-hidden="true" />

        {/* Header Status Strip */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-7 py-3.5 bg-[#101114] border-b border-[#F3F3F3]/10">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D6A34A] opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D6A34A]" />
            </span>
            <span className="font-tactical text-xs sm:text-sm font-bold tracking-[0.18em] uppercase text-[#D6A34A]">
              IMPORTANT NEWS // OFFICIAL DEVELOPMENT NOTICE
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close announcement banner"
            className="p-1.5 text-[#A0A3A8] hover:text-[#F3F3F3] hover:bg-[#1E2128] border border-transparent hover:border-[#F3F3F3]/15 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Content */}
        <div className="px-5 sm:px-7 py-6 sm:py-7 space-y-6">
          <div className="flex items-start gap-4">
            <div className="hidden sm:flex shrink-0 w-11 h-11 items-center justify-center bg-[#D6A34A]/12 border border-[#D6A34A]/40 text-[#D6A34A]">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="space-y-2">
              <div className="font-tactical text-xs font-semibold tracking-[0.2em] uppercase text-[#A0A3A8]">
                ATOMIC FRONTLINE · PRODUCTION STATUS
              </div>
              <h2
                id="announcement-banner-title"
                className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-[0.04em] leading-[0.95] text-[#F3F3F3]"
              >
                DEVELOPMENT PAUSED FOR EXAMS — <span className="text-[#D6A34A]">HUGE UPDATE MARCH 10</span>
              </h2>
            </div>
          </div>

          <div className="space-y-3 text-sm sm:text-base leading-relaxed text-[#D7D9DD] border-l-2 border-[#D6A34A]/70 pl-4">
            <p>
              To all Atomic Frontline players and supporters: active development of{' '}
              <span className="text-[#F3F3F3] font-semibold">Atomic Frontline</span> has been
              temporarily paused due to upcoming <span className="text-[#F3F3F3] font-semibold">exams</span>.
            </p>
            <p>
              Development will officially resume right after{' '}
              <span className="text-[#D6A34A] font-semibold">March 9</span>, and a{' '}
              <span className="text-[#D6A34A] font-semibold">huge update</span> is scheduled to launch on{' '}
              <span className="text-[#F3F3F3] font-semibold">March 10</span>.
            </p>
            <p className="text-[#A0A3A8]">
              Thank you for standing by over the coming months. Stay tuned — the next deployment will be worth the wait.
            </p>
          </div>

          {/* 3-Phase Roadmap Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[#101114] border border-[#F3F3F3]/10 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-[#A0A3A8] font-tactical text-xs font-bold tracking-[0.14em] uppercase">
                <PauseCircle className="w-3.5 h-3.5 text-[#D6A34A]" />
                <span>CURRENT STATUS</span>
              </div>
              <div className="font-display text-xl font-bold uppercase tracking-wide text-[#F3F3F3]">
                PAUSED (EXAMS)
              </div>
              <div className="text-xs text-[#A0A3A8]">Development on temporary hold</div>
            </div>

            <div className="bg-[#101114] border border-[#F3F3F3]/10 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-[#A0A3A8] font-tactical text-xs font-bold tracking-[0.14em] uppercase">
                <CalendarClock className="w-3.5 h-3.5 text-[#D6A34A]" />
                <span>AFTER MARCH 9</span>
              </div>
              <div className="font-display text-xl font-bold uppercase tracking-wide text-[#F3F3F3]">
                DEV RESUMES
              </div>
              <div className="text-xs text-[#A0A3A8]">Full production restarts</div>
            </div>

            <div className="bg-[#181A1E] border border-[#D6A34A]/50 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-[#D6A34A] font-tactical text-xs font-bold tracking-[0.14em] uppercase">
                <Rocket className="w-3.5 h-3.5" />
                <span>MARCH 10</span>
              </div>
              <div className="font-display text-xl font-bold uppercase tracking-wide text-[#D6A34A]">
                HUGE UPDATE
              </div>
              <div className="text-xs text-[#D7D9DD]">Major release waiting for you</div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#F3F3F3]/10">
            <span className="font-tactical text-xs tracking-[0.14em] uppercase text-[#A0A3A8]">
              STAY TUNED · WAIT SEVERAL MONTHS FOR DEPLOYMENT
            </span>

            <div className="flex flex-wrap items-center gap-3">
              {onViewUpdates && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewUpdates();
                  }}
                  className="af-btn-secondary px-4 py-2.5 text-sm inline-flex items-center gap-2"
                >
                  UPDATES
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="af-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
              >
                STAY TUNED · CONTINUE
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
