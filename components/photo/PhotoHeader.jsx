// Header of the photo viewer: back · avatar · @name · time · •••, with the quest chip on its own line below
// so neither the name nor the quest gets cut short. The name shrinks; the time and buttons never do.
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
    <View style={styles.wrap}>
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
        <View style={styles.spacer} />
        {time ? <Text style={[type.meta, { color: colors.textMuted }]}>{time}</Text> : null}
        {onMore ? (
          <IconButton name="ellipsis" onPress={onMore} accessibilityLabel="More" />
        ) : null}
      </View>
      {questPrompt ? (
        <PressableScale
          onPress={onOpenQuest}
          accessibilityLabel={`Quest: ${questPrompt}`}
          style={[styles.chip, { backgroundColor: colors.chip }]}
        >
          <Text style={[type.meta, styles.chipText, { color: colors.text }]} numberOfLines={1}>{questPrompt}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: space.s1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    paddingHorizontal: space.s4,
    paddingVertical: space.s2,
  },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.s2, flexShrink: 1 },
  name: { flexShrink: 1 },
  chip: {
    alignSelf: 'flex-start',
    maxWidth: '88%',
    height: 28,
    justifyContent: 'center',
    marginLeft: space.s4,
    paddingHorizontal: space.s3,
    borderRadius: 14,
  },
  chipText: { fontWeight: '600', fontSize: 13 },
  spacer: { flex: 1 },
});
