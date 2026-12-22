// components/social/InlineComments.jsx
// Frenzy-style comment preview: up to `limit` lines of "handle  text" (handle muted, text normal) and a
// muted "N more comments" link. Renders nothing when there are no comments.
//
// Props
//   comments    [{ id, handle, display_name, text, edited_at?, pending? }]   e.g. a feed item's top_comments
//   total       number                total comment count (>= comments.length); drives "N more comments"
//   onOpenAll   () => void            tap "N more comments" (e.g. open the photo)
//   limit       number (default 2)
//   style       container style
// testIDs: `inline-comment-<id>`, `inline-comments-more`
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function InlineComments({ comments, total, onOpenAll, limit = 2, style }) {
  const colors = usePalette();
  const shown = (comments || []).slice(0, limit);
  const more = Math.max(0, (total ?? shown.length) - shown.length);
  if (!shown.length && !more) return null;

  return (
    <View style={[styles.wrap, style]}>
      {shown.map((c) => (
        <Text
          key={c.id}
          numberOfLines={2}
          style={[type.body, styles.line, { color: colors.text, opacity: c.pending ? 0.6 : 1 }]}
          testID={`inline-comment-${c.id}`}
        >
          <Text style={{ color: colors.textMuted, fontWeight: '600' }}>{c.handle || c.display_name || 'anon'}</Text>
          {'  '}
          {c.text}
          {c.edited_at ? <Text style={[type.meta, { color: colors.textMuted }]}>{' · edited'}</Text> : null}
        </Text>
      ))}
      {more > 0 ? (
        <PressableScale
          onPress={onOpenAll}
          haptic="tap"
          scaleTo={0.98}
          hitSlop={6}
          style={styles.more}
          testID="inline-comments-more"
        >
          <Text style={[type.meta, { color: colors.textMuted }]}>
            {more === 1 ? '1 more comment' : `${more} more comments`}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  line: { fontSize: 15, lineHeight: 20 },
  more: { alignSelf: 'flex-start', paddingVertical: space.s1 / 2 },
});
