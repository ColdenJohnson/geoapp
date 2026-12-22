// Floating @mention suggestions above the comment input (a dismiss backdrop plus up to 3 visible rows).
// All state lives in useMentionComposer; this only draws it.
import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import Avatar from '@/components/friends/Avatar';
import {
  MENTION_PICKER_ROW_HEIGHT,
  MENTION_PICKER_WIDTH,
  getFriendDisplayLabel,
  getFriendHandleLabel,
} from '@/components/photo/photoUtils';
import { usePalette } from '@/hooks/usePalette';
import { radii, shadows, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function MentionPicker({ picker }) {
  const colors = usePalette();
  if (!picker.visible) return null;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close mention suggestions"
        onPress={picker.dismiss}
        style={styles.backdrop}
      />
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surfaceRaised, left: picker.left, top: picker.top, height: picker.height },
        ]}
      >
        <FlatList
          data={picker.suggestions}
          keyExtractor={(item) => String(item?.uid || item?.mentionHandle)}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          bounces={picker.suggestions.length > 3}
          onScroll={(event) => {
            const offset = event?.nativeEvent?.contentOffset?.y;
            picker.onScroll(Number.isFinite(offset) ? offset : 0);
          }}
          onTouchStart={picker.touchStart}
          onTouchMove={picker.touchMove}
          onTouchEnd={picker.touchEnd}
          onTouchCancel={picker.touchCancel}
          renderItem={({ item }) => {
            const isDragged = picker.draggedUid && item?.uid === picker.draggedUid;
            return (
              <Pressable
                onPress={() => picker.select(item)}
                style={({ pressed }) => [
                  styles.row,
                  (isDragged || pressed) && { backgroundColor: colors.chip },
                ]}
                testID={`mention-row-${item?.mentionHandle}`}
              >
                <Avatar user={item} size={36} />
                <View style={styles.texts}>
                  <Text numberOfLines={1} style={[type.label, { color: colors.text }]}>
                    {getFriendDisplayLabel(item)}
                  </Text>
                  <Text numberOfLines={1} style={[type.meta, { color: colors.textMuted }]}>
                    {getFriendHandleLabel(item)}
                  </Text>
                </View>
              </Pressable>
            );
          }}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, zIndex: 18 },
  card: {
    position: 'absolute',
    width: MENTION_PICKER_WIDTH,
    borderRadius: radii.media,
    overflow: 'hidden',
    zIndex: 20,
    ...shadows.float,
  },
  row: {
    height: MENTION_PICKER_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    paddingHorizontal: space.s3,
  },
  texts: { flex: 1 },
});
