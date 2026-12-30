// Real people on real side quests, passing by in circles: the one in the middle is large, its neighbors peek in from the sides.
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import { usePalette } from '@/hooks/usePalette';
import { outExpo, soft } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const EXAMPLES = [
  { photo: require('@/assets/onboarding/profile/garden.jpg'), quest: 'Get some sun' },
  { photo: require('@/assets/onboarding/profile/summit.jpg'), quest: 'Get to the top' },
  { photo: require('@/assets/onboarding/profile/bike.jpg'), quest: 'Go for a bike ride' },
  { photo: require('@/assets/onboarding/profile/bass.jpg'), quest: 'Play in a band' },
  { photo: require('@/assets/onboarding/profile/picnic.jpg'), quest: 'Have a picnic' },
  { photo: require('@/assets/onboarding/profile/book.jpg'), quest: 'Read outside' },
  { photo: require('@/assets/onboarding/profile/trail.jpg'), quest: 'Go for a hike' },
  { photo: require('@/assets/onboarding/profile/cosplay.jpg'), quest: 'Dress up for no reason' },
];
const COUNT = EXAMPLES.length;
const TURN_MS = 1600;
const FELT = 4; // haptics on the first few only
const SLIDE = { damping: 19, stiffness: 190, mass: 0.8 };
const SIDE_SCALE = 0.5;
const SPACING = 0.86; // from one center to the next, in circles

function Example({ index, at, swell, size }) {
  const { photo } = EXAMPLES[index];
  const animated = useAnimatedStyle(() => {
    // How far from the middle, the short way round: -1 is the one that just left, 1 the next.
    const raw = (((index - at.value) % COUNT) + COUNT) % COUNT;
    const from = raw > COUNT / 2 ? raw - COUNT : raw;
    const away = Math.min(1, Math.abs(from));
    return {
      opacity: Math.abs(from) > 1.6 ? 0 : 1 - away * 0.6,
      zIndex: away < 0.5 ? 1 : 0,
      transform: [
        { translateX: from * size * SPACING },
        { scale: (1 - away * SIDE_SCALE) * (1 + swell.value * 0.04 * (1 - away)) },
      ],
    };
  });
  return (
    <Animated.View style={[styles.photo, { width: size, height: size, borderRadius: size / 2 }, animated]}>
      <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" />
    </Animated.View>
  );
}

function Quest({ text, reduceMotion }) {
  const colors = usePalette();
  const shown = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => { shown.value = withDelay(80, withTiming(1, { duration: 220, easing: outExpo })); }, [shown]);
  const animated = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * 8 }] }));
  return (
    <Animated.View style={[styles.quest, { backgroundColor: colors.chip }, animated]}>
      <Text numberOfLines={1} style={[type.label, { color: colors.text }]}>{text}</Text>
    </Animated.View>
  );
}

export default function ExamplePhotos({ size, active, reduceMotion }) {
  const [turn, setTurn] = useState(0);
  const at = useSharedValue(0);
  const swell = useSharedValue(0);
  const turns = useRef(0);

  useEffect(() => {
    if (!active || reduceMotion) return undefined;
    const breathe = () => {
      swell.value = withSequence(withTiming(1, { duration: TURN_MS - 260, easing: Easing.inOut(Easing.ease) }), withTiming(0, { duration: 260 }));
    };
    breathe();
    const timer = globalThis.setInterval(() => {
      turns.current += 1;
      setTurn(turns.current);
      at.value = withSpring(turns.current, SLIDE);
      breathe();
      if (turns.current <= FELT) soft();
    }, TURN_MS);
    return () => globalThis.clearInterval(timer);
  }, [active, at, reduceMotion, swell]);

  return (
    <View
      style={styles.stage}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="photo-examples"
    >
      {EXAMPLES.map((example, index) => <Example key={example.quest} index={index} at={at} swell={swell} size={size} />)}
      <View style={[styles.questSlot, { marginTop: size - space.s4 }]}>
        <Quest key={turn} text={EXAMPLES[turn % COUNT].quest} reduceMotion={reduceMotion} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  photo: { position: 'absolute', overflow: 'hidden' },
  questSlot: { zIndex: 2 },
  quest: { borderRadius: radii.full, paddingHorizontal: space.s4, paddingVertical: space.s2 },
});
