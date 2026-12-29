// The quiet line in the feed after the last new friend post: what comes below it, and a small button to change that.
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function FeedPathButton({ label, busy, onPress, testID }) {
  const colors = usePalette();
  return (
    <PressableScale
      onPress={onPress}
      disabled={busy}
      hitSlop={8}
      style={[styles.button, { backgroundColor: colors.chip }]}
      accessibilityLabel={label}
      testID={testID}
    >
      <Text style={[type.meta, { color: colors.text, opacity: busy ? 0 : 1 }]}>{label}</Text>
      {busy ? <ActivityIndicator size="small" color={colors.textMuted} style={StyleSheet.absoluteFill} /> : null}
    </PressableScale>
  );
}

// `label`: heading of what follows. `button`: { label, onPress } or null.
export default function FeedLine({ text, label, button, busy }) {
  const colors = usePalette();
  const rule = [styles.rule, { backgroundColor: colors.divider }];
  return (
    <View style={styles.wrap} testID="feed-line">
      <View style={styles.row}>
        <View style={rule} />
        <Text style={[type.meta, { color: colors.textMuted }]}>{text}</Text>
        <View style={rule} />
      </View>
      {button ? <FeedPathButton {...button} busy={busy} testID="feed-line-button" /> : null}
      {label ? <Text style={[type.meta, styles.label, { color: colors.textMuted }]}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.s3, paddingHorizontal: space.s4, paddingTop: space.s2, paddingBottom: space.s3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s3 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  button: { paddingHorizontal: space.s3, paddingVertical: space.s2, borderRadius: radii.full },
  label: { alignSelf: 'flex-start' },
});
