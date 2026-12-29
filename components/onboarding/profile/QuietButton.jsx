// The small text button under the main one: "Later", "Skip", "Pick another".
import React from 'react';
import { StyleSheet, Text } from 'react-native';

import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { sizes, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function QuietButton({ label, onPress, testID }) {
  const colors = usePalette();
  return (
    <PressableScale accessibilityLabel={label} onPress={onPress} testID={testID} style={styles.button}>
      <Text style={[type.label, { color: colors.textMuted }]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: sizes.iconButton, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: space.s5 },
});
