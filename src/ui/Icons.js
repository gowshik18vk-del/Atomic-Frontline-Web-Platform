/**
 * Consistent monochrome vector SVG icons (Gold #ffc83d & White #eef2f5 on dark glass).
 * Eliminates all mismatched emojis and ensures AAA tactical battle-royale visual polish.
 */

const svgWrap = (content, viewBox = '0 0 24 24', cls = 'ui-svg-icon') =>
  `<svg class="${cls}" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;

export const ICONS = {
  lobby: svgWrap(
    `<path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1v-9.5z"/>`
  ),
  armory: svgWrap(
    `<path d="M4 18l5-5m3 3l-5-5m13-4l-7 7-3-3 7-7a2 2 0 012.8 0l.2.2a2 2 0 010 2.8zM14 6l4 4M2 22l4-4"/>`
  ),
  multiplayer: svgWrap(
    `<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a15 15 0 010 18M12 3a15 15 0 000 18"/>`
  ),
  store: svgWrap(
    `<path d="M3 7l2-4h14l2 4M3 7h18v13a1 1 0 01-1 1H4a1 1 0 01-1-1V7zM9 11a3 3 0 006 0"/>`
  ),
  friends: svgWrap(
    `<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>`
  ),
  settings: svgWrap(
    `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/>`
  ),
  micOn: svgWrap(
    `<path d="M12 2a3 3 0 00-3 3v7a3 3 0 006 0V5a3 3 0 00-3-3z"/><path d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8"/>`
  ),
  micOff: svgWrap(
    `<line x1="2" y1="2" x2="22" y2="22"/><path d="M9 9v3a3 3 0 005.12 2.12M15 9.34V5a3 3 0 00-5.94-.6"/><path d="M19 10v2a7 7 0 01-11.83 5.17M5 10v2a6.97 6.97 0 002.04 4.96M12 19v4M8 23h8"/>`
  ),
  chat: svgWrap(
    `<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/>`
  ),
  diamond: svgWrap(
    `<path d="M6 3h12l4 6-10 12L2 9l4-6zM2 9h20M12 21L7.5 9M12 21l4.5-12M6 3l1.5 6M18 3l-1.5 6"/>`
  ),
  gold: svgWrap(
    `<polygon points="12 2 21 7 21 17 12 22 3 17 3 7"/><circle cx="12" cy="12" r="4"/><path d="M12 8v8M10 10h4"/>`
  ),
  play: svgWrap(
    `<polygon points="6 4 20 12 6 20 6 4" fill="currentColor"/>`
  ),
  pass: svgWrap(
    `<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><path d="M7 15h2M12 15h5"/>`
  ),
  spin: svgWrap(
    `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M12 3v7M12 14v7M3 12h7M14 12h7M5.6 5.6l5 5M13.4 13.4l5 5M18.4 5.6l-5 5M10.6 13.4l-5 5"/>`
  ),
  ranked: svgWrap(
    `<path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4zM12 7v10M9 11l3-3 3 3"/>`
  ),
  map: svgWrap(
    `<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>`
  ),
  invite: svgWrap(
    `<path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>`
  ),
  plus: svgWrap(
    `<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>`
  ),
  back: svgWrap(
    `<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>`
  ),
  close: svgWrap(
    `<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>`
  ),
  check: svgWrap(
    `<polyline points="20 6 9 17 4 12"/>`
  ),
  crosshair: svgWrap(
    `<circle cx="12" cy="12" r="8"/><line x1="12" y1="2" x2="12" y2="7"/><line x1="12" y1="17" x2="12" y2="22"/><line x1="2" y1="12" x2="7" y2="12"/><line x1="17" y1="12" x2="22" y2="12"/>`
  ),
  layout: svgWrap(
    `<rect x="2.5" y="4" width="19" height="16" rx="2"/><line x1="2.5" y1="9" x2="21.5" y2="9"/><line x1="9" y1="9" x2="9" y2="20"/><line x1="15" y1="13" x2="21" y2="13"/><line x1="15" y1="16.5" x2="21" y2="16.5"/>`
  ),
  flame: svgWrap(
    `<path d="M8.5 14.5A4.5 4.5 0 0013 19c2.4 0 4-1.8 4-4 0-3.5-3-5.5-4-8.5C11.5 9 10 10.5 10 12c0 1.2.6 1.8.6 1.8-.8-.2-1.5-.7-1.8-1.4-.4 1.2-.2 2.4.7 3.1z"/>`
  ),
  shield: svgWrap(
    `<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>`
  ),
  rotate: svgWrap(
    `<path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.57-8.38l5.67-5.67"/>`
  ),
  lock: svgWrap(
    `<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>`
  ),
  cart: svgWrap(
    `<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6"/>`
  ),
  calendar: svgWrap(
    `<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>`
  ),
  trophy: svgWrap(
    `<path d="M6 9H4a2 2 0 01-2-2V5a2 2 0 012-2h2M18 9h2a2 2 0 002-2V5a2 2 0 00-2-2h-2M6 3h12v7a6 6 0 01-12 0V3zM12 16v5M8 21h8"/>`
  ),
  gift: svgWrap(
    `<polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z"/>`
  ),
  mail: svgWrap(
    `<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>`
  ),
  rankWings: svgWrap(
    `<path d="M12 2l3 4 5-1-2 5 4 3-5 2 1 5-5-3-3 4-3-4-5 3 1-5-5-2 4-3-2-5 5 1 3-4z"/><polygon points="12 6 14 10 18 10 15 13 16 17 12 14 8 17 9 13 6 10 10 10"/>`
  ),
  flag: svgWrap(
    `<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>`
  ),
  weapon: svgWrap(
    `<path d="M2 13h4l2-3h7l1-2h4l2 3-1 2h-3l-1 3H6l-2-1H2zM14 10l-1 3M18 10l-1 3M9 13l-1 4h-2l1-4"/>`
  ),
};
