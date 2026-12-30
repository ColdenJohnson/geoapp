// The warm light the film ends on goes on behind the login page. After the film it breathes with the end of the music, a little
// less each time, and settles as the music ends. Without the film it is just there, faintly.
import React, { useEffect } from 'react';
import { Image, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

const HALF_BREATH_MS = 1875; // one bar of the film's music, at 128 BPM
const LEVELS = [0.42, 0.24, 0.34, 0.19, 0.26]; // up, down, up, down, up
const REST = 0.15;
const SETTLE_AT_LEAST_MS = 2500;
const calm = Easing.inOut(Easing.sin);

// musicMs: how long the music goes on, 0 without a film.
export default function Afterglow({ musicMs, reduceMotion }) {
  const { width, height } = useWindowDimensions();
  const level = useSharedValue(reduceMotion ? REST : 0); // from nothing, so the page doesn't flash after the film's dark end
  useEffect(() => {
    if (reduceMotion) return;
    const levels = LEVELS.slice(0, Math.max(1, Math.floor((musicMs - SETTLE_AT_LEAST_MS) / HALF_BREATH_MS)));
    level.value = musicMs
      ? withSequence(
        ...levels.map((to) => withTiming(to, { duration: HALF_BREATH_MS, easing: calm })),
        withTiming(REST, { duration: Math.max(SETTLE_AT_LEAST_MS, musicMs - levels.length * HALF_BREATH_MS), easing: calm }),
      )
      : withTiming(REST, { duration: HALF_BREATH_MS, easing: calm });
    // Plays once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const glow = useAnimatedStyle(() => ({ opacity: level.value, transform: [{ scale: 0.9 + level.value * 0.5 }] }));
  const size = width * 1.7;
  return (
    <Animated.View pointerEvents="none" style={[styles.glow, { width: size, height: size, left: (width - size) / 2, top: height * 0.42 - size / 2 }, glow]}>
      <Image source={require('@/assets/onboarding/login/glow.png')} fadeDuration={0} style={styles.fill} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  glow: { position: 'absolute' },
  fill: { width: '100%', height: '100%' },
});
