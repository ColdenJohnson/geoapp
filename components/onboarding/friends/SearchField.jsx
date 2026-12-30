import React from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';

import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

export default function SearchField({ value, onChangeText, placeholder, busy = false, ...rest }) {
  const colors = usePalette();
  return (
    <View style={[styles.field, { backgroundColor: colors.surface }]}>
      <IconSymbol name="magnifyingglass" size={16} color={colors.textMuted} weight="medium" />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        selectionColor={colors.accent}
        keyboardAppearance={colors.scheme}
        style={[textStyles.input, styles.input, { color: colors.text }]}
        {...rest}
      />
      {busy ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
      {value && !busy ? (
        <PressableScale onPress={() => onChangeText('')} hitSlop={12} accessibilityLabel="Clear search">
          <IconSymbol name="xmark.circle.fill" size={18} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: space.s2, minHeight: 48, paddingHorizontal: space.s4, borderRadius: radii.full },
  input: { flex: 1, paddingVertical: space.s3 },
});
