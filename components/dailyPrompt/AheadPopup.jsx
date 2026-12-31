// components/dailyPrompt/AheadPopup.jsx
// For someone who did today's daily quest before it became the daily (state.today.viewerDidBefore): once per quest, on
// opening Daily. Remembered on the device.
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { success } from '@/lib/haptics';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const seenKey = (uid) => `daily_ahead_seen_v1:${uid}`;

export default function AheadPopup({ uid, today, focused, onGoAgain }) {
  const colors = usePalette();
  const [visible, setVisible] = useState(false);
  const challengeId = today?.viewerDidBefore ? today.challengeId : null;

  useEffect(() => {
    if (!uid || !challengeId || !focused) return undefined;
    let cancelled = false;
    AsyncStorage.getItem(seenKey(uid)).catch(() => null).then((seen) => {
      if (cancelled || seen === challengeId) return;
      AsyncStorage.setItem(seenKey(uid), challengeId).catch(() => {});
      success();
      setVisible(true);
    });
    return () => { cancelled = true; };
  }, [challengeId, focused, uid]);

  const close = () => setVisible(false);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        <View style={[styles.card, { backgroundColor: colors.surface }]} testID="daily-ahead">
          <Text style={[type.displayM, styles.centered, { color: colors.text }]}>Look at you, ahead of the game.</Text>
          <Text style={[type.body, styles.centered, { color: colors.textMuted }]}>
            {"You've already done this one, but it's the daily now, so you can go again."}
          </Text>
          <PillButton label="Go again" icon="camera.fill" onPress={() => { close(); onGoAgain(); }} style={styles.first} testID="daily-ahead-go" />
          <PillButton label="Not now" variant="ghost" size="sm" onPress={close} testID="daily-ahead-close" />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.s5 },
  card: { width: '100%', maxWidth: 360, borderRadius: radii.card, padding: space.s6, gap: space.s2 },
  centered: { textAlign: 'center' },
  first: { marginTop: space.s3 },
});
