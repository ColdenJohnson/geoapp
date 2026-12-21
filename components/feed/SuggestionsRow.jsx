import { memo, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import Avatar, { userHandle } from '@/components/friends/Avatar';
import { usePalette } from '@/hooks/usePalette';
import { spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

// Horizontal friend suggestions: avatar, handle, mutual count, add / dismiss.
function SuggestionsRow({ suggestions, pendingUids, onAdd, onDismiss, onOpenProfile, style }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (!suggestions?.length) return null;

  return (
    <View style={style}>
      <View style={styles.titleRow}>
        <MaterialIcons name="person-add-alt-1" size={15} color={colors.primary} />
        <Text style={styles.title}>Suggested</Text>
      </View>
      <FlatList
        horizontal
        data={suggestions}
        keyExtractor={(s) => String(s.uid)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const pending = !!pendingUids?.[item.uid];
          return (
            <Pressable
              onPress={() => onOpenProfile?.(item.uid)}
              style={styles.card}
              testID={`suggestion-${item.uid}`}
            >
              <Pressable
                onPress={() => onDismiss?.(item.uid)}
                hitSlop={8}
                style={styles.dismiss}
                accessibilityLabel="Dismiss suggestion"
              >
                <MaterialIcons name="close" size={14} color={colors.textMuted} />
              </Pressable>
              <Avatar user={item} size={56} />
              <Text style={styles.handle} numberOfLines={1}>{userHandle(item)}</Text>
              {item.mutual_count ? (
                <View style={styles.mutual}>
                  <MaterialIcons name="people" size={11} color={colors.textMuted} />
                  <Text style={styles.mutualText}>{item.mutual_count}</Text>
                </View>
              ) : <View style={styles.mutual} />}
              <Pressable
                onPress={() => onAdd?.(item.uid)}
                disabled={pending}
                style={({ pressed }) => [styles.add, pending && styles.addPending, pressed && styles.pressed]}
                accessibilityLabel={pending ? 'Request sent' : 'Add friend'}
                testID={`suggestion-add-${item.uid}`}
              >
                <MaterialIcons
                  name={pending ? 'check' : 'person-add'}
                  size={16}
                  color={pending ? colors.textMuted : colors.primaryTextOn}
                />
              </Pressable>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.md,
      marginBottom: spacing.sm,
    },
    title: {
      ...textStyles.bodySmallBold,
      color: colors.text,
    },
    list: {
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
    },
    card: {
      width: 112,
      alignItems: 'center',
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      borderRadius: 16,
      backgroundColor: colors.bg,
    },
    dismiss: {
      position: 'absolute',
      top: 6,
      right: 6,
      zIndex: 1,
    },
    handle: {
      ...textStyles.bodyXsBold,
      color: colors.text,
      marginTop: 6,
      maxWidth: 96,
    },
    mutual: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      height: 14,
    },
    mutualText: {
      ...textStyles.body2xs,
      color: colors.textMuted,
    },
    add: {
      marginTop: 6,
      width: 72,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    addPending: {
      backgroundColor: colors.border,
    },
    pressed: { opacity: 0.7 },
  });
}

export default memo(SuggestionsRow);
