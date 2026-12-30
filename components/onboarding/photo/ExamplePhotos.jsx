// Real people, passing by in circles: the one in the middle is large, its neighbors peek in from the sides.
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  Easing, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import { soft } from '@/lib/onboarding/feel';

const EXAMPLES = [
  require('@/assets/onboarding/profile/summit.jpg'),
  require('@/assets/onboarding/profile/mirror.jpg'),
  require('@/assets/onboarding/profile/bass.jpg'),
  require('@/assets/onboarding/profile/beach.jpg'),
  require('@/assets/onboarding/profile/cosplay.jpg'),
  require('@/assets/onboarding/profile/stage.jpg'),
];
const COUNT = EXAMPLES.length;
const TURN_MS = 1600;
const FELT = 4; // haptics on the first few only
const SLIDE = { damping: 19, stiffness: 190, mass: 0.8 };
const SIDE_SCALE = 0.5;
const SPACING = 0.86; // from one center to the next, in circles

function Example({ index, at, swell, size }) {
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
      <Image source={EXAMPLES[index]} style={StyleSheet.absoluteFill} contentFit="cover" />
    </Animated.View>
  );
}

export default function ExamplePhotos({ size, active, reduceMotion }) {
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
      {EXAMPLES.map((_, index) => <Example key={index} index={index} at={at} swell={swell} size={size} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  photo: { position: 'absolute', overflow: 'hidden' },
});
