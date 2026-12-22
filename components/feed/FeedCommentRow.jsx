// A feed `comment` item: a compact row instead of the full photo (a photo with 7 comments must not show up
// 7 times). avatar · "@alice commented on @bob's photo" · the comment · small thumbnail. Tap opens the photo.
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import Avatar, { userHandle } from '@/components/friends/Avatar';
import Card from '@/components/ui/Card';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const THUMB = 56;

function FeedCommentRow({ item, time, onOpen, onOpenProfile }) {
  const colors = usePalette();
  const photo = item?.photo;
  const owner = photo?.owner || null;
  const thumb = photo?.thumb_url || photo?.file_url;
  const target = owner?.handle || owner?.display_name ? `${userHandle(owner)}'s photo` : 'a photo';

  return (
    <Card radius="card" style={styles.card} testID={`feed-card-${item?.id}`}>
      <PressableScale
        onPress={() => onOpen?.(item)}
        style={styles.row}
        accessibilityLabel="Open photo"
        testID="feed-comment-row"
      >
        <PressableScale onPress={() => onOpenProfile?.(item?.actor?.uid)} hitSlop={6} accessibilityLabel={`Open ${userHandle(item?.actor)}'s profile`}>
          <Avatar user={item?.actor} size={36} />
        </PressableScale>
        <View style={styles.body}>
          <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>{userHandle(item?.actor)}</Text>
            {` commented on ${target}${time ? ` · ${time}` : ''}`}
          </Text>
          <Text style={[type.body, { color: colors.text }]} numberOfLines={3}>{item?.comment_text}
            {item?.comment_edited_at ? <Text style={[type.meta, { color: colors.textMuted }]}>{' · edited'}</Text> : null}
          </Text>
        </View>
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={[styles.thumb, { backgroundColor: colors.surfaceRaised }]}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={String(photo?._id || item?.id)}
          />
        ) : null}
      </PressableScale>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.s2, marginBottom: space.s3, padding: space.s3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s3 },
  body: { flex: 1, gap: 2 },
  thumb: { width: THUMB, height: THUMB, borderRadius: radii.media },
});

export default memo(FeedCommentRow);
