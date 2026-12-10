import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Crosshair, Download, Play, Radio } from 'lucide-react';
import type { BuildsState, RoutePath, SiteContent, UpdatePost } from '../types';
import { KineticText } from './KineticText';
import { TacticalCanvasBackdrop } from './TacticalCanvasBackdrop';
import { useMotionPreferences } from './useMotionPreferences';

interface HelmetNarrativeStageProps {
  content: SiteContent;
  builds: BuildsState;
  latestUpdate?: UpdatePost;
  bannerVisible?: boolean;
  onNavigate: (path: RoutePath) => void;
  onPlayBrowser: () => void;
  onExploreClick: () => void;
}

interface HeroChapter {
  id: string;
  num: string;
  label: string;
  coord: string;
  headline: string;
  subline: string;
  backdrop: string;
  meta: [string, string][];
}

export const HelmetNarrativeStage: React.FC<HelmetNarrativeStageProps> = ({
  content,
  builds,
  latestUpdate,
  bannerVisible = false,
  onNavigate,
  onPlayBrowser,
  onExploreClick,
}) => {
  const { reducedMotion, isDesktop } = useMotionPreferences();
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const stageRef = useRef<HTMLElement | null>(null);

  const pcBuild = builds.pcInstaller.available ? builds.pcInstaller : builds.pcPortable;
  const heroArt = content.heroImageUrl || '/brand/key-visual.webp';
  const heroVideo = content.heroVideoUrl || '/assets/atomic-frontline-loading.mp4';

  const chapters: HeroChapter[] = [
    {
      id: 'vanguard',
      num: '01',
      label: 'VANGUARD DEPLOYMENT',
      coord: '37.7749°N · ASHFALL ISLAND',
      headline: 'ATOMIC FRONTLINE',
      subline: content.tagline,
      backdrop: '/assets/loading-squad.jpg',
      meta: [
        ['Theatre', '2,400m × 2,400m · 14 Sectors'],
        ['Simulation', '60 Hz Ballistics & Recoil'],
      ],
    },
    {
      id: 'insertion',
      num: '02',
      label: 'C-130 AERIAL INSERTION',
      coord: 'ALT 1,200M · NORTHSTAR CORRIDOR',
      headline: 'ASHFALL WARZONE',
      subline:
        'Drop unarmed from C-130 tactical transport across 14 interconnected sectors, pilot 4x4 MRAPs or Recon Buggies, and outlast dynamic zone closures.',
      backdrop: '/assets/loading-firefight-poster.jpg',
      meta: [
        ['Modes', 'BR Solo / Duo / Squad · 4v4 Strike'],
        ['Vehicles', '4x4 MRAP · Recon Buggy · AF-29'],
      ],
    },
    {
      id: 'arsenal',
      num: '03',
      label: '6-SLOT GUNSMITH',
      coord: 'BALLISTIC LAB · 12 FIREARMS',
      headline: 'ENGINEERED ARSENAL',
      subline:
        'Tune AR-7 Ranger, MCX-7 Spearhead, KR-47 Redline, and WM-338 Apex across Optics, Muzzles, Barrels, Grips, Magazines, and Tac Lasers.',
      backdrop: '/assets/loading-squad.jpg',
      meta: [
        ['Weapons', '12 Firearms + Combat Knife'],
        ['Attachments', '6 Live Gunsmith Slots'],
      ],
    },
    {
      id: 'deploy',
      num: '04',
      label: 'CROSS-PLATFORM LIVE',
      coord: 'PC · ANDROID · WEBGL2',
      headline: 'JOIN THE FRONTLINE',
      subline:
        'Deploy instantly in your browser via WebGL2 or download native Windows (.exe Installer / Portable) and Android (.apk) builds.',
      backdrop: '/assets/loading-firefight-poster.jpg',
      meta: [
        ['Windows PC', pcBuild.available ? `v${pcBuild.version} · ${pcBuild.sizeLabel}` : 'Installer & Portable'],
        ['Android APK', builds.android.available ? `v${builds.android.version} · ${builds.android.sizeLabel}` : 'Mobile Package'],
      ],
    },
  ];

  useEffect(() => {
    if (reducedMotion || paused) return;
    const id = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % chapters.length);
    }, 6800);
    return () => window.clearInterval(id);
  }, [reducedMotion, paused, chapters.length]);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (reducedMotion || !isDesktop || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setTilt({ x: nx * 14, y: ny * 10 });
  };

  const handlePointerLeave = () => {
    setTilt({ x: 0, y: 0 });
  };

  const current = chapters[activeIdx];

  return (
    <section
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`relative min-h-[96vh] lg:min-h-screen w-full overflow-hidden bg-[#0C0D10] ${
        bannerVisible ? 'pt-10 sm:pt-12' : 'pt-24'
      } pb-14 flex flex-col justify-between border-b border-[#F3F3F3]/10`}
    >
      {/* Layer 1: Looping deployment video + subtle camera push-in backdrop */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <video
          autoPlay={isDesktop}
          preload={isDesktop ? 'auto' : 'metadata'}
          muted
          loop
          playsInline
          poster={current.backdrop}
          className="absolute inset-0 w-full h-full object-cover opacity-28 af-hero-push"
          src={heroVideo}
        />
        <img
          key={current.id}
          src={current.backdrop}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-22 mix-blend-luminosity af-frame-settle"
        />
        {/* Cinematic gunmetal & gold atmospheric vignettes */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0C0D10] via-[#0C0D10]/85 to-[#0C0D10]/45" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0C0D10] via-transparent to-[#0C0D10]/80" />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 72% 45%, rgba(214, 163, 74, 0.14) 0%, rgba(12, 13, 16, 0) 56%)',
          }}
        />
      </div>

      {/* Layer 2: 60fps Tactical Canvas Motion Graphics */}
      <TacticalCanvasBackdrop intensity="hero" />

      {/* Layer 3: Main Editorial Content & Helmet Key Visual */}
      <div className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 my-auto py-8 grid lg:grid-cols-12 gap-10 lg:gap-8 items-center">
        {/* Left Editorial Column */}
        <div className="lg:col-span-7 space-y-7">
          {/* Latest Update Indicator Pill */}
          <div className="flex flex-wrap items-center gap-3 af-wipe-in">
            <button
              type="button"
              onClick={() => onNavigate('/updates')}
              className="inline-flex items-center gap-2.5 px-3.5 py-1.5 bg-[#14161B]/90 border border-[#D6A34A]/40 hover:border-[#D6A34A] text-xs font-tactical font-semibold tracking-[0.18em] uppercase text-[#EBC06D] transition-colors"
            >
              <Radio className="w-3.5 h-3.5 text-[#D6A34A]" />
              <span>
                {latestUpdate
                  ? `RELEASE v${latestUpdate.version} // ${latestUpdate.date}`
                  : 'LIVE BUILD v1.0.0'}
              </span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <span className="font-tactical text-xs tracking-[0.2em] uppercase text-[#A0A3A8]">
              {current.coord}
            </span>
          </div>

          {/* Animated Gold Accent Rule */}
          <div className="flex items-center gap-3">
            <span className="h-[2px] w-14 bg-[#D6A34A] af-draw-rule" />
            <span className="font-tactical text-xs font-bold tracking-[0.24em] uppercase text-[#D6A34A]">
              {current.num} // {current.label}
            </span>
          </div>

          {/* Masked Kinetic Display Title */}
          <KineticText
            key={current.id}
            text={current.headline}
            as="h1"
            stepMs={75}
            className="font-display font-extrabold uppercase text-[#F3F3F3] text-6xl sm:text-7xl xl:text-[6.25rem] leading-[0.86] tracking-[-0.01em]"
          />

          {/* Description */}
          <p
            key={`${current.id}-sub`}
            className="max-w-xl text-base sm:text-lg text-[#D0D3D8] leading-relaxed af-wipe-in"
            style={{ animationDelay: '160ms' }}
          >
            {current.subline}
          </p>

          {/* Primary CTAs */}
          <div
            className="flex flex-wrap items-center gap-3.5 pt-1 af-wipe-in"
            style={{ animationDelay: '220ms' }}
          >
            <button
              type="button"
              onClick={onPlayBrowser}
              className="af-btn-primary h-12 px-7 inline-flex w-full sm:w-auto justify-center items-center gap-2.5 text-base"
            >
              <Play className="w-4 h-4 fill-current" />
              PLAY IN BROWSER
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/download')}
              className="af-btn-secondary h-12 px-6 inline-flex w-full sm:w-auto justify-center items-center gap-2.5 text-base"
            >
              <Download className="w-4 h-4 text-[#D6A34A]" />
              DOWNLOAD GAME
            </button>

            <button
              type="button"
              onClick={onExploreClick}
              className="h-12 px-4 inline-flex w-full sm:w-auto justify-center items-center gap-2 font-tactical text-sm font-semibold uppercase tracking-[0.16em] text-[#A0A3A8] hover:text-[#F3F3F3] transition-colors"
            >
              <span>BRIEFING</span>
              <ArrowDown className="w-4 h-4 text-[#D6A34A]" />
            </button>
          </div>

          {/* Verified Telemetry Strip */}
          <div className="grid grid-cols-2 gap-6 pt-5 border-t border-[#F3F3F3]/10 max-w-lg">
            {current.meta.map(([label, val]) => (
              <div key={label} className="space-y-0.5">
                <div className="font-tactical text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A0A3A8]">
                  {label}
                </div>
                <div className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wide text-[#F3F3F3]">
                  {val}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Helmet Key Visual Stage with Mouse-Reactive Depth & Tactical Frame */}
        <div className="lg:col-span-5 relative flex items-center justify-center">
          <div
            className="relative w-full max-w-md lg:max-w-none aspect-[16/10] sm:aspect-[4/5] lg:aspect-[5/5.4] overflow-hidden bg-[#14161B] border border-[#D6A34A]/35 shadow-[0_32px_90px_rgba(0,0,0,0.85)] transition-transform duration-300 ease-out"
            style={{
              transform: reducedMotion
                ? undefined
                : `perspective(1100px) rotateY(${tilt.x * 0.35}deg) rotateX(${-tilt.y * 0.35}deg)`,
            }}
          >
            {/* Helmet Key Art */}
            <img
              src={heroArt}
              alt="Atomic Frontline Armored Vanguard Helmet Key Visual"
              className="w-full h-full object-cover object-center transition-transform duration-500 ease-out"
              style={{
                transform: reducedMotion
                  ? undefined
                  : `scale(1.06) translate3d(${-tilt.x * 0.65}px, ${-tilt.y * 0.65}px, 0)`,
              }}
            />

            {/* Atmospheric Gradient + Scanline Sweep */}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0C0D10] via-transparent to-[#0C0D10]/40 pointer-events-none" />
            <div className="absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-[#D6A34A]/10 to-transparent af-scan-sweep pointer-events-none" />

            {/* Minimal Tactical Corner Brackets */}
            <span className="absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-[#D6A34A]" aria-hidden="true" />
            <span className="absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-[#D6A34A]" aria-hidden="true" />
            <span className="absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-[#D6A34A]" aria-hidden="true" />
            <span className="absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-[#D6A34A]" aria-hidden="true" />

            {/* Top HUD Tag */}
            <div className="absolute top-5 inset-x-5 flex items-center justify-between text-[11px] font-tactical uppercase tracking-[0.2em] text-[#F3F3F3]/80">
              <span className="inline-flex items-center gap-1.5 bg-[#0C0D10]/75 px-2.5 py-1 border border-[#F3F3F3]/15">
                <Crosshair className="w-3 h-3 text-[#D6A34A]" />
                VANGUARD // UNIT 01
              </span>
              <span className="bg-[#0C0D10]/75 px-2.5 py-1 border border-[#D6A34A]/35 text-[#EBC06D]">
                WEBGL2 · EXE · APK
              </span>
            </div>

            {/* Bottom Key Visual Caption */}
            <div className="absolute bottom-5 inset-x-5 flex items-end justify-between gap-4">
              <div>
                <div className="font-tactical text-[11px] uppercase tracking-[0.2em] text-[#D6A34A]">
                  ASHFALL SECTOR // LIVE
                </div>
                <div className="font-display text-2xl font-bold uppercase tracking-wide text-[#F3F3F3]">
                  TACTICAL FIRST-PERSON COMBAT
                </div>
              </div>
              <span className="font-tactical text-xs text-[#A0A3A8] tabular-nums">
                {current.num} / 04
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Layer 4: Bottom Chapter Selector Strip */}
      <div className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 pt-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 border-t border-[#F3F3F3]/10 pt-4">
          {chapters.map((ch, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setActiveIdx(idx);
                  setPaused(true);
                }}
                className={`group text-left px-3 py-2.5 border transition-colors ${
                  active
                    ? 'bg-[#14161B]/95 border-[#D6A34A]/70 text-[#F3F3F3]'
                    : 'bg-[#101114]/60 border-[#F3F3F3]/10 text-[#A0A3A8] hover:border-[#F3F3F3]/25 hover:text-[#F3F3F3]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-tactical uppercase tracking-[0.18em]">
                  <span className={active ? 'text-[#D6A34A] font-bold' : ''}>{ch.num}</span>
                  <span>{active ? 'ACTIVE' : 'SELECT'}</span>
                </div>
                <div className="font-display text-base sm:text-lg font-bold uppercase tracking-wide mt-0.5 truncate">
                  {ch.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
