import type { WeeklyBannerConfig } from './types';

/**
 * Weekly Saturday Evening Banner Configuration (updated every Saturday at 6:00 PM IST).
 * Changing `id` automatically resurfaces the top engagement banner for returning visitors.
 */
export const WEEKLY_BANNER_CONFIG: WeeklyBannerConfig = {
  id: 'sat-drop-2026-12-12-ed01',
  edition: 'SATURDAY DROP // EDITION 01',
  updatedAtLabel: 'LIVE WEEKEND EDITION · VERIFIED',
  badge: 'LIVE WEEKEND SPOTLIGHT',
  pillLabel: 'WEEKEND DROP · LIVE BRIEFING',
  headline: 'ASHFALL SQUAD NIGHT —',
  accentHeadline: 'DROP HOT, OWN THE ZONE',
  summary:
    'Lock in your 4-player squad across Ashfall Island’s 14 tactical sectors or test your economy instincts in best-of-7 Strike Squad at Dockyard Harbor. High-DPI mobile controls, 6-slot Gunsmith tuning, and instant WebGL2 browser play are live now.',
  tickerItems: [
    '2,400m × 2,400m Ashfall Island · C-130 Insertion Live',
    '4v4 Strike Squad Economy Rounds at Dockyard Harbor',
    '12 Firearms + 6-Slot Live Gunsmith Customization',
    'Play Instantly in Browser (WebGL2) · Windows & Android Builds Ready',
  ],
  backdropImageUrl: '/assets/loading-squad.jpg',
  primaryCta: {
    label: 'PLAY IN BROWSER',
    action: 'play',
  },
  secondaryCta: {
    label: 'LATEST PATCH NOTES',
    action: 'navigate',
    route: '/updates',
  },
  highlights: [
    {
      tag: 'FEATURED MODE',
      title: 'ASHFALL BATTLE ROYALE',
      detail: 'Drop from C-130 transport across 14 sectors, pilot 4x4 MRAPs, and outmaneuver the closing zone.',
      metric: '14 SECTORS',
    },
    {
      tag: 'ARSENAL SPOTLIGHT',
      title: '6-SLOT GUNSMITH LAB',
      detail: 'Dial in optics, muzzles, barrels, grips, mags, and tac lasers with deterministic recoil feedback.',
      metric: '12 WEAPONS',
    },
    {
      tag: 'WEEKEND READY',
      title: 'CROSS-PLATFORM SQUADS',
      detail: 'Jump straight into WebGL2 browser action or deploy on Windows (.exe) and Android (.apk).',
      metric: '60 HZ SIM',
    },
  ],
  footerNote: 'NEW TACTICAL SPOTLIGHT DROPS EVERY SATURDAY AT 6:00 PM IST',
};
