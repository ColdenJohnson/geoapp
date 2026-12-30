// components/social/ReactionPicker.jsx
// Full reaction picker: a small surface card over a dimmed backdrop. The emojis you can use (the 9 free ones and what
// you unlocked) come first; below them, smaller and dimmed, the locked ones. Tapping a locked one says how to get it.
//
// Props
//   visible     boolean
//   selected    emoji | null     your current reaction (highlighted)
//   onSelect    (emoji | null) => void
//                 Reports `null` when you re-pick your current emoji: the backend has no toggle, so the
//                 caller removes the reaction (see lib/social.js). Otherwise reports the picked emoji.
//                 The picker closes itself (calls onClose) after a pick.
//   onClose     () => void       backdrop tap / back gesture
// testIDs: `reaction-picker`, `reaction-option-<emoji>`, `reaction-locked-<emoji>`, `reaction-hint`, `reaction-invite`
import React, { useContext, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { getAchievementDefinition } from '@/lib/achievements';
import { refreshReactionUnlocks, unlockHint, useReactionUnlocks } from '@/lib/reactionUnlocks';
import { REACTION_EMOJIS } from '@/lib/social';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function ReactionPicker({ visible, selected = null, onSelect, onClose }) {
  const colors = usePalette();
  const router = useRouter();
  const { achievementCatalog } = useContext(AuthContext) || {};
  const items = useReactionUnlocks()?.items || [];
  const [hintFor, setHintFor] = useState(null); // locked emoji

  useEffect(() => {
    if (!visible) return;
    setHintFor(null);
    refreshReactionUnlocks();
  }, [visible]);

  const extra = items.filter((item) => !REACTION_EMOJIS.includes(item.emoji));
  const usable = [...REACTION_EMOJIS, ...extra.filter((item) => item.unlocked || item.emoji === selected).map((item) => item.emoji)];
  const locked = extra.filter((item) => !usable.includes(item.emoji));
  const hintItem = locked.find((item) => item.emoji === hintFor);
  const hintOf = (item) => unlockHint(item, getAchievementDefinition(achievementCatalog, item.id)?.description);
  const hint = hintItem ? hintOf(hintItem) : null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        {/* Next to the card, not around it: VoiceOver would read everything inside as one button. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" testID="reaction-picker" />
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <View style={styles.grid}>
            {usable.map((emoji) => {
              const active = emoji === selected;
              return (
                <PressableScale
                  key={emoji}
                  haptic="press"
                  scaleTo={0.85}
                  accessibilityLabel={emoji}
                  accessibilityState={{ selected: active }}
                  testID={`reaction-option-${emoji}`}
                  onPress={() => {
                    onSelect?.(active ? null : emoji);
                    onClose?.();
                  }}
                  style={[styles.option, active && { backgroundColor: colors.chip }]}
                >
                  <Text allowFontScaling={false} style={styles.emoji}>{emoji}</Text>
                </PressableScale>
              );
            })}
          </View>

          {locked.length ? (
            <View style={[styles.locked, { borderTopColor: colors.divider }]}>
              <View style={styles.grid}>
                {locked.map((item) => {
                  const { title, detail } = hintOf(item);
                  return (
                    <PressableScale
                      key={item.emoji}
                      scaleTo={0.9}
                      accessibilityLabel={`${item.emoji}, locked. ${title}. ${detail}`}
                      testID={`reaction-locked-${item.emoji}`}
                      onPress={() => setHintFor(item.emoji)}
                      style={[styles.lockedOption, item.emoji === hintFor && { backgroundColor: colors.chip }]}
                    >
                      <Text allowFontScaling={false} style={styles.lockedEmoji}>{item.emoji}</Text>
                      <View style={[styles.lock, { backgroundColor: colors.surfaceRaised }]}>
                        <IconSymbol name="lock.fill" size={9} color={colors.textMuted} weight="bold" />
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
              {/* Always there, so nothing moves under the finger when a hint shows. */}
              <View style={styles.hint} accessibilityLiveRegion="polite" testID="reaction-hint">
                {hint ? (
                  <>
                    <View style={styles.hintText}>
                      <Text style={[type.label, { color: colors.text }]} numberOfLines={1}>{hint.title}</Text>
                      <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{hint.detail}</Text>
                    </View>
                    {hintItem.kind === 'invite' ? (
                      <PillButton
                        label="Invite"
                        size="sm"
                        onPress={() => { onClose?.(); router.push('/friends'); }}
                        testID="reaction-invite"
                      />
                    ) : null}
                  </>
                ) : (
                  <Text style={[type.meta, styles.hintIdle, { color: colors.textMuted }]}>Tap a locked one to see how to get it</Text>
                )}
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.s4 },
  card: { padding: space.s2, width: '100%', maxWidth: 336, borderRadius: radii.card },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s1 },
  // Six in a row, also on the smallest iPhone.
  option: { width: 48, height: 48, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 28 },
  locked: { borderTopWidth: 1, marginTop: space.s2, paddingTop: space.s2 },
  lockedOption: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  lockedEmoji: { fontSize: 22, opacity: 0.4 },
  lock: { position: 'absolute', right: 1, bottom: 1, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: space.s2, minHeight: 48, paddingHorizontal: space.s3, marginTop: space.s1 },
  hintText: { flex: 1 },
  hintIdle: { flex: 1, textAlign: 'center' },
});
