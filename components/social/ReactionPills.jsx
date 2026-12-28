// components/social/ReactionPills.jsx
// Compact blurred emoji pills ("🦆 4  ❤️ 1") meant to sit on a photo's bottom edge, plus a small "+" pill
// so there is always a way to react. Tapping anywhere on the row calls `onPress` (open ReactionPicker).
//
// Props
//   reactions   [{ emoji, count }]  as in the feed payload (already sorted count desc)
//   myReaction  emoji | null        your pill gets an accent ring
//   onPress     () => void          open the picker
//   max         number (default 4)  pills shown before the rest collapse into "+N" (the picker still has all)
//   style       container style (position it yourself, e.g. absolute bottom-left over a photo). Padding here is
//               tappable, so it's how you make the touch area bigger than the pills
// testIDs: `reaction-pills`, `reaction-pill-<emoji>`
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import BlurPill from '@/components/ui/BlurPill';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function ReactionPills({ reactions, myReaction, onPress, max = 4, style }) {
  const colors = usePalette();
  const list = reactions || [];
  const shown = list.slice(0, max);
  const hidden = list.slice(max).reduce((sum, r) => sum + r.count, 0);

  return (
    <PressableScale
      onPress={onPress}
      haptic="tap"
      scaleTo={0.97}
      accessibilityLabel="React"
      testID="reaction-pills"
      style={[styles.row, style]}
    >
      {shown.map(({ emoji, count }) => (
        <BlurPill
          key={emoji}
          testID={`reaction-pill-${emoji}`}
          style={[styles.pill, emoji === myReaction && { borderColor: colors.accent, borderWidth: 1.5 }]}
        >
          <Text style={styles.emoji}>{emoji}</Text>
          <Text style={[type.meta, styles.count, { color: colors.text }]}>{count}</Text>
        </BlurPill>
      ))}
      {hidden > 0 ? (
        <BlurPill style={styles.pill}>
          <Text style={[type.meta, styles.count, { color: colors.text }]}>+{hidden}</Text>
        </BlurPill>
      ) : null}
      <BlurPill style={styles.add}>
        <View>
          <IconSymbol name="plus" size={13} color={colors.text} weight="bold" />
        </View>
      </BlurPill>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s1 + 2 },
  // BlurPill lays children out like a View, so rows/centering come from this style.
  pill: { flexDirection: 'row', alignItems: 'center', height: 28, paddingHorizontal: space.s2, gap: 4 },
  add: { alignItems: 'center', justifyContent: 'center', width: 28, height: 28 },
  emoji: { fontSize: 14 },
  count: { fontWeight: '700' },
});
