// Real quest photos drifting past, between the slogans and the button. glideMs: they come out of the film faster and slow down
// as its music ends.
import React, { useContext, useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import Arrive from '@/components/onboarding/Arrive';
import { StepContext } from '@/components/onboarding/stepContext';
import { radii, space } from '@/theme/tokens';

const PHOTOS = [
  require('@/assets/onboarding/login/jungle-gym-friends.jpg'),
  require('@/assets/onboarding/login/bike-ride-gasp.jpg'),
  require('@/assets/onboarding/login/golden-doodle-pillow.jpg'),
  require('@/assets/onboarding/login/golden-gate-hug-selfie.jpg'),
  require('@/assets/onboarding/login/climbing-gym-feet.jpg'),
  require('@/assets/onboarding/login/food-counter-smiles.jpg'),
  require('@/assets/onboarding/login/convertible-ride.jpg'),
  require('@/assets/onboarding/login/picnic-selfie-on-the-lawn.jpg'),
];
const MS_PER_PHOTO = 4200;
const GLIDE_PHOTOS = 2.5; // the extra way
const FIRST_ONES = 4; // on screen at the start: these arrive one by one

export default function PhotoStrip({ height, glideMs = 0 }) {
  const { active, reduceMotion } = useContext(StepContext);
  const photoWidth = height * 0.75;
  const loop = PHOTOS.length * (photoWidth + space.s2);
  const x = useSharedValue(0); // 0 -> 1: one round
  useEffect(() => {
    if (!active || reduceMotion) return undefined;
    // From where it stopped, e.g. under the number sheet.
    x.value = withTiming(1, { duration: (1 - x.value) * PHOTOS.length * MS_PER_PHOTO, easing: Easing.linear }, (finished) => {
      if (!finished) return;
      x.value = 0;
      x.value = withRepeat(withTiming(1, { duration: PHOTOS.length * MS_PER_PHOTO, easing: Easing.linear }), -1);
    });
    return () => cancelAnimation(x);
  }, [active, reduceMotion, x]);
  const extra = useSharedValue(0); // in rounds, like x
  useEffect(() => {
    if (glideMs && !reduceMotion) extra.value = withTiming(GLIDE_PHOTOS / PHOTOS.length, { duration: glideMs, easing: Easing.out(Easing.quad) });
  }, [extra, glideMs, reduceMotion]);
  const drift = useAnimatedStyle(() => ({ transform: [{ translateX: -((x.value + extra.value) % 1) * loop }] }), [loop]);
  return (
    <View style={{ height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="photo-strip">
      <Animated.View style={[styles.row, drift]}>
        {[...PHOTOS, ...PHOTOS].map((photo, index) => (
          // Two rounds of the same photos, so the position is the key.
          <Arrive key={index} delay={index < FIRST_ONES ? index * 70 : 0} rise={24} duration={320}>
            <Image
              source={photo}
              style={{ width: photoWidth, height: height - space.s2, borderRadius: radii.media, transform: [{ rotate: index % 2 ? '2deg' : '-2deg' }] }}
            />
          </Arrive>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: space.s2, paddingLeft: space.s5, paddingTop: space.s1 } });
