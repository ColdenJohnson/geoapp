import { memo, useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import Avatar, { userHandle } from '@/components/friends/Avatar';
import Card from '@/components/ui/Card';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Horizontal friend suggestions: avatar, handle, mutual count, add / dismiss.
function SuggestionsRow({ suggestions, pendingUids, onAdd, onDismiss, onOpenProfile, style }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (!suggestions?.length) return null;

  return (
    <View style={style}>
      <Text style={[type.meta, styles.title, { color: colors.textMuted }]}>Suggested</Text>
      <FlatList
        horizontal
        data={suggestions}
        keyExtractor={(s) => String(s.uid)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const pending = !!pendingUids?.[item.uid];
          return (
            <PressableScale
              onPress={() => onOpenProfile?.(item.uid)}
              style={styles.cardPress}
              testID={`suggestion-${item.uid}`}
            >
              <Card radius="media" style={styles.card}>
                <PressableScale
                  onPress={() => onDismiss?.(item.uid)}
                  hitSlop={8}
                  style={styles.dismiss}
                  accessibilityLabel="Dismiss suggestion"
                >
                  <IconSymbol name="xmark" size={11} color={colors.textMuted} weight="bold" />
                </PressableScale>
                <Avatar user={item} size={56} />
                <Text style={[type.label, styles.handle, { color: colors.text }]} numberOfLines={1}>{userHandle(item)}</Text>
                <Text style={[type.meta, { color: colors.textMuted }]}>
                  {item.mutual_count ? `${item.mutual_count} mutual` : ' '}
                </Text>
                <PressableScale
                  onPress={() => onAdd?.(item.uid)}
                  disabled={pending}
                  haptic="press"
                  style={[styles.add, { backgroundColor: pending ? colors.chip : colors.accent }]}
                  accessibilityLabel={pending ? 'Request sent' : 'Add friend'}
                  testID={`suggestion-add-${item.uid}`}
                >
                  <IconSymbol
                    name={pending ? 'checkmark' : 'person.badge.plus'}
                    size={14}
                    color={pending ? colors.textMuted : colors.accentTextOn}
                    weight="semibold"
                  />
                </PressableScale>
              </Card>
            </PressableScale>
          );
        }}
      />
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    title: { paddingHorizontal: space.s5, marginBottom: space.s2 },
    list: { paddingHorizontal: space.s4, gap: space.s2 },
    cardPress: { width: 120 },
    card: {
      alignItems: 'center',
      paddingTop: space.s4,
      paddingBottom: space.s3,
      paddingHorizontal: space.s2,
    },
    dismiss: { position: 'absolute', top: space.s2, right: space.s2, zIndex: 1 },
    handle: { marginTop: space.s2, maxWidth: 100 },
    add: {
      marginTop: space.s2,
      width: 72,
      height: 32,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}

export default memo(SuggestionsRow);
