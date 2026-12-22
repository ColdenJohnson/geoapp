// Legacy screen header, restyled to v2 (new screens use ScreenHeader): round chip back button,
// display-font title, no hairline.
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import IconButton from '@/components/ui/IconButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function AppHeader({
  title = null,
  subtitle = null,
  onBack = null,
  backText = null,
  right = null,
  transparent = false,
  style,
}) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={[styles.container, transparent && styles.transparent, style]}>
      <View style={styles.topRow}>
        {onBack ? (
          <View style={styles.backRow}>
            <IconButton name="chevron.left" onPress={onBack} accessibilityLabel={backText || 'Back'} />
            {backText ? <Text style={styles.backText}>{backText}</Text> : null}
          </View>
        ) : <View style={styles.backSpacer} />}
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {title ? (
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      ) : null}
      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    container: {
      paddingHorizontal: space.s5,
      paddingBottom: space.s3,
      backgroundColor: colors.canvas,
    },
    transparent: {
      backgroundColor: 'transparent',
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 44,
    },
    backRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s2,
    },
    backSpacer: {
      height: 44,
    },
    backText: {
      ...type.label,
      color: colors.text,
    },
    right: {
      marginLeft: space.s3,
    },
    title: {
      marginTop: space.s3,
      ...type.displayL,
      color: colors.text,
    },
    subtitle: {
      marginTop: 2,
      ...type.meta,
      color: colors.textMuted,
    },
  });
}
