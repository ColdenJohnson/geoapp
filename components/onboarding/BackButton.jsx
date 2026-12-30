// The round back button of a step, top left. StepScreen and PermissionPrimer draw it themselves; `floating` is for a step with its own layout.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import IconButton from '@/components/ui/IconButton';
import { sizes, space } from '@/theme/tokens';

export const BAR = sizes.iconButton + space.s2; // the height of the bar it sits in

export default function BackButton({ onPress, floating = false }) {
  const insets = useSafeAreaInsets();
  if (!onPress) return null;
  const button = <IconButton name="chevron.left" accessibilityLabel="Go back" onPress={onPress} testID="onb-back" />;
  return floating ? <View pointerEvents="box-none" style={[styles.floating, { top: insets.top }]}>{button}</View> : button;
}

const styles = StyleSheet.create({
  floating: { position: 'absolute', left: space.s4, height: BAR, justifyContent: 'center' },
});
