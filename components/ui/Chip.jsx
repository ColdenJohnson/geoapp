// components/ui/Chip.jsx
// Small pill label (quest tag, filter, status). `selected` inverts (text-colored fill, canvas-colored label): selected
// reads clearly without spending the accent. Pass `onPress` to make it tappable (spring + tap haptic).
// `icon` is an SF symbol. `size`: 'md' (32) | 'sm' (26).
import React from 'react';
import { Text, View } from 'react-native';

import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { type } from '@/theme/typography';

export default function Chip({ label, icon, selected = false, onPress, size = 'md', style, ...rest }) {
  const colors = usePalette();
  const small = size === 'sm';
  const fg = selected ? colors.canvas : colors.text;
  const container = {
    height: small ? 26 : 32,
    paddingHorizontal: small ? 10 : 14,
    borderRadius: 999,
    backgroundColor: selected ? colors.text : colors.chip,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  };
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {icon ? <IconSymbol name={icon} size={small ? 12 : 14} color={fg} weight="semibold" /> : null}
      <Text style={[type.meta, { color: fg, fontWeight: '600', fontSize: small ? 12 : 13 }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );

  if (!onPress) {
    return <View {...rest} style={[container, style]}>{content}</View>;
  }
  return (
    <PressableScale {...rest} accessibilityState={{ selected }} onPress={onPress} style={[container, style]}>
      {content}
    </PressableScale>
  );
}
