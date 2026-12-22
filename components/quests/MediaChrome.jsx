// components/quests/MediaChrome.jsx
// Small controls that sit ON a quest photo: a dark blur + overlay wash so they read over any photo in both
// modes. Quests without a teaser photo have no photo to blur, so `onMedia={false}` falls back to the chip grey.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';

import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { radii } from '@/theme/tokens';

// Foreground (text/icon) color for content on a quest card. accentTextOn is white in both modes, which is
// what we want over a dimmed photo; with no photo the card is a plain surface so regular text color is used.
export function useMediaForeground(onMedia) {
  const colors = usePalette();
  return onMedia ? colors.accentTextOn : colors.text;
}

function Backdrop({ onMedia }) {
  const colors = usePalette();
  if (!onMedia) return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.chip }]} />;
  return (
    <>
      <BlurView pointerEvents="none" tint="dark" intensity={40} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
    </>
  );
}

export function MediaPill({ onMedia = true, style, children, ...rest }) {
  return (
    <View {...rest} style={[{ borderRadius: radii.full, overflow: 'hidden' }, style]}>
      <Backdrop onMedia={onMedia} />
      {children}
    </View>
  );
}

export function MediaIconButton({ name, onMedia = true, size = 40, style, ...rest }) {
  const fg = useMediaForeground(onMedia);
  return (
    <PressableScale
      hitSlop={4}
      {...rest}
      style={[
        { width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
        style,
      ]}
    >
      <Backdrop onMedia={onMedia} />
      <IconSymbol name={name} size={size * 0.45} color={fg} weight="semibold" />
    </PressableScale>
  );
}
