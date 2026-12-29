// Fades (and optionally lifts) its children in after `delay`, and out when the step leaves.
import React, { useContext, useEffect } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { StepContext } from '@/components/onboarding/stepContext';
import { motion, outExpo } from '@/lib/onboarding/feel';

const TOUCHABLE = 0.02; // iOS ignores taps on anything fainter, and motion must never block input

export default function Arrive({ delay = 0, rise = 0, duration = 150, style, children, ...rest }) {
  const { leaving, reduceMotion } = useContext(StepContext);
  const shown = useSharedValue(0);

  useEffect(() => {
    shown.value = withDelay(delay, withTiming(1, { duration: reduceMotion ? motion.reduced : duration, easing: outExpo }));
    // Plays once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (leaving) shown.value = withTiming(0, { duration: motion.reduced });
  }, [leaving, shown]);

  const animated = useAnimatedStyle(() => ({
    opacity: TOUCHABLE + shown.value * (1 - TOUCHABLE),
    transform: [{ translateY: reduceMotion ? 0 : (1 - shown.value) * rise }],
  }));
  return <Animated.View {...rest} style={[style, animated]}>{children}</Animated.View>;
}
