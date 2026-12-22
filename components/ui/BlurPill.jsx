// components/ui/BlurPill.jsx
// Blurred, translucent container: the floating tab bar, the camera button backdrop and on-photo
// reaction pills. A palette `blurTint` fill sits over the BlurView so it reads the same over any backdrop.
// `radius` defaults to fully round. Children are laid out like a normal View (row/centered via `style`).
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';

import { useIsDarkMode, usePalette } from '@/hooks/usePalette';
import { radii } from '@/theme/tokens';

export default function BlurPill({ intensity = 60, radius = radii.full, tint, style, children, ...rest }) {
  const colors = usePalette();
  const isDark = useIsDarkMode();
  return (
    <View {...rest} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      <BlurView
        pointerEvents="none"
        tint={tint ?? (isDark ? 'dark' : 'light')}
        intensity={intensity}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.blurTint }]} />
      {children}
    </View>
  );
}
