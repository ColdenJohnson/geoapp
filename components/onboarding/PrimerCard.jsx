// A question before a system permission prompt: a dark card with two grey pills. A red light runs round the one we hope for. In our
// own style, so nobody takes it for a system alert.
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import Arrive from '@/components/onboarding/Arrive';
import RingButton from '@/components/onboarding/RingButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const PILL = 50;

// points: short lines under the body. icon (an SF symbol, with a red `dot` if you like) or emoji: in the tile on top. busy: waiting
// for the system prompt.
export default function PrimerCard({
  title, body, points, footnote, quietLabel, loudLabel, onQuiet, onLoud, icon, dot = false, emoji, busy = false, testID,
}) {
  const colors = usePalette();
  const { fontScale } = useWindowDimensions();
  const isLong = Math.max(quietLabel.length, loudLabel.length) * Math.max(fontScale, 1) > 16; // side by side only while both labels fit on one line

  return (
    <View testID={testID} style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
      {icon || emoji ? (
        <View style={[styles.tile, { backgroundColor: colors.chip }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {emoji ? <Text allowFontScaling={false} style={styles.emoji}>{emoji}</Text> : <IconSymbol name={icon} size={30} color={colors.text} />}
          {dot ? <View style={[styles.dot, { backgroundColor: colors.accent, borderColor: colors.chip }]} /> : null}
        </View>
      ) : null}
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.title, { color: colors.text }]}>{title}</Text>
      {body ? <Text lineBreakStrategyIOS="push-out" style={[styles.body, { color: colors.textMuted }]}>{body}</Text> : null}
      {points?.map((point, index) => (
        <Arrive key={point} delay={80 * (index + 1)} rise={8} duration={260} style={styles.point}>
          <View style={[styles.bullet, { backgroundColor: colors.accent }]} />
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
          style={[styles.quiet, !isLong && styles.half]}
        />
        <RingButton
          label={loudLabel}
          ring
          grey
          onPress={onLoud}
          haptic="press"
          disabled={busy}
          testID="primer-loud"
          style={!isLong && styles.half}
        />
      </View>
      {footnote ? <Text style={[type.meta, styles.footnote, { color: colors.textMuted }]}>{footnote}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 38, padding: space.s6 },
  tile: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: space.s6 },
  dot: { position: 'absolute', top: 13, right: 12, width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  emoji: { fontSize: 32 },
  title: { ...type.bodyStrong, fontSize: 22, lineHeight: 28 },
  body: { ...type.body, fontSize: 17, lineHeight: 23, marginTop: space.s2 },
  point: { flexDirection: 'row', gap: space.s3, marginTop: space.s3 },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
  pointText: { flex: 1 },
  actions: { flexDirection: 'row', gap: space.s3, marginTop: space.s6 },
  stacked: { flexDirection: 'column-reverse' },
  quiet: { height: PILL, borderRadius: PILL / 2, paddingHorizontal: space.s2 },
  half: { flex: 1 },
  footnote: { marginTop: space.s3 },
});
