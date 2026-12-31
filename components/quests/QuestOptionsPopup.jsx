// components/quests/QuestOptionsPopup.jsx
// The popup a single tap on a deck card opens: "View photos" is the one big action; Share · Save · Join ·
// Report are small round icon buttons under it. Presentational; the screen owns what each action does.
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import IconButton from '@/components/ui/IconButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { radii, shadows, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function QuestOptionsPopup({ challenge, canReport = true, canMakeDaily = false, onAction, onClose }) {
  const colors = usePalette();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withSpring(1, { damping: 20, stiffness: 320 });
  }, [progress]);
  const cardStyle = useAnimatedStyle(() => ({
    opacity: withTiming(progress.value > 0.02 ? 1 : 0, { duration: 120 }),
    transform: [{ scale: 0.94 + 0.06 * progress.value }],
  }));

  const small = [
    { id: 'share', icon: 'square.and.arrow.up', label: 'Share' },
    { id: 'save', icon: challenge.isSaved ? 'bookmark.fill' : 'bookmark', label: challenge.isSaved ? 'Saved' : 'Save' },
    { id: 'join', icon: 'camera.fill', label: 'Join' },
    canMakeDaily ? { id: 'daily', icon: 'calendar.badge.plus', label: 'Daily' } : null, // admins
    canReport ? { id: 'report', icon: 'flag', label: 'Report', danger: true } : null,
  ].filter(Boolean);

  return (
    <View style={styles.root} testID="quest-options-popup">
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} accessibilityLabel="Close quest options" />
      <Animated.View pointerEvents="box-none" style={[styles.center, cardStyle]}>
        <View style={[styles.card, { backgroundColor: colors.surfaceRaised }, shadows.float]}>
          <Text style={[type.title, { color: colors.text }]} numberOfLines={3}>{challenge.prompt}</Text>
          {challenge.creatorHandle ? (
            <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{challenge.creatorHandle}</Text>
          ) : null}
          <PillButton
            label="View photos"
            icon="photo.on.rectangle"
            onPress={() => onAction('view_photos')}
            style={{ marginTop: space.s2 }}
            testID="quest-options-view-photos"
          />
          <View style={styles.row}>
            {small.map((item) => (
              <View key={item.id} style={styles.smallItem}>
                <IconButton
                  name={item.danger ? undefined : item.icon}
                  onPress={() => onAction(item.id)}
                  accessibilityLabel={item.label}
                  testID={`quest-options-${item.id}`}
                >
                  {item.danger ? <IconSymbol name={item.icon} size={18} color={colors.danger} weight="semibold" /> : null}
                </IconButton>
                <Text style={[type.meta, { color: item.danger ? colors.danger : colors.textMuted }]}>{item.label}</Text>
              </View>
            ))}
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 120 },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: space.s5 },
  card: { width: '100%', maxWidth: 360, borderRadius: radii.card, padding: space.s5, gap: space.s2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: space.s3, paddingHorizontal: space.s2 },
  smallItem: { alignItems: 'center', gap: space.s1 },
});
