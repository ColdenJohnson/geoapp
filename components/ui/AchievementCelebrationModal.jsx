import { useEffect, useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { achievementSymbol } from '@/components/profile/achievementSymbols';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { getAchievementDefinition } from '@/lib/achievements';
import { success } from '@/lib/haptics';
import { markEmojiAnnounced } from '@/lib/reactionUnlocks';
import { areRewardPopupsHeld, holdVoteRewards, subscribeVoteRewards } from '@/lib/voteWallet';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Minimal "achievement unlocked" card: accent badge, name, one button. No confetti.
export function AchievementCelebrationModal({ achievement, achievementCatalog, visible, onClose }) {
  const colors = usePalette();
  const definition = getAchievementDefinition(achievementCatalog, achievement?.id);
  // Waits while /vote_now is open, like the "+1 vote" pop-up.
  const emoji = achievement?.unlocks_emoji || definition?.unlocks_emoji;
  const held = useSyncExternalStore(subscribeVoteRewards, areRewardPopupsHeld);
  const pending = Boolean(visible && definition);
  const showing = pending && !held;

  // A "+1 vote" pop-up would auto-dismiss unseen behind this modal: hold it until we close.
  // Held while merely pending too, so the achievement always comes first.
  useEffect(() => (pending ? holdVoteRewards() : undefined), [pending]);

  useEffect(() => {
    if (showing) success();
  }, [showing, achievement]);

  useEffect(() => {
    if (showing && emoji) markEmojiAnnounced(emoji);
  }, [showing, emoji]);

  if (!definition) {
    return null;
  }

  return (
    <Modal animationType="fade" transparent visible={showing} onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <View style={[styles.badge, { backgroundColor: colors.accent }]}>
            <IconSymbol name={achievementSymbol(definition.icon)} size={34} color={colors.accentTextOn} weight="semibold" />
          </View>
          <Text style={[type.meta, { color: colors.textMuted, marginTop: space.s4 }]}>Achievement unlocked</Text>
          <Text style={[type.displayM, styles.title, { color: colors.text }]}>{definition.label}</Text>
          {definition.description ? (
            <Text style={[type.body, styles.body, { color: colors.textMuted }]}>{definition.description}</Text>
          ) : null}
          {emoji ? (
            <View accessible style={[styles.unlock, { backgroundColor: colors.surfaceRaised }]} testID="achievement-emoji">
              <Text allowFontScaling={false} style={styles.emoji}>{emoji}</Text>
              <View style={styles.unlockText}>
                <Text style={[type.bodyStrong, { color: colors.text }]}>New emoji unlocked</Text>
                <Text style={[type.meta, { color: colors.textMuted }]}>React to photos with it</Text>
              </View>
            </View>
          ) : null}
          <PillButton label="Nice" onPress={onClose} style={styles.button} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.s6 },
  card: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    borderRadius: radii.card,
    paddingHorizontal: space.s6,
    paddingVertical: space.s8,
  },
  badge: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  title: { textAlign: 'center', marginTop: 2 },
  body: { textAlign: 'center', marginTop: space.s2 },
  unlock: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: space.s3, marginTop: space.s5, padding: space.s3, borderRadius: radii.media },
  unlockText: { flexShrink: 1 },
  emoji: { fontSize: 38 },
  button: { alignSelf: 'stretch', marginTop: space.s6 },
});
