// The film's last frame shrinks into the phone button, so the video ends in the thing to press.
import React, { useEffect } from 'react';
import { Image, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated';

const HOLD_MS = 60;
const SHRINK_MS = 520;

// target: { x, y, width, height } of the button on screen, or null until it is measured.
export default function FilmToButton({ film, target, onLanded }) {
  const screen = useWindowDimensions();
  const at = useSharedValue(0);
  useEffect(() => {
    if (!target) return;
    at.value = withDelay(HOLD_MS, withTiming(1, { duration: SHRINK_MS, easing: Easing.bezier(0.65, 0, 0.15, 1) }, (finished) => {
      if (finished) runOnJS(onLanded)();
    }));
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
      opacity: interpolate(at.value, [0, 0.85, 1], [1, 1, 0], Extrapolation.CLAMP),
    };
  }, [to.x, to.y, to.width, to.height, screen.width, screen.height]);
  // The picture keeps its shape: it shrinks towards the button's middle, not squashed to its size.
  const picture = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(at.value, [0, 1], [1, 0.32]) }] }));

  return (
    <Animated.View pointerEvents="none" style={[styles.frame, { backgroundColor: film.cues.end.background }, frame]} testID="film-end">
      <Animated.View style={[{ width: screen.width, height: screen.height }, picture]}>
        <Image source={film.end} fadeDuration={0} resizeMode="cover" style={{ width: screen.width, height: screen.height }} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: { position: 'absolute', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
