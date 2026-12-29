// The friendship an invite created: their photo and yours meet. With Undo, because it happened by itself (SPEC 2.6).
import React, { useContext, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';

import Avatar from '@/components/friends/Avatar';
import { firstName } from '@/components/onboarding/friends/people';
import { StepContext } from '@/components/onboarding/stepContext';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { medium } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const SIZE = 48;
const MEET_MS = 700;

export default function InvitedBy({ person, me, onUndo }) {
  const colors = usePalette();
  const { active, reduceMotion } = useContext(StepContext);
  const apart = useSharedValue(reduceMotion ? 0 : 1);
  useEffect(() => {
    if (reduceMotion || !active) return undefined;
    apart.value = withDelay(MEET_MS, withSpring(0, { damping: 13, stiffness: 220, mass: 0.8 }));
    const timer = globalThis.setTimeout(medium, MEET_MS + 120); // as they touch
    return () => globalThis.clearTimeout(timer);
    // Once, when the card appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const left = useAnimatedStyle(() => ({ transform: [{ translateX: -apart.value * 18 }] }));
  const right = useAnimatedStyle(() => ({ transform: [{ translateX: apart.value * 18 }] }));
  const ring = { borderWidth: 2.5, borderColor: colors.surface };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]} testID={`invited-by-${person.uid}`}>
      <View style={styles.pair}>
        <Animated.View style={left}><Avatar user={person} size={SIZE} style={ring} /></Animated.View>
        <Animated.View style={[styles.me, right]}><Avatar user={me} size={SIZE} style={ring} /></Animated.View>
      </View>
      <Text style={[type.bodyStrong, styles.text, { color: colors.text }]}>
        {person.byCode ? `You and ${firstName(person)} are friends now.` : `${firstName(person)} invited you. You’re friends now.`}
      </Text>
      <PillButton label="Undo" size="sm" variant="secondary" onPress={() => onUndo(person)} testID={`undo-${person.uid}`} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.s3, padding: space.s3, borderRadius: radii.group },
  pair: { flexDirection: 'row', marginLeft: space.s1 },
  me: { marginLeft: -14 },
  text: { flex: 1 },
});
