// Stands in for the first quest's card while it loads: the card's shape, breathing.
import React, { useEffect } from 'react';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { usePalette } from '@/hooks/usePalette';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { radii } from '@/theme/tokens';

export default function CardSkeleton({ width, height }) {
  const colors = usePalette();
  const reduceMotion = useReduceMotion();
  const breath = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) return undefined;
    breath.value = withRepeat(withTiming(0.5, { duration: 700 }), -1, true);
    return () => cancelAnimation(breath);
  }, [breath, reduceMotion]);
  const animated = useAnimatedStyle(() => ({ opacity: breath.value }));
  return (
    <Animated.View
      testID="first-quest-skeleton"
      accessible
      accessibilityLabel="Loading your first side quest"
      style={[{ width, height, borderRadius: radii.card, backgroundColor: colors.surface }, animated]}
    />
  );
}
