// Bottom comment bar: your avatar, a pill input (with @mentions via useMentionComposer) and a round send
// button that appears in the accent once there is text. When the photo can't take comments yet (still
// uploading) it shows why instead.
import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import Avatar from '@/components/friends/Avatar';
import { COMMENT_MAX_LENGTH } from '@/components/photo/photoUtils';
import BottomBar from '@/components/ui/BottomBar';
import IconButton from '@/components/ui/IconButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function CommentComposer({ composer, profile, canComment, unavailableText, onSend }) {
  const colors = usePalette();
  const hasText = composer.draft.trim().length > 0;

  return (
    <BottomBar>
      {canComment ? (
        <View style={styles.row}>
          <Avatar user={profile} size={36} />
          <View
            ref={composer.inputWrapRef}
            collapsable={false}
            onLayout={composer.measureAnchor}
            style={[styles.inputWrap, { backgroundColor: colors.surface }]}
          >
            <TextInput
              ref={composer.inputRef}
              value={composer.draft}
              onChangeText={composer.changeDraft}
              onSelectionChange={composer.changeSelection}
              placeholder="Add a comment"
              placeholderTextColor={colors.textMuted}
              style={[type.body, styles.input, { color: colors.text }]}
              multiline
              textAlignVertical="top"
              maxLength={COMMENT_MAX_LENGTH}
              selection={composer.selection}
              selectionColor={colors.accent}
              cursorColor={colors.text}
            />
          </View>
          {hasText ? (
            <IconButton
              name="arrow.up"
              variant="accent"
              haptic="primary"
              onPress={onSend}
              accessibilityLabel="Send comment"
              testID="send-comment"
            />
          ) : null}
        </View>
      ) : (
        <Text style={[type.meta, styles.unavailable, { color: colors.textMuted }]}>{unavailableText}</Text>
      )}
    </BottomBar>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.s2 },
  inputWrap: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    justifyContent: 'center',
    paddingHorizontal: space.s3,
    paddingVertical: space.s2,
    borderRadius: 22,
  },
  input: { minHeight: 22, maxHeight: 80, padding: 0 },
  unavailable: { textAlign: 'center', paddingVertical: space.s2 },
});
