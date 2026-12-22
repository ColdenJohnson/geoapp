import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/hooks/usePalette';
import { radii, shadows, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function TutorialCallout({
  title,
  body,
  style,
  bubbleStyle,
  maxWidth,
  arrowPlacement = 'bottom',
  arrowSide = 'left',
  arrowOffset = 24,
  arrowStyle,
  testID,
}) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const resolvedArrowOffsetStyle = arrowSide === 'right'
    ? { marginRight: arrowOffset }
    : arrowSide === 'center'
      ? { alignSelf: 'center' }
      : { marginLeft: arrowOffset };

  return (
    <View pointerEvents="none" style={style} testID={testID}>
      {arrowPlacement === 'top' ? (
        <View style={[styles.arrowTop, resolvedArrowOffsetStyle, arrowStyle]} />
      ) : null}
      <View style={[styles.bubble, maxWidth ? { maxWidth } : null, bubbleStyle]}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      {arrowPlacement === 'bottom' ? (
        <View style={[styles.arrowBottom, resolvedArrowOffsetStyle, arrowStyle]} />
      ) : null}
    </View>
  );
}

// Inverted bubble (text-colored fill, canvas-colored copy): stands out in both modes without spending the accent.
function createStyles(colors) {
  return StyleSheet.create({
    bubble: {
      backgroundColor: colors.text,
      borderRadius: radii.media,
      paddingHorizontal: space.s4,
      paddingVertical: space.s3,
      ...shadows.float,
    },
    title: {
      ...type.label,
      color: colors.canvas,
      marginBottom: 2,
    },
    body: {
      ...type.meta,
      color: colors.canvas,
      lineHeight: 18,
    },
    arrowBottom: {
      width: 16,
      height: 16,
      marginTop: -8,
      backgroundColor: colors.text,
      transform: [{ rotate: '45deg' }],
    },
    arrowTop: {
      width: 16,
      height: 16,
      marginBottom: -8,
      backgroundColor: colors.text,
      transform: [{ rotate: '45deg' }],
    },
  });
}
