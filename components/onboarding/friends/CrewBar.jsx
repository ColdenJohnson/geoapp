// How big the crew is so far. Fills up to six.
import React, { useContext, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { StepContext } from '@/components/onboarding/stepContext';
import { CREW } from '@/components/onboarding/friends/usePicks';
import { usePalette } from '@/hooks/usePalette';
import { outExpo } from '@/lib/onboarding/feel';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function crewText(count) {
  if (count === 0) return 'Pick at least one';
  if (count < 3) return 'That’s a start';
  return count < CREW ? 'Now it’s a party' : 'Good crew';
}

export default function CrewBar({ count }) {
  const colors = usePalette();
  const { reduceMotion } = useContext(StepContext);
  const share = Math.min(count / CREW, 1);
  const filled = useSharedValue(0);
  useEffect(() => {
    filled.value = withTiming(share, { duration: reduceMotion ? 0 : 250, easing: outExpo });
  }, [filled, reduceMotion, share]);
  const bar = useAnimatedStyle(() => ({ width: `${filled.value * 100}%` }));
  return (
    <View style={styles.wrap} accessible accessibilityLabel={`${crewText(count)}. ${count} picked`}>
      <LinearGradient pointerEvents="none" colors={[`${colors.canvas}00`, colors.canvas]} style={styles.fade} />
      <View style={styles.row}>
        <Text style={[type.label, styles.text, { color: colors.text }]}>{crewText(count)}</Text>
        {count ? <Text style={[type.label, { color: colors.textMuted }]}>{count}</Text> : null}
      </View>
      <View style={[styles.track, { backgroundColor: colors.chip }]}>
        <Animated.View style={[styles.fill, { backgroundColor: colors.accent }, bar]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2, marginBottom: space.s2 },
  fade: { position: 'absolute', left: -space.s6, right: -space.s6, top: -space.s2 - 28, height: 28 }, // the grid runs out under it
  row: { flexDirection: 'row' },
  text: { flex: 1 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
