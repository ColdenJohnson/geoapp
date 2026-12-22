// components/challenge/PickerParts.jsx
// Small building blocks shared by FriendPickerSheet and QuestPickerSheet: the round search field, the grouped
// (rounded, inset-divider) list container, and the trailing round action (accent only for the send/confirm).
import React from 'react';
import { ActivityIndicator, FlatList, TextInput, View } from 'react-native';

import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function SearchField({ value, onChangeText, placeholder, testID, autoCapitalize = 'sentences' }) {
  const colors = usePalette();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s2,
        height: 44,
        paddingHorizontal: space.s4,
        borderRadius: radii.full,
        backgroundColor: colors.surfaceRaised,
        marginBottom: space.s3,
      }}
    >
      <IconSymbol name="magnifyingglass" size={16} color={colors.textMuted} weight="semibold" />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        returnKeyType="search"
        selectionColor={colors.accent}
        style={[type.body, { flex: 1, color: colors.text, paddingVertical: 0 }]}
        testID={testID}
      />
      {value ? (
        <PressableScale onPress={() => onChangeText('')} hitSlop={8} accessibilityLabel="Clear search">
          <IconSymbol name="xmark.circle.fill" size={18} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </View>
  );
}

// FlatList inside one rounded container with inset dividers between rows.
export function GroupedFlatList({ data, keyExtractor, renderItem, empty }) {
  const colors = usePalette();
  return (
    <View style={{ borderRadius: radii.group, overflow: 'hidden', backgroundColor: colors.surfaceRaised, flexShrink: 1 }}>
      <FlatList
        data={data}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        ItemSeparatorComponent={() => (
          <View style={{ height: 1, backgroundColor: colors.divider, marginLeft: space.s4 }} />
        )}
        ListEmptyComponent={(
          <View style={{ alignItems: 'center', paddingVertical: space.s6 }}>
            {empty ?? <IconSymbol name="magnifyingglass" size={22} color={colors.textMuted} />}
          </View>
        )}
      />
    </View>
  );
}

// Trailing round action: status 'sending' | 'sent' | 'error' | undefined. Accent fill = the send action.
export function RowAction({ status, sentTestID, retryTestID }) {
  const colors = usePalette();
  if (status === 'sending') return <ActivityIndicator size="small" color={colors.textMuted} />;
  if (status === 'sent') {
    return (
      <View
        testID={sentTestID}
        style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' }}
      >
        <IconSymbol name="checkmark" size={15} color={colors.textMuted} weight="bold" />
      </View>
    );
  }
  return (
    <View
      testID={status === 'error' ? retryTestID : undefined}
      style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
    >
      <IconSymbol name={status === 'error' ? 'arrow.clockwise' : 'paperplane.fill'} size={15} color={colors.accentTextOn} weight="semibold" />
    </View>
  );
}
