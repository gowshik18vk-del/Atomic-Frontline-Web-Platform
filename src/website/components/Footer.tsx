import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { RoutePath, SiteContent } from '../types';

interface FooterProps {
  content: SiteContent;
  onNavigate: (path: RoutePath) => void;
  onPlayBrowser: () => void;
}

export const Footer: React.FC<FooterProps> = ({ content, onNavigate, onPlayBrowser }) => {
  return (
    <footer className="bg-[#0B0C0F] text-[#A0A3A8] border-t border-[#F3F3F3]/10">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12">
        <div className="space-y-4">
          <img
            src={content.logoUrl || '/brand/logo-256.webp'}
            alt="Atomic Frontline"
            className="h-16 w-16 object-cover object-[50%_30%]"
          />
          <p className="text-sm leading-relaxed max-w-xs text-[#A0A3A8]">
            {content.tagline}
          </p>
        </div>

        <div>
          <h3 className="font-display text-xl font-bold uppercase tracking-wider text-[#F3F3F3] mb-3">
            Explore
          </h3>
          <ul className="space-y-1.5 text-sm">
            {[
              { path: '/' as RoutePath, label: 'Home' },
              { path: '/about' as RoutePath, label: 'About the Game' },
              { path: '/features' as RoutePath, label: 'Features' },
              { path: '/media' as RoutePath, label: 'Media' },
              { path: '/updates' as RoutePath, label: 'Updates' },
              { path: '/terms' as RoutePath, label: 'Terms & Conditions' },
              { path: '/privacy' as RoutePath, label: 'Privacy Policy' },
            ].map((item) => (
              <li key={item.path}>
                <a
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(item.path);
                  }}
                  className="hover:text-[#F3F3F3] transition-colors py-1 inline-block"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="font-display text-xl font-bold uppercase tracking-wider text-[#F3F3F3] mb-3">
            Deploy
          </h3>
          <ul className="space-y-1.5 text-sm">
            <li>
              <a
                href="/download"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/download');
                }}
                className="hover:text-[#F3F3F3] transition-colors py-1 inline-block"
              >
                Windows PC (.exe)
              </a>
            </li>
            <li>
              <a
                href="/download"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/download');
                }}
                className="hover:text-[#F3F3F3] transition-colors py-1 inline-block"
              >
                Android Mobile (.apk)
              </a>
            </li>
            <li>
              <button
                type="button"
                onClick={onPlayBrowser}
                className="hover:text-[#F3F3F3] transition-colors py-1 text-left"
              >
                Play in Browser
              </button>
            </li>
            <li className="pt-2">
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/admin');
                }}
                className="text-xs text-[#A0A3A8]/65 hover:text-[#D6A34A] transition-colors"
              >
                Administrator Console
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="font-display text-xl font-bold uppercase tracking-wider text-[#F3F3F3] mb-3">
            Official channels
          </h3>
          {content.socialLinks.length > 0 ? (
            <ul className="space-y-1.5 text-sm">
              {content.socialLinks.map((s) => (
                <li key={`${s.label}-${s.url}`}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 hover:text-[#F3F3F3] transition-colors py-1"
                  >
                    {s.label}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[#A0A3A8]/60">No channels added yet.</p>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pb-28 sm:pb-24 text-xs text-[#A0A3A8]/75 flex flex-col sm:flex-row justify-between gap-2">
        <span>{content.copyrightText}</span>
        <span>WINDOWS PC · ANDROID · BROWSER WEBGL2</span>
      </div>
    </footer>
  );
};
