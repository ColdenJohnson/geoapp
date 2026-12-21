import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import Avatar, { userHandle } from '@/components/friends/Avatar';
import { usePalette } from '@/hooks/usePalette';
import { spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

export function formatShortTime(value, now = Date.now()) {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / 604800)}w`;
}

const SOURCE_BADGES = {
  trending: { icon: 'whatshot', label: 'Trending' },
  same_quest: { icon: 'layers', label: 'Same quest' },
};

function FeedCard({ item, width, onOpen, onOpenProfile }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const badge = SOURCE_BADGES[item?.source];
  const photo = item?.photo;
  const photoUri = photo?.file_url || photo?.thumb_url;

  return (
    <View style={styles.card} testID={`feed-card-${item?.id}`}>
      <View style={styles.header}>
        <Pressable
          onPress={() => onOpenProfile?.(item?.actor?.uid)}
          style={styles.actor}
          hitSlop={6}
          accessibilityRole="button"
        >
          <Avatar user={item?.actor} size={30} />
          <Text style={styles.handle} numberOfLines={1}>{userHandle(item?.actor)}</Text>
          <Text style={styles.time}>{formatShortTime(item?.created_at)}</Text>
        </Pressable>
        {badge ? (
          <View style={styles.badge}>
            <MaterialIcons name={badge.icon} size={12} color={colors.primary} />
            <Text style={styles.badgeText}>{badge.label}</Text>
          </View>
        ) : null}
      </View>

      <Pressable onPress={() => onOpen?.(item)} disabled={!item?.pin_id} accessibilityRole="button">
        {photoUri ? (
          <Image
            source={{ uri: photoUri }}
            placeholder={photo?.thumb_url && photo.thumb_url !== photoUri ? { uri: photo.thumb_url } : undefined}
            style={[styles.photo, { width, height: Math.round((width * 4) / 3) }]}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={String(photo?._id || item?.id)}
            transition={120}
          />
        ) : (
          <View style={styles.questOnly}>
            <MaterialIcons name="flag" size={18} color={colors.primary} />
            <Text style={styles.questOnlyText} numberOfLines={2}>{item?.prompt}</Text>
          </View>
        )}
        <View style={styles.footer}>
          {photoUri && item?.prompt ? (
            <Text style={styles.prompt} numberOfLines={1}>{item.prompt}</Text>
          ) : null}
          {item?.comment_text ? (
            <View style={styles.commentRow}>
              <MaterialIcons name="chat-bubble-outline" size={13} color={colors.textMuted} />
              <Text style={styles.comment} numberOfLines={1}>{item.comment_text}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    card: {
      marginBottom: spacing.lg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
      gap: spacing.sm,
    },
    actor: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minWidth: 0,
    },
    handle: {
      ...textStyles.bodySmallBold,
      color: colors.text,
      flexShrink: 1,
    },
    time: {
      ...textStyles.bodyXs,
      color: colors.textMuted,
      opacity: 0.7,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: colors.bg,
    },
    badgeText: {
      ...textStyles.body2xsBold,
      color: colors.text,
    },
    photo: {
      backgroundColor: colors.bg,
    },
    questOnly: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginHorizontal: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      borderRadius: 14,
      backgroundColor: colors.bg,
    },
    questOnlyText: {
      ...textStyles.bodyStrong,
      color: colors.text,
      flex: 1,
    },
    footer: {
      paddingHorizontal: spacing.md,
      paddingTop: 8,
      gap: 3,
    },
    prompt: {
      ...textStyles.bodyStrong,
      fontSize: 15,
      lineHeight: 20,
      color: colors.text,
    },
    commentRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    comment: {
      ...textStyles.bodySmall,
      color: colors.textMuted,
      flex: 1,
    },
  });
}

export default memo(FeedCard);
