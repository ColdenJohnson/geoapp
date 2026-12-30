// Three tickets to give away. The next one breathes; one that was sent straightens, turns red and carries the friend's name.
import React, { useContext, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import Arrive from '@/components/onboarding/Arrive';
import { StepContext } from '@/components/onboarding/stepContext';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { heavy, pop, success } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { displayFonts, type } from '@/theme/typography';

export const TICKETS = 3;
const TILT = [-7, 4, -4];
const NOTCH = 16;

function Ticket({ index, name, filled, isNext }) {
  const colors = usePalette();
  const { active, reduceMotion } = useContext(StepContext);
  const tilt = useSharedValue(filled ? 0 : TILT[index]);
  const scale = useSharedValue(1);
  const wasFilled = useRef(filled);

  useEffect(() => {
    if (!filled || wasFilled.current) return;
    wasFilled.current = true;
    if (index === TICKETS - 1) success();
    else heavy();
    cancelAnimation(scale);
    if (reduceMotion) {
      tilt.value = 0;
      scale.value = 1;
      return;
    }
    tilt.value = withSpring(0, pop);
    scale.value = withSequence(withTiming(0.86, { duration: 70 }), withSpring(1, pop));
  }, [filled, index, reduceMotion, scale, tilt]);
  useEffect(() => {
    if (!isNext || !active || reduceMotion) return undefined;
    scale.value = withRepeat(withSequence(
      withTiming(1.05, { duration: 500, easing: Easing.inOut(Easing.sin) }),
      withTiming(1, { duration: 500, easing: Easing.inOut(Easing.sin) }),
    ), -1);
    return () => {
      cancelAnimation(scale);
      scale.value = 1;
    };
  }, [active, isNext, reduceMotion, scale]);

  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt.value}deg` }, { scale: scale.value }] }));
  const ink = filled ? colors.accentTextOn : (isNext ? colors.text : colors.textMuted);
  return (
    <Animated.View style={[styles.ticket, { backgroundColor: filled ? colors.accent : (isNext ? colors.chip : colors.surface) }, animated]}>
      <View style={[styles.notch, styles.left, { backgroundColor: colors.canvas }]} />
      <View style={[styles.notch, styles.right, { backgroundColor: colors.canvas }]} />
      {filled ? <IconSymbol name="checkmark" size={24} weight="heavy" color={ink} /> : (
        <Text allowFontScaling={false} style={[styles.number, { color: ink }]}>{index + 1}</Text>
      )}
      {filled && name ? <Text allowFontScaling={false} numberOfLines={1} style={[type.meta, styles.name, { color: ink }]}>{name}</Text> : null}
    </Animated.View>
  );
}

// names: of the people who were invited, '' when we don't know who.
export default function Tickets({ names }) {
  const count = Math.min(names.length, TICKETS);
  return (
    <View style={styles.row} accessible accessibilityLabel={`${count} of ${TICKETS} invited`}>
      {TILT.map((_, index) => (
        <Arrive key={TILT[index]} delay={index * 90} rise={18} duration={320} style={styles.slot}>
          <Ticket index={index} name={names[index]} filled={index < names.length} isNext={index === names.length} />
        </Arrive>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.s3 },
  slot: { flex: 1 },
  ticket: { height: 80, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: NOTCH },
  notch: { position: 'absolute', top: 32, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2 },
  left: { left: -NOTCH / 2 },
  right: { right: -NOTCH / 2 },
  number: { fontFamily: displayFonts.black, fontSize: 34 },
  name: { maxWidth: '100%', marginTop: 2 },
});
