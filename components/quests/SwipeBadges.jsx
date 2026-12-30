// components/quests/SwipeBadges.jsx
// Quiet labels that fade in on the top card while it's dragged: right = Join, left = Skip, up = Save/Remove.
import React from 'react';
import { Animated, StyleSheet, Text } from 'react-native';

import { MediaPill } from '@/components/quests/MediaChrome';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import { usePalette } from '@/hooks/usePalette';

export default function SwipeBadges({ joinOpacity, skipOpacity, saveOpacity, saveLabel, canSkip = true, canSave = true }) {
  const colors = usePalette();
  const badge = (opacity, label, position) => (
    <Animated.View pointerEvents="none" style={[styles.badge, position, { opacity }]}>
      <MediaPill style={{ height: 36, paddingHorizontal: space.s4, justifyContent: 'center' }}>
        <Text style={[type.label, { color: colors.onMedia }]}>{label}</Text>
      </MediaPill>
    </Animated.View>
  );
  return (
    <>
      {badge(joinOpacity, 'Join', styles.left)}
      {canSkip ? badge(skipOpacity, 'Skip', styles.right) : null}
      {canSave ? badge(saveOpacity, saveLabel, styles.center) : null}
    </>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', top: 72, zIndex: 12 },
  left: { left: space.s5 },
  right: { right: space.s5 },
  center: { alignSelf: 'center' },
});
