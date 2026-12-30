// The main button of a screen: accent fill. With `ring`, a light runs round its edge every 2 s (SPEC 7.1). Only for a real choice
// where people might not pick the one we want, never on a plain Continue.
// From the outside in: a hidden-overflow pill holding the moving light, a gap in the color behind the button, the button.
import React, { useContext, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';

import PressableScale from '@/components/ui/PressableScale';
import { StepContext } from '@/components/onboarding/stepContext';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const LINE = 2;
const GAP = 2.5;
const SWEEP_MS = 1300;
const DARK_MS = 700;
const BAND = 0.7; // width of the light, as a share of the button

export default function RingButton({
  label, onPress, loading = false, disabled = false, ring = false, testID, on = 'canvas', haptic = 'primary', style, accessibilityHint,
  children, // instead of the label, which VoiceOver still reads
}) {
  const colors = usePalette();
  const { active, reduceMotion } = useContext(StepContext);
  const [width, setWidth] = useState(0);
  const sweep = useSharedValue(0);
  const lit = ring && !disabled && !loading;
  const moves = lit && active && !reduceMotion && width > 0;

  useEffect(() => {
    if (!moves) return undefined;
    sweep.value = 0;
    sweep.value = withDelay(250, withRepeat(withSequence(
      withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.ease) }),
      withDelay(DARK_MS, withTiming(0, { duration: 0 })),
    ), -1));
    return () => cancelAnimation(sweep);
  }, [moves, sweep]);

  const band = width * BAND;
  const light = useAnimatedStyle(() => ({ transform: [{ translateX: -band + sweep.value * (width + band) }] }));
  const glow = `${colors.accent}00`;

  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      testID={testID}
      haptic={haptic}
      disabled={disabled || loading}
      onPress={onPress}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.outer, { backgroundColor: lit && reduceMotion ? colors.accent : 'transparent', opacity: disabled ? 0.45 : 1 }, style]}
    >
      {moves ? (
        <Animated.View pointerEvents="none" style={[styles.band, { width: band }, light]}>
          <LinearGradient
            colors={[glow, colors.accent, '#FFFFFF', '#FFFFFF', colors.accent, glow]}
            locations={[0, 0.25, 0.42, 0.58, 0.75, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
      <View style={[styles.gap, { backgroundColor: colors[on] }]}>
        <View style={[styles.fill, { backgroundColor: colors.accent }]}>
          {loading ? <ActivityIndicator size="small" color={colors.accentTextOn} /> : null}
          {children || <Text style={[type.label, styles.label, { color: colors.accentTextOn }]}>{label}</Text>}
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  outer: { borderRadius: radii.full, overflow: 'hidden', padding: LINE },
  band: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  gap: { borderRadius: radii.full, padding: GAP },
  fill: {
    minHeight: 52, borderRadius: radii.full, paddingHorizontal: space.s5, paddingVertical: space.s2,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s2,
  },
  label: { fontSize: 16, textAlign: 'center', flexShrink: 1 },
});
