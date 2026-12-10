import React, { useEffect, useState } from 'react';
import { Menu, X, Play, Shield, UserCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AdminAuthState, RoutePath } from '../types';
import { BrandMark } from './BrandMark';

interface NavbarProps {
  currentRoute: RoutePath;
  onNavigate: (path: RoutePath) => void;
  onPlayBrowser: () => void;
  onOpenAuth: () => void;
  user: User | null;
  adminAuth: AdminAuthState;
  logoUrl?: string;
}

const NAV_ITEMS: { path: RoutePath; label: string }[] = [
  { path: '/', label: 'HOME' },
  { path: '/about', label: 'ABOUT' },
  { path: '/features', label: 'FEATURES' },
  { path: '/media', label: 'MEDIA' },
  { path: '/updates', label: 'UPDATES' },
  { path: '/download', label: 'DOWNLOAD' },
];

export const Navbar: React.FC<NavbarProps> = ({
  currentRoute,
  onNavigate,
  onPlayBrowser,
  onOpenAuth,
  user,
  adminAuth,
  logoUrl,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const solidBg = scrolled || currentRoute !== '/' || mobileOpen;

  const handleNav = (path: RoutePath) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  return (
    <header
      className={`fixed top-0 inset-x-0 z-50 transition-colors duration-300 ${
        solidBg
          ? 'bg-[#101114]/96 border-b border-[#F3F3F3]/10'
          : 'bg-gradient-to-b from-[#101114]/85 via-[#101114]/35 to-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-20 flex items-center justify-between gap-6">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNav('/');
          }}
          className="focus:outline-none focus-visible:ring-1 focus-visible:ring-[#D6A34A]"
          aria-label="Atomic Frontline Home"
        >
          <BrandMark logoUrl={logoUrl} />
        </a>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-7" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const active = currentRoute === item.path;
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.path);
                }}
                className={`relative py-2 font-display text-lg font-semibold tracking-[0.08em] uppercase transition-colors ${
                  active ? 'text-[#F3F3F3]' : 'text-[#A0A3A8] hover:text-[#F3F3F3]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#D6A34A]" aria-hidden="true" />
                )}
              </a>
            );
          })}

          <button
            type="button"
            onClick={onPlayBrowser}
            className="font-display text-lg font-semibold tracking-[0.08em] uppercase text-[#D6A34A] hover:text-[#e6b55c] transition-colors inline-flex items-center gap-1.5 py-2"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            PLAY
          </button>

          {adminAuth.isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('/admin')}
              className={`font-display text-lg font-semibold tracking-[0.08em] uppercase py-2 inline-flex items-center gap-1.5 transition-colors ${
                currentRoute === '/admin' ? 'text-[#D6A34A]' : 'text-[#A0A3A8] hover:text-[#F3F3F3]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              ADMIN
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAuth}
            className="font-display text-base font-semibold tracking-[0.08em] uppercase text-[#A0A3A8] hover:text-[#F3F3F3] transition-colors inline-flex items-center gap-1.5 py-2"
            title={user ? `Signed in as ${user.email || user.displayName}` : 'Operator Sign In'}
          >
            {user && <UserCheck className="w-3.5 h-3.5 text-[#D6A34A]" />}
            <span className="max-w-[110px] truncate">
              {user ? user.displayName?.split(' ')[0] || 'OPERATOR' : 'SIGN IN'}
            </span>
          </button>

          <a
            href="/download"
            onClick={(e) => {
              e.preventDefault();
              handleNav('/download');
            }}
            className="af-btn-primary h-10 px-6 text-base inline-flex items-center justify-center"
          >
            DOWNLOAD
          </a>
        </nav>

        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="lg:hidden p-2 text-[#F3F3F3] hover:text-[#D6A34A] transition-colors"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
        >
          {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-[#101114] border-t border-[#F3F3F3]/10 px-5 py-6 space-y-6">
          <nav className="flex flex-col" aria-label="Mobile navigation">
            {[...NAV_ITEMS, { path: '/download' as RoutePath, label: 'DOWNLOAD' }].map((item) => {
              const active = currentRoute === item.path;
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(item.path);
                  }}
                  className={`py-3 font-display text-3xl font-bold tracking-[0.06em] uppercase transition-colors ${
                    active ? 'text-[#D6A34A]' : 'text-[#F3F3F3]'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            {adminAuth.isAdmin && (
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  handleNav('/admin');
                }}
                className="py-3 font-display text-3xl font-bold tracking-[0.06em] uppercase text-[#D6A34A]"
              >
                ADMIN CONSOLE
              </a>
            )}
          </nav>

          <div className="pt-4 border-t border-[#F3F3F3]/10 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAuth();
              }}
              className="af-btn-secondary flex-1 py-3 px-4 text-sm inline-flex items-center justify-center gap-2"
            >
              {user ? user.displayName || 'OPERATOR' : 'SIGN IN'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onPlayBrowser();
              }}
              className="af-btn-primary flex-1 py-3 px-4 text-sm inline-flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              PLAY IN BROWSER
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
