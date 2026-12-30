// Clean bottom sheet with every achievement: monochrome badge (accent when earned), name, one-line how-to.
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Badge, useEarnedSet } from '@/components/profile/AchievementsRow';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function AchievementsCatalogModal({
  achievementCatalog,
  earnedAchievements,
  earnedBadgeIds,
  visible,
  onClose,
}) {
  const colors = usePalette();
  const badges = Array.isArray(achievementCatalog) ? achievementCatalog : [];
  const earned = useEarnedSet(earnedAchievements, earnedBadgeIds);
  const earnedCount = badges.filter((badge) => earned.has(badge.id)).length;

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: colors.surface }]} testID="achievements-sheet">
          <View style={[styles.grabber, { backgroundColor: colors.divider }]} />
          <View style={styles.header}>
            <Text style={[type.displayM, { color: colors.text }]}>Achievements</Text>
            <Text style={[type.bodyStrong, { color: colors.textMuted }]}>{earnedCount}/{badges.length}</Text>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.grid}>
            {badges.map((badge) => (
              <View key={badge.id} style={styles.cell} accessibilityLabel={`${badge.label}${earned.has(badge.id) ? ', earned' : ', locked'}${badge.unlocks_emoji ? `, unlocks ${badge.unlocks_emoji}` : ''}`}>
                <Badge icon={badge.icon} earned={earned.has(badge.id)} size={52} />
                <Text style={[type.label, styles.name, { color: colors.text }]} numberOfLines={2}>{badge.label}</Text>
                <Text style={[type.meta, styles.how, { color: colors.textMuted }]} numberOfLines={3}>
                  {badge.description || ''}
                </Text>
                {badge.unlocks_emoji ? (
                  <View style={[styles.emoji, { backgroundColor: colors.chip }]} testID={`achievement-emoji-${badge.id}`}>
                    <Text style={[type.meta, { color: earned.has(badge.id) ? colors.text : colors.textMuted }]} numberOfLines={1}>
                      {earned.has(badge.id) ? `${badge.unlocks_emoji} unlocked` : `Unlocks ${badge.unlocks_emoji}`}
                    </Text>
                  </View>
                ) : null}
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '80%',
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingHorizontal: space.s5,
    paddingTop: space.s2,
    paddingBottom: space.s8,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: space.s3 },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: space.s4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.s5 },
  cell: { width: '33.33%', alignItems: 'center', paddingHorizontal: space.s1 },
  name: { marginTop: space.s2, textAlign: 'center' },
  emoji: { marginTop: space.s2, paddingHorizontal: space.s2, paddingVertical: 3, borderRadius: radii.full },
  how: { marginTop: 2, textAlign: 'center' },
});
