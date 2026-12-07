import React, { useEffect, useRef } from 'react';
import { useMotionPreferences } from './useMotionPreferences';

export const ScrollTelemetryBar: React.FC = () => {
  const { reducedMotion } = useMotionPreferences();
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const el = barRef.current;
      if (!el) return;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const frac = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      el.style.transform = `scaleX(${frac.toFixed(4)})`;
    };

    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [reducedMotion]);

  if (reducedMotion) return null;

  return (
    <div
      className="fixed top-0 inset-x-0 z-50 h-[2px] pointer-events-none bg-transparent"
      aria-hidden="true"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-[#D6A34A] will-change-transform"
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  );
};
