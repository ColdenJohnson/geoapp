// components/social/CommentInput.jsx
// Compact comment row: your avatar + a rounded "comment" field; a round accent send button appears once
// there is text. Submitting clears the field right away (callers update their list optimistically).
//
// Props
//   me           { uid, handle, display_name, photo_url }   current user (for the avatar)
//   onSubmit     (text: string) => void    trimmed, non-empty
//   placeholder  default 'comment'
//   autoFocus    boolean
//   style        container style
// testIDs: `comment-input`, `comment-send`
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import Avatar from '@/components/friends/Avatar';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { MAX_COMMENT_LENGTH } from '@/lib/social';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function CommentInput({ me, onSubmit, placeholder = 'comment', autoFocus = false, style }) {
  const colors = usePalette();
  const [text, setText] = useState('');
  const trimmed = text.trim();

  const submit = () => {
    if (!trimmed) return;
    onSubmit?.(trimmed);
    setText('');
  };

  return (
    <View style={[styles.row, style]}>
      <Avatar user={me} size={28} />
      <View style={[styles.field, { backgroundColor: colors.chip }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          maxLength={MAX_COMMENT_LENGTH}
          returnKeyType="send"
          autoFocus={autoFocus}
          accessibilityLabel="Add a comment"
          testID="comment-input"
          style={[type.body, styles.input, { color: colors.text }]}
        />
        {trimmed ? (
          <PressableScale
            onPress={submit}
            haptic="primary"
            accessibilityLabel="Send comment"
            testID="comment-send"
            style={[styles.send, { backgroundColor: colors.accent }]}
          >
            <IconSymbol name="arrow.up" size={14} color={colors.accentTextOn} weight="bold" />
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    borderRadius: radii.full,
    paddingLeft: space.s3,
    paddingRight: 4,
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  send: { width: 28, height: 28, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
});
