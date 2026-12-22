// components/ui/BottomBar.jsx
// Legacy bottom bar container, restyled to v2: canvas background, no hairline or shadow.
import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';

export default function BottomBar({ children, style }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={[styles.bar, style]}>
      <View style={styles.inner}>{children}</View>
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    bar: {
      backgroundColor: colors.canvas,
      paddingHorizontal: space.s4,
      paddingTop: space.s2,
      paddingBottom: space.s3,
      zIndex: 10,
    },
    inner: { maxWidth: 720, width: '100%', alignSelf: 'center' },
  });
}
