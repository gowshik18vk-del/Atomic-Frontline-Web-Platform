import React, { useEffect, useState } from 'react';
import { ArrowRight, Clock, Play, Sparkles, X } from 'lucide-react';
import { WEEKLY_BANNER_CONFIG } from '../bannerConfig';
import { executeBannerCta, getNextSaturdayIstCountdown } from '../bannerUtils';
import { useMotionPreferences } from '../motion/useMotionPreferences';
import type { RoutePath } from '../types';

interface WeeklyEngagementBannerProps {
  visible: boolean;
  onDismiss: () => void;
  onOpenBriefing: () => void;
  onPlayBrowser: () => void;
  onNavigate: (path: RoutePath) => void;
}

export const WeeklyEngagementBanner: React.FC<WeeklyEngagementBannerProps> = ({
  visible,
  onDismiss,
  onOpenBriefing,
  onPlayBrowser,
  onNavigate,
}) => {
  const { reducedMotion } = useMotionPreferences();
  const [tickerIndex, setTickerIndex] = useState(0);
  const [countdown, setCountdown] = useState(() => getNextSaturdayIstCountdown());

  const tickerItems = WEEKLY_BANNER_CONFIG.tickerItems;

  useEffect(() => {
    const countdownTimer = window.setInterval(() => {
      setCountdown(getNextSaturdayIstCountdown());
    }, 30000);
    return () => window.clearInterval(countdownTimer);
  }, []);

  useEffect(() => {
    if (reducedMotion || tickerItems.length <= 1) return;
    const rotateTimer = window.setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % tickerItems.length);
    }, 4500);
    return () => window.clearInterval(rotateTimer);
  }, [reducedMotion, tickerItems.length]);

  if (!visible) return null;

  const activeTicker = tickerItems[tickerIndex] ?? WEEKLY_BANNER_CONFIG.summary;

  return (
    <aside
      aria-label="Weekly Saturday evening featured update banner"
      className="relative z-30 pt-20 bg-[#0C0D10] border-b border-[#D6A34A]/35"
    >
      <div className="relative overflow-hidden bg-gradient-to-r from-[#14171E] via-[#1B1813] to-[#14171E]">
        <div
          className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#D6A34A] to-transparent"
          aria-hidden="true"
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Live Beacon + Edition + Rotating Highlight */}
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onOpenBriefing}
              className="inline-flex items-center gap-2 px-2.5 py-2 sm:py-1 bg-[#D6A34A]/15 border border-[#D6A34A]/50 hover:border-[#EBC06D] text-[#EBC06D] font-tactical text-[11px] font-bold uppercase tracking-[0.18em] shrink-0 transition-colors"
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D6A34A] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#D6A34A]" />
              </span>
              <Sparkles className="w-3 h-3" />
              <span>{WEEKLY_BANNER_CONFIG.edition}</span>
            </button>

            <button
              type="button"
              onClick={onOpenBriefing}
              className="text-left min-w-0 group flex items-center gap-2"
            >
              <span className="font-display text-base sm:text-lg font-bold uppercase tracking-[0.04em] text-[#F3F3F3] group-hover:text-[#EBC06D] transition-colors truncate">
                {WEEKLY_BANNER_CONFIG.headline}{' '}
                <span className="text-[#D6A34A]">{WEEKLY_BANNER_CONFIG.accentHeadline}</span>
              </span>
            </button>

            <span className="hidden xl:inline-block h-3.5 w-px bg-[#F3F3F3]/15" aria-hidden="true" />

            <span
              key={tickerIndex}
              className="hidden xl:inline-block font-tactical text-xs font-medium tracking-[0.12em] uppercase text-[#D0D3D8] truncate max-w-md af-wipe-in"
            >
              {activeTicker}
            </span>
          </div>

          {/* Right: Next Drop Countdown + Engaging CTAs + Dismiss */}
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
            <div
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0C0D10]/80 border border-[#F3F3F3]/12 font-tactical text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A0A3A8]"
              title="Next automated banner refresh: Saturday 6:00 PM IST"
            >
              <Clock className="w-3 h-3 text-[#D6A34A]" />
              <span>NEXT DROP:</span>
              <span className="text-[#F3F3F3]">{countdown}</span>
            </div>

            <button
              type="button"
              onClick={onOpenBriefing}
              className="af-btn-secondary h-10 sm:h-8 px-3.5 text-xs hidden sm:inline-flex items-center gap-1.5"
            >
              <span>BRIEFING</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#D6A34A]" />
            </button>

            <button
              type="button"
              onClick={() =>
                executeBannerCta(WEEKLY_BANNER_CONFIG.primaryCta, onPlayBrowser, onNavigate)
              }
              className="af-btn-primary h-10 sm:h-8 px-4 text-xs inline-flex items-center gap-1.5"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{WEEKLY_BANNER_CONFIG.primaryCta.label}</span>
            </button>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss featured weekend banner"
              className="p-2.5 sm:p-1.5 text-[#A0A3A8] hover:text-[#F3F3F3] hover:bg-[#1E2128] border border-transparent hover:border-[#F3F3F3]/15 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
