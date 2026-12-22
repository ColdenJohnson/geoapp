// theme/palette.js
// v2 palettes ("quiet canvas, loud touch"). Dark is the default mode; see docs/DESIGN_V2.md.
//
// New semantic keys (use these in new/migrated code):
//   canvas        screen background
//   surface       cards / grouped lists sitting on the canvas
//   surfaceRaised one step above surface (inner tiles, inputs on a card, sheets)
//   chip          round icon buttons, secondary pills, chips (the "icon-button grey")
//   text / textMuted / divider
//   accent / accentTextOn   brand red; primary action, camera button, active states, unread dots ONLY
//   onMedia       white text/icons over photos (never on accent fills)
//   overlay       translucent wash over media (e.g. behind on-photo text)
//   scrim         full-screen dimmer behind modals/sheets
//   blurTint      translucent fill laid over BlurView so the blur reads the same on every backdrop
//   success / warning / danger
//
// Legacy keys (primary, bg, border, barBorder, primary_darkened, primaryTextOn, badge*) are kept as
// aliases so unconverted screens keep working. Screen agents: migrate off them when you touch a screen.

const legacy = (c) => ({
  primary: c.accent,
  primary_darkened: c.accentPressed,
  primaryTextOn: c.accentTextOn,
  bg: c.canvas,
  border: c.divider,
  barBorder: c.divider,
});

const lightBase = {
  scheme: 'light',
  canvas: '#EFEEEA',
  surface: '#FAFAF8',
  surfaceRaised: '#FFFFFF',
  chip: '#E2E1DA',
  text: '#1A1A1A',
  textMuted: '#75726B',
  divider: '#E4E3DC',
  accent: '#E8093F', // nudged a hair deeper than brand for contrast on the warm light canvas
  accentPressed: '#C4083A',
  accentTextOn: '#FFFFFF',
  onMedia: '#FFFFFF', // text and icons over photos (always white, over an overlay wash)
  overlay: 'rgba(0,0,0,0.38)',
  scrim: 'rgba(20,20,18,0.45)',
  blurTint: 'rgba(250,250,248,0.55)',
  success: '#1F9D69',
  warning: '#D97706',
  danger: '#D92D20',
};

const darkBase = {
  scheme: 'dark',
  canvas: '#0E0E0F',
  surface: '#1A1A1C',
  surfaceRaised: '#242426',
  chip: '#2E2E31',
  text: '#F4F2EE',
  textMuted: '#9A9892',
  divider: '#2A2A2D',
  accent: '#EB0A46',
  accentPressed: '#C4083A',
  accentTextOn: '#FFFFFF',
  onMedia: '#FFFFFF', // text and icons over photos (always white, over an overlay wash)
  overlay: 'rgba(0,0,0,0.45)',
  scrim: 'rgba(0,0,0,0.6)',
  blurTint: 'rgba(40,40,43,0.62)',
  success: '#34D399',
  warning: '#FBBF24',
  danger: '#F87171',
};

export const light = {
  ...lightBase,
  ...legacy(lightBase),
  // profile badges
  badgeEarnedBg: '#E8093F',
  badgeEarnedIcon: '#FFFFFF',
  badgeLockedBg: '#B8B2AC',
  badgeLockedIcon: '#FDFCFB',
};

export const dark = {
  ...darkBase,
  ...legacy(darkBase),
  // profile badges
  badgeEarnedBg: '#EB0A46',
  badgeEarnedIcon: '#FFFFFF',
  badgeLockedBg: '#4A4A4E',
  badgeLockedIcon: '#F4F2EE',
};
