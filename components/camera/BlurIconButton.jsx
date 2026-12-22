// components/camera/BlurIconButton.jsx
// Round blurred icon button that sits ON a photo or camera preview (close, flash, timer, flip).
// `solid` = no blur, a faint light fill (for the black area around the preview). The tint is fixed dark, not themed: it has to read the same over any photo in both modes.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';

import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { sizes } from '@/theme/tokens';

export const ON_MEDIA_ICON = '#FFFFFF';

export default function BlurIconButton({
  name,
  onPress,
  active = false,
  solid = false,
  disabled = false,
  size = sizes.iconButton,
  accessibilityLabel,
  style,
  ...rest
}) {
  const colors = usePalette();
  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel}
      {...rest}
      onPress={onPress}
      disabled={disabled}
      style={[{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', opacity: disabled ? 0.4 : 1 }, style]}
    >
      {solid ? null : <BlurView pointerEvents="none" tint="dark" intensity={40} style={StyleSheet.absoluteFill} />}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: solid ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.28)' }]}
      />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <IconSymbol name={name} size={size * 0.42} color={active ? colors.accent : ON_MEDIA_ICON} weight="semibold" />
      </View>
    </PressableScale>
  );
}
