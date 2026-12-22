import { useEffect, useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';

import { getAchievementDefinition } from '@/lib/achievements';
import { areRewardPopupsHeld, holdVoteRewards, subscribeVoteRewards } from '@/lib/voteWallet';
import { radii, spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

export function AchievementCelebrationModal({
  achievement,
  achievementCatalog,
  colors,
  visible,
  onClose,
}) {
  const definition = getAchievementDefinition(achievementCatalog, achievement?.id);
  // Waits while /vote_now is open, like the "+1 vote" pop-up.
  const held = useSyncExternalStore(subscribeVoteRewards, areRewardPopupsHeld);
  const pending = Boolean(visible && definition);
  const showing = pending && !held;

  // A "+1 vote" pop-up would auto-dismiss unseen behind this modal: hold it until we close.
  // Held while merely pending too, so the achievement always comes first.
  useEffect(() => (pending ? holdVoteRewards() : undefined), [pending]);

  useEffect(() => {
    if (showing) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  }, [showing, achievement]);

  if (!definition) {
    return null;
  }

  const achievementLabel = definition.label;
  const achievementIcon = definition.icon;

  return (
    <Modal
      animationType="fade"
      transparent={true}
      visible={showing}
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.badgeWrap, { backgroundColor: colors.primary }]}>
            <MaterialIcons name={achievementIcon} size={34} color={colors.primaryTextOn} />
          </View>
          <Text style={[styles.eyebrow, { color: colors.textMuted }]}>Achievement unlocked</Text>
          <Text style={[styles.title, { color: colors.text }]}>{achievementLabel}</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>
            Nice work. Now back to Questing!
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: colors.primary },
              pressed && styles.buttonPressed,
            ]}
            onPress={onClose}
          >
            <Text style={[styles.buttonText, { color: colors.primaryTextOn }]}>Sweet</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: 'rgba(26, 26, 26, 0.42)',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['2xl'],
    paddingBottom: spacing.xl,
  },
  badgeWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  eyebrow: {
    ...textStyles.eyebrow,
    marginBottom: spacing.xs,
  },
  title: {
    ...textStyles.heading,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  body: {
    ...textStyles.body,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  button: {
    minWidth: 140,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.round,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  buttonPressed: {
    opacity: 0.84,
  },
  buttonText: {
    ...textStyles.button,
  },
});
