import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Crosshair, Download, Play } from 'lucide-react';
import type { BuildsState, RoutePath, SiteContent } from '../types';
import { useMotionPreferences } from './useMotionPreferences';

interface HelmetNarrativeStageProps {
  content: SiteContent;
  builds: BuildsState;
  onNavigate: (path: RoutePath) => void;
  onPlayBrowser: () => void;
  onExploreClick: () => void;
}

interface BriefSlide {
  id: string;
  num: string;
  label: string;
  coord: string;
  headline: string;
  body: string;
  backdrop: string;
  meta: [string, string][];
}

export const HelmetNarrativeStage: React.FC<HelmetNarrativeStageProps> = ({
  content,
  builds,
  onNavigate,
  onPlayBrowser,
  onExploreClick,
}) => {
  const { reducedMotion, isDesktop } = useMotionPreferences();
  const stageRef = useRef<HTMLElement | null>(null);
  const soldierRef = useRef<HTMLDivElement | null>(null);
  const reticleRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const pcBuild = builds.pcInstaller.available ? builds.pcInstaller : builds.pcPortable;
  const heroArt = content.heroImageUrl || '/brand/key-visual.webp';

  const slides: BriefSlide[] = [
    {
      id: 'vanguard',
      num: '01',
      label: 'VANGUARD DEPLOYMENT',
      coord: 'SECTOR 01 // 37.7749°N · ASHFALL',
      headline: 'ATOMIC\nFRONTLINE',
      body: content.tagline,
      backdrop: '/assets/loading-squad.jpg',
      meta: [
        ['Theatre', '2,400m² Ashfall Island'],
        ['Modes', 'Battle Royale · 4v4 Strike Squad'],
      ],
    },
    {
      id: 'warzone',
      num: '02',
      label: 'ASHFALL WARZONE',
      coord: 'ALT 1,200M // C-130 INSERTION',
      headline: '2,400M²\nTHEATRE',
      body: 'Deploy from aerial C-130 insertion across 14 interconnected Ashfall sectors or lock down vertical sightlines inside Dockyard Harbor.',
      backdrop: '/assets/loading-firefight-poster.jpg',
      meta: [
        ['World Scale', '14 Named Sectors'],
        ['Ground', '4x4 MRAP & Recon Buggy'],
      ],
    },
    {
      id: 'arsenal',
      num: '03',
      label: 'PRECISION ARSENAL',
      coord: '60 HZ SIMULATION // GUNSMITH',
      headline: 'ENGINEERED\nBALLISTICS',
      body: '12 firearms tuned with deterministic recoil curves, surface penetration, and 6 live attachment slots from Optics to Suppressors.',
      backdrop: '/assets/loading-squad.jpg',
      meta: [
        ['Firearms', '12 Primary & Sidearms'],
        ['Attachment Slots', '6 Live Gunsmith Nodes'],
      ],
    },
    {
      id: 'deploy',
      num: '04',
      label: 'READY FOR ACTION',
      coord: 'MULTI-PLATFORM // LIVE ACCESS',
      headline: 'JOIN THE\nFRONTLINE',
      body: 'Download the native Windows (.exe) or Android (.apk) build, or authenticate to drop straight into the WebGL2 browser client.',
      backdrop: '/assets/loading-firefight-poster.jpg',
      meta: [
        ['Windows PC', pcBuild.available ? `v${pcBuild.version} · ${pcBuild.sizeLabel}` : 'Installer & Portable'],
        ['Android APK', builds.android.available ? `v${builds.android.version} · ${builds.android.sizeLabel}` : 'Mobile Package'],
      ],
    },
  ];

  // Auto-advance operational dossier unless user pauses or prefers reduced motion
  useEffect(() => {
    if (reducedMotion || paused) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [reducedMotion, paused, slides.length]);

  // Subtle GPU depth separation on natural scroll out (NO sticky scroll lock)
  useEffect(() => {
    if (!isDesktop || reducedMotion) return;
    const stage = stageRef.current;
    if (!stage) return;

    let visible = true;
    let rafId = 0;

    const applyDepth = () => {
      rafId = 0;
      const rect = stage.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
      if (soldierRef.current) {
        const y = progress * -24;
        const s = 1 + progress * 0.04;
        soldierRef.current.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
      }
      if (reticleRef.current) {
        const rx = progress * 18;
        const ry = progress * -12;
        reticleRef.current.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
      }
    };

    const schedule = () => {
      if (visible && !rafId) rafId = requestAnimationFrame(applyDepth);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        if (visible) schedule();
      },
      { threshold: 0 },
    );
    observer.observe(stage);

    applyDepth();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [isDesktop, reducedMotion]);

  const current = slides[activeIdx];

  return (
    <section
      ref={stageRef}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative min-h-[92svh] lg:h-[94svh] lg:min-h-[680px] lg:max-h-[920px] overflow-hidden flex items-center bg-[#101114]"
    >
      {/* LAYER 1: Ambient Scene Art + Tactical Grid */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        {slides.map((sl, idx) => (
          <img
            key={sl.id}
            src={sl.backdrop}
            alt=""
            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-700"
            style={{ opacity: idx === activeIdx ? 0.2 : 0 }}
          />
        ))}
        <div className="absolute inset-0 af-tactical-grid opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#101114] via-[#101114]/78 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101114] via-transparent to-[#101114]/65" />
      </div>

      {/* LAYER 2: Restrained Single Telemetry Scan Sweep (Desktop motion only) */}
      {isDesktop && !reducedMotion && (
        <div
          aria-hidden="true"
          className="af-scan-sweep pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#D6A34A]/50 to-transparent z-10"
        />
      )}

      {/* LAYER 3: Geometric Azimuth Reticle & Crosshair Telemetry (Behind Helmet Operative) */}
      <div
        ref={reticleRef}
        aria-hidden="true"
        className="pointer-events-none absolute right-[2%] lg:right-[6%] top-1/2 -translate-y-1/2 w-[360px] h-[360px] lg:w-[620px] lg:h-[620px] opacity-25 will-change-transform select-none"
      >
        <svg viewBox="0 0 400 400" className="w-full h-full overflow-visible">
          <g className="origin-center af-azimuth-spin">
            <circle cx="200" cy="200" r="186" fill="none" stroke="#F3F3F3" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="3 9" />
            <circle cx="200" cy="200" r="154" fill="none" stroke="#D6A34A" strokeOpacity="0.32" strokeWidth="1" strokeDasharray="44 18 8 18" />
          </g>
          <g className="origin-center af-azimuth-counter">
            <circle cx="200" cy="200" r="118" fill="none" stroke="#F3F3F3" strokeOpacity="0.12" strokeWidth="1" strokeDasharray="2 14" />
            <line x1="200" y1="8" x2="200" y2="28" stroke="#D6A34A" strokeOpacity="0.65" strokeWidth="1.5" />
            <line x1="200" y1="372" x2="200" y2="392" stroke="#D6A34A" strokeOpacity="0.65" strokeWidth="1.5" />
            <line x1="8" y1="200" x2="28" y2="200" stroke="#D6A34A" strokeOpacity="0.65" strokeWidth="1.5" />
            <line x1="372" y1="200" x2="392" y2="200" stroke="#D6A34A" strokeOpacity="0.65" strokeWidth="1.5" />
          </g>
          <line x1="168" y1="200" x2="188" y2="200" stroke="#D6A34A" strokeOpacity="0.45" strokeWidth="1" />
          <line x1="212" y1="200" x2="232" y2="200" stroke="#D6A34A" strokeOpacity="0.45" strokeWidth="1" />
          <line x1="200" y1="168" x2="200" y2="188" stroke="#D6A34A" strokeOpacity="0.45" strokeWidth="1" />
          <line x1="200" y1="212" x2="200" y2="232" stroke="#D6A34A" strokeOpacity="0.45" strokeWidth="1" />
        </svg>
      </div>

      {/* LAYER 4: Helmet Operative Key Visual (Right Anchor — Unobstructed Left Editorial Zone) */}
      <div
        ref={soldierRef}
        className="pointer-events-none absolute right-0 top-0 h-full w-full lg:w-[60%] will-change-transform select-none"
        aria-hidden="true"
      >
        <img
          src={heroArt}
          alt="Atomic Frontline armored helmet operative"
          fetchPriority="high"
          className="w-full h-full object-cover object-[60%_26%] opacity-45 sm:opacity-65 lg:opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#101114] via-[#101114]/45 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-[#101114] to-transparent" />
      </div>

      {/* LAYER 5: Tactical Telemetry Readout & Interactive Brief Switcher */}
      <div className="relative z-20 mx-auto max-w-7xl w-full px-5 sm:px-8 pt-24 pb-16">
        <div className="max-w-xl">
          {/* Interactive Operational Selector */}
          <div className="flex flex-wrap items-center gap-3 mb-6" role="tablist" aria-label="Mission telemetry briefs">
            {slides.map((sl, idx) => {
              const isActive = idx === activeIdx;
              return (
                <button
                  key={sl.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveIdx(idx)}
                  className="group relative pb-2 text-left focus:outline-none"
                >
                  <span
                    className={`font-tactical text-xs tracking-[0.2em] uppercase transition-colors ${
                      isActive ? 'text-[#D6A34A] font-bold' : 'text-[#A0A3A8]/70 group-hover:text-[#F3F3F3]'
                    }`}
                  >
                    {sl.num}
                    <span className="hidden sm:inline"> // {sl.id}</span>
                  </span>
                  <span className="block mt-1.5 h-[2px] w-10 sm:w-20 bg-[#F3F3F3]/15 overflow-hidden">
                    {isActive && (
                      <span
                        key={`${sl.id}-${paused ? 'p' : 'r'}`}
                        className={`block h-full w-full bg-[#D6A34A] ${
                          !paused && !reducedMotion ? 'af-ticker-fill' : ''
                        }`}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Animated Wipe Typography Block */}
          <div key={current.id} className="af-wipe-in space-y-5">
            <div className="inline-flex items-center gap-2 font-tactical text-xs font-semibold tracking-[0.24em] text-[#D6A34A] uppercase">
              <Crosshair className="w-3.5 h-3.5" />
              <span>{current.coord}</span>
            </div>

            {activeIdx === 0 ? (
              <h1 className="font-display font-bold uppercase leading-[0.86] text-[15vw] sm:text-[6.8rem] xl:text-[8.6rem] tracking-[0.01em] text-[#F3F3F3] whitespace-pre-line">
                {current.headline}
              </h1>
            ) : (
              <h2 className="font-display font-bold uppercase leading-[0.88] text-6xl sm:text-7xl xl:text-8xl tracking-[0.01em] text-[#F3F3F3] whitespace-pre-line">
                {current.headline}
              </h2>
            )}

            <p className="text-base sm:text-lg text-[#F3F3F3]/85 leading-relaxed max-w-md">{current.body}</p>

            <dl className="grid grid-cols-2 gap-6 pt-3 border-t border-[#F3F3F3]/15 max-w-md">
              {current.meta.map(([k, v]) => (
                <div key={k}>
                  <dt className="font-tactical text-[11px] tracking-[0.2em] uppercase text-[#A0A3A8]">{k}</dt>
                  <dd className="font-display text-xl font-bold text-[#F3F3F3] mt-0.5">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Persistent Unobstructed CTA Bar */}
          <div className="mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/download')}
              className="af-btn-primary h-12 px-7 sm:px-8 text-base sm:text-lg inline-flex items-center gap-2.5"
            >
              <Download className="w-4 h-4" />
              DOWNLOAD GAME
            </button>

            <button
              type="button"
              onClick={onPlayBrowser}
              className="af-btn-secondary h-12 px-6 sm:px-7 text-base sm:text-lg inline-flex items-center gap-2"
            >
              <Play className="w-4 h-4 fill-current text-[#D6A34A]" />
              PLAY IN BROWSER
            </button>

            <button
              type="button"
              onClick={onExploreClick}
              className="h-12 px-3 font-display font-bold uppercase tracking-wider text-base sm:text-lg text-[#D6A34A] hover:text-[#e6b55c] inline-flex items-center gap-2 transition-colors"
            >
              EXPLORE THE GAME
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Scroll Cue */}
      <button
        type="button"
        onClick={onExploreClick}
        className="hidden sm:inline-flex items-center gap-2 absolute bottom-6 left-8 z-20 font-tactical text-[11px] tracking-[0.24em] uppercase text-[#A0A3A8] hover:text-[#D6A34A] transition-colors"
      >
        <ArrowDown className="w-3.5 h-3.5 text-[#D6A34A] af-scroll-tick" />
        <span>SCROLL TO BRIEFING</span>
      </button>
    </section>
  );
};
