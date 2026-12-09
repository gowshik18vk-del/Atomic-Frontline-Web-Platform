import React, { useEffect, useState } from 'react';

export const ScrollTelemetryBar: React.FC = () => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      setProgress(Math.min(1, Math.max(0, window.scrollY / max)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed top-20 inset-x-0 z-40 h-[2px] bg-[#F3F3F3]/5 pointer-events-none"
    >
      <div
        className="h-full bg-gradient-to-r from-[#D6A34A] via-[#EBC06D] to-[#D6A34A] transition-[width] duration-75"
        style={{ width: `${Math.round(progress * 1000) / 10}%` }}
      />
    </div>
  );
};
