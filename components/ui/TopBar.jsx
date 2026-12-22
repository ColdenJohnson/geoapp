// Legacy title bar, restyled to v2 (new screens use ScreenHeader). No hairline; canvas background.
import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function TopBar({ title, subtitle, right = null, style }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={[styles.container, style]}>
      <View style={styles.texts}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.s5,
      paddingVertical: space.s3,
      backgroundColor: colors.canvas,
    },
    texts: {
      flex: 1,
      paddingRight: space.s3,
    },
    title: {
      ...type.displayM,
      color: colors.text,
    },
    subtitle: {
      ...type.meta,
      color: colors.textMuted,
    },
    right: {
      marginLeft: space.s3,
    },
  });
}
