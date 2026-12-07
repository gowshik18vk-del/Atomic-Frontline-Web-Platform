import React from 'react';
import { Maximize2, Play } from 'lucide-react';
import { PROMO_SHOWCASE_MEDIA } from '../defaultContent';
import type { AdminAuthState, GalleryItem, RoutePath } from '../types';

interface MediaPageProps {
  gallery: GalleryItem[];
  adminAuth: AdminAuthState;
  onNavigate: (path: RoutePath) => void;
  onOpenLightbox: (items: GalleryItem[], index: number) => void;
}

export const MediaPage: React.FC<MediaPageProps> = ({
  gallery,
  adminAuth,
  onNavigate,
  onOpenLightbox,
}) => {
  const screenshots = gallery.filter((g) => g.type === 'screenshot');
  const uploadedVideos = gallery.filter((g) => g.type === 'video');
  const promoVideos = PROMO_SHOWCASE_MEDIA.filter((m) => m.type === 'video');
  const promoArt = PROMO_SHOWCASE_MEDIA.filter((m) => m.type === 'screenshot');

  return (
    <main className="mx-auto max-w-7xl px-5 sm:px-8 pt-36 pb-20 bg-[#101114] text-[#F3F3F3] space-y-20">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold uppercase leading-[0.86] text-6xl sm:text-8xl">
            MEDIA
          </h1>
          <p className="text-lg text-[#A0A3A8] mt-4">
            Official gameplay screenshots, promotional video reels, and key artwork.
          </p>
        </div>
        {adminAuth.isAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="af-btn-secondary h-10 px-5 text-sm self-start sm:self-auto"
          >
            MANAGE IN ADMIN
          </button>
        )}
      </header>

      {/* Authentic Gameplay Screenshots */}
      <section className="space-y-6">
        <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase">
          GAMEPLAY SCREENSHOTS
        </h2>

        {screenshots.length === 0 ? (
          <div className="bg-[#181A1E] p-8 max-w-2xl text-[#A0A3A8] text-base">
            No gameplay screenshots yet. Real in-match captures will appear here once uploaded in the Administrator Console. Promotional trailers and key artwork are below.
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {screenshots.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenLightbox(screenshots, idx)}
                className="group relative aspect-video bg-[#181A1E] overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-[#D6A34A]"
              >
                <img
                  src={item.url}
                  alt={item.title}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <span className="absolute right-3 bottom-3 p-2 bg-[#101114]/85 text-[#F3F3F3] opacity-0 group-hover:opacity-100 transition-opacity">
                  <Maximize2 className="w-4 h-4" />
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Videos */}
      <section className="space-y-6 pt-12 border-t border-[#F3F3F3]/10">
        <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase">
          VIDEOS
        </h2>

        <div className="grid lg:grid-cols-2 gap-6">
          {[...uploadedVideos, ...promoVideos].map((vid, idx, arr) => (
            <div key={vid.id} className="bg-[#181A1E] overflow-hidden">
              <div className="relative aspect-video bg-black">
                <video
                  src={vid.url}
                  poster={vid.thumbnailUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-display uppercase tracking-wider text-[#D6A34A]">
                    {vid.isPromo ? 'Promotional video' : vid.category}
                  </span>
                  <h3 className="font-display text-xl font-bold uppercase">{vid.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenLightbox(arr, idx)}
                  className="p-2 text-[#A0A3A8] hover:text-[#D6A34A]"
                  aria-label={`Open ${vid.title} in viewer`}
                >
                  <Play className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Promotional Artwork */}
      <section className="space-y-6 pt-12 border-t border-[#F3F3F3]/10">
        <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase">
          PROMOTIONAL KEY ARTWORK
        </h2>

        <div className="grid md:grid-cols-2 gap-3">
          {promoArt.map((art, idx) => (
            <button
              key={art.id}
              type="button"
              onClick={() => onOpenLightbox(promoArt, idx)}
              className="group relative aspect-video bg-[#181A1E] overflow-hidden text-left"
            >
              <img
                src={art.url}
                alt={art.title}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <span className="absolute left-3 top-3 bg-[#101114]/90 px-2.5 py-1 text-[11px] font-display uppercase tracking-wider text-[#D6A34A]">
                Promotional artwork (not gameplay)
              </span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
};
