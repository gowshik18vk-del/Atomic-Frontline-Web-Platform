export type RoutePath =
  | '/'
  | '/about'
  | '/features'
  | '/media'
  | '/updates'
  | '/download'
  | '/admin'
  | '/terms'
  | '/privacy';

export type BuildSlot =
  | 'android'
  | 'android-1-0-1'
  | 'android-legacy'
  | 'pc-installer'
  | 'pc-installer-legacy'
  | 'pc-portable'
  | 'pc-portable-legacy';

export interface BuildArtifact {
  slot: BuildSlot;
  available: boolean;
  comingSoon: boolean;
  fileName: string;
  version: string;
  sizeBytes: number;
  sizeLabel: string;
  releaseDate: string;
  minRequirement: string;
  systemRequirements: {
    minimum: string[];
    recommended: string[];
  };
  releaseNotes: string[];
  downloadUrl: string;
  storagePath?: string;
  source: 'firebase' | 'local' | 'github' | 'none';
  updatedAt?: string;
}

export interface BuildsState {
  android: BuildArtifact;
  android101: BuildArtifact;
  androidLegacy: BuildArtifact;
  pcInstaller: BuildArtifact;
  pcInstallerLegacy: BuildArtifact;
  pcPortable: BuildArtifact;
  pcPortableLegacy: BuildArtifact;
}

export interface ReleaseRecord {
  id: string;
  slot: BuildSlot;
  platformLabel: string;
  formatLabel: '.apk' | '.exe';
  version: string;
  fileName: string;
  sizeBytes: number;
  sizeLabel: string;
  releaseDate: string;
  releaseNotes: string[];
  downloadUrl?: string;
  storagePath?: string;
  createdAt: number;
}

export interface GalleryItem {
  id: string;
  type: 'screenshot' | 'video';
  title: string;
  caption: string;
  category: string;
  url: string;
  thumbnailUrl?: string;
  storagePath?: string;
  aspectRatio?: string;
  createdAt: number;
  isPromo?: boolean;
}

export interface UpdatePost {
  id: string;
  tag: string;
  version: string;
  date: string;
  title: string;
  summary: string;
  body: string[];
  author: string;
  createdAt: number;
}

export interface FeatureItem {
  id: string;
  category:
    | 'Combat'
    | 'Maps and Environments'
    | 'Weapons and Equipment'
    | 'Multiplayer'
    | 'Game Modes'
    | 'Performance and Graphics';
  title: string;
  description: string;
  specs: string[];
  status: 'LIVE' | 'COMING SOON';
}

export interface SocialLink {
  label: string;
  url: string;
}

export interface SiteContent {
  gameName: string;
  tagline: string;
  logoUrl: string;
  heroImageUrl: string;
  heroVideoUrl: string;
  introLabel: string;
  introTitle: string;
  introBody: string;
  aboutOverviewTitle: string;
  aboutOverviewBody: string;
  aboutConceptTitle: string;
  aboutConceptBody: string;
  aboutEnvironmentTitle: string;
  aboutEnvironmentBody: string;
  aboutModesTitle: string;
  aboutModesBody: string;
  aboutCombatTitle: string;
  aboutCombatBody: string;
  aboutPlatformsTitle: string;
  aboutPlatformsBody: string;
  features: FeatureItem[];
  socialLinks: SocialLink[];
  copyrightText: string;
}

export interface DownloadProgressState {
  activeSlot: BuildSlot | null;
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  statusText: string;
  error: string | null;
}

export interface AdminAuthState {
  checked: boolean;
  isAdmin: boolean;
  via: 'firebase' | 'local-session' | 'none';
  localSessionToken: string | null;
}

export interface BannerHighlight {
  tag: string;
  title: string;
  detail: string;
  metric: string;
}

export interface BannerCta {
  label: string;
  action: 'play' | 'navigate';
  route?: RoutePath;
}

export interface WeeklyBannerConfig {
  id: string;
  edition: string;
  updatedAtLabel: string;
  badge: string;
  pillLabel: string;
  headline: string;
  accentHeadline: string;
  summary: string;
  tickerItems: string[];
  backdropImageUrl: string;
  primaryCta: BannerCta;
  secondaryCta: BannerCta;
  highlights: BannerHighlight[];
  footerNote: string;
}
