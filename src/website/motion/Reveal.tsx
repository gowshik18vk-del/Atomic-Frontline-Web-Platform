import React, { useEffect, useRef, useState } from 'react';
import { useMotionPreferences } from './useMotionPreferences';

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

export const Reveal: React.FC<RevealProps> = ({ children, className = '', delayMs = 0 }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const { reducedMotion } = useMotionPreferences();
  const [visible, setVisible] = useState(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  return (
    <div
      ref={ref}
      style={
        reducedMotion
          ? undefined
          : {
              transitionProperty: 'transform, opacity',
              transitionDuration: '560ms',
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
              transitionDelay: `${delayMs}ms`,
              transform: visible ? 'translate3d(0, 0, 0)' : 'translate3d(0, 14px, 0)',
              opacity: visible ? 1 : 0,
            }
      }
      className={className}
    >
      {children}
    </div>
  );
};
