// components/social/ReactionPicker.jsx
// Full reaction picker: a small surface card with the 9 emojis over a dimmed backdrop.
//
// Props
//   visible     boolean
//   selected    emoji | null     your current reaction (highlighted)
//   onSelect    (emoji | null) => void
//                 Reports `null` when you re-pick your current emoji: the backend has no toggle, so the
//                 caller removes the reaction (see lib/social.js). Otherwise reports the picked emoji.
//                 The picker closes itself (calls onClose) after a pick.
//   onClose     () => void       backdrop tap / back gesture
// testIDs: `reaction-picker`, `reaction-option-<emoji>`
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { REACTION_EMOJIS } from '@/lib/social';
import { radii, space } from '@/theme/tokens';

export default function ReactionPicker({ visible, selected = null, onSelect, onClose }) {
  const colors = usePalette();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        style={[styles.backdrop, { backgroundColor: colors.scrim }]}
        onPress={onClose}
        accessibilityLabel="Close"
        testID="reaction-picker"
      >
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          {REACTION_EMOJIS.map((emoji) => {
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
                <Text style={styles.emoji}>{emoji}</Text>
              </PressableScale>
            );
          })}
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.s4 },
  card: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.s1,
    padding: space.s2,
    maxWidth: 360,
    borderRadius: radii.card,
  },
  option: { width: 52, height: 52, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 30 },
});
