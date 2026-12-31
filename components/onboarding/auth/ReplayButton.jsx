// Watch the film again: a faint, small icon at the top left, the same on the film and on the login page. The part you can tap is 44 pt.
import React from 'react';
import { StyleSheet } from 'react-native';

import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { sizes } from '@/theme/tokens';

const ICON = 16;
const INSET = (sizes.iconButton - ICON) / 2;

export default function ReplayButton(props) {
  const colors = usePalette();
  return (
    <PressableScale accessibilityLabel="Replay the video" {...props} style={styles.button}>
      <IconSymbol name="arrow.counterclockwise" size={ICON} color={colors.onMedia} weight="semibold" style={styles.icon} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { width: sizes.iconButton, height: sizes.iconButton, marginLeft: -INSET, alignItems: 'center', justifyContent: 'center' },
  icon: { opacity: 0.6, shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } }, // the shadow is for the film's light pictures
});
