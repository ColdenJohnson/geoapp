// How big the crew is so far, with their photos. Fills up to five.
import React, { useContext, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import Avatar from '@/components/friends/Avatar';
import { StepContext } from '@/components/onboarding/stepContext';
import { CREW } from '@/components/onboarding/friends/usePicks';
import { usePalette } from '@/hooks/usePalette';
import { outExpo } from '@/lib/onboarding/feel';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const FACE = 30;

export function crewText(count) {
  if (count === 0) return 'Pick at least one';
  if (count < 3) return 'That’s a start';
  return count < CREW ? 'Now it’s a party' : 'Good crew';
}

export default function CrewBar({ people }) {
  const count = people.length;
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
      <View style={styles.row}>
        <Text style={[type.label, styles.text, { color: colors.text }]}>{crewText(count)}</Text>
        {people.slice(0, CREW).map((person, index) => (
          <Avatar key={person.uid} user={person} size={FACE} style={{ marginLeft: index ? -8 : 0, borderWidth: 2, borderColor: colors.canvas }} />
        ))}
        {count > CREW ? <Text style={[type.label, styles.more, { color: colors.textMuted }]}>{`+${count - CREW}`}</Text> : null}
      </View>
      <View style={[styles.track, { backgroundColor: colors.chip }]}>
        <Animated.View style={[styles.fill, { backgroundColor: colors.accent }, bar]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2, marginBottom: space.s2 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: FACE },
  text: { flex: 1 },
  more: { marginLeft: space.s1 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
