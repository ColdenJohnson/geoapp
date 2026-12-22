// components/ui/PressableScale.jsx
// The tactile base for everything tappable in v2. A Pressable that springs to `scaleTo` (0.96) on
// press-in and back on release (reanimated, UI thread). It never delays or gates onPress: the haptic
// (lib/haptics level via `haptic`: 'tap' | 'press' | 'primary' | 'success' | null) fires just before
// onPress is called. Layout styles (flex, margin, size) go in `style` and apply to the pressable itself.
import React from 'react';
import { Pressable } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { fireHaptic } from '@/lib/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const SPRING = { damping: 18, stiffness: 520, mass: 0.5 };

export default function PressableScale({
  onPress,
  onPressIn,
  onPressOut,
  haptic = 'tap',
  scaleTo = 0.96,
  disabled = false,
  accessibilityRole = 'button',
  style,
  children,
  ...rest
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      accessibilityState={disabled ? { disabled: true } : undefined}
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        scale.value = withSpring(scaleTo, SPRING);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        scale.value = withSpring(1, SPRING);
        onPressOut?.(event);
      }}
      onPress={(event) => {
        if (haptic) fireHaptic(haptic);
        onPress?.(event);
      }}
      style={[style, animatedStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}
