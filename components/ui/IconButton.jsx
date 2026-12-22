// components/ui/IconButton.jsx
// Round icon button in the chip grey (back, settings, edit, more). 44pt default, `size="lg"` = 52.
// `name` is an SF symbol (IconSymbol); or pass your own `children`. `variant="accent"` is the accent fill
// (use for the ONE primary round action on a screen). `unread` shows an accent dot top-right.
import React from 'react';
import { View } from 'react-native';

import PressableScale from '@/components/ui/PressableScale';
import UnreadDot from '@/components/ui/UnreadDot';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { sizes } from '@/theme/tokens';

export default function IconButton({
  name,
  children,
  onPress,
  size = 'md',
  variant = 'chip',
  unread = false,
  haptic = 'tap',
  accessibilityLabel,
  style,
  ...rest
}) {
  const colors = usePalette();
  const dim = size === 'lg' ? sizes.iconButtonLg : sizes.iconButton;
  const isAccent = variant === 'accent';
  const iconColor = isAccent ? colors.accentTextOn : colors.text;

  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel}
      {...rest}
      haptic={haptic}
      onPress={onPress}
      style={[
        {
          width: dim,
          height: dim,
          borderRadius: dim / 2,
          backgroundColor: isAccent ? colors.accent : colors.chip,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      {children ?? (name ? <IconSymbol name={name} size={dim * 0.45} color={iconColor} weight="semibold" /> : null)}
      {unread ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 2, right: 2 }}>
          <UnreadDot ringColor={colors.canvas} />
        </View>
      ) : null}
    </PressableScale>
  );
}
