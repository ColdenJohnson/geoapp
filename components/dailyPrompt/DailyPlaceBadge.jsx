// components/dailyPrompt/DailyPlaceBadge.jsx
// Small medal for a photo that placed 1st/2nd/3rd in a daily quest (`daily_place` on the photo). Permanent, and
// independent of later Elo. Renders nothing for any other place, so callers can pass the field straight through.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { displayFonts } from '@/theme/typography';

// Medal colors are meaning, not theme: same in dark and light.
const PLACE_COLORS = { 1: '#D4AF37', 2: '#B8B8B8', 3: '#CD7F32' };
const PLACE_LABELS = { 1: '1st', 2: '2nd', 3: '3rd' };
const INK = '#1A1A1A'; // readable on all three medals

export function placeColor(place) {
  return PLACE_COLORS[place] || null;
}

export default function DailyPlaceBadge({ place, size = 26, style }) {
  const color = placeColor(place);
  if (!color) return null;
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={`${PLACE_LABELS[place]} place in the daily quest`}
      testID={`daily-place-${place}`}
      style={[
        styles.badge,
        { minWidth: size * 1.5, height: size, borderRadius: size / 2, paddingHorizontal: size * 0.3, backgroundColor: color },
        style,
      ]}
    >
      <Text allowFontScaling={false} style={[styles.text, { fontSize: size * 0.56, lineHeight: size * 0.76 }]}>
        {PLACE_LABELS[place]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: displayFonts.black, color: INK },
});
