// components/ui/PillButton.jsx
// Fully round text button. variant: 'primary' (accent fill, the one main action), 'secondary' (chip grey),
// 'ghost' (no fill, text only). One short word where possible. `loading` shows a spinner and blocks presses.
// Primary defaults to the `primary` (medium impact) haptic; others to `tap`. `size`: 'md' (52) | 'sm' (40).
import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { type } from '@/theme/typography';

export default function PillButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  haptic,
  style,
  ...rest
}) {
  const colors = usePalette();
  const bg = variant === 'primary' ? colors.accent : variant === 'secondary' ? colors.chip : 'transparent';
  const fg = variant === 'primary' ? colors.accentTextOn : colors.text;
  const height = size === 'sm' ? 40 : 52;

  return (
    <PressableScale
      accessibilityLabel={label}
      {...rest}
      haptic={haptic === undefined ? (variant === 'primary' ? 'primary' : 'tap') : haptic}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        {
          height,
          paddingHorizontal: size === 'sm' ? 18 : 28,
          borderRadius: height / 2,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {loading ? <ActivityIndicator size="small" color={fg} /> : null}
        {icon && !loading ? <IconSymbol name={icon} size={18} color={fg} weight="semibold" /> : null}
        <Text style={[type.label, { color: fg }]} numberOfLines={1}>{label}</Text>
      </View>
    </PressableScale>
  );
}
