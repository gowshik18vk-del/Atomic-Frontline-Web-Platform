import React, { useState } from 'react';
import { ArrowRight, Download, Play } from 'lucide-react';
import { PROMO_SHOWCASE_MEDIA } from '../defaultContent';
import type { BuildsState, GalleryItem, RoutePath, SiteContent, UpdatePost } from '../types';
import { HelmetNarrativeStage } from '../motion/HelmetNarrativeStage';
import { Reveal } from '../motion/Reveal';
import { ScrollTelemetryBar } from '../motion/ScrollTelemetryBar';

interface HomePageProps {
  content: SiteContent;
  builds: BuildsState;
  updates: UpdatePost[];
  gallery: GalleryItem[];
  onNavigate: (path: RoutePath) => void;
  onPlayBrowser: () => void;
  onOpenLightbox: (items: GalleryItem[], index: number) => void;
}

const DOSSIER_TABS = [
  {
    id: 'combat',
    label: '01 / BALLISTICS & COMBAT',
    title: 'PRECISION BALLISTICS & RECOIL DISCIPLINE',
    body: 'Every firearm models muzzle velocity, surface penetration, head/limb damage multipliers, and deterministic spray patterns. Manage tactical vs. empty reloads, cook frag grenades, and transition cleanly between tactical sprint, crouch-slide, and vaulting.',
    image: '/assets/loading-firefight-poster.jpg',
    caption: 'Dockyard Harbor firefight — first-person optics and tactical HUD',
    specs: [
      ['Simulation Rate', '60 Hz Ballistics'],
      ['Movement', 'Tactical Sprint · Slide · Vault'],
      ['Reload System', 'Tactical & Dry Reloads'],
      ['Ordnance', 'Cookable Frag & Melee'],
    ],
  },
  {
    id: 'theatres',
    label: '02 / ASHFALL & DOCKYARD',
    title: '2,400M² OPEN WARZONE & CQB HARBOR',
    body: 'Drop from C-130 aerial insertion across 14 named sectors of Ashfall Island—spanning Blackridge Peaks, Ironport Harbor, Sentinel Base, and Northstar Airport—or contest tight warehouse sightlines in Dockyard Harbor.',
    image: '/assets/loading-squad.jpg',
    caption: 'Ashfall Sector promotional squad insertion key art',
    specs: [
      ['Ashfall Island', '2,400m × 2,400m · 14 Sectors'],
      ['Insertion', 'C-130 Skydive & Parachute'],
      ['Close Quarters', 'Dockyard Harbor Catwalks'],
      ['Atmosphere', 'Dynamic Weather & HDRI Sky'],
    ],
  },
  {
    id: 'arsenal',
    label: '03 / ARSENAL & GUNSMITH',
    title: '12 FIREARMS · 6 ATTACHMENT SLOTS',
    body: 'Configure Assault Rifles (AR-7 Ranger, MCX-7 Spearhead, KR-47 Redline), SMGs, LMGs, Shotguns, Sniper Rifles (WM-338 Apex), and Sidearms across Optics, Muzzles, Barrels, Underbarrels, Magazines, and Tac Lasers with live stat tuning.',
    image: '/brand/key-visual.webp',
    caption: 'Operator armor & weapon specialization dossier',
    specs: [
      ['Primary Roster', '10 Rifles, SMGs, LMG & Snipers'],
      ['Sidearms', 'KP-26 & AT-45 Enforcer'],
      ['Gunsmith', 'Optic · Muzzle · Barrel · Grip · Mag · Laser'],
      ['Economy', 'Strike Squad 18s Buy Phase'],
    ],
  },
  {
    id: 'vehicles',
    label: '04 / VEHICLES & SQUADS',
    title: '4X4 ARMORED TRANSPORT & SQUAD RELAY',
    body: 'Cross Ashfall Island in 4x4 Armored MRAPs or Fast Attack Recon Buggies built on 60 Hz raycast suspension with handbrake drift and boost. Deploy with Firebase-linked squads, private room codes, and optional WebRTC voice comms.',
    image: '/assets/loading-firefight-poster.jpg',
    caption: 'Combined arms squad deployment & multiplayer comms',
    specs: [
      ['Vehicles', '4x4 MRAP & Recon Buggy'],
      ['Squads', 'Solo · Duo · 4-Player Squad'],
      ['Private Rooms', 'Password & Rule Customization'],
      ['Voice Comms', 'Optional Peer-to-Peer WebRTC'],
    ],
  },
];

export const HomePage: React.FC<HomePageProps> = ({
  content,
  builds,
  updates,
  gallery,
  onNavigate,
  onPlayBrowser,
  onOpenLightbox,
}) => {
  const [activeTab, setActiveTab] = useState(0);
  const currentDossier = DOSSIER_TABS[activeTab];
  const latestUpdate = updates[0];

  const mediaPreview = gallery.length > 0 ? gallery.slice(0, 3) : PROMO_SHOWCASE_MEDIA;

  const scrollToExplore = () => {
    const el = document.getElementById('the-game');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="bg-[#101114] text-[#F3F3F3]">
      <ScrollTelemetryBar />
      {/* KINETIC TACTICAL HERO STAGE */}
      <HelmetNarrativeStage
        content={content}
        builds={builds}
        onNavigate={onNavigate}
        onPlayBrowser={onPlayBrowser}
        onExploreClick={scrollToExplore}
      />

      {/* THE GAME — Full-bleed atmospheric backdrop, editorial 12-col split */}
      <section id="the-game" className="relative border-t border-[#F3F3F3]/10 overflow-hidden">
        <div className="relative py-24 sm:py-32">
          <img
            src="/assets/loading-squad.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-22"
          />
          <div
            className="absolute inset-0 bg-gradient-to-b from-[#101114] via-[#101114]/65 to-[#101114]"
            aria-hidden="true"
          />

          <div className="mx-auto max-w-7xl px-5 sm:px-8 grid lg:grid-cols-12 gap-12 items-start relative z-10">
            <Reveal variant="wipe" className="lg:col-span-5">
              <h2 className="font-display font-bold uppercase leading-[0.88] text-5xl sm:text-7xl">
                THE GAME
              </h2>
            </Reveal>

            <Reveal variant="slide-left" delayMs={90} className="lg:col-span-6 lg:col-start-7 space-y-6">
              <p className="text-lg sm:text-xl leading-relaxed text-[#F3F3F3]/90">
                {content.introBody}
              </p>

              <div className="grid grid-cols-3 gap-6 pt-4 border-t border-[#F3F3F3]/15">
                <div>
                  <div className="font-display text-3xl sm:text-4xl font-bold text-[#F3F3F3]">2,400m²</div>
                  <div className="text-xs uppercase tracking-widest text-[#A0A3A8] mt-1">Ashfall Island</div>
                </div>
                <div>
                  <div className="font-display text-3xl sm:text-4xl font-bold text-[#F3F3F3]">4v4 &amp; BR</div>
                  <div className="text-xs uppercase tracking-widest text-[#A0A3A8] mt-1">Active Modes</div>
                </div>
                <div>
                  <div className="font-display text-3xl sm:text-4xl font-bold text-[#F3F3F3]">12+</div>
                  <div className="text-xs uppercase tracking-widest text-[#A0A3A8] mt-1">Firearms</div>
                </div>
              </div>

              <a
                href="/about"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/about');
                }}
                className="inline-flex items-center gap-2 text-[#D6A34A] hover:text-[#e6b55c] font-display uppercase tracking-wider text-lg font-bold pt-2 transition-colors"
              >
                READ THE FULL OVERVIEW
                <ArrowRight className="w-4 h-4" />
              </a>
            </Reveal>
          </div>
        </div>
      </section>

      {/* INTERACTIVE TACTICAL DOSSIER — Tabbed Stage */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8 py-24 sm:py-28 border-t border-[#F3F3F3]/10">
        <Reveal>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <h2 className="font-display font-bold uppercase leading-[0.88] text-5xl sm:text-7xl">
              COMBAT SYSTEMS
            </h2>
            <a
              href="/features"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/features');
              }}
              className="text-[#D6A34A] hover:text-[#e6b55c] font-display uppercase tracking-wider text-lg font-bold inline-flex items-center gap-2"
            >
              ALL FEATURES
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>

          <div className="flex flex-wrap gap-6 border-b border-[#F3F3F3]/10 mb-10">
            {DOSSIER_TABS.map((t, idx) => {
              const active = idx === activeTab;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(idx)}
                  className={`pb-4 font-display text-lg sm:text-xl font-bold uppercase tracking-wider border-b-2 transition-colors ${
                    active
                      ? 'border-[#D6A34A] text-[#F3F3F3]'
                      : 'border-transparent text-[#A0A3A8] hover:text-[#F3F3F3]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 bg-[#181A1E] overflow-hidden af-target-frame">
              <img
                key={currentDossier.image}
                src={currentDossier.image}
                alt={currentDossier.caption}
                className="w-full aspect-video object-cover af-frame-in transition-transform duration-500 hover:scale-[1.02]"
              />
            </div>

            <div key={currentDossier.id} className="lg:col-span-5 space-y-6 af-wipe-in">
              <h3 className="font-display text-3xl sm:text-4xl font-bold uppercase leading-[0.95] text-[#F3F3F3]">
                {currentDossier.title}
              </h3>
              <p className="text-base text-[#A0A3A8] leading-relaxed">{currentDossier.body}</p>

              <dl className="divide-y divide-[#F3F3F3]/10 border-t border-[#F3F3F3]/10">
                {currentDossier.specs.map(([k, v]) => (
                  <div key={k} className="py-3 flex justify-between gap-4 text-sm">
                    <dt className="text-[#A0A3A8] uppercase tracking-wider font-tactical">{k}</dt>
                    <dd className="text-[#F3F3F3] font-semibold text-right">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Reveal>
      </section>

      {/* MEDIA & TRAILERS — Widescreen Theater */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8 py-24 border-t border-[#F3F3F3]/10">
        <Reveal>
          <div className="flex items-end justify-between gap-4 mb-10">
            <h2 className="font-display font-bold uppercase leading-[0.88] text-5xl sm:text-7xl">
              MEDIA
            </h2>
            <a
              href="/media"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/media');
              }}
              className="text-[#D6A34A] hover:text-[#e6b55c] font-display uppercase tracking-wider text-lg font-bold inline-flex items-center gap-2"
            >
              OPEN GALLERY
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            {mediaPreview.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenLightbox(mediaPreview, idx)}
                className="group relative aspect-video bg-[#181A1E] overflow-hidden text-left af-target-frame focus-visible:outline-2 focus-visible:outline-[#D6A34A]"
              >
                {m.type === 'video' ? (
                  <img
                    src={m.thumbnailUrl || '/assets/loading-squad.jpg'}
                    alt={m.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <img
                    src={m.url}
                    alt={m.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                )}
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#101114]/90 via-transparent to-transparent"
                  aria-hidden="true"
                />
                <span className="absolute left-3 top-3 bg-[#101114]/90 px-2.5 py-1 text-[11px] font-display font-semibold uppercase tracking-wider text-[#D6A34A]">
                  {m.isPromo ? `Promo · ${m.type === 'video' ? 'Video' : 'Key art'}` : m.category}
                </span>
                {m.type === 'video' && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="w-12 h-12 bg-[#101114]/85 border border-[#F3F3F3]/30 flex items-center justify-center group-hover:border-[#D6A34A] transition-colors">
                      <Play className="w-5 h-5 text-[#D6A34A] fill-current" />
                    </span>
                  </span>
                )}
                <span className="absolute left-3 bottom-3 right-3 font-display text-lg font-bold uppercase tracking-wide text-[#F3F3F3] truncate">
                  {m.title}
                </span>
              </button>
            ))}
          </div>
          {gallery.length === 0 && (
            <p className="mt-4 text-sm text-[#A0A3A8]">
              Showing promotional trailers and key art. Uploaded gameplay screenshots appear here once published in the Admin Console.
            </p>
          )}
        </Reveal>
      </section>

      {/* PLATFORMS — Hairline Editorial Table */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8 py-24 border-t border-[#F3F3F3]/10">
        <Reveal className="grid lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <h2 className="font-display font-bold uppercase leading-[0.88] text-5xl sm:text-7xl">
              PLATFORMS
            </h2>
          </div>

          <div className="lg:col-span-6 lg:col-start-7 divide-y divide-[#F3F3F3]/10">
            <div className="py-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-display uppercase text-2xl font-bold">Windows Installer (.exe)</p>
                <p className="text-xs text-[#A0A3A8] mt-0.5">
                  {builds.pcInstaller.available ? `${builds.pcInstaller.fileName} · ${builds.pcInstaller.sizeLabel}` : 'Standard Windows setup installer'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/download')}
                className="font-display uppercase text-xl font-bold text-[#D6A34A] hover:text-[#e6b55c]"
              >
                {builds.pcInstaller.available ? `v${builds.pcInstaller.version}` : 'Coming soon'}
              </button>
            </div>

            <div className="py-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-display uppercase text-2xl font-bold">Windows Portable</p>
                <p className="text-xs text-[#A0A3A8] mt-0.5">
                  {builds.pcPortable.available ? `${builds.pcPortable.fileName} · ${builds.pcPortable.sizeLabel}` : 'Single-file portable executable'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/download')}
                className="font-display uppercase text-xl font-bold text-[#D6A34A] hover:text-[#e6b55c]"
              >
                {builds.pcPortable.available ? 'Portable' : 'Coming soon'}
              </button>
            </div>

            <div className="py-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-display uppercase text-2xl font-bold">Android (.apk)</p>
                <p className="text-xs text-[#A0A3A8] mt-0.5">
                  {builds.android.available
                    ? `${builds.android.fileName} · ${builds.android.sizeLabel}`
                    : 'Mobile APK build'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/download')}
                className="font-display uppercase text-xl font-bold text-[#D6A34A] hover:text-[#e6b55c]"
              >
                {builds.android.available ? `v${builds.android.version}` : 'Coming soon'}
              </button>
            </div>

            <div className="py-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-display uppercase text-2xl font-bold">Browser WebGL2</p>
                <p className="text-xs text-[#A0A3A8] mt-0.5">Authenticated browser client</p>
              </div>
              <button
                type="button"
                onClick={onPlayBrowser}
                className="font-display uppercase text-xl font-bold text-[#D6A34A] hover:text-[#e6b55c]"
              >
                Play now
              </button>
            </div>
          </div>
        </Reveal>
      </section>

      {/* LATEST UPDATE & CLOSING DEPLOYMENT CTA */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8 py-20 border-t border-[#F3F3F3]/10">
        <Reveal className="grid lg:grid-cols-12 gap-12 items-end">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display font-bold uppercase leading-[0.88] text-5xl sm:text-6xl">
              LATEST UPDATE
            </h2>
            {latestUpdate ? (
              <div className="pt-2 space-y-2 max-w-2xl">
                <p className="font-display uppercase text-2xl font-bold text-[#D6A34A]">
                  Version {latestUpdate.version} · {latestUpdate.date}
                </p>
                <p className="text-base text-[#F3F3F3]/85 leading-relaxed">{latestUpdate.summary}</p>
                <a
                  href="/updates"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/updates');
                  }}
                  className="inline-flex items-center gap-2 text-sm font-display uppercase tracking-wider font-bold text-[#F3F3F3] hover:text-[#D6A34A] pt-1"
                >
                  READ PATCH NOTES
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
            ) : (
              <p className="text-[#A0A3A8]">No updates published yet.</p>
            )}
          </div>

          <div className="lg:col-span-5 lg:text-right space-y-4">
            <h2 className="font-display font-bold uppercase leading-[0.9] text-4xl sm:text-5xl">
              DEPLOY NOW
            </h2>
            <div className="flex flex-wrap lg:justify-end gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/download')}
                className="af-btn-primary h-12 px-8 text-lg inline-flex items-center gap-2"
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
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
};
