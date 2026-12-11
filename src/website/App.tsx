import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  DEFAULT_SITE_CONTENT,
  DEFAULT_UPDATES,
  EMPTY_BUILDS_STATE,
  INITIAL_RELEASES,
} from './defaultContent';
import type {
  AdminAuthState,
  BuildArtifact,
  BuildsState,
  BuildSlot,
  DownloadProgressState,
  GalleryItem,
  ReleaseRecord,
  RoutePath,
  SiteContent,
  UpdatePost,
} from './types';
import { auth, prepareAuth, watchAuth } from './services/firebaseClient';
import {
  checkAdminStatus,
  executeRealDownload,
  fetchBuildsState,
  fetchGallery,
  fetchReleases,
  fetchSiteContent,
  fetchUpdates,
  verifyPlaySessionWithBackend,
} from './services/siteService';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { WeeklyEngagementBanner } from './components/WeeklyEngagementBanner';
import { WEEKLY_BANNER_CONFIG } from './bannerConfig';
import { readBannerDismissed, writeBannerDismissed } from './bannerUtils';
import { HomePage } from './pages/HomePage';

const AuthGateModal = lazy(() =>
  import('./components/AuthGateModal').then((m) => ({ default: m.AuthGateModal })),
);
const AnnouncementBannerModal = lazy(() =>
  import('./components/AnnouncementBannerModal').then((m) => ({ default: m.AnnouncementBannerModal })),
);
const MediaLightbox = lazy(() =>
  import('./components/MediaLightbox').then((m) => ({ default: m.MediaLightbox })),
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })),
);
const FeaturesPage = lazy(() =>
  import('./pages/FeaturesPage').then((m) => ({ default: m.FeaturesPage })),
);
const MediaPage = lazy(() =>
  import('./pages/MediaPage').then((m) => ({ default: m.MediaPage })),
);
const UpdatesPage = lazy(() =>
  import('./pages/UpdatesPage').then((m) => ({ default: m.UpdatesPage })),
);
const DownloadPage = lazy(() =>
  import('./pages/DownloadPage').then((m) => ({ default: m.DownloadPage })),
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })),
);
const TermsPage = lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage })),
);
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);

const VALID_ROUTES = new Set<RoutePath>([
  '/',
  '/about',
  '/features',
  '/media',
  '/updates',
  '/download',
  '/admin',
  '/terms',
  '/privacy',
]);

const POST_AUTH_INTENT_KEY = 'atomicfrontline.postAuthIntent';

type PostAuthIntent =
  | { type: 'play'; next: string }
  | { type: 'download'; slot: BuildSlot };

function savePostAuthIntent(intent: PostAuthIntent | null) {
  try {
    if (!intent) sessionStorage.removeItem(POST_AUTH_INTENT_KEY);
    else sessionStorage.setItem(POST_AUTH_INTENT_KEY, JSON.stringify(intent));
  } catch {
    // sessionStorage unavailable
  }
}

function readPostAuthIntent(): PostAuthIntent | null {
  try {
    const raw = sessionStorage.getItem(POST_AUTH_INTENT_KEY);
    return raw ? (JSON.parse(raw) as PostAuthIntent) : null;
  } catch {
    return null;
  }
}

const ROUTE_TITLES: Record<RoutePath, string> = {
  '/': 'ATOMIC FRONTLINE — Official Tactical Shooter | PC, Android & Web',
  '/about': 'About the Game | ATOMIC FRONTLINE',
  '/features': 'Features | ATOMIC FRONTLINE',
  '/media': 'Media | ATOMIC FRONTLINE',
  '/updates': 'Updates | ATOMIC FRONTLINE',
  '/download': 'Download Centre | ATOMIC FRONTLINE',
  '/admin': 'Administrator Console | ATOMIC FRONTLINE',
  '/terms': 'Terms & Conditions | ATOMIC FRONTLINE',
  '/privacy': 'Privacy Policy | ATOMIC FRONTLINE',
};

function normalizePathname(pathname: string): string {
  if (pathname === '' || pathname === '/index.html') return '/';
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return trimmed || '/';
}

function isKnownPathname(pathname: string): boolean {
  return VALID_ROUTES.has(normalizePathname(pathname) as RoutePath);
}

function readCurrentRoute(): RoutePath {
  const path = normalizePathname(window.location.pathname) as RoutePath;
  return VALID_ROUTES.has(path) ? path : '/';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<RoutePath>(readCurrentRoute);
  const [notFound, setNotFound] = useState(() => !isKnownPathname(window.location.pathname));
  const [user, setUser] = useState<User | null>(auth?.currentUser ?? null);
  const [authHydrated, setAuthHydrated] = useState(false);
  const [adminAuth, setAdminAuth] = useState<AdminAuthState>({
    checked: false,
    isAdmin: false,
    via: 'none',
    localSessionToken: null,
  });

  const [content, setContent] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [builds, setBuilds] = useState<BuildsState>(EMPTY_BUILDS_STATE);
  const [releases, setReleases] = useState<ReleaseRecord[]>(INITIAL_RELEASES);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [updates, setUpdates] = useState<UpdatePost[]>(DEFAULT_UPDATES);

  const [authModal, setAuthModal] = useState<{ open: boolean; reason?: string }>({ open: false });
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(() =>
    readBannerDismissed(WEEKLY_BANNER_CONFIG.id),
  );
  const bannerVisible = !bannerDismissed;

  const [lightbox, setLightbox] = useState<{ items: GalleryItem[]; index: number | null }>({
    items: [],
    index: null,
  });

  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressState>({
    activeSlot: null,
    percent: 0,
    loadedBytes: 0,
    totalBytes: 0,
    statusText: '',
    error: null,
  });

  const refreshAll = useCallback(async () => {
    const [nextContent, nextBuilds, nextReleases, nextGallery, nextUpdates] = await Promise.all([
      fetchSiteContent(),
      fetchBuildsState(),
      fetchReleases(),
      fetchGallery(),
      fetchUpdates(),
    ]);
    setContent(nextContent);
    setBuilds(nextBuilds);
    setReleases(nextReleases);
    setGallery(nextGallery);
    setUpdates(nextUpdates);
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const startBuildDownload = useCallback((build: BuildArtifact, activeUser: User) => {
    executeRealDownload(build, activeUser, setDownloadProgress).catch((err) => {
      setDownloadProgress({
        activeSlot: null,
        percent: 0,
        loadedBytes: 0,
        totalBytes: 0,
        statusText: '',
        error: err instanceof Error ? err.message : 'Download failed.',
      });
    });
  }, []);

  const enterBrowserGame = useCallback(async (activeUser: User, nextTarget = '/play.html') => {
    try {
      const session = await verifyPlaySessionWithBackend(activeUser);
      if (!session.authorized) {
        setAuthModal({
          open: true,
          reason: 'Your session expired. Sign in again to play Atomic Frontline in your browser.',
        });
        return;
      }
      const safeNext = nextTarget.startsWith('/play') ? nextTarget : '/play.html';
      window.location.assign(safeNext);
    } catch (err) {
      setAuthModal({
        open: true,
        reason: err instanceof Error ? err.message : 'Authentication required before entering browser gameplay.',
      });
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    prepareAuth().finally(() => {
      if (!mounted) return;
    });

    const unsub = watchAuth(async (nextUser: User | null) => {
      if (!mounted) return;
      setUser(nextUser);
      setAuthHydrated(true);
      const status = await checkAdminStatus(nextUser);
      if (mounted) setAdminAuth(status);
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Handle direct redirect back from /play.html?auth=required&next=/play.html
  useEffect(() => {
    if (!authHydrated) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth') === 'required') {
      const nextParam = params.get('next') || '/play.html';
      if (user) {
        window.history.replaceState({}, '', window.location.pathname);
        void enterBrowserGame(user, nextParam);
      } else {
        savePostAuthIntent({ type: 'play', next: nextParam });
        setAuthModal({
          open: true,
          reason: 'Authentication is required to access Atomic Frontline browser gameplay. Sign in to continue.',
        });
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }, [authHydrated, user, enterBrowserGame]);

  // Resume pending redirect-based auth intent once builds + auth hydrate
  useEffect(() => {
    if (!authHydrated || !user) return;
    const intent = readPostAuthIntent();
    if (!intent) return;

    if (intent.type === 'play') {
      savePostAuthIntent(null);
      void enterBrowserGame(user, intent.next);
      return;
    }

    if (intent.type === 'download') {
    const map: Record<BuildSlot, BuildArtifact> = {
      android: builds.android,
      'android-1-0-1': builds.android101,
      'android-legacy': builds.androidLegacy,
      'pc-installer': builds.pcInstaller,
      'pc-installer-legacy': builds.pcInstallerLegacy,
      'pc-portable': builds.pcPortable,
      'pc-portable-legacy': builds.pcPortableLegacy,
    };
      const targetBuild = map[intent.slot];
      if (targetBuild.available) {
        savePostAuthIntent(null);
        startBuildDownload(targetBuild, user);
      }
    }
  }, [authHydrated, user, builds, enterBrowserGame, startBuildDownload]);

  useEffect(() => {
    document.title = notFound ? 'Page Not Found | ATOMIC FRONTLINE' : ROUTE_TITLES[route];
  }, [route, notFound]);

  useEffect(() => {
    const onPopState = () => {
      setNotFound(!isKnownPathname(window.location.pathname));
      setRoute(readCurrentRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path: RoutePath) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setNotFound(false);
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const launchBrowserGame = useCallback(() => {
    const activeUser = user || auth?.currentUser || null;
    if (!activeUser) {
      savePostAuthIntent({ type: 'play', next: '/play.html' });
      setAuthModal({
        open: true,
        reason: 'Authentication is required to play Atomic Frontline in your browser.',
      });
      return;
    }
    void enterBrowserGame(activeUser, '/play.html');
  }, [user, enterBrowserGame]);

  const handleRequestDownload = useCallback(
    (build: BuildArtifact) => {
      if (!build.available || !build.downloadUrl) return;
      const activeUser = user || auth?.currentUser || null;
      if (!activeUser) {
        savePostAuthIntent({ type: 'download', slot: build.slot });
        setAuthModal({
          open: true,
          reason: `Sign in with Google to download ${build.fileName}.`,
        });
        return;
      }
      startBuildDownload(build, activeUser);
    },
    [user, startBuildDownload],
  );

  const handlePostSignIn = useCallback(
    (signedUser?: User) => {
      const activeUser = signedUser || auth?.currentUser || user;
      setAuthModal({ open: false });
      if (!activeUser) return;
      const intent = readPostAuthIntent();
      if (!intent) return;
      if (intent.type === 'play') {
        savePostAuthIntent(null);
        void enterBrowserGame(activeUser, intent.next);
      } else if (intent.type === 'download') {
        const map: Record<BuildSlot, BuildArtifact> = {
          android: builds.android,
          'android-1-0-1': builds.android101,
          'android-legacy': builds.androidLegacy,
          'pc-installer': builds.pcInstaller,
          'pc-installer-legacy': builds.pcInstallerLegacy,
          'pc-portable': builds.pcPortable,
          'pc-portable-legacy': builds.pcPortableLegacy,
        };
        const target = map[intent.slot];
        if (target?.available) {
          savePostAuthIntent(null);
          startBuildDownload(target, activeUser);
        }
      }
    },
    [user, builds, enterBrowserGame, startBuildDownload],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#101114] text-[#F3F3F3]">
      <Navbar
        currentRoute={route}
        onNavigate={navigate}
        onPlayBrowser={launchBrowserGame}
        onOpenAuth={() => {
          savePostAuthIntent(null);
          setAuthModal({ open: true });
        }}
        user={user}
        adminAuth={adminAuth}
        logoUrl={content.logoUrl}
      />

      <WeeklyEngagementBanner
        visible={bannerVisible}
        onDismiss={() => {
          writeBannerDismissed(WEEKLY_BANNER_CONFIG.id);
          setBannerDismissed(true);
        }}
        onOpenBriefing={() => setAnnouncementOpen(true)}
        onPlayBrowser={launchBrowserGame}
        onNavigate={navigate}
      />

      <main className="flex-1">
        <Suspense
          fallback={
            <div className="min-h-[60vh] flex items-center justify-center font-tactical text-xs tracking-[0.2em] uppercase text-[#A0A3A8]">
              LOADING SECTOR...
            </div>
          }
        >
          {notFound && (
            <section className="mx-auto max-w-7xl px-5 sm:px-8 pt-44 pb-28 text-center">
              <p className="font-tactical text-xs font-bold tracking-[0.24em] uppercase text-[#D6A34A]">
                404 // Sector Not Found
              </p>
              <h1 className="font-display font-bold uppercase leading-[0.9] text-6xl sm:text-8xl mt-4">
                PAGE NOT FOUND
              </h1>
              <p className="text-[#A0A3A8] mt-5 max-w-xl mx-auto">
                This sector does not exist — the address may have moved or the link may be mistyped.
              </p>
              <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="af-btn-primary h-11 px-6 text-sm inline-flex items-center justify-center"
                >
                  RETURN HOME
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/download')}
                  className="af-btn-secondary h-11 px-6 text-sm inline-flex items-center justify-center"
                >
                  DOWNLOAD GAME
                </button>
              </div>
            </section>
          )}
          {!notFound && route === '/' && (
            <HomePage
              content={content}
              builds={builds}
              updates={updates}
              gallery={gallery}
              bannerVisible={bannerVisible}
              onNavigate={navigate}
              onPlayBrowser={launchBrowserGame}
              onOpenLightbox={(items, index) => setLightbox({ items, index })}
            />
          )}
          {!notFound && route === '/about' && (
            <AboutPage content={content} onNavigate={navigate} onPlayBrowser={launchBrowserGame} />
          )}
          {!notFound && route === '/features' && <FeaturesPage content={content} />}
          {!notFound && route === '/media' && (
            <MediaPage
              gallery={gallery}
              adminAuth={adminAuth}
              onNavigate={navigate}
              onOpenLightbox={(items, index) => setLightbox({ items, index })}
            />
          )}
          {!notFound && route === '/updates' && <UpdatesPage updates={updates} />}
          {!notFound && route === '/download' && (
            <DownloadPage
              builds={builds}
              releases={releases}
              user={user}
              adminAuth={adminAuth}
              downloadProgress={downloadProgress}
              onRequestDownload={handleRequestDownload}
              onPlayBrowser={launchBrowserGame}
              onOpenAuth={(reason) => {
                savePostAuthIntent(null);
                setAuthModal({ open: true, reason });
              }}
            />
          )}
          {!notFound && route === '/admin' && (
            <AdminPage
              user={user}
              adminAuth={adminAuth}
              builds={builds}
              gallery={gallery}
              updates={updates}
              content={content}
              onAdminAuthChange={setAdminAuth}
              onRefreshAll={refreshAll}
            />
          )}
          {!notFound && route === '/terms' && <TermsPage />}
          {!notFound && route === '/privacy' && <PrivacyPage />}
        </Suspense>
      </main>

      <Footer content={content} onNavigate={navigate} onPlayBrowser={launchBrowserGame} />

      <Suspense fallback={null}>
        {authModal.open && (
          <AuthGateModal
            open={authModal.open}
            reason={authModal.reason}
            user={user}
            adminAuth={adminAuth}
            onClose={() => {
              setAuthModal({ open: false });
              savePostAuthIntent(null);
            }}
            onAdminUnlocked={setAdminAuth}
            onOpenAdminPage={() => navigate('/admin')}
            onPostSignInAction={handlePostSignIn}
          />
        )}

        {lightbox.index !== null && (
          <MediaLightbox
            items={lightbox.items}
            activeIndex={lightbox.index}
            onClose={() => setLightbox({ items: [], index: null })}
            onChangeIndex={(index) => setLightbox((prev) => ({ ...prev, index }))}
          />
        )}

        {announcementOpen && (
          <AnnouncementBannerModal
            open={announcementOpen}
            onClose={() => setAnnouncementOpen(false)}
            onNavigate={navigate}
            onPlayBrowser={launchBrowserGame}
          />
        )}
      </Suspense>

      {!announcementOpen && (
        <button
          type="button"
          onClick={() => setAnnouncementOpen(true)}
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 flex items-center gap-2 sm:gap-2.5 px-3 py-2.5 sm:px-3.5 sm:py-2 bg-[#14161A]/95 border border-[#D6A34A]/55 text-[#F3F3F3] hover:border-[#D6A34A] hover:text-[#D6A34A] shadow-lg backdrop-blur-sm transition-colors"
          aria-label="Open featured weekend briefing banner"
        >
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D6A34A] opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#D6A34A]" />
          </span>
          <span className="hidden sm:inline font-tactical text-xs font-bold tracking-[0.14em] uppercase">
            {WEEKLY_BANNER_CONFIG.pillLabel}
          </span>
        </button>
      )}
    </div>
  );
};
