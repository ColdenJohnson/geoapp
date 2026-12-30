// The main button of a screen: accent fill. With `ring`, a light runs round its edge every 2 s (SPEC 7.1). Only for a real choice
// where people might not pick the one we want, never on a plain Continue.
// From the outside in: a hidden-overflow pill holding the moving light, a gap in the color behind the button, the button.
// `grey`: a grey pill without the gap, so that only the light tells it from the pill next to it (PrimerCard).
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
export const RING_EDGE = LINE + GAP; // how far a red button with `ring` sits inside its box
const SWEEP_MS = 1300;
const DARK_MS = 700;
const BAND = 0.7; // width of the light, as a share of the button
const HALO = [[5, 0.12], [3.5, 0.16], [2, 0.22]]; // the light's soft edge on a grey pill: how far out, how strong

export default function RingButton({
  label, onPress, loading = false, disabled = false, ring = false, grey = false, testID, on = 'canvas', haptic = 'primary', style, accessibilityHint,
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
  const edge = grey ? colors.chip : 'transparent';
  const middle = grey ? '#FF5C82' : '#FFFFFF'; // the red, lit up
  const textColor = grey ? colors.text : colors.accentTextOn;
  const lightAt = (out, opacity) => (
    <View key={out} pointerEvents="none" style={[styles.light, { top: -out, bottom: -out, left: -out, right: -out, opacity }]}>
      <Animated.View style={[styles.band, { width: band }, light]}>
        <LinearGradient
          colors={[glow, colors.accent, middle, middle, colors.accent, glow]}
          locations={[0, 0.25, 0.42, 0.58, 0.75, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );

  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      testID={testID}
      haptic={haptic}
      disabled={disabled || loading}
      onPress={onPress}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.outer, !ring && styles.noGap, { backgroundColor: lit && reduceMotion ? colors.accent : edge, opacity: disabled ? 0.45 : 1 }, style]}
    >
      {moves && grey ? HALO.map(([out, opacity]) => lightAt(out, opacity)) : null}
      {moves ? lightAt(0, 1) : null}
      <View style={[styles.gap, grey || !ring ? styles.noGap : { backgroundColor: colors[on] }]}>
        <View style={[styles.fill, !ring && styles.plainFill, grey && styles.greyFill, { backgroundColor: grey ? colors.chip : colors.accent }]}>
          {loading ? <ActivityIndicator size="small" color={textColor} /> : null}
          {children || <Text style={[type.label, styles.label, grey && styles.greyLabel, { color: textColor }]}>{label}</Text>}
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  outer: { borderRadius: radii.full, padding: LINE },
  light: { position: 'absolute', borderRadius: radii.full, overflow: 'hidden' },
  band: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  gap: { borderRadius: radii.full, padding: GAP },
  noGap: { padding: 0 },
  fill: {
    minHeight: 52, borderRadius: radii.full, paddingHorizontal: space.s5, paddingVertical: space.s2,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s2,
  },
  plainFill: { minHeight: 56 },
  greyFill: { minHeight: 46, paddingHorizontal: space.s2 }, // with the line: as tall as the quiet pill
  label: { fontSize: 16, textAlign: 'center', flexShrink: 1 },
  greyLabel: { fontSize: type.label.fontSize },
});
