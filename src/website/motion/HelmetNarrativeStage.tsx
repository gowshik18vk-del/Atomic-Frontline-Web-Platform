import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Download, Play } from 'lucide-react';
import type { BuildsState, RoutePath, SiteContent } from '../types';
import { useMotionPreferences } from './useMotionPreferences';

interface HelmetNarrativeStageProps {
  content: SiteContent;
  builds: BuildsState;
  onNavigate: (path: RoutePath) => void;
  onPlayBrowser: () => void;
  onExploreClick: () => void;
}

interface Chapter {
  id: string;
  num: string;
  label: string;
  headline: string;
  body: string;
  backdrop?: string;
  meta?: [string, string][];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export const HelmetNarrativeStage: React.FC<HelmetNarrativeStageProps> = ({
  content,
  builds,
  onNavigate,
  onPlayBrowser,
  onExploreClick,
}) => {
  const { reducedMotion, isDesktop } = useMotionPreferences();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bgRef = useRef<HTMLDivElement | null>(null);
  const charRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const [activeChapter, setActiveChapter] = useState(0);

  const pcBuild = builds.pcInstaller.available ? builds.pcInstaller : builds.pcPortable;
  const heroArt = content.heroImageUrl || '/brand/key-visual.webp';

  const chapters: Chapter[] = [
    {
      id: 'hero',
      num: '01',
      label: 'VANGUARD DEPLOYMENT',
      headline: 'ATOMIC\nFRONTLINE',
      body: content.tagline,
    },
    {
      id: 'warzone',
      num: '02',
      label: 'ASHFALL WARZONE',
      headline: '2,400M²\nTHEATRE',
      body: 'Insert via C-130 across 14 interconnected sectors of Ashfall Island or contest tight industrial sightlines inside Dockyard Harbor.',
      backdrop: '/assets/loading-squad.jpg',
      meta: [
        ['World Scale', '2,400m × 2,400m'],
        ['Active Modes', 'Battle Royale · 4v4 Strike Squad'],
      ],
    },
    {
      id: 'ballistics',
      num: '03',
      label: 'PRECISION ARSENAL',
      headline: 'ENGINEERED\nBALLISTICS',
      body: '12 firearms with muzzle velocity, surface penetration, deterministic recoil curves, and 6-slot Gunsmith tuning.',
      backdrop: '/assets/loading-firefight-poster.jpg',
      meta: [
        ['Simulation', '60 Hz Ballistics & Vehicles'],
        ['Gunsmith', 'Optic · Muzzle · Barrel · Grip · Mag · Laser'],
      ],
    },
    {
      id: 'deploy',
      num: '04',
      label: 'READY FOR ACTION',
      headline: 'JOIN THE\nFRONTLINE',
      body: 'Download the native Windows (.exe) or Android (.apk) client, or authenticate to launch immediately in WebGL2.',
      backdrop: '/assets/loading-squad.jpg',
      meta: [
        ['Windows PC', pcBuild.available ? `v${pcBuild.version} · ${pcBuild.sizeLabel}` : 'Coming soon'],
        ['Android APK', builds.android.available ? `v${builds.android.version} · ${builds.android.sizeLabel}` : 'Coming soon'],
      ],
    },
  ];

  // Scroll-pinned GPU transform choreography (Desktop + motion allowed only)
  useEffect(() => {
    if (!isDesktop || reducedMotion) return;
    const container = containerRef.current;
    if (!container) return;

    let visible = true;
    let rafId = 0;
    let currentChapterIdx = 0;

    const applyTransforms = () => {
      rafId = 0;
      const rect = container.getBoundingClientRect();
      const scrollable = Math.max(1, container.offsetHeight - window.innerHeight);
      const p = clamp01(-rect.top / scrollable);

      // Compute chapter (0..3)
      const nextIdx = p < 0.24 ? 0 : p < 0.54 ? 1 : p < 0.8 ? 2 : 3;
      if (nextIdx !== currentChapterIdx) {
        currentChapterIdx = nextIdx;
        setActiveChapter(nextIdx);
      }

      // Keyframed character motion across 4 scroll chapters (translate3d + scale + transform-origin)
      let tx = 0;
      let ty = 0;
      let scale = 1.03;
      let origin = '60% 30%';
      if (p < 0.33) {
        const t = p / 0.33;
        tx = lerp(0, -3.5, t);
        ty = lerp(0, -1.5, t);
        scale = lerp(1.03, 0.94, t);
        origin = '60% 30%';
      } else if (p < 0.68) {
        const t = (p - 0.33) / 0.35;
        tx = lerp(-3.5, 2.5, t);
        ty = lerp(-1.5, 1.5, t);
        scale = lerp(0.94, 1.1, t);
        origin = '65% 36%';
      } else {
        const t = (p - 0.68) / 0.32;
        tx = lerp(2.5, 0, t);
        ty = lerp(1.5, -0.5, t);
        scale = lerp(1.1, 0.99, t);
        origin = '58% 30%';
      }

      if (charRef.current) {
        charRef.current.style.transformOrigin = origin;
        charRef.current.style.transform = `translate3d(${tx.toFixed(2)}%, ${ty.toFixed(2)}%, 0) scale(${scale.toFixed(4)})`;
      }

      // Layered background depth parallax (slower layer behind character)
      if (bgRef.current) {
        const bgY = lerp(2, -6, p);
        const bgScale = lerp(1.08, 1.01, p);
        bgRef.current.style.transform = `translate3d(0, ${bgY.toFixed(2)}%, 0) scale(${bgScale.toFixed(4)})`;
      }

      // Subtle atmospheric visor rim depth shift
      if (glowRef.current) {
        const gx = lerp(0, -6, p);
        const op = lerp(0.22, 0.36, Math.sin(p * Math.PI));
        glowRef.current.style.transform = `translate3d(${gx.toFixed(2)}%, 0, 0)`;
        glowRef.current.style.opacity = op.toFixed(3);
      }
    };

    const scheduleFrame = () => {
      if (!visible || rafId) return;
      rafId = requestAnimationFrame(applyTransforms);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        if (visible) scheduleFrame();
      },
      { threshold: 0 },
    );
    observer.observe(container);

    applyTransforms();
    window.addEventListener('scroll', scheduleFrame, { passive: true });
    window.addEventListener('resize', scheduleFrame, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('scroll', scheduleFrame);
      window.removeEventListener('resize', scheduleFrame);
    };
  }, [isDesktop, reducedMotion]);

  const jumpToChapter = (idx: number) => {
    const container = containerRef.current;
    if (!container) return;
    const scrollable = Math.max(0, container.offsetHeight - window.innerHeight);
    const targetFrac = [0, 0.35, 0.66, 0.96][idx] ?? 0;
    const top = container.offsetTop + scrollable * targetFrac;
    window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
  };

  // Simplified mobile / reduced-motion presentation
  if (!isDesktop || reducedMotion) {
    return (
      <section className="relative min-h-[92svh] overflow-hidden flex items-end bg-[#101114]">
        <img
          src={heroArt}
          alt="Atomic Frontline armored helmet operative"
          fetchPriority="high"
          className="absolute right-0 top-0 h-full w-full lg:w-[64%] object-cover object-[60%_28%] opacity-85"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#101114] via-[#101114]/65 to-[#101114]/35"
          aria-hidden="true"
        />
        <div className="relative z-10 mx-auto max-w-7xl w-full px-5 sm:px-8 pb-16 pt-32">
          <p className="font-tactical text-xs font-semibold tracking-[0.26em] text-[#D6A34A] uppercase mb-3">
            01 // VANGUARD DEPLOYMENT
          </p>
          <h1 className="font-display font-bold uppercase leading-[0.86] text-[16vw] sm:text-[12vw] text-[#F3F3F3]">
            ATOMIC
            <br />
            FRONTLINE
          </h1>
          <p className="mt-5 max-w-md text-base sm:text-lg text-[#F3F3F3]/85">{content.tagline}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/download')}
              className="af-btn-primary h-12 px-7 text-base inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              DOWNLOAD GAME
            </button>
            <button
              type="button"
              onClick={onPlayBrowser}
              className="af-btn-secondary h-12 px-6 text-base inline-flex items-center gap-2"
            >
              <Play className="w-4 h-4 fill-current text-[#D6A34A]" />
              PLAY IN BROWSER
            </button>
            <button
              type="button"
              onClick={onExploreClick}
              className="h-12 px-3 font-display font-bold uppercase tracking-wider text-base text-[#D6A34A] inline-flex items-center gap-1.5"
            >
              EXPLORE THE GAME
              <ArrowDown className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  const current = chapters[activeChapter];

  return (
    <div ref={containerRef} className="relative h-[300vh] bg-[#101114]">
      <div className="sticky top-0 h-screen overflow-hidden flex items-center">
        {/* LAYER 1: Atmospheric Depth Parallax Backdrop */}
        <div
          ref={bgRef}
          className="absolute inset-0 pointer-events-none will-change-transform"
          aria-hidden="true"
        >
          {chapters.map((ch, idx) =>
            ch.backdrop ? (
              <img
                key={ch.id}
                src={ch.backdrop}
                alt=""
                className="absolute inset-0 w-full h-full object-cover transition-opacity duration-700"
                style={{ opacity: activeChapter === idx ? 0.24 : 0 }}
              />
            ) : null,
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#101114] via-[#101114]/70 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101114] via-transparent to-[#101114]/60" />
        </div>

        {/* LAYER 2: Subtle Atmospheric Depth Accent */}
        <div
          ref={glowRef}
          aria-hidden="true"
          className="pointer-events-none absolute right-[8%] top-[14%] w-[38vw] h-[52vh] opacity-25"
          style={{
            background: 'radial-gradient(circle at 55% 42%, rgba(214,163,74,0.22), transparent 68%)',
          }}
        />

        {/* LAYER 3: Pinned Signature Helmet Operative (Right Column Anchor — never obstructs left text/CTAs) */}
        <div
          ref={charRef}
          className="pointer-events-none absolute right-0 top-0 h-full w-[62%] will-change-transform select-none"
          aria-hidden="true"
        >
          <img
            src={heroArt}
            alt="Atomic Frontline armored soldier"
            fetchPriority="high"
            className="w-full h-full object-cover object-[60%_28%]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101114] via-[#101114]/38 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#101114] to-transparent" />
        </div>

        {/* LAYER 4: Unobstructed Left Editorial Narrative + Action System */}
        <div className="relative z-20 mx-auto max-w-7xl w-full px-8 pt-16">
          <div className="max-w-xl">
            {/* Chapter Progress Indicators */}
            <div className="flex items-center gap-3 mb-6" role="tablist" aria-label="Mission narrative chapters">
              {chapters.map((ch, idx) => {
                const isActive = idx === activeChapter;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => jumpToChapter(idx)}
                    className="group flex items-center gap-2 focus:outline-none"
                  >
                    <span
                      className={`h-[2px] transition-all duration-300 ${
                        isActive ? 'w-8 bg-[#D6A34A]' : 'w-4 bg-[#F3F3F3]/25 group-hover:bg-[#F3F3F3]/60'
                      }`}
                    />
                    <span
                      className={`font-tactical text-xs tracking-[0.2em] uppercase transition-colors ${
                        isActive ? 'text-[#D6A34A] font-bold' : 'text-[#A0A3A8]/70 group-hover:text-[#F3F3F3]'
                      }`}
                    >
                      {ch.num}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Chapter Copy */}
            <div key={current.id} className="af-reveal space-y-5">
              <p className="font-tactical text-xs font-semibold tracking-[0.26em] text-[#D6A34A] uppercase">
                {current.num} // {current.label}
              </p>

              {activeChapter === 0 ? (
                <h1 className="font-display font-bold uppercase leading-[0.86] text-[7.5rem] xl:text-[9.2rem] tracking-[0.01em] text-[#F3F3F3] whitespace-pre-line">
                  {current.headline}
                </h1>
              ) : (
                <h2 className="font-display font-bold uppercase leading-[0.88] text-7xl xl:text-8xl tracking-[0.01em] text-[#F3F3F3] whitespace-pre-line">
                  {current.headline}
                </h2>
              )}

              <p className="text-lg text-[#F3F3F3]/85 leading-relaxed max-w-md">{current.body}</p>

              {current.meta && (
                <dl className="grid grid-cols-2 gap-6 pt-3 border-t border-[#F3F3F3]/15 max-w-md">
                  {current.meta.map(([k, v]) => (
                    <div key={k}>
                      <dt className="font-tactical text-[11px] tracking-[0.2em] uppercase text-[#A0A3A8]">
                        {k}
                      </dt>
                      <dd className="font-display text-xl font-bold text-[#F3F3F3] mt-0.5">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>

            {/* Persistent Refined CTA System */}
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('/download')}
                className="af-btn-primary h-12 px-8 text-lg inline-flex items-center gap-2.5"
              >
                <Download className="w-4 h-4" />
                DOWNLOAD GAME
              </button>

              <button
                type="button"
                onClick={onPlayBrowser}
                className="af-btn-secondary h-12 px-7 text-lg inline-flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-current text-[#D6A34A]" />
                PLAY IN BROWSER
              </button>

              <button
                type="button"
                onClick={onExploreClick}
                className="h-12 px-3 font-display font-bold uppercase tracking-wider text-lg text-[#D6A34A] hover:text-[#e6b55c] inline-flex items-center gap-2 transition-colors"
              >
                EXPLORE THE GAME
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
