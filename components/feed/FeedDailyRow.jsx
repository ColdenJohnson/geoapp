// Daily quest items without a photo, as one compact row:
//   daily_locked  "@sam completed the daily quest" / "Submit yours to see it" -> opens the submit camera
//   daily_place   "@sam placed 2nd in the daily quest" with the results medal -> opens the photo
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import DailyPlaceBadge from '@/components/dailyPrompt/DailyPlaceBadge';
import Avatar, { userHandle } from '@/components/friends/Avatar';
import Card from '@/components/ui/Card';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const ORDINALS = { 2: '2nd', 3: '3rd' };

function FeedDailyRow({ item, time, onOpen, onOpenDaily, onOpenProfile }) {
  const colors = usePalette();
  const locked = item.type === 'daily_locked';
  const handle = userHandle(item.actor);
  return (
    <Card radius="card" style={styles.card} testID={`feed-card-${item.id}`}>
      <PressableScale
        onPress={() => (locked ? onOpenDaily?.(item) : onOpen?.(item))}
        style={styles.row}
        accessibilityLabel={locked ? `${handle} completed the daily quest. Submit yours to see it` : `${handle} placed ${ORDINALS[item.daily?.place]} in the daily quest`}
        testID={locked ? 'feed-daily-locked' : 'feed-daily-place'}
      >
        <PressableScale onPress={() => onOpenProfile?.(item.actor?.uid)} hitSlop={6} accessibilityLabel={`Open ${handle}'s profile`}>
          <Avatar user={item.actor} size={36} />
        </PressableScale>
        <View style={styles.body}>
          <Text style={[type.label, { color: colors.text }]} numberOfLines={locked ? 2 : 1} adjustsFontSizeToFit={!locked}>
            {locked ? `${handle} completed the daily quest` : `${handle} placed ${ORDINALS[item.daily?.place]} in the daily quest`}
          </Text>
          {locked ? <Text style={[type.meta, { color: colors.textMuted }]}>Submit yours to see it</Text> : null}
        </View>
        {locked ? (
          <View style={[styles.lock, { backgroundColor: colors.chip }]}>
            <IconSymbol name="lock.fill" size={16} color={colors.text} />
          </View>
        ) : (
          <>
            {time ? <Text style={[type.meta, { color: colors.textMuted }]}>{time}</Text> : null}
            <DailyPlaceBadge place={item.daily?.place} size={24} style={styles.badge} />
          </>
        )}
      </PressableScale>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.s2, marginBottom: space.s3, padding: space.s3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s3 },
  body: { flex: 1, gap: 2 },
  lock: { width: 36, height: 36, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  badge: { alignSelf: 'center' },
});

export default memo(FeedDailyRow);
