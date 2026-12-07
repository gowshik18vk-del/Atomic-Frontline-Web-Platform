import { useEffect, useState } from 'react';

export interface MotionPreferences {
  reducedMotion: boolean;
  isDesktop: boolean;
}

export function useMotionPreferences(): MotionPreferences {
  const [prefs, setPrefs] = useState<MotionPreferences>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return { reducedMotion: false, isDesktop: true };
    }
    return {
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      isDesktop: window.matchMedia('(min-width: 1024px)').matches,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mqDesktop = window.matchMedia('(min-width: 1024px)');

    const update = () => {
      setPrefs({
        reducedMotion: mqReduce.matches,
        isDesktop: mqDesktop.matches,
      });
    };

    update();
    mqReduce.addEventListener('change', update);
    mqDesktop.addEventListener('change', update);
    return () => {
      mqReduce.removeEventListener('change', update);
      mqDesktop.removeEventListener('change', update);
    };
  }, []);

  return prefs;
}
