// What a notification from us looks like: one drops in above the card, waits, and makes room for the next.
import React, { useContext, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StepContext } from '@/components/onboarding/stepContext';
import { usePalette } from '@/hooks/usePalette';
import { motion, soft } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const EXAMPLES = [
  { title: 'You’ve been challenged', body: 'Swim in a lake', photo: require('@/assets/onboarding/notif/lake-swim.jpg') },
  { title: 'New comment on your photo', body: 'ok this one wins', photo: require('@/assets/onboarding/notif/mountain-top-selfie.jpg') },
  { title: 'Today’s quest is here', body: 'Meet a new dog', photo: require('@/assets/onboarding/notif/brown-dog-head-tilt.jpg') },
];
const FIRST_MS = 900; // after the card
const SHOWN_MS = 2600;
const DROP = { damping: 17, stiffness: 190, mass: 0.8 };

function Banner({ title, body, photo }) {
  const colors = usePalette();
  const { reduceMotion } = useContext(StepContext);
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = reduceMotion ? withTiming(1, { duration: motion.reduced }) : withSequence(
      withSpring(1, DROP),
      withDelay(SHOWN_MS - 1100, withTiming(0, { duration: motion.leave })),
    );
  }, [reduceMotion, shown]);
  const animated = useAnimatedStyle(() => ({
    opacity: Math.min(1, shown.value * 1.4),
    transform: [{ translateY: reduceMotion ? 0 : (1 - shown.value) * -90 }, { scale: reduceMotion ? 1 : 0.92 + shown.value * 0.08 }],
  }));
  return (
    <Animated.View style={[styles.banner, { backgroundColor: colors.surface }, animated]}>
      <Image source={photo} style={styles.photo} />
      <View style={styles.fill}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[type.label, { color: colors.text }]}>{title}</Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[type.meta, { color: colors.textMuted }]}>{body}</Text>
      </View>
    </Animated.View>
  );
}

export default function NotifPreview() {
  const insets = useSafeAreaInsets();
  const { active, reduceMotion } = useContext(StepContext);
  const [count, setCount] = useState(0); // banners shown so far
  useEffect(() => {
    if (!active || (reduceMotion && count)) return undefined; // Reduce Motion: one, and it stays
    const timer = globalThis.setTimeout(() => {
      if (count < EXAMPLES.length && !reduceMotion) soft(); // the first round only
      setCount(count + 1);
    }, count ? SHOWN_MS : FIRST_MS);
    return () => globalThis.clearTimeout(timer);
  }, [active, count, reduceMotion]);
  return (
    <View style={[styles.place, { top: insets.top + space.s2 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {count ? <Banner key={count} {...EXAMPLES[(count - 1) % EXAMPLES.length]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  place: { position: 'absolute', left: space.s5, right: space.s5 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.s3, padding: space.s3, borderRadius: radii.group },
  photo: { width: 44, height: 44, borderRadius: 12 },
});
