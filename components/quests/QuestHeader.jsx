// components/quests/QuestHeader.jsx
// Top of the Quests tab: quiet scope switch + round icon buttons (search, saved, admin),
// an optional search field and (Explore only) the filter chips. Presentational; the screen owns state.
import React from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';

import Chip from '@/components/ui/Chip';
import IconButton from '@/components/ui/IconButton';
import UnreadDot from '@/components/ui/UnreadDot';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { QUEST_FILTERS, QUEST_SCOPES } from '@/components/quests/questModel';
import ScopeSwitch from '@/components/quests/ScopeSwitch';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function QuestHeader({
  scope,
  onScopeChange,
  dailyDot = false,
  searchOpen,
  onToggleSearch,
  searchValue,
  onSearchChange,
  onSearchSubmit,
  savedMode,
  savedHint,
  onToggleSaved,
  showAdmin,
  onOpenAdminTags,
  onOpenAdminDaily,
  filter,
  onFilterChange,
  controlsDisabled,
  onRefresh,
  refreshing,
}) {
  const colors = usePalette();
  const isDaily = scope === 'daily';
  const showFilters = scope === 'explore';
  const scopes = QUEST_SCOPES.map((option) => (option.id === 'daily' ? { ...option, dot: dailyDot } : option));

  return (
    <View style={{ paddingHorizontal: space.s5, paddingBottom: space.s2, gap: space.s3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
        <ScopeSwitch options={scopes} value={scope} onChange={onScopeChange} style={{ flex: 1 }} />
        {isDaily ? null : (
          <>
            <IconButton
              name={refreshing ? undefined : 'arrow.clockwise'}
              onPress={onRefresh}
              disabled={refreshing}
              accessibilityLabel="Reload quests"
              testID="quest-refresh-button"
            >
              {refreshing ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
            </IconButton>
            <IconButton
              name={searchOpen ? 'xmark' : 'magnifyingglass'}
              onPress={onToggleSearch}
              accessibilityLabel={searchOpen ? 'Close search' : 'Search quests'}
              testID="quest-search-button"
            />
            <IconButton
              name={savedMode ? 'bookmark.fill' : 'bookmark'}
              onPress={onToggleSaved}
              disabled={controlsDisabled}
              accessibilityLabel={savedMode ? 'Show all quests' : 'Show saved quests'}
              testID="quest-saved-queue-button"
            >
              <IconSymbol name={savedMode ? 'bookmark.fill' : 'bookmark'} size={20} color={colors.text} weight="semibold" />
              {savedHint ? (
                <UnreadDot testID="quest-saved-queue-dot" ringColor={colors.canvas} style={{ position: 'absolute', top: 2, right: 2 }} />
              ) : null}
            </IconButton>
          </>
        )}
      </View>

      {isDaily ? null : (
        <>
          {searchOpen ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.s2,
                height: 44,
                paddingHorizontal: space.s4,
                borderRadius: radii.full,
                backgroundColor: colors.surface,
              }}
            >
              <IconSymbol name="magnifyingglass" size={16} color={colors.textMuted} weight="semibold" />
              <TextInput
                style={[type.body, { flex: 1, color: colors.text, paddingVertical: 0 }]}
                placeholder="Search quests"
                value={searchValue}
                onChangeText={onSearchChange}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={onSearchSubmit}
                placeholderTextColor={colors.textMuted}
                selectionColor={colors.accent}
                testID="quest-search-input"
              />
            </View>
          ) : null}

          {showFilters ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={{ flexGrow: 0, marginHorizontal: -space.s5 }}
              contentContainerStyle={{ paddingHorizontal: space.s5, gap: space.s2, alignItems: 'center' }}
            >
              {QUEST_FILTERS.map((option) => (
                <Chip
                  key={option.id}
                  label={option.label}
                  selected={option.id === filter}
                  onPress={() => onFilterChange(option.id)}
                  accessibilityLabel={`Filter quests by ${option.label}`}
                  testID={`quest-filter-${option.id}`}
                />
              ))}
            </ScrollView>
          ) : null}

          {showAdmin ? (
            <View style={{ flexDirection: 'row', gap: space.s2 }}>
              <Chip
                label="Tags"
                icon="tag"
                onPress={onOpenAdminTags}
                accessibilityLabel="Open admin quest tagging"
                testID="quest-admin-tags-button"
              />
              <Chip
                label="Daily"
                icon="calendar"
                onPress={onOpenAdminDaily}
                accessibilityLabel="Open daily prompt admin"
                testID="quest-admin-daily-button"
              />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
