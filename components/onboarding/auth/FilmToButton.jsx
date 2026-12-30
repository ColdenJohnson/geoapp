// The film's last frame shrinks into the phone button, and turns its color on the way: the video ends in the thing to press.
import React, { useEffect } from 'react';
import { Image, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, Extrapolation, interpolate, interpolateColor, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated';

import { usePalette } from '@/hooks/usePalette';

const HOLD_MS = 180; // longer than the film stays on top (FILM_STAYS_MS in OnboardingHost)
const SHRINK_MS = 520;
const NEAR_MS = 340;

// onNear: the card has nearly arrived, so the rest of the page can come in. target: { x, y, width, height } of the button on screen, or null until it is measured.
export default function FilmToButton({ film, target, onNear, onLanded }) {
  const colors = usePalette();
  const screen = useWindowDimensions();
  const at = useSharedValue(0);
  useEffect(() => {
    if (!target) return undefined;
    at.value = withDelay(HOLD_MS, withTiming(1, { duration: SHRINK_MS, easing: Easing.bezier(0.65, 0, 0.15, 1) }, (finished) => {
      if (finished) runOnJS(onLanded)();
    }));
    const near = globalThis.setTimeout(onNear, HOLD_MS + NEAR_MS);
    return () => globalThis.clearTimeout(near);
    // Plays once, when the target is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(target)]);

  const to = target || { x: 0, y: 0, width: screen.width, height: screen.height };
  const frame = useAnimatedStyle(() => {
    const mix = (from, end) => from + (end - from) * at.value;
    return {
      left: mix(0, to.x),
      top: mix(0, to.y),
      width: mix(screen.width, to.width),
      height: mix(screen.height, to.height),
      borderRadius: mix(0, to.height / 2),
      backgroundColor: interpolateColor(at.value, [0.55, 0.9], [film.cues.end.background, colors.accent]),
      opacity: interpolate(at.value, [0, 0.94, 1], [1, 1, 0], Extrapolation.CLAMP),
    };
  }, [to.x, to.y, to.width, to.height, screen.width, screen.height, colors.accent]);
  // The picture keeps its shape and always fills the card's width.
  const picture = useAnimatedStyle(() => ({
    opacity: interpolate(at.value, [0.55, 0.9], [1, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(at.value, [0, 1], [1, to.width / screen.width]) }],
  }), [to.width, screen.width]);

  return (
    <Animated.View pointerEvents="none" style={[styles.frame, frame]} testID="film-end">
      <Animated.View style={[{ width: screen.width, height: screen.height }, picture]}>
        <Image source={film.end} fadeDuration={0} resizeMode="cover" style={{ width: screen.width, height: screen.height }} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: { position: 'absolute', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
