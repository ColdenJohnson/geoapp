// One-line header of the photo viewer: back · avatar · @name · quest chip · time · ••• (when there is
// something to do with the photo). Name and chip shrink/truncate; the time and buttons never do.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import Avatar from '@/components/friends/Avatar';
import IconButton from '@/components/ui/IconButton';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function PhotoHeader({ user, handle, time, questPrompt, onBack, onOpenProfile, onOpenQuest, onMore }) {
  const colors = usePalette();

  return (
    <View style={styles.row}>
      <IconButton name="chevron.left" onPress={onBack} accessibilityLabel="Back" />
      <Pressable
        onPress={onOpenProfile}
        disabled={!onOpenProfile}
        accessibilityRole="button"
        accessibilityLabel="Open uploader profile"
        style={styles.who}
      >
        <Avatar user={user} size={32} />
        <Text style={[type.bodyStrong, styles.name, { color: colors.text }]} numberOfLines={1}>
          {handle ? `@${handle}` : 'anon'}
        </Text>
      </Pressable>
      {questPrompt ? (
        <PressableScale
          onPress={onOpenQuest}
          accessibilityLabel={`Quest: ${questPrompt}`}
          style={[styles.chip, { backgroundColor: colors.chip }]}
        >
          <Text style={[type.meta, styles.chipText, { color: colors.text }]} numberOfLines={1}>{questPrompt}</Text>
        </PressableScale>
      ) : null}
      <View style={styles.spacer} />
      {time ? <Text style={[type.meta, { color: colors.textMuted }]}>{time}</Text> : null}
      {onMore ? (
        <IconButton name="ellipsis" onPress={onMore} accessibilityLabel="More" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    paddingHorizontal: space.s4,
    paddingVertical: space.s2,
  },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.s2, flexShrink: 1 },
  name: { flexShrink: 1 },
  chip: { flexShrink: 2, height: 26, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 13 },
  chipText: { fontWeight: '600', fontSize: 12 },
  spacer: { flex: 1 },
});
