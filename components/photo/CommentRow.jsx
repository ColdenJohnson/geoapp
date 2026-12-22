// One comment in the photo viewer: avatar, @handle + time, text (tap to expand long ones), Reply, like.
// Likes keep the old behaviour: optimistic heart with a count.
import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import Avatar from '@/components/friends/Avatar';
import { COMMENT_COLLAPSED_LINES, formatTimeAgo, normalizeHandle } from '@/components/photo/photoUtils';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

function CommentRow({ comment, isOwn, expanded, onOpenProfile, onToggleExpanded, onReply, onLike, onLongPress }) {
  const colors = usePalette();
  const handle = normalizeHandle(comment?.created_by_handle);
  const liked = comment?.viewer_has_liked === true;
  const likeCount = Number.isFinite(comment?.like_count) ? comment.like_count : 0;
  const canReply = !isOwn && Boolean(handle);

  return (
    <Pressable style={styles.row} onLongPress={() => onLongPress?.(comment)} delayLongPress={350} testID={`comment-row-${comment?._id}`}>
      <Pressable
        onPress={() => onOpenProfile(comment?.created_by)}
        disabled={!comment?.created_by}
        accessibilityRole="button"
        accessibilityLabel={handle ? `Open @${handle}` : 'Open profile'}
      >
        <Avatar user={{ uid: comment?.created_by, handle, display_name: comment?.created_by_name, photo_url: comment?.created_by_photo_url }} size={34} />
      </Pressable>
      <View style={styles.body}>
        <View style={styles.meta}>
          <Pressable
            onPress={() => onOpenProfile(comment?.created_by)}
            disabled={!comment?.created_by}
            style={styles.handleWrap}
          >
            <Text style={[type.label, { color: colors.text }]} numberOfLines={1}>
              {handle ? `@${handle}` : 'anon'}
            </Text>
          </Pressable>
          <Text style={[type.meta, { color: colors.textMuted }]}>
            {formatTimeAgo(comment?.createdAt)}{comment?.edited_at ? ' · edited' : ''}
          </Text>
        </View>
        <Text
          style={[type.body, styles.text, { color: colors.text }]}
          numberOfLines={expanded ? undefined : COMMENT_COLLAPSED_LINES}
          onPress={() => onToggleExpanded(comment?._id)}
          onLongPress={() => onLongPress?.(comment)}
        >
          {comment?.text || ''}
        </Text>
        {canReply ? (
          <Pressable onPress={() => onReply(comment)} hitSlop={8} style={styles.reply}>
            <Text style={[type.meta, { color: colors.textMuted, fontWeight: '600' }]}>Reply</Text>
          </Pressable>
        ) : null}
      </View>
      <PressableScale
        onPress={() => onLike(comment)}
        hitSlop={8}
        accessibilityLabel={liked ? 'Unlike comment' : 'Like comment'}
        style={styles.like}
      >
        <IconSymbol name={liked ? 'heart.fill' : 'heart'} size={18} color={liked ? colors.accent : colors.textMuted} />
        {likeCount > 0 ? (
          <Text style={[type.meta, { color: liked ? colors.accent : colors.textMuted }]}>{likeCount}</Text>
        ) : null}
      </PressableScale>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.s3,
    paddingVertical: space.s2,
  },
  body: { flex: 1, gap: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  // No flex on the Text itself: the wrapper sizes to the glyphs, flex on Text clipped descenders.
  handleWrap: { flexShrink: 1 },
  text: { fontSize: 15, lineHeight: 21 },
  reply: { alignSelf: 'flex-start', paddingTop: 2 },
  like: { alignItems: 'center', minWidth: 28, paddingTop: 2, gap: 2 },
});

export default memo(CommentRow);
