// Watch the film again: a faint, small icon at the top left, the same on the film and on the login page. The part you can tap is 44 pt.
import React from 'react';

import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { sizes } from '@/theme/tokens';

const ICON = 16;
const INSET = (sizes.iconButton - ICON) / 2;

export default function ReplayButton(props) {
  const colors = usePalette();
  return (
    <PressableScale accessibilityLabel="Replay the video" {...props} style={{ width: sizes.iconButton, height: sizes.iconButton, marginLeft: -INSET, alignItems: 'center', justifyContent: 'center' }}>
      <IconSymbol name="arrow.counterclockwise" size={ICON} color={colors.onMedia} weight="semibold" style={{ opacity: 0.55 }} />
    </PressableScale>
  );
}
