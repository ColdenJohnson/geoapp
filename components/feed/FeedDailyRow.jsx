// A friend's daily quest photo the viewer hasn't unlocked, as one compact row without the photo:
// "@sam completed the daily quest" / "Submit yours to see it" -> opens the submit camera.
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import Avatar, { userHandle } from '@/components/friends/Avatar';
import Card from '@/components/ui/Card';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

function FeedDailyRow({ item, onOpenDaily, onOpenProfile }) {
  const colors = usePalette();
  const handle = userHandle(item.actor);
  return (
    <Card radius="card" style={styles.card} testID={`feed-card-${item.id}`}>
      <PressableScale
        onPress={() => onOpenDaily?.(item)}
        style={styles.row}
        accessibilityLabel={`${handle} completed the daily quest. Submit yours to see it`}
        testID="feed-daily-locked"
      >
        <PressableScale onPress={() => onOpenProfile?.(item.actor?.uid)} hitSlop={6} accessibilityLabel={`Open ${handle}'s profile`}>
          <Avatar user={item.actor} size={36} />
        </PressableScale>
        <View style={styles.body}>
          <Text style={[type.label, { color: colors.text }]} numberOfLines={2}>{`${handle} completed the daily quest`}</Text>
          <Text style={[type.meta, { color: colors.textMuted }]}>Submit yours to see it</Text>
        </View>
        <View style={[styles.lock, { backgroundColor: colors.chip }]}>
          <IconSymbol name="lock.fill" size={16} color={colors.text} />
        </View>
      </PressableScale>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.s2, marginBottom: space.s3, padding: space.s3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s3 },
  body: { flex: 1, gap: 2 },
  lock: { width: 36, height: 36, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
});

export default memo(FeedDailyRow);
