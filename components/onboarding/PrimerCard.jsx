// A question with a quiet answer and a loud one, before a system permission prompt. In our own style, so nobody takes it for
// a system alert.
import React, { useContext, useEffect } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';

import PillButton from '@/components/ui/PillButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import RingButton from '@/components/onboarding/RingButton';
import { StepContext } from '@/components/onboarding/stepContext';
import WordsIn, { wordsDuration } from '@/components/onboarding/WordsIn';
import Arrive from '@/components/onboarding/Arrive';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

function Sign({ name, shake }) {
  const colors = usePalette();
  const { reduceMotion } = useContext(StepContext);
  const x = useSharedValue(0);
  useEffect(() => {
    if (!shake || reduceMotion) return;
    const leg = (to) => withTiming(to, { duration: 40 });
    x.value = withDelay(260, withSequence(leg(-4), leg(4), leg(-4), leg(4), leg(-4), leg(0)));
  }, [reduceMotion, shake, x]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View style={[styles.sign, { backgroundColor: colors.chip }, animated]}>
      <IconSymbol name={name} size={26} color={shake ? colors.warning : colors.text} />
    </Animated.View>
  );
}

// points: short lines under the body. shake: the warning sign. busy: waiting for the system prompt.
export default function PrimerCard({
  title, accentWord, body, points, footnote, quietLabel, loudLabel, onQuiet, onLoud, icon, shake = false, busy = false, testID,
}) {
  const colors = usePalette();
  const { reduceMotion } = useContext(StepContext);
  const after = reduceMotion ? 0 : Math.min(wordsDuration(title), 500);
  const { fontScale } = useWindowDimensions();
  const isLong = Math.max(quietLabel.length, loudLabel.length) * Math.max(fontScale, 1) > 16; // side by side only while both labels fit on one line

  return (
    <View testID={testID} style={[styles.card, { backgroundColor: colors.surface }]}>
      {icon ? <Sign name={icon} shake={shake} /> : null}
      <WordsIn text={title} accentWord={accentWord} haptic="none" style={[type.displayL, { color: colors.text }]} />
      {body ? (
        <Arrive delay={after}>
          <Text lineBreakStrategyIOS="push-out" style={[type.body, { color: colors.textMuted }]}>{body}</Text>
        </Arrive>
      ) : null}
      {points?.map((point, index) => (
        <Arrive key={point} delay={after + 80 * (index + 1)} rise={8} duration={260} style={styles.point}>
          <View style={[styles.dot, { backgroundColor: colors.accent }]} />
          <Text style={[type.body, styles.pointText, { color: colors.text }]}>{point}</Text>
        </Arrive>
      ))}
      <View style={[styles.actions, isLong && styles.stacked]}>
        <PillButton
          label={quietLabel}
          variant="secondary"
          onPress={onQuiet}
          haptic={null}
          disabled={busy}
          testID="primer-quiet"
          style={[styles.quiet, !isLong && styles.half, !isLong && styles.even]}
        />
        <RingButton
          label={loudLabel}
          ring
          onPress={onLoud}
          haptic="press"
          disabled={busy}
          on="surface"
          testID="primer-loud"
          style={!isLong && (loudLabel.length > 8 ? styles.loud : styles.half)}
        />
      </View>
      {footnote ? <Text style={[type.meta, { color: colors.textMuted }]}>{footnote}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.card, padding: space.s6, gap: space.s3 },
  sign: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  point: { flexDirection: 'row', gap: space.s3 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
  pointText: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s2, marginTop: space.s3 },
  stacked: { flexDirection: 'column-reverse', alignItems: 'stretch' },
  quiet: { height: 56, borderRadius: 28, paddingHorizontal: space.s3 },
  half: { flex: 1 },
  even: { paddingHorizontal: 0 }, // padding would make it wider than the loud one
  loud: { flex: 1.3 }, // “Find friends” stays on one line on small phones
});
