// components/ui/FormStyles.js
import { StyleSheet } from 'react-native';
import { space, radii } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

// v2: quiet, borderless fields and cards separated by surface color only.
export function createFormStyles(colors) {
  return StyleSheet.create({
    input: {
      height: 52,
      borderRadius: radii.media,
      backgroundColor: colors.surface,
      paddingHorizontal: space.s4,
      ...textStyles.input,
      color: colors.text,
    },
    inputDense: {
      height: 44,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.card,
      padding: space.s4,
    },
    helperText: {
      ...textStyles.bodySmall,
      color: colors.textMuted,
      lineHeight: 18,
    },
  });
}
