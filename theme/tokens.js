// theme/tokens.js
export const spacing = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  '2xl': 32,
  '4xl': 64,
};

// 8pt rhythm for new code (space.s2 = 8, s4 = 16 ...). Legacy `spacing` above is kept as-is so
// unconverted screens don't shift; migrate to `space` when you touch a screen.
export const space = {
  s1: 4,
  s2: 8,
  s3: 12,
  s4: 16,
  s5: 20,
  s6: 24,
  s8: 32,
  s10: 40,
  s12: 48,
  s16: 64,
};

// card/media/group/full are the v2 shape language; sm..round are legacy (pill is NOT fully round, use full).
export const radii = {
  sm: 10,
  md: 14,
  lg: 24,
  pill: 20,
  round: 999,
  card: 28, // sheets, feed cards, big sections
  media: 20, // photos inside cards
  group: 24, // grouped list containers
  full: 999, // pills and round buttons
};

// Minimum touch targets / sizes
export const sizes = {
  iconButton: 44,
  iconButtonLg: 52,
  tabBarHeight: 64,
  cameraButton: 64,
};

export const fontSizes = {
  sm: 13,
  md: 16,
  lg: 20,
  xl: 24,
  '2xl': 30,
};

// Shadow presets that render reasonably on iOS/Android
export const shadows = {
  bar: {
    shadowColor: '#000',
    shadowOpacity: 0.07,
    shadowOffset: { width: 0, height: -8 },
    shadowRadius: 18,
    elevation: 10,
  },
  chip: {
    shadowColor: '#000',
    shadowOpacity: 0.11,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 18,
    elevation: 7,
  },
  // v2: barely-there lift for floating things (tab bar, camera button). Cards use no shadow.
  float: {
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 16,
    elevation: 6,
  },
};
