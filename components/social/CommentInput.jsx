// components/social/CommentInput.jsx
// Compact comment row: your avatar + a rounded "comment" field; a round accent send button appears once
// there is text. Submitting clears the field right away (callers update their list optimistically).
// Typing @ lists matching friends above the field (same matching as the photo viewer's composer).
//
// Props
//   me           { uid, handle, display_name, photo_url }   current user (for the avatar)
//   friends      [{ uid, handle, display_name, photo_url }]   @mention suggestions (optional)
//   onSubmit     (text: string) => void    trimmed, non-empty
//   placeholder  default 'comment'
//   autoFocus    boolean
//   style        container style
// testIDs: `comment-input`, `comment-send`
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import Avatar from '@/components/friends/Avatar';
import { getFriendDisplayLabel } from '@/components/photo/photoUtils';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import {
  buildMentionCandidates,
  filterMentionCandidates,
  findActiveMention,
  replaceActiveMention,
} from '@/lib/commentMentions';
import { tap } from '@/lib/haptics';
import { MAX_COMMENT_LENGTH } from '@/lib/social';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function CommentInput({ me, friends, onSubmit, placeholder = 'comment', autoFocus = false, style }) {
  const colors = usePalette();
  const inputRef = useRef(null);
  const [text, setText] = useState('');
  const [cursor, setCursor] = useState(null); // null: at the end
  const trimmed = text.trim();

  const candidates = useMemo(() => buildMentionCandidates(friends), [friends]);
  const mention = findActiveMention(text, cursor ?? text.length);
  const suggestions = mention ? filterMentionCandidates(candidates, mention.query).slice(0, 3) : [];

  const pickMention = (friend) => {
    const next = replaceActiveMention(text, mention, friend.mentionHandle);
    setText(next.text);
    setCursor(null);
    tap();
  };

  const submit = () => {
    if (!trimmed) return;
    onSubmit?.(trimmed);
    setText('');
    setCursor(null);
  };

  return (
    <View style={style}>
      {suggestions.length ? (
        <View style={[styles.suggestions, { backgroundColor: colors.surfaceRaised }]}>
          {suggestions.map((friend) => (
            <Pressable
              key={friend.uid || friend.mentionHandle}
              onPress={() => pickMention(friend)}
              style={({ pressed }) => [styles.suggestion, pressed && { backgroundColor: colors.chip }]}
              testID={`mention-row-${friend.mentionHandle}`}
            >
              <Avatar user={friend} size={28} />
              <Text numberOfLines={1} style={[type.label, styles.suggestionText, { color: colors.text }]}>
                {getFriendDisplayLabel(friend)}
                <Text style={[type.meta, { color: colors.textMuted }]}>{`  @${friend.mentionHandle}`}</Text>
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.row}>
        <Avatar user={me} size={32} />
        <Pressable
          onPress={() => inputRef.current?.focus()}
          accessible={false}
          style={[styles.field, { backgroundColor: colors.chip }]}
        >
          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={setText}
            onSelectionChange={(e) => setCursor(e?.nativeEvent?.selection?.start ?? null)}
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
        </Pressable>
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
    height: 42,
    borderRadius: radii.full,
    paddingLeft: space.s3,
    paddingRight: 4,
  },
  // Full height so a tap anywhere on the pill lands in the field.
  input: { flex: 1, alignSelf: 'stretch', fontSize: 15, paddingVertical: 0 },
  send: { width: 32, height: 32, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  suggestions: { borderRadius: radii.media, overflow: 'hidden', marginBottom: space.s2 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: space.s2, paddingHorizontal: space.s3, height: 44 },
  suggestionText: { flex: 1 },
});
