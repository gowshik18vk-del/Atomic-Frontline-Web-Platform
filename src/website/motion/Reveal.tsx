import React, { useEffect, useRef, useState } from 'react';
import { useMotionPreferences } from './useMotionPreferences';

export type RevealVariant = 'rise' | 'wipe' | 'slide-left' | 'slide-right' | 'scale-in';

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  variant?: RevealVariant;
}

export const Reveal: React.FC<RevealProps> = ({
  children,
  className = '',
  delayMs = 0,
  variant = 'rise',
}) => {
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
      { threshold: 0.1, rootMargin: '0px 0px -36px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  const hiddenStyles: Record<RevealVariant, React.CSSProperties> = {
    rise: { transform: 'translate3d(0, 18px, 0)', opacity: 0 },
    wipe: { transform: 'translate3d(-12px, 0, 0)', clipPath: 'inset(0 16% 0 0)', opacity: 0 },
    'slide-left': { transform: 'translate3d(24px, 0, 0)', opacity: 0 },
    'slide-right': { transform: 'translate3d(-24px, 0, 0)', opacity: 0 },
    'scale-in': { transform: 'scale(0.975)', opacity: 0 },
  };

  const visibleStyles: Record<RevealVariant, React.CSSProperties> = {
    rise: { transform: 'translate3d(0, 0, 0)', opacity: 1 },
    wipe: { transform: 'translate3d(0, 0, 0)', clipPath: 'inset(0 0 0 0)', opacity: 1 },
    'slide-left': { transform: 'translate3d(0, 0, 0)', opacity: 1 },
    'slide-right': { transform: 'translate3d(0, 0, 0)', opacity: 1 },
    'scale-in': { transform: 'scale(1)', opacity: 1 },
  };

  return (
    <div
      ref={ref}
      style={
        reducedMotion
          ? undefined
          : {
              transitionProperty: 'transform, opacity, clip-path',
              transitionDuration: '620ms',
              transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
              transitionDelay: `${delayMs}ms`,
              ...(visible ? visibleStyles[variant] : hiddenStyles[variant]),
            }
      }
      className={className}
    >
      {children}
    </div>
  );
};
