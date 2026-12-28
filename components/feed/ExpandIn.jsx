// Opens its content from nothing to `height` with a fade, once, on mount (withTiming skips to the end with Reduce
// Motion on). Used when a locked daily quest card turns into the real photo.
import { useEffect } from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const TIMING = { duration: 420, easing: Easing.out(Easing.cubic) };

export default function ExpandIn({ height, children }) {
  const progress = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ height: height * progress.value, opacity: progress.value }));
  useEffect(() => { progress.value = withTiming(1, TIMING); }, [progress]);
  return <Animated.View style={[{ overflow: 'hidden' }, style]}>{children}</Animated.View>;
}
